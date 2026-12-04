# Trains the car parts model. Small network, runs on a normal computer (no graphics card needed).
# Data: Ultralytics carparts-seg (CC BY 4.0), unzipped to training/data/carparts.
# Use: training/.venv/Scripts/python training/train.py [epochs]
# Or:  training/.venv/Scripts/python training/train.py export   (best model so far to a browser file)
# Writes training/runs/best.pt, training/runs/log.txt and public/models/car_parts.onnx.

import glob
import json
import os
import random
import sys
import time

import cv2
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.utils.data import DataLoader, Dataset
from torchvision.models.segmentation import LRASPP_MobileNet_V3_Large_Weights, lraspp_mobilenet_v3_large

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, 'data', 'carparts')
RUNS = os.path.join(ROOT, 'runs')
OUT = os.path.join(ROOT, '..', 'public', 'models', 'car_parts.onnx')
SIZE = 384

# Our parts. The data has 23 names. Left and right, front and back are merged.
PARTS = ['background', 'hood', 'door', 'bumper', 'trunk', 'glass', 'light', 'wheel', 'mirror']
FROM_DATA = {16: 1, 1: 2, 3: 2, 6: 2, 9: 2, 11: 2, 14: 2, 0: 3, 8: 3, 20: 4, 21: 4,
             2: 5, 10: 5, 4: 6, 5: 6, 7: 6, 12: 6, 13: 6, 15: 6, 22: 7, 17: 8, 19: 8}
# Big panels are drawn first, small parts on top of them.
DRAW_ORDER = [3, 2, 1, 4, 5, 6, 7, 8]
MEAN = np.array([0.485, 0.456, 0.406], np.float32)
STD = np.array([0.229, 0.224, 0.225], np.float32)


def read_mask(label_path, width, height):
    shapes = []
    if os.path.exists(label_path):
        for line in open(label_path):
            v = line.split()
            part = FROM_DATA.get(int(v[0])) if len(v) >= 7 else None
            if part:
                pts = (np.array(v[1:], np.float32).reshape(-1, 2) * [width, height]).astype(np.int32)
                shapes.append((DRAW_ORDER.index(part), part, pts))
    mask = np.zeros((height, width), np.uint8)
    for _, part, pts in sorted(shapes, key=lambda s: s[0]):
        cv2.fillPoly(mask, [pts], part)
    return mask


class Cars(Dataset):
    def __init__(self, split, train):
        self.images = sorted(glob.glob(os.path.join(DATA, 'images', split, '*')))
        self.train = train

    def __len__(self):
        return len(self.images)

    def __getitem__(self, i):
        path = self.images[i]
        image = cv2.cvtColor(cv2.imread(path), cv2.COLOR_BGR2RGB)
        h, w = image.shape[:2]
        label = os.path.splitext(path.replace(os.sep + 'images' + os.sep, os.sep + 'labels' + os.sep))[0] + '.txt'
        mask = read_mask(label, w, h)
        if self.train:
            # Random crop, mirror, and light changes.
            s = random.uniform(0.65, 1.0)
            cw, ch = int(w * s), int(h * s)
            x, y = random.randint(0, w - cw), random.randint(0, h - ch)
            image, mask = image[y:y + ch, x:x + cw], mask[y:y + ch, x:x + cw]
            if random.random() < 0.5:
                image, mask = image[:, ::-1], mask[:, ::-1]
        image = cv2.resize(np.ascontiguousarray(image), (SIZE, SIZE), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
        mask = cv2.resize(np.ascontiguousarray(mask), (SIZE, SIZE), interpolation=cv2.INTER_NEAREST)
        if self.train:
            image = np.clip(image * random.uniform(0.7, 1.3) + random.uniform(-0.12, 0.12), 0, 1)
            if random.random() < 0.3:
                image = image.mean(2, keepdims=True).repeat(3, 2) * 0.6 + image * 0.4
        image = (image - MEAN) / STD
        return torch.from_numpy(image.transpose(2, 0, 1).copy()), torch.from_numpy(mask.astype(np.int64))


def make_model():
    model = lraspp_mobilenet_v3_large(weights=LRASPP_MobileNet_V3_Large_Weights.DEFAULT)
    head = model.classifier
    head.low_classifier = nn.Conv2d(head.low_classifier.in_channels, len(PARTS), 1)
    head.high_classifier = nn.Conv2d(head.high_classifier.in_channels, len(PARTS), 1)
    return model


class ForBrowser(nn.Module):
    # Input: picture as numbers 0 to 1, shape 1x3xSIZExSIZE. Output: one score per part and pixel.
    def __init__(self, model):
        super().__init__()
        self.model = model
        self.register_buffer('mean', torch.tensor(MEAN).view(1, 3, 1, 1))
        self.register_buffer('std', torch.tensor(STD).view(1, 3, 1, 1))

    def forward(self, x):
        return self.model((x - self.mean) / self.std)['out']


def score(model, loader):
    # Mean overlap (IoU) per part on pictures the model never trained on.
    model.eval()
    hits = np.zeros((len(PARTS), len(PARTS)), np.int64)
    with torch.no_grad():
        for image, mask in loader:
            found = model(image)['out'].argmax(1)
            hits += np.bincount((mask * len(PARTS) + found).flatten().numpy(), minlength=len(PARTS) ** 2).reshape(len(PARTS), -1)
    iou = np.diag(hits) / np.maximum(1, hits.sum(0) + hits.sum(1) - np.diag(hits))
    return iou


def export():
    # Writes the best model so far as a file the browser can run.
    model = make_model()
    model.load_state_dict(torch.load(os.path.join(RUNS, 'best.pt')))
    model.eval()
    torch.onnx.export(ForBrowser(model), torch.zeros(1, 3, SIZE, SIZE), OUT, input_names=['image'], output_names=['parts'], opset_version=17, dynamo=False)
    print(json.dumps({'model': os.path.abspath(OUT), 'bytes': os.path.getsize(OUT)}), flush=True)


def main():
    if len(sys.argv) > 1 and sys.argv[1] == 'export':
        export()
        return
    epochs = int(sys.argv[1]) if len(sys.argv) > 1 else 14
    limit = int(sys.argv[2]) if len(sys.argv) > 2 else 0  # for a quick speed test
    os.makedirs(RUNS, exist_ok=True)
    torch.set_num_threads(8)
    random.seed(1)
    torch.manual_seed(1)

    train = DataLoader(Cars('train', True), batch_size=16, shuffle=True, num_workers=3, drop_last=True, persistent_workers=True)
    val = DataLoader(Cars('val', False), batch_size=16, num_workers=2, persistent_workers=True)
    model = make_model()
    backbone = [p for n, p in model.named_parameters() if n.startswith('backbone')]
    head = [p for n, p in model.named_parameters() if not n.startswith('backbone')]
    optim = torch.optim.AdamW([{'params': backbone, 'lr': 4e-4}, {'params': head, 'lr': 2e-3}], weight_decay=1e-4)
    steps = epochs * len(train)
    plan = torch.optim.lr_scheduler.OneCycleLR(optim, max_lr=[4e-4, 2e-3], total_steps=steps, pct_start=0.1)

    best = 0
    log = open(os.path.join(RUNS, 'log.txt'), 'a')
    started = time.time()
    for epoch in range(epochs):
        model.train()
        total = 0
        for step, (image, mask) in enumerate(train):
            loss = F.cross_entropy(model(image)['out'], mask)
            optim.zero_grad()
            loss.backward()
            optim.step()
            plan.step()
            total += loss.item()
            if step % 20 == 0:
                done = (epoch * len(train) + step + 1) / steps
                left = (time.time() - started) / done * (1 - done) / 60
                line = {'epoch': epoch + 1, 'of': epochs, 'step': step, 'steps': len(train), 'loss': round(total / (step + 1), 4), 'minutes_left': round(left)}
                print(json.dumps(line), flush=True)
            if limit and step >= limit:
                return
        iou = score(model, val)
        mean = float(iou[1:].mean())
        line = {'epoch': epoch + 1, 'loss': round(total / len(train), 4), 'mean_iou': round(mean, 4), 'iou': dict(zip(PARTS, [round(float(v), 3) for v in iou]))}
        print(json.dumps(line), flush=True)
        log.write(json.dumps(line) + '\n')
        log.flush()
        if mean > best:
            best = mean
            torch.save(model.state_dict(), os.path.join(RUNS, 'best.pt'))

    export()
    print(json.dumps({'done': True, 'best_mean_iou': round(best, 4)}), flush=True)


if __name__ == '__main__':
    main()
