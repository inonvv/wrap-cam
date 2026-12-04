// GLSL for the paint effect.

export const VERTEX = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  // Row 0 of every texture is the top of the picture.
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

export const FRAGMENT = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uFrame; // camera frame or photo
uniform sampler2D uMask;  // car mask
uniform vec2 uTexel;      // size of one mask pixel
uniform vec3 uColor;      // new paint color
uniform vec3 uBody;       // old paint color, measured on the car
uniform float uOn;        // 1.0 when paint is on
uniform float uCar;       // 1.0 when a car mask exists
uniform sampler2D uDecals; // stickers, same size as the picture
uniform float uStickers;  // 1.0 when stickers are shown
uniform sampler2D uLivery; // livery pattern, same shape as the picture
uniform float uPattern;   // 1.0 when a livery is shown
uniform float uStudied;   // 1.0 when the mask holds only the paint parts

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

// Screen colors to real light amounts, and back.
vec3 toLight(vec3 c) {
  return pow(c, vec3(2.2));
}
vec3 toScreen(vec3 c) {
  return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
}

// Color without brightness, so shade and sun do not change it much.
vec2 tone(vec3 c) {
  float y = luma(c);
  return vec2(c.b - y, c.r - y) / (y + 0.1);
}

// The mask is small and soft. Read it from neighbors that look like this
// pixel, so the paint edge follows the real edge of the car.
float maskAt(vec2 uv, vec3 center) {
  float sum = 0.0;
  float weights = 0.0;
  for (int i = -1; i <= 1; i++) {
    for (int j = -1; j <= 1; j++) {
      vec2 at = uv + vec2(float(i), float(j)) * uTexel * 1.5;
      float d = distance(texture2D(uFrame, at).rgb, center);
      float w = exp(-d * d * 40.0);
      sum += w * texture2D(uMask, at).r;
      weights += w;
    }
  }
  return sum / weights;
}

// The new paint for one pixel. Returns the color, and in w how much to use.
vec4 paintOn(vec3 src, vec3 light, float l, vec3 color) {
  float y = luma(src);
  float bodyY = luma(uBody);
  vec2 srcTone = tone(src);
  vec2 bodyTone = tone(uBody);

  // How much this pixel looks like paint.
  // Colored cars: same tone as the body. Skips windows, tires, lights.
  float likeColored = 1.0 - smoothstep(0.25, 0.6, distance(srcTone, bodyTone));
  // White, gray, black cars: no strong tone. Skips colored lights.
  float likeNeutral = 1.0 - smoothstep(0.2, 0.5, length(srcTone));
  // Bright neutral cars: also skip parts much darker than the body (glass, tires).
  float darker = smoothstep(0.3, 0.5, y / max(bodyY, 0.05));
  likeNeutral *= mix(1.0, darker, smoothstep(0.25, 0.45, bodyY));
  float colored = smoothstep(0.12, 0.3, length(bodyTone));
  float paint = mix(likeNeutral, likeColored, colored);
  // A studied photo: the mask already left out glass, lights and trim.
  if (uStudied > 0.5) paint = 1.0;

  // Real paint: the new color takes the shade of the old paint,
  // and the shine on top keeps the color of the light.
  float body = max(luma(toLight(uBody)), 0.02);

  // Shade: 1.0 where the paint is as bright as the usual body. Soft above 1.
  float ratio = l / body;
  float shade = ratio < 1.0 ? ratio : 1.0 + 0.9 * (1.0 - exp(-(ratio - 1.0) * 1.2));
  // Dark cars have little shade to copy. Use brightness directly.
  float dark = 1.0 - smoothstep(0.03, 0.12, body);
  shade = mix(shade, 0.55 + sqrt(l), dark);

  // A car in a dark scene stays dark after the new paint.
  float scene = 0.45 + 0.55 * sqrt(body);
  vec3 base = toLight(color) * shade * scene;

  // Light above the shade is shine: sky, lamps, sun. It stays on top.
  float shineAmount = max(l - shade * body, 0.0);
  vec3 shine = light / max(l, 0.001) * shineAmount;

  // Clear coat: a little of the old picture shows through.
  return vec4(toScreen(base + shine * 0.7 + light * 0.05), paint);
}

// A sticker on the car takes the shade of the car, like the paint does.
vec3 stickerOn(vec3 sticker, vec3 light, float l) {
  if (uCar < 0.5) return sticker;
  float ratio = l / max(luma(toLight(uBody)), 0.02);
  float shade = mix(1.0, clamp(ratio, 0.3, 1.3), 0.85);
  vec3 shine = light * max(ratio - 1.3, 0.0) / max(ratio, 0.001) * 0.5;
  return toScreen(toLight(sticker) * shade + shine);
}

void main() {
  vec3 src = texture2D(uFrame, vUv).rgb;
  vec3 result = src;
  vec3 light = toLight(src);
  float l = luma(light);
  float mask = uCar > 0.5 ? smoothstep(0.45, 0.7, maskAt(vUv, src)) : 0.0;

  // The livery is paint too: it goes where the pattern is, over the new color.
  vec3 color = uColor;
  float amount = uOn;
  if (uPattern > 0.5) {
    vec4 pattern = texture2D(uLivery, vUv);
    color = uOn > 0.5 ? mix(uColor, pattern.rgb, pattern.a) : pattern.rgb;
    amount = max(amount, pattern.a);
  }
  if (amount > 0.001) {
    vec4 painted = paintOn(src, light, l, color);
    result = mix(src, painted.rgb, mask * painted.w * amount);
  }

  if (uStickers > 0.5) {
    vec4 sticker = texture2D(uDecals, vUv);
    // With a car: stickers stay on the car. Without: anywhere on the picture.
    float amount = sticker.a * (uCar > 0.5 ? mask : 1.0);
    if (amount > 0.001) {
      result = mix(result, stickerOn(sticker.rgb, light, l), amount * 0.96);
    }
  }

  gl_FragColor = vec4(result, 1.0);
}
`;
