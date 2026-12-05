import { expect, test } from '@playwright/test';

test('create a seeded universe, run it, inspect it, save it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.goto('/');
  await expect(page.getByText('PROJECT GENESIS')).toBeVisible();
  await page.getByTestId('seed-input').fill('e2e-seed');
  await page.getByRole('button', { name: /32³/ }).click();
  await expect(page.getByText('Age at a = 1')).toBeVisible();
  await page.screenshot({ path: 'test-results/01-create.png' });
  await page.getByTestId('create-universe').click();

  await expect(page.getByTestId('viewport')).toBeVisible();
  await expect(page.getByTestId('inspector')).toContainText('Scale factor a');
  const t0 = await page.getByTestId('time-readout').innerText();

  await page.getByTestId('play-toggle').click();
  await expect.poll(async () => page.getByTestId('time-readout').innerText(), { timeout: 20_000 }).not.toBe(t0);
  await page.getByRole('button', { name: 'Journal' }).click();
  await expect(page.getByTestId('journal')).toContainText('Matter–radiation equality', { timeout: 30_000 });
  await page.waitForTimeout(4000);
  await page.getByTestId('play-toggle').click();
  await page.screenshot({ path: 'test-results/02-cosmic.png' });

  await page.getByRole('button', { name: 'Saves' }).click();
  await page.getByTestId('save-button').click();
  await expect(page.getByTestId('save-list').locator('li')).toHaveCount(1);

  await page.getByRole('button', { name: 'Diagnostics' }).click();
  await expect(page.getByText('Renderer')).toBeVisible();
  await page.screenshot({ path: 'test-results/03-diagnostics.png' });
  expect(errors.filter((e) => !/WebGPU|GPU stall|ReadPixels/i.test(e))).toEqual([]);
});

test('cosmic web forms by the present epoch and scrubbing back un-forms it', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('seed-input').fill('web-seed');
  await page.getByRole('button', { name: /64³/ }).click();
  await page.getByTestId('create-universe').click();
  await expect(page.getByTestId('inspector')).toBeVisible({ timeout: 90_000 });
  // Jump to 13.8 Gyr through the same API the timeline uses.
  await page.evaluate(() => (window as unknown as { genesis: { seek(t: number): void } }).genesis.seek(13.8e9 * 365.25 * 86400));
  await expect(page.getByTestId('time-readout')).toContainText('13.80 Gyr', { timeout: 30_000 });
  await expect(page.locator('.web-legend')).not.toContainText('filaments 0%');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/04-present.png' });
  await page.getByRole('button', { name: 'Journal' }).click();
  await expect(page.getByTestId('journal')).toContainText('Cosmic web emerges');
  await page.evaluate(() => (window as unknown as { genesis: { seek(t: number): void } }).genesis.seek(0.1e9 * 365.25 * 86400));
  await expect(page.getByTestId('time-readout')).toContainText('100 Myr', { timeout: 30_000 });
  await expect(page.getByTestId('journal')).not.toContainText('Cosmic web emerges');
});

test('galaxies form; clicking one shows its stellar population', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('seed-input').fill('galaxy-seed');
  await page.getByRole('button', { name: /64³/ }).click();
  await page.getByTestId('create-universe').click();
  await expect(page.getByTestId('inspector')).toBeVisible({ timeout: 90_000 });
  await page.evaluate(() => (window as unknown as { genesis: { seek(t: number): void } }).genesis.seek(13.8e9 * 365.25 * 86400));
  await expect(page.getByTestId('time-readout')).toContainText('13.80 Gyr', { timeout: 30_000 });
  await expect(page.getByTestId('inspector')).toContainText('Galaxies (resolved halos)');
  await page.waitForTimeout(1000);
  // Find the on-screen position of the most massive galaxy and click it like a user would.
  const pos = await page.evaluate(() => {
    const w = window as unknown as { genesisRenderer: { galaxyScreenPosition(id: string): [number, number] | null; galaxyList: { id: string; stellarMass: number }[] } };
    const list = [...w.genesisRenderer.galaxyList].sort((a, b) => b.stellarMass - a.stellarMass);
    for (const g of list) {
      const p = w.genesisRenderer.galaxyScreenPosition(g.id);
      if (p) return p;
    }
    return null;
  });
  expect(pos).not.toBeNull();
  const box = (await page.locator('canvas').first().boundingBox())!;
  await page.mouse.click(box.x + pos![0], box.y + pos![1]);
  await expect(page.getByTestId('galaxy-panel')).toBeVisible();
  await expect(page.getByTestId('hr-diagram')).toBeVisible();
  await expect(page.getByTestId('galaxy-panel')).toContainText('Main sequence');
  await page.screenshot({ path: 'test-results/05-galaxy.png' });
});

test('visit a star system and inspect a planet', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('seed-input').fill('planet-seed');
  await page.getByRole('button', { name: /32³/ }).click();
  await page.getByTestId('create-universe').click();
  await expect(page.getByTestId('inspector')).toBeVisible({ timeout: 90_000 });
  await page.evaluate(() => (window as unknown as { genesis: { seek(t: number): void } }).genesis.seek(13.8e9 * 365.25 * 86400));
  await expect(page.getByTestId('time-readout')).toContainText('13.80 Gyr', { timeout: 30_000 });
  const id = await page.evaluate(() => {
    const w = window as unknown as { genesisRenderer: { galaxyList: { id: string; stellarMass: number }[] } };
    return [...w.genesisRenderer.galaxyList].sort((a, b) => b.stellarMass - a.stellarMass)[0].id;
  });
  await page.evaluate((gid) => (window as unknown as { genesis: { inspectGalaxy(id: string): void } }).genesis.inspectGalaxy(gid), id);
  await expect(page.getByTestId('star-list')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('star-list').getByRole('button', { name: 'Visit' }).first().click();
  await expect(page.getByTestId('system-panel')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('planet-0').click();
  await expect(page.getByTestId('planet-detail')).toContainText('Surface gravity');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/06-system.png' });
  await page.getByTestId('back-to-galaxy').click();
  await expect(page.getByTestId('inspector').or(page.getByTestId('galaxy-panel'))).toBeVisible();
});
