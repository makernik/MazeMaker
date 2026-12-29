import { test, expect } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { PDFDocument } from 'pdf-lib';
import { readFile } from 'node:fs/promises';
import { generateSphereMaze } from '../src/maze/sphere-generator.js';
import { createSphereCamera } from '../src/play/sphere-camera.js';
import { createPlayState } from '../src/play/session.js';

test('the first beacon survives a wall change and resets on Start over', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto('/?debug=1');
  await page.getByRole('radio', { name: 'Sphere' }).click();
  const canvas = page.locator('#sphere-canvas');
  await expect(canvas).toHaveAttribute('data-sphere-ready', 'true');
  await page.getByRole('checkbox', { name: 'Expedition' }).check();
  await expect(page.locator('#beacon-count')).toHaveText('0/3 beacons');
  const seed = Number(await page.locator('#debug-seed').textContent());
  const maze = generateSphereMaze({ seed, ageRange: '4-5', expedition: true });
  const { topology } = createPlayState(maze, {}, 0.36);
  const { x, y, width, height } = await canvas.boundingBox();
  const aspect = width / height;
  const fov = 360 / Math.PI * Math.atan(Math.tan(21 * Math.PI / 180) / Math.min(1, aspect));
  const camera = new PerspectiveCamera(fov, aspect, 0.1, 20);
  const view = createSphereCamera(camera, () => {});
  const beacon = maze.expedition.beacons[0];
  view.reset(new Vector3().copy(topology.center(topology.start)).add(topology.center(beacon)).setLength(3.1));
  const first = topology.solution.indexOf(beacon);
  expect(first).toBeGreaterThan(0);
  for (let i = 0; i <= first; i++) {
    // Project the next center from the player's viewpoint after Find me.
    await page.getByRole('button', { name: 'Find me' }).click();
    view.center(topology.center(topology.solution[Math.max(0, i - 1)]));
    const p = new Vector3().copy(topology.center(topology.solution[i])).project(camera);
    await page.mouse.click(x + (1 + p.x) * width / 2, y + (1 - p.y) * height / 2);
    await expect(canvas).toHaveAttribute('data-trace-length', String(i + 1));
  }
  await expect(page.locator('#beacon-count')).toHaveText('1/3 beacons');
  await page.locator('input[name="sphere-wall"][value="curved"]').click();
  await expect(page.locator('#beacon-count')).toHaveText('1/3 beacons');
  await page.getByRole('button', { name: 'Start over' }).click();
  await expect(page.locator('#beacon-count')).toHaveText('0/3 beacons');
  await expect(page.locator('#map-coverage')).toHaveText('0% mapped');
  await page.locator('#sphere-expedition').uncheck();
  await expect(page.locator('#expedition-progress')).toBeHidden();
  expect(errors).toEqual([]);
});

test('phone can print a six-style Letter pack from Bridges', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('radio', { name: 'Bridges' }).click();
  await page.getByRole('button', { name: 'Print' }).click();
  await page.locator('#mix-styles').check();
  await page.locator('#quantity').press('ArrowRight');
  const download = page.waitForEvent('download');
  await page.locator('#generate-btn').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('mazes-mix-4-5-6pk.pdf');
  const pdf = await PDFDocument.load(await readFile(await file.path()));
  expect(pdf.getPageCount()).toBe(6);
  expect(pdf.getPages().every(p => p.getWidth() === 612 && p.getHeight() === 792)).toBe(true);
});
