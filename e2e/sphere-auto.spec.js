import { expect, test } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { generateSphereMaze } from '../src/maze/sphere-generator.js';
import { createPlayState } from '../src/play/session.js';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

async function openGlobe(page) {
  await page.goto('/');
  await page.getByRole('radio', { name: 'Sphere' }).tap();
  const canvas = page.locator('#sphere-canvas');
  await expect(canvas).toHaveAttribute('data-sphere-ready', 'true');
  const { x, y, width, height } = await canvas.boundingBox();
  const session = await page.context().newCDPSession(page);
  const touch = (type, ...points) => session.send('Input.dispatchTouchEvent', {
    type, touchPoints: points.map(([x, y], id) => ({ x, y, id })),
  });
  const tip = () => canvas.evaluate(el => [+el.dataset.tipX, +el.dataset.tipY]);
  return { canvas, touch, tip, cx: x + width / 2, cy: y + height / 2, width, height };
}

async function openReproduction(page) {
  const globe = await openGlobe(page);
  const { cx, cy, width, height } = globe;
  // Easy seed 2 takes three moves to the upper rim. Scope the fixed seed
  // to one synchronous New maze click and leave the renderer clock alone.
  await page.locator('#play-new').evaluate(button => {
    const now = Date.now;
    const random = Math.random;
    try {
      Date.now = () => 2;
      Math.random = () => 0;
      button.click();
    } finally {
      Date.now = now;
      Math.random = random;
    }
  });
  const maze = generateSphereMaze({ ageRange: '4-5', seed: 2 });
  const { topology } = createPlayState(maze, {}, 0.36);
  const camera = new PerspectiveCamera(42, width / height, 0.1, 20);
  camera.position.set(0, 0.18, 3.1);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const centers = topology.solution.slice(0, 4).map(key => {
    const p = new Vector3().copy(topology.center(key)).project(camera);
    return [cx + p.x * width / 2, cy - p.y * height / 2];
  });
  return { ...globe, centers };
}

test('Raised switches on the same curved board without losing a move or rotating the camera', async ({ page }) => {
  const { canvas, touch, centers, tip, cx, cy } = await openReproduction(page);
  await page.getByRole('radio', { name: 'Curved', exact: true }).tap();
  await touch('touchStart', centers[0]);
  await touch('touchMove', centers[1]);
  await touch('touchEnd');
  await expect(canvas).toHaveAttribute('data-trace-length', '2');
  const initial = await tip();
  await touch('touchStart', [cx + 65, cy + 50]);
  await touch('touchMove', [cx + 96, cy + 50]);
  await touch('touchEnd');
  await expect.poll(tip).not.toEqual(initial);
  const rotated = await tip();
  const raised = page.getByRole('checkbox', { name: 'Raised walls' });
  await expect(raised).toBeChecked();
  for (const value of [false, true]) {
    await raised.tap();
    await expect(canvas).toHaveAttribute('data-raised', String(value));
    await page.evaluate(() => new Promise(requestAnimationFrame));
    expect(await tip()).toEqual(rotated);
    await expect(canvas).toHaveAttribute('data-trace-length', '2');
  }
  await page.getByRole('radio', { name: 'Classic' }).tap();
  await expect(page.locator('.sphere-bearing')).toHaveCount(0);
});

test('a bearing appears as the finish goes around the back, then clears on return', async ({ page }) => {
  const { touch, cx, cy } = await openReproduction(page);
  const marker = page.locator('.sphere-bearing');
  await expect(marker).toHaveAttribute('data-target', 'finish');
  await expect(marker).toBeHidden();
  await touch('touchStart', [cx + 120, cy - 40]);
  await touch('touchMove', [cx - 120, cy - 40]);
  await touch('touchEnd');
  await expect(marker).toBeVisible();
  await touch('touchStart', [cx - 120, cy - 40]);
  await touch('touchMove', [cx + 120, cy - 40]);
  await touch('touchEnd');
  await expect(marker).toBeHidden();
  await page.getByRole('checkbox', { name: 'Expedition' }).tap();
  await expect(marker).toHaveAttribute('data-target', 'beacon');
});

test('Auto stays put during rim jitter, follows on lift, then spins with the finger', async ({ page }) => {
  const { canvas, touch, tip, cx, cy, width, centers } = await openReproduction(page);
  await touch('touchStart', centers[0]);
  for (const point of centers.slice(1)) await touch('touchMove', point);
  await expect(canvas).toHaveAttribute('data-trace-length', '4');
  const reached = await tip();
  for (let i = 0; i < 48; i++) await touch('touchMove', [cx + (i % 2 ? 1 : -1), cy - width * 0.423]);
  await expect(canvas).toHaveAttribute('data-trace-length', '4');
  expect(await tip()).toEqual(reached);
  await touch('touchEnd');
  await expect.poll(async () => Math.abs((await tip())[1] - cy)).toBeLessThan(1);
  await touch('touchStart', [cx - 80, cy + 55]);
  await touch('touchMove', [cx - 54, cy + 55]);
  await touch('touchEnd');
  await expect.poll(async () => (await tip())[0] - cx).toBeCloseTo(26, 0);
  await expect(canvas).toHaveAttribute('data-trace-length', '4');
});

test('a pinch starting on the tip zooms without starting or resuming a stroke', async ({ page }) => {
  const { canvas, touch, tip, cx, cy } = await openGlobe(page);
  const start = await tip();
  await touch('touchStart', start);
  await touch('touchStart', start, [cx, cy - 20]);
  await touch('touchMove', start, [cx, cy - 70]);
  await touch('touchEnd', start);
  await touch('touchMove', [cx + 45, cy]);
  await touch('touchEnd');
  await expect.poll(async () => (await tip())[1]).toBeGreaterThan(start[1] + 10);
  expect((await tip())[0]).toBeCloseTo(cx, 0);
  await expect(canvas).toHaveAttribute('data-trace-length', '0');
});

test('Auto accepts a deliberate backtrack and keeps the canvas fixed when a hint appears', async ({ page }) => {
  const { canvas, touch, centers } = await openReproduction(page);
  const before = await canvas.boundingBox();
  for (const [i, expected] of [[0, 1], [1, 2], [0, 1]]) {
    await touch('touchStart', centers[i]);
    await touch('touchEnd');
    await expect(canvas).toHaveAttribute('data-trace-length', String(expected));
  }
  await page.getByRole('button', { name: 'Hint' }).tap();
  expect((await canvas.boundingBox()).y).toBeCloseTo(before.y, 1);
});

test('a hint that wraps around the globe stays inside the visible rim', async ({ page }) => {
  const { canvas, touch, centers } = await openReproduction(page);
  await page.locator('input[name="sphere-wall"][value="curved"]').tap();
  await page.locator('#sphere-mode-toggle').tap(); // Draw keeps the original view on lift.
  await touch('touchStart', centers[0]);
  for (const point of centers.slice(1)) await touch('touchMove', point);
  await touch('touchEnd');
  await expect(canvas).toHaveAttribute('data-trace-length', '4');

  // Showing Hint centers the camera. Compare the WebGL frames with
  // the hint on and then off, so only the dashes change.
  const { changed, outside } = await canvas.evaluate(async el => {
    const { width, height } = el;
    const ctx = new OffscreenCanvas(width, height).getContext('2d');
    const toggleHint = async () => {
      document.querySelector('#play-hint').click();
      await new Promise(requestAnimationFrame);
      ctx.drawImage(el, 0, 0);
      return ctx.getImageData(0, 0, width, height).data;
    };
    const a = await toggleHint();
    const b = await toggleHint();
    const focal = Math.min(width, height) / (2 * Math.tan(21 * Math.PI / 180));
    const radius = focal / Math.sqrt(3.1 ** 2 + 0.18 ** 2 - 1);
    let changed = 0;
    let outside = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (Math.abs(a[i] - b[i]) < 20) continue;
      const x = (i / 4) % width + 0.5 - width / 2;
      const y = Math.floor(i / 4 / width) + 0.5 - height / 2;
      changed++;
      if (Math.hypot(x, y) > radius + 1) outside++;
    }
    return { changed, outside };
  });
  expect(changed).toBeGreaterThan(100);
  expect(outside).toBe(0);
});
