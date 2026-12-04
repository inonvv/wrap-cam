# Prototype: split a car photo into parts with the small SAM model, then decide which parts are paint.
# Use: python training/study.py <photo> <tapX 0-1> <tapY 0-1> <out.png>

import sys
import time

import cv2
import numpy as np
import onnxruntime as ort

SAM = 'training/data/sam/'
MEAN = np.array([123.675, 116.28, 103.53], np.float32)
STD = np.array([58.395, 57.12, 57.375], np.float32)
WORK = 512  # the study runs on a picture this big


def load(name):
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 3
    return ort.InferenceSession(SAM + name, opts, providers=['CPUExecutionProvider'])


def study(photo, tap):
    image = cv2.cvtColor(cv2.imread(photo), cv2.COLOR_BGR2RGB)
    h0, w0 = image.shape[:2]
    scale = 1024 / max(h0, w0)
    big = cv2.resize(image, (round(w0 * scale), round(h0 * scale)), interpolation=cv2.INTER_AREA)
    padded = np.zeros((1024, 1024, 3), np.float32)
    padded[:big.shape[0], :big.shape[1]] = (big - MEAN) / STD
    t = time.time()
    emb, pos = load('vision_encoder.onnx').run(None, {'pixel_values': padded.transpose(2, 0, 1)[None]})
    t_encode = time.time() - t
    decoder = load('prompt_encoder_mask_decoder.onnx')

    work = cv2.resize(image, (round(w0 * WORK / max(h0, w0)), round(h0 * WORK / max(h0, w0))), interpolation=cv2.INTER_AREA)
    H, W = work.shape[:2]

    def masks_at(points):
        # points: N x 2, from 0 to 1. Returns scores N x 3 and masks N x 3 x H x W (bool).
        pts = (np.array(points, np.float32) * np.array([big.shape[1], big.shape[0]], np.float32))[None, :, None, :]
        scores, low = decoder.run(None, {'input_points': pts, 'input_labels': np.ones(pts.shape[:3], np.int64),
                                         'image_embeddings': emb, 'image_positional_embeddings': pos})
        vh, vw = round(big.shape[0] / 4), round(big.shape[1] / 4)
        out = np.zeros((len(points), 3, H, W), bool)
        for i in range(len(points)):
            for k in range(3):
                out[i, k] = cv2.resize(low[0, i, k, :vh, :vw], (W, H), interpolation=cv2.INTER_LINEAR) > 0
        return scores[0], out

    # The whole car: the biggest good mask at the tap.
    scores, masks = masks_at([tap])
    areas = masks[0].reshape(3, -1).sum(1)
    car = masks[0][int(np.argmax(areas * (scores[0] > 0.7)))]
    ys, xs = np.nonzero(car)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()

    # Tap a grid of points on the car. Keep every good part mask.
    t = time.time()
    N = 20
    points = [((x0 + (i + 0.5) / N * (x1 - x0)) / W, (y0 + (j + 0.5) / N * (y1 - y0)) / H) for j in range(N) for i in range(N)]
    points = [p for p in points if car[int(p[1] * H), int(p[0] * W)]]
    found = []
    for a in range(0, len(points), 32):
        scores, masks = masks_at(points[a:a + 32])
        for i in range(len(scores)):
            for k in range(3):
                m = masks[i, k]
                area = m.sum()
                if scores[i, k] < 0.8 or area < 0.002 * car.sum() or area > 0.6 * car.sum():
                    continue
                if (m & car).sum() < 0.9 * area:
                    continue
                found.append((float(scores[i, k]), m))
    # Drop near copies. Best score first.
    found.sort(key=lambda f: -f[0])
    parts = []
    for score, m in found:
        if all((m & p).sum() / (m | p).sum() < 0.8 for p in parts):
            parts.append(m)
    # Each pixel belongs to the smallest part that covers it.
    parts.sort(key=lambda m: m.sum())
    label = np.zeros((H, W), np.int32)
    for i, m in enumerate(parts):
        label[(label == 0) & m] = i + 1
    label[~car] = 0
    t_parts = time.time() - t
    return work, car, label, {'encode_s': round(t_encode, 1), 'parts_s': round(t_parts, 1), 'taps': len(points), 'parts': len(parts)}


def paint_parts(work, car, label, tap):
    # Body color: from the part under the tap. A part is paint when most of it looks like that.
    lab = cv2.cvtColor(work, cv2.COLOR_RGB2LAB).astype(np.float32)
    H, W = label.shape
    at = label[int(tap[1] * H), int(tap[0] * W)]
    ref = lab[label == at] if at else lab[car]
    body = np.median(ref, 0)
    gray = lab[..., 0]
    edge = np.hypot(cv2.Sobel(gray, cv2.CV_32F, 1, 0), cv2.Sobel(gray, cv2.CV_32F, 0, 1))
    neutral = np.hypot(body[1] - 128, body[2] - 128) < 24
    rows = []
    paint = np.zeros((H, W), bool)
    for i in range(1, label.max() + 1):
        m = label == i
        n = m.sum()
        if n < 20:
            continue
        px = lab[m]
        chroma = np.hypot(px[:, 1] - body[1], px[:, 2] - body[2])
        # White, gray, silver cars: sky and shade tint the paint, so any pale color counts.
        if neutral:
            ok = (chroma < 14) | (np.hypot(px[:, 1] - 128, px[:, 2] - 128) < 26)
        else:
            ok = chroma < 18
        like = (ok & (px[:, 0] > body[0] * 0.5)).mean()
        busy = float(np.median(edge[m]))
        # Small parts are mostly edge, so a very close color match is enough for them.
        is_paint = like > 0.75 and (busy < 30 or (like > 0.9 and n < 0.015 * car.sum()))
        rows.append({'part': i, 'pct_of_car': round(float(100 * n / car.sum()), 1), 'like_body': round(float(like), 2),
                     'L': round(float(np.median(px[:, 0]))), 'busy': round(busy, 1), 'paint': bool(is_paint)})
        paint |= m & is_paint
    return paint, rows, body


if __name__ == '__main__':
    photo, tx, ty, out = sys.argv[1:5]
    tap = (float(tx), float(ty))
    import os
    cache = out + '.npz'
    if os.path.exists(cache):
        z = np.load(cache)
        work, car, label, stats = z['work'], z['car'], z['label'], 'cached'
    else:
        work, car, label, stats = study(photo, tap)
        np.savez_compressed(cache, work=work, car=car, label=label)
    paint, rows, body = paint_parts(work, car, label, tap)
    print(stats, 'body Lab', [round(float(v)) for v in body])
    for r in rows:
        print(' ', r)
    print('covered by parts: %.1f%% of car, paint: %.1f%% of car' % (100 * (label > 0).sum() / car.sum(), 100 * paint.sum() / car.sum()))
    rng = np.random.RandomState(4)
    colors = rng.randint(40, 255, (label.max() + 1, 3))
    left = work.copy()
    left[label > 0] = (0.4 * left[label > 0] + 0.6 * colors[label[label > 0]]).astype(np.uint8)
    right = work.copy()
    right[paint] = (0.45 * right[paint] + 0.55 * np.array([40, 220, 90])).astype(np.uint8)
    rest = car & ~paint
    right[rest] = (0.45 * right[rest] + 0.55 * np.array([240, 50, 50])).astype(np.uint8)
    for i in range(1, label.max() + 1):
        ys, xs = np.nonzero(label == i)
        if len(xs) > 150:
            cv2.putText(left, str(i), (int(xs.mean()) - 6, int(ys.mean()) + 4), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 0, 0), 2)
            cv2.putText(left, str(i), (int(xs.mean()) - 6, int(ys.mean()) + 4), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 255, 255), 1)
    cv2.imwrite(out, cv2.cvtColor(np.hstack([left, right]), cv2.COLOR_RGB2BGR))
