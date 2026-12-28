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
