import { test, expect } from '@playwright/test';

const URL = '/?video=test.mp4';

// Collect console errors and page errors for every test.
let errors;
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

async function openApp(page, url = URL) {
  await page.goto(url);
  await page.getByRole('button', { name: 'Got it' }).click();
  // Wait for real frames from the test video.
  await page.waitForFunction(() => {
    const v = document.getElementById('video');
    return v.videoWidth > 0 && v.currentTime > 0;
  });
}

test('first visit shows the 3-step help one time', async ({ page }) => {
  await page.goto(URL);
  const help = page.locator('#help');
  await expect(help).toBeVisible();
  await expect(help.locator('li')).toHaveText([
    'Point at your car',
    'Tap the car',
    'Pick a color',
  ]);
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(help).toBeHidden();
  await page.reload();
  await expect(help).toBeHidden();
});

test('live mode: banner, video plays, livery and decals are locked', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('#banner')).toHaveText('Live: color and rims only');
  await expect(page.locator('.tab[data-mode="live"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#message')).toBeHidden();

  for (const name of ['livery', 'decals']) {
    const tool = page.locator(`.tool[data-tool="${name}"]`);
    await expect(tool).toHaveClass(/locked/);
    await tool.click();
    await expect(page.locator('#message')).toHaveText('Take a photo to use this');
    await expect(tool).not.toHaveClass(/active/);
  }
  for (const name of ['color', 'rims']) {
    await expect(page.locator(`.tool[data-tool="${name}"]`)).not.toHaveClass(/locked/);
  }
});

test('photo mode: banner, frozen frame, all tools open', async ({ page }) => {
  await openApp(page);
  await page.locator('.tab[data-mode="photo"]').click();
  await expect(page.locator('#banner')).toHaveText('Photo: all tools');
  await expect(page.locator('#view')).toBeVisible();
  await expect(page.locator('#video')).toBeHidden();
  await expect(page.locator('.tool.locked')).toHaveCount(0);

  // The frozen frame has real pixels, not a blank canvas.
  const lit = await page.evaluate(() => {
    const c = document.getElementById('photo');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 30) n++;
    return n / (d.length / 4);
  });
  expect(lit).toBeGreaterThan(0.5);

  const decals = page.locator('.tool[data-tool="decals"]');
  await decals.click();
  await expect(decals).toHaveClass(/active/);

  // Back to Live locks them again.
  await page.locator('.tab[data-mode="live"]').click();
  await expect(page.locator('#banner')).toHaveText('Live: color and rims only');
  await expect(decals).toHaveClass(/locked/);
  await expect(decals).not.toHaveClass(/active/);
});

// Opens a tool and checks its panel: visible, scrolls sideways, one pick at a time.
async function checkPanel(page, toolName, minOptions) {
  const tool = page.locator(`.tool[data-tool="${toolName}"]`);
  const panel = page.locator('#panel');
  await tool.click();
  await expect(tool).toHaveClass(/active/);
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute('data-tool', toolName);

  const options = panel.locator('.option');
  expect(await options.count()).toBeGreaterThanOrEqual(minOptions);

  // More options than fit on screen, and the row scrolls with a finger.
  const sizes = await panel.evaluate((p) => [p.scrollWidth, p.clientWidth]);
  expect(sizes[0]).toBeGreaterThan(sizes[1]);
  await panel.evaluate((p) => p.scrollTo({ left: 200, behavior: 'instant' }));
  expect(await panel.evaluate((p) => p.scrollLeft)).toBeGreaterThan(0);
  await panel.evaluate((p) => p.scrollTo({ left: 0, behavior: 'instant' }));

  // Pick one, then another. Only the last pick stays on.
  await options.nth(0).click();
  await expect(options.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await options.nth(1).click();
  await expect(options.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(options.nth(0)).toHaveAttribute('aria-pressed', 'false');
  return { tool, panel, options };
}

test('live: color and rims open a scrolling panel', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('#panel')).toBeHidden();

  const color = await checkPanel(page, 'color', 10);
  await checkPanel(page, 'rims', 6);

  // The color pick is still there when the panel opens again.
  await color.tool.click();
  await expect(color.options.nth(1)).toHaveAttribute('aria-pressed', 'true');

  // Tap the open tool again to close its panel.
  await color.tool.click();
  await expect(color.panel).toBeHidden();
  await expect(color.tool).not.toHaveClass(/active/);
});

test('live: locked tools do not open a panel', async ({ page }) => {
  await openApp(page);
  await page.locator('.tool[data-tool="livery"]').click();
  await expect(page.locator('#panel')).toBeHidden();
});

test('photo: all four tools open a scrolling panel', async ({ page }) => {
  await openApp(page);
  await page.locator('.tab[data-mode="photo"]').click();
  await checkPanel(page, 'color', 10);
  await checkPanel(page, 'rims', 6);
  await checkPanel(page, 'livery', 6);
  await checkPanel(page, 'decals', 6);

  // Back to Live closes the decals panel, because decals lock again.
  await page.locator('.tab[data-mode="live"]').click();
  await expect(page.locator('#panel')).toBeHidden();
});

// Reads one pixel of the picture on screen. x and y are 0 to 1.
function viewPixel(page, x, y) {
  return page.evaluate(
    ([px, py]) => {
      const view = document.getElementById('view');
      const copy = document.createElement('canvas');
      copy.width = view.width;
      copy.height = view.height;
      const ctx = copy.getContext('2d');
      ctx.drawImage(view, 0, 0);
      const d = ctx.getImageData(Math.floor(px * view.width), Math.floor(py * view.height), 1, 1).data;
      return { r: d[0], g: d[1], b: d[2] };
    },
    [x, y],
  );
}

// The test video is a red box (the "car") on a gray wall.
test('tap the car, pick a color: the car changes, the wall does not', async ({ page }) => {
  test.setTimeout(90000);
  await openApp(page);

  const before = await viewPixel(page, 0.5, 0.5);
  expect(before.r).toBeGreaterThan(before.b + 60);

  // The status line at the top says what to do, once loading is over.
  const status = page.locator('#status');
  await expect(status).toHaveText('Tap the car', { timeout: 60000 });

  // Tap the car. A mask must exist, and the status line says so.
  await page.locator('#view').click();
  await expect(page.locator('.ripple')).toHaveCount(1);
  await page.waitForFunction(() => window.wrapcam.stats.maskArea > 0.05, null, { timeout: 60000 });
  await expect(status).toHaveText('Car found');
  await expect(status).toHaveAttribute('data-state', 'ok');
  expect(await page.evaluate(() => window.wrapcam.stats.maskArea)).toBeLessThan(0.6);

  // The color panel opens by itself after the tap.
  const panel = page.locator('#panel');
  await expect(panel).toHaveAttribute('data-tool', 'color');
  await panel.locator('.option[data-id="blue"]').click();

  await expect
    .poll(async () => {
      const p = await viewPixel(page, 0.5, 0.5);
      return p.b - p.r;
    })
    .toBeGreaterThan(40);

  // The gray wall keeps its color.
  const wall = await viewPixel(page, 0.5, 0.05);
  expect(Math.abs(wall.r - wall.b)).toBeLessThan(30);

  // Photo keeps the new color on the frozen frame.
  await page.locator('.tab[data-mode="photo"]').click();
  await expect
    .poll(async () => {
      const p = await viewPixel(page, 0.5, 0.5);
      return p.b - p.r;
    })
    .toBeGreaterThan(40);
});

test('photo: the picture sits between the top lines and the buttons, never under them', async ({ page }) => {
  await openApp(page);
  await page.locator('.tab[data-mode="photo"]').click();
  // Open a panel: the worst case, the buttons are at their tallest.
  await page.locator('.tool[data-tool="color"]').click();
  await expect(page.locator('#panel')).toBeVisible();

  await expect
    .poll(() =>
      page.evaluate(() => {
        const rect = (id) => document.getElementById(id).getBoundingClientRect();
        const view = rect('view');
        return {
          underButtons: view.bottom > rect('controls').top + 1,
          underStatus: view.top < rect('status').bottom - 1,
          tall: view.height > 150,
        };
      }),
    )
    .toEqual({ underButtons: false, underStatus: false, tall: true });
});

// Opens Photo and puts the star sticker on the picture.
async function addStar(page) {
  await openApp(page);
  await page.locator('.tab[data-mode="photo"]').click();
  await page.locator('.tool[data-tool="decals"]').click();
  await page.locator('#panel .option[data-id="star"]').click();
  await expect(page.locator('#decal-box')).toBeVisible();
}

function firstDecal(page) {
  return page.evaluate(() => {
    const d = window.wrapdecals.list[0];
    return d ? { x: d.x, y: d.y, size: d.size, angle: d.angle } : null;
  });
}

async function centerOf(locator) {
  const box = await locator.boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('decals: stickers are pictures, not emojis, and one lands on the photo', async ({ page }) => {
  await openApp(page);
  await page.locator('.tab[data-mode="photo"]').click();
  const before = await viewPixel(page, 0.5, 0.5);
  expect(before.g).toBeLessThan(90);

  await page.locator('.tool[data-tool="decals"]').click();
  expect(await page.locator('#panel .option img').count()).toBeGreaterThanOrEqual(8);
  await page.locator('#panel .option[data-id="star"]').click();

  // The yellow star is drawn in the middle of the picture.
  await expect.poll(async () => (await viewPixel(page, 0.5, 0.5)).g).toBeGreaterThan(150);
  await expect(page.locator('#decal-box')).toBeVisible();
  await expect(page.locator('#message')).not.toHaveText('Coming soon');
});

test('decals: drag moves, the corner turns and sizes, the cross removes', async ({ page }) => {
  await addStar(page);
  const start = await firstDecal(page);

  // Drag the sticker.
  const mid = await centerOf(page.locator('#decal-box'));
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.down();
  await page.mouse.move(mid.x + 50, mid.y + 30, { steps: 5 });
  await page.mouse.up();
  const moved = await firstDecal(page);
  expect(moved.x).toBeGreaterThan(start.x + 0.05);
  expect(moved.y).toBeGreaterThan(start.y + 0.02);

  // Drag the corner: farther from the middle and around it.
  const mid2 = await centerOf(page.locator('#decal-box'));
  const corner = await centerOf(page.locator('#decal-handle'));
  await page.mouse.move(corner.x, corner.y);
  await page.mouse.down();
  await page.mouse.move(mid2.x + 110, mid2.y, { steps: 6 });
  await page.mouse.up();
  const turned = await firstDecal(page);
  expect(turned.size).toBeGreaterThan(moved.size * 1.2);
  expect(Math.abs(turned.angle)).toBeGreaterThan(0.3);

  // Remove it.
  await page.locator('#decal-delete').click();
  expect(await firstDecal(page)).toBeNull();
  await expect(page.locator('#decal-box')).toBeHidden();
});

test('decals: gone from the screen in Live', async ({ page }) => {
  await addStar(page);
  await page.locator('.tab[data-mode="live"]').click();
  await expect(page.locator('#decal-box')).toBeHidden();
  await expect.poll(async () => (await viewPixel(page, 0.5, 0.5)).g).toBeLessThan(90);
});

test('save: Photo has a Save button that gives a real picture file', async ({ page }) => {
  await openApp(page);
  // Live has no Save button.
  await expect(page.locator('#save-btn')).toBeHidden();

  await page.locator('.tab[data-mode="photo"]').click();
  const save = page.locator('#save-btn');
  await expect(save).toBeVisible();
  await expect(save).toHaveText('Save');

  const [download] = await Promise.all([page.waitForEvent('download'), save.click()]);
  expect(download.suggestedFilename()).toMatch(/^wrap-cam-\d+\.jpg$/);

  // The file is a JPEG picture with real content.
  const { readFile } = await import('node:fs/promises');
  const bytes = await readFile(await download.path());
  expect(bytes.length).toBeGreaterThan(1500);
  expect([bytes[0], bytes[1]]).toEqual([0xff, 0xd8]);
  await expect(page.locator('#message')).toHaveText('Saved');
});

test('save: no Save button before there is a photo', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('denied', 'NotAllowedError'));
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.locator('.tab[data-mode="photo"]').click();
  await expect(page.locator('#pick-btn')).toBeVisible();
  await expect(page.locator('#save-btn')).toBeHidden();
});

test('pick a color before tapping the car: short hint', async ({ page }) => {
  await openApp(page);
  await page.locator('.tool[data-tool="color"]').click();
  await page.locator('#panel .option[data-id="blue"]').click();
  await expect(page.locator('#message')).toHaveText('Tap the car first');
});

test('camera blocked: clear error on screen', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('denied', 'NotAllowedError'));
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.locator('#message')).toHaveText('Allow camera to start');
});

// Live: tap the car. Then Photo: open the livery panel.
async function carInPhoto(page) {
  await openApp(page);
  await expect(page.locator('#status')).toHaveText('Tap the car', { timeout: 60000 });
  await page.locator('#view').click();
  await page.waitForFunction(() => window.wrapcam.stats.maskArea > 0.05, null, { timeout: 60000 });
  await page.locator('.tab[data-mode="photo"]').click();
  await page.waitForFunction(() => window.wrapcam.stats.box, null, { timeout: 60000 });
  await page.locator('.tool[data-tool="livery"]').click();
  return page.evaluate(() => window.wrapcam.stats.box);
}

test('livery: two tone darkens the low part of the car only', async ({ page }) => {
  test.setTimeout(120000);
  const box = await carInPhoto(page);
  const x = box.x + box.w / 2;
  const low = box.y + box.h * 0.85;
  const high = box.y + box.h * 0.2;
  const wallY = box.y > 0.2 ? box.y / 2 : (box.y + box.h + 1) / 2;
  expect((await viewPixel(page, x, low)).r).toBeGreaterThan(120);

  await page.locator('#panel .option[data-id="twotone"]').click();
  await expect(page.locator('#message')).not.toHaveText('Coming soon');
  await expect.poll(async () => (await viewPixel(page, x, low)).r).toBeLessThan(70);
  // The top of the car keeps its paint. The wall keeps its gray.
  const top = await viewPixel(page, x, high);
  expect(top.r).toBeGreaterThan(top.b + 60);
  const wall = await viewPixel(page, x, wallY);
  expect(Math.abs(wall.r - wall.b)).toBeLessThan(30);
  expect(wall.r).toBeGreaterThan(70);

  // "None" takes the livery off.
  await page.locator('#panel .option[data-id="none"]').click();
  await expect.poll(async () => (await viewPixel(page, x, low)).r).toBeGreaterThan(120);

  // Live shows no livery.
  await page.locator('#panel .option[data-id="twotone"]').click();
  await expect.poll(async () => (await viewPixel(page, x, low)).r).toBeLessThan(70);
  await page.locator('.tab[data-mode="live"]').click();
  await page.evaluate(() => document.getElementById('video').pause());
  await expect
    .poll(async () => {
      const b = await page.evaluate(() => window.wrapcam.stats.box);
      return (await viewPixel(page, b.x + b.w / 2, b.y + b.h * 0.85)).r;
    })
    .toBeGreaterThan(120);
});

test('livery before tapping the car: short hint', async ({ page }) => {
  await openApp(page);
  await page.locator('.tab[data-mode="photo"]').click();
  await page.locator('.tool[data-tool="livery"]').click();
  await page.locator('#panel .option[data-id="twotone"]').click();
  await expect(page.locator('#message')).toHaveText('Tap the car first');
  expect(await firstDecal(page)).toBeNull();
});

test('livery: a stripe is placed like a sticker, and None removes it', async ({ page }) => {
  test.setTimeout(120000);
  const box = await carInPhoto(page);
  // The panel shows drawings of the pieces.
  expect(await page.locator('#panel .option img').count()).toBeGreaterThanOrEqual(6);
  await page.locator('#panel .option[data-id="stripe"]').click();
  await expect(page.locator('#decal-box')).toBeVisible();
  expect(await page.evaluate(() => window.wrapdecals.list[0].paint)).toBe(true);

  // The white stripe is painted on the middle of the car.
  const x = box.x + box.w / 2;
  const y = box.y + box.h / 2;
  await expect.poll(async () => (await viewPixel(page, x, y)).b).toBeGreaterThan(120);

  // Drag it. The paint moves with it.
  const start = await firstDecal(page);
  const mid = await centerOf(page.locator('#decal-box'));
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.down();
  await page.mouse.move(mid.x, mid.y + 25, { steps: 5 });
  await page.mouse.up();
  expect((await firstDecal(page)).y).toBeGreaterThan(start.y + 0.02);
  await expect.poll(async () => (await viewPixel(page, x, y)).b).toBeLessThan(90);

  // Two pieces at once, then None removes all.
  await page.locator('#panel .option[data-id="slashes"]').click();
  expect(await page.evaluate(() => window.wrapdecals.list.length)).toBe(2);
  await page.locator('#panel .option[data-id="none"]').click();
  expect(await firstDecal(page)).toBeNull();
  await expect(page.locator('#decal-box')).toBeHidden();
});

// The study is slow, so test mode only runs it when the link asks for it.
test('study: the photo is studied, then paint and stripes use the result', async ({ page }) => {
  test.setTimeout(420000);
  await openApp(page, URL + '&study=1');
  const status = page.locator('#status');
  await expect(status).toHaveText('Tap the car', { timeout: 60000 });
  await page.locator('#view').click();
  await page.waitForFunction(() => window.wrapcam.stats.maskArea > 0.05, null, { timeout: 60000 });

  // Photo: the study starts by itself and reports how far it is.
  await page.locator('.tab[data-mode="photo"]').click();
  await expect(status).toHaveText(/Studying the car \d+%/, { timeout: 60000 });
  await expect(status).toHaveText('Car ready', { timeout: 300000 });
  await expect(status).toHaveAttribute('data-state', 'ok');
  const study = await page.evaluate(() => window.wrapcam.stats.study);
  expect(study.pctPaint).toBeGreaterThan(50);
  expect(study.seconds.total).toBeGreaterThan(0);

  // The car takes the new color. The wall does not.
  const box = await page.evaluate(() => window.wrapcam.stats.box);
  const x = box.x + box.w / 2;
  const y = box.y + box.h / 2;
  // The color panel is open since the tap.
  await expect(page.locator('#panel')).toHaveAttribute('data-tool', 'color');
  await page.locator('#panel .option[data-id="blue"]').click();
  await expect
    .poll(async () => {
      const p = await viewPixel(page, x, y);
      return p.b - p.r;
    })
    .toBeGreaterThan(40);
  const wall = await viewPixel(page, x, box.y > 0.2 ? box.y / 2 : (box.y + box.h + 1) / 2);
  expect(Math.abs(wall.r - wall.b)).toBeLessThan(30);

  // The red box has no hood and no doors: the app says so instead of drawing a wrong stripe.
  await page.locator('.tool[data-tool="livery"]').click();
  await page.locator('#panel .option[data-id="top"]').click();
  await expect(page.locator('#message')).toHaveText('Top stripes need a photo that shows the hood');
  await page.locator('#panel .option[data-id="side"]').click();
  await expect(page.locator('#message')).toHaveText('Side stripe needs a photo that shows the doors');
});

test('livery: the stripes the app lays by itself wait for a studied car', async ({ page }) => {
  await openApp(page);
  await page.locator('.tab[data-mode="photo"]').click();
  await page.locator('.tool[data-tool="livery"]').click();
  await expect(page.locator('#panel .option[data-id="top"] .option-name')).toHaveText('Top stripes');
  await expect(page.locator('#panel .option[data-id="side"] .option-name')).toHaveText('Side stripe');
  await page.locator('#panel .option[data-id="top"]').click();
  await expect(page.locator('#message')).toHaveText('Tap the car first');
});

test('photo: a stray tap keeps the car, the row shows what is on it, Start over clears it', async ({ page }) => {
  await carInPhoto(page);
  const chips = page.locator('#layers .chip');
  // The first tap gave the car a color.
  await expect(chips).toHaveText(['Red×']);
  await page.locator('#panel .option[data-id="stripe"]').click();
  await page.locator('#panel .option[data-id="stripe"]').click();
  await expect(chips).toHaveText(['Red×', 'Stripe×', 'Stripe×']);

  // Taps on the picture: the first lets the piece go, the next ones do nothing.
  const point = await page.evaluate(() => window.wrapcam.carPoint());
  const view = await page.locator('#view').boundingBox();
  for (let i = 0; i < 3; i++) await page.mouse.click(view.x + 12, view.y + view.height / 2);
  expect(await page.evaluate(() => window.wrapcam.carPoint())).toEqual(point);
  await expect(chips).toHaveCount(3);

  // The cross on a chip takes that piece off.
  await chips.nth(2).locator('.chip-remove').click();
  await expect(chips).toHaveText(['Red×', 'Stripe×']);

  // Start over: all off, the car stays picked.
  await page.locator('#reset-btn').click();
  await expect(page.locator('#layers')).toBeHidden();
  expect(await page.evaluate(() => window.wrapdecals.list.length)).toBe(0);
  expect(await page.evaluate(() => window.wrapcam.hasCar())).toBe(true);

  // Change car: the next tap picks again.
  await page.locator('#recar-btn').click();
  await expect(page.locator('#message')).toHaveText('Tap the car');
  await page.mouse.click(view.x + view.width / 2, view.y + view.height / 2);
  await expect(page.locator('.ripple')).toHaveCount(1);
});
