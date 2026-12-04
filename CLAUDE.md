# Project: wrap-cam

## Goal
A web app for iPhone Safari and Android Chrome. Also works on desktop, and with an uploaded image.
It changes how a real car looks.
The app has two modes. The user must always know which mode is on.

## Mode 1: LIVE MODE
- Rear camera is on.
- The user taps the car one time.
- Color change: works live. The color follows the car when the user walks.
- Rims: work live. The app finds the wheels in every frame.
- Show a banner: "Live: color and rims only".

## Mode 2: PHOTO MODE
- The user takes a photo, or freezes the live camera.
- All tools work here: color, rims, livery, decals.
- The user drags, turns, and scales decals with fingers.
- The user can save the image to the phone.
- Show a banner: "Photo: all tools".
- Maybe: stickers on the car or car window, to see if they fit.

## UI rules
- Two big tabs at the bottom: "Live" and "Photo".
- In Live mode, show livery and decal buttons as locked.
- A locked button shows: "Take a photo to use this".
- Big buttons. One hand use. Thumb reach.
- Short text. No technical words for the user.
- First visit: show a 3-step help screen.
  1. "Point at your car"
  2. "Tap the car"
  3. "Pick a color"
- Clear errors on screen. Example: "Allow camera to start".

## Hard facts
- iPhone Safari has no WebXR AR. Do not use WebXR.
- Live effects use segmentation in every frame, not 3D tracking.
- Camera needs HTTPS.

## Stack
- Vite + plain JavaScript. No TypeScript. No framework. No Rust.
- Camera: getUserMedia, facingMode "environment".
- Video tag: playsinline, muted, autoplay.
- Segmentation: MediaPipe Interactive Segmenter (tap point).
- Color: WebGL fragment shader. Keep light and reflections.
- White, black, gray cars: use luminance tinting.
- Do not color windows, tires, or lights.
- Wheels: small detector model (Roboflow export). Fit an ellipse.
- Photo study (Photo mode only): `onnxruntime-web` in a worker runs two models.
  - SlimSAM (`public/models/sam_encoder.onnx`, `sam_decoder.onnx`, Apache 2.0) splits the car into parts.
  - Our own parts model (`public/models/car_parts.onnx`, trained by `training/train.py`) names them: hood, door, bumper, trunk, glass, light, wheel, mirror.
  - `src/paintrule.js` decides which parts are paint. `src/stripes.js` lays stripes on the hood or along the doors.
- Host: Cloudflare Pages.

## Work rules
- Test first: write the failing Playwright test, then the code, then run until it passes.
- Every tool button opens a panel with choices that scroll sideways.
- Do one phase only. Then stop and tell me how to test it on the phone.
- Keep files small. One job per file.
- Add the Eruda console only when the URL has ?debug=1.
- Run the model on small frames. Show full-size frames.
- Smooth the mask over 3 to 5 frames to stop flicker.
- Do not add libraries without asking me first.
- Do not write em dashes in text or comments.

## Test rules
- Test mode: ?video=test.mp4 uses a video file, not the camera.
- Playwright tests use test mode.
- Tests check: mask exists, color changed, locked buttons in Live, no console errors.

## Phases
1. DONE: app shell. Camera, test mode, Live and Photo tabs, banners, locks, help, errors, freeze, pick a photo.
1b. DONE: tool panels. Color, rims, livery, decals open a scrolling row of choices. Picks do not change the car yet.
2. DONE (tested on a synthetic clip only): tap the car. `InteractiveSegmenterLegacy` + `public/models/magic_touch.tflite`, mask on 320px frames, mask smoothing, status line at the top.
3. DONE (tested on a synthetic clip only): color. WebGL shader, luminance tinting, color panel. Needs tuning on real cars.
4. Rims: wheel detector, ellipse fit.
5a. DONE: decals in Photo. 10 vector stickers in `src/stickers.js`, drag, corner dot or two fingers to turn and size, cross to remove. Drawn in the shader, shaded and clipped to the car.
5b. DONE: save image. Save button in Photo. Phones: share sheet. Computers: download. JPEG, longest side up to 1280.
5c. DONE (tested on a synthetic clip only): livery in Photo. 7 pieces in `src/livery.js` (stripes, slashes, checker, two tone, camo, carbon). Each piece is placed like a sticker (drag, turn, size, remove) but painted by the shader like a color. "None" takes all off.
5d. DONE: photo study. After a tap in Photo the app studies the car (status "Studying the car 40%", then "Car ready"). Only body panels are painted. Livery has "Top stripes" and "Side stripe" that the app lays out by itself.
5e. DONE: easier editing in Photo. The car is picked one time: later taps do not start over ("Change car" picks again). "On the car" row lists the color and every piece, each with a cross (`src/layers.js`). "Start over" takes all off.
5f. Photo tools still to do: pinch to zoom the photo.
6. Deploy to Cloudflare Pages.

## Known limits (paint)
- The study paint map was tuned on one white car (5 photos in `test-photos/`, results in `test-photos/result-*.png`). Dark and colored cars are not checked.
- The parts model in the app is round 6 of 10 (score 0.67). Training was cut short by low memory.
- The study takes 23 to 40 seconds on the dev PC. Phone speed is not measured.
- CAR-TEST3 still has two small white spots: a shaded strip behind the front wheel and the far bumper corner (outside the car outline).
- The training data has no names for fenders, roofs, pillars or side windows. "door" includes the door window. The paint rule fills that gap by color.
- Live mode has no study: the notes below still apply there.
- White, silver, gray cars: glass, rims and headlights still get some paint. Color rules cannot tell them from the body.
- Tune paint with `node tools/shot.mjs <photo> <tapX> <tapY> <colorId> <out.png>` and look at the result.

## Commands
- `npm run dev` starts the dev server on port 5173.
- `npm test` runs Playwright (uses installed Chrome, test video mode).
- Phone test: `cloudflared tunnel --url http://localhost:5173` gives an HTTPS link.
- Study a real photo in the app and save a screenshot: `LIVERY=top,side node tools/shot.mjs <photo> <tapX> <tapY> <colorId> <out.png>`.
- Train the parts model (about 3 hours on a normal PC, no graphics card): `training/.venv/Scripts/python training/train.py 10`. Data: Ultralytics carparts-seg (CC BY 4.0) in `training/data/carparts`.
- Test mode skips the study. Add `&study=1` to the link to run it.
