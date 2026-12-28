/**
 * Sphere play mode: select Sphere, hide Print/PDF, render WebGL, draw a trace.
 */

import { test, expect } from '@playwright/test';

test.describe('Sphere play mode', () => {
  test('selecting Sphere hides Print and shows Jagged/Curved wall style', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Print' })).toBeVisible();

    await page.getByRole('radio', { name: 'Sphere' }).click();

    await expect(page.getByRole('radio', { name: 'Sphere' })).toBeChecked();
    await expect(page.getByRole('button', { name: 'Print' })).toBeHidden();
    await expect(page.locator('#sphere-wall-fieldset')).toBeVisible();
    await expect(page.locator('input[name="sphere-wall"][value="jagged"]')).toBeVisible();
    await expect(page.locator('input[name="sphere-wall"][value="curved"]')).toBeVisible();
    await expect(page.getByText('Draw the path')).toBeVisible();
  });

  test('renders a WebGL sphere canvas without console or WebGL errors', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/');
    await page.getByRole('radio', { name: 'Sphere' }).click();

    const canvas = page.locator('#sphere-canvas');
    await expect(canvas).toBeVisible({ timeout: 15000 });
    await expect(canvas).toHaveAttribute('data-sphere-ready', 'true', { timeout: 15000 });

    const webgl = await canvas.evaluate((el) => {
      const gl = el.getContext('webgl2') || el.getContext('webgl');
      return Boolean(gl);
    });
    expect(webgl).toBe(true);
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('draws the trace from Start in Draw mode', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('radio', { name: 'Sphere' }).click();

    const canvas = page.locator('#sphere-canvas');
    await expect(canvas).toHaveAttribute('data-sphere-ready', 'true', { timeout: 15000 });

    const toggle = page.locator('#sphere-mode-toggle');
    await toggle.click();
    await expect(toggle).toHaveText('Draw');

    const start = await canvas.evaluate((el) => ({
      x: Number(el.dataset.startX),
      y: Number(el.dataset.startY),
    }));
    expect(start.x).toBeGreaterThan(0);
    expect(start.y).toBeGreaterThan(0);

    const directions = [
      [90, 0], [-90, 0], [0, 90], [0, -90],
      [80, 80], [-80, 80], [80, -80], [-80, -80],
    ];
    let length = 1;
    for (const [dx, dy] of directions) {
      await page.getByRole('button', { name: 'Start over' }).click();
      const tip = await canvas.evaluate((el) => ({
        x: Number(el.dataset.startX),
        y: Number(el.dataset.startY),
      }));
      await page.mouse.move(tip.x, tip.y);
      await page.mouse.down();
      await page.mouse.move(tip.x + dx, tip.y + dy, { steps: 14 });
      await page.mouse.up();
      length = Number(await canvas.getAttribute('data-trace-length'));
      if (length >= 2) break;
    }

    expect(length).toBeGreaterThanOrEqual(2);
  });

  test('returning to Classic restores Print', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('radio', { name: 'Sphere' }).click();
    await expect(page.getByRole('button', { name: 'Print' })).toBeHidden();

    await page.getByRole('radio', { name: 'Classic' }).click();
    await expect(page.getByRole('button', { name: 'Print' })).toBeVisible();
    await expect(page.locator('#sample-preview-canvas')).toBeVisible();
    await expect(page.locator('#sphere-canvas')).toHaveCount(0);
  });
});

test('wall appearance keeps a trace and a smaller board clears it atomically', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto('/');
  await page.locator('input[name="age-range"][value="6-8"]').click();
  await page.getByRole('radio', { name: 'Sphere' }).click();
  const canvas = page.locator('#sphere-canvas');
  await expect(canvas).toHaveAttribute('data-sphere-ready','true');
  const [x,y] = await canvas.evaluate(el => [+el.dataset.startX, +el.dataset.startY]);
  await page.mouse.click(x,y);
  await expect(canvas).toHaveAttribute('data-trace-length','1');
  await page.locator('input[name="sphere-wall"][value="curved"]').click();
  await expect(canvas).toHaveAttribute('data-trace-length','1');
  await page.locator('input[name="age-range"][value="4-5"]').click();
  await expect(canvas).toHaveAttribute('data-trace-length','0');
  await expect(page.locator('#play-status')).not.toContainText('failed');
  expect(errors).toEqual([]);
});
