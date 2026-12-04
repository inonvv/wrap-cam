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

async function openApp(page) {
  await page.goto(URL);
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
