import { test, expect } from '@playwright/test';

type Surface = { telemetry(): { x: number; y: number; z: number; grounded: boolean; maxJumpHeight: number }; press(code: string, down: boolean): void };

test('land, drive the rover to a sample, collect it and hop', async ({ page }) => {
  test.setTimeout(180_000);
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
  const visits = page.getByTestId('star-list').getByRole('button', { name: 'Visit' });
  // Find a system with a planet we can land on.
  let landed = false;
  for (let s = 0; s < 5 && !landed; s++) {
    await visits.nth(s).click();
    await expect(page.getByTestId('system-panel')).toBeVisible({ timeout: 30_000 });
    const count = await page.locator('[data-testid^="planet-"]').filter({ hasNot: page.getByTestId('planet-detail') }).count();
    for (let i = 0; i < count; i++) {
      const btn = page.getByTestId(`planet-${i}`);
      if (!(await btn.count())) break;
      await btn.click();
      if (await page.getByTestId('land').count()) {
        await page.getByTestId('land').click();
        landed = true;
        break;
      }
    }
    if (!landed) {
      await page.getByTestId('back-to-galaxy').click();
      await expect(page.getByTestId('star-list')).toBeVisible({ timeout: 30_000 });
    }
  }
  expect(landed).toBe(true);
  await expect(page.getByTestId('surface')).toBeVisible();
  await page.waitForFunction(() => !!(window as unknown as { genesisSurface?: unknown }).genesisSurface, null, { timeout: 30_000 });
  // The cinematic landing plays first; check it, then skip it.
  await expect(page.getByTestId('landing-card')).toBeVisible();
  await page.screenshot({ path: 'test-results/06-landing.png' });
  await page.evaluate(() => (window as unknown as { genesisSurface: { skipIntro(): void } }).genesisSurface.skipIntro());
  await expect(page.getByTestId('status-hud')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/07-surface.png' });

  // Drive forward to the first sample, 7 m ahead.
  await page.keyboard.down('KeyW');
  await expect(page.getByTestId('sample-prompt')).toBeVisible({ timeout: 15_000 });
  await page.keyboard.up('KeyW');
  await page.screenshot({ path: 'test-results/07b-rover.png' });
  await page.keyboard.press('KeyQ');
  await expect(page.getByTestId('sample-readout')).toBeVisible();
  await page.keyboard.press('KeyE');
  await page.getByTestId('notebook-tab').click();
  await expect(page.getByTestId('notebook')).toContainText('sample');
  await page.screenshot({ path: 'test-results/08-notebook.png' });

  // Jump: the peak height must match v²/2g from the planet's gravity (scanner value).
  await page.getByRole('button', { name: 'Scanner' }).click();
  const expected = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.qrow')].find((r) => r.textContent?.includes('How high the rover can hop'));
    return Number(rows?.querySelector('.qvalue')?.textContent?.replace(/[^0-9.eE+-]/g, ''));
  });
  await page.waitForFunction(() => (window as unknown as { genesisSurface: Surface }).genesisSurface.telemetry().grounded, null, { timeout: 10_000 });
  await page.evaluate(() => (window as unknown as { genesisSurface: Surface }).genesisSurface.press('Space', true));
  await page.waitForTimeout(150);
  await page.evaluate(() => (window as unknown as { genesisSurface: Surface }).genesisSurface.press('Space', false));
  await page.waitForFunction(() => (window as unknown as { genesisSurface: Surface }).genesisSurface.telemetry().grounded, null, { timeout: 60_000 });
  const peak = await page.evaluate(() => (window as unknown as { genesisSurface: Surface }).genesisSurface.telemetry().maxJumpHeight);
  expect(peak).toBeGreaterThan(expected * 0.8);
  expect(peak).toBeLessThan(expected * 1.2);
  // Third-person chase camera by default; V switches to the mast camera and back.
  expect(await page.evaluate(() => (window as unknown as { genesisSurface: { telemetry(): { mode: string } } }).genesisSurface.telemetry().mode)).toBe('chase');
  await page.keyboard.press('KeyV');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/07c-mast-camera.png' });
  expect(await page.evaluate(() => (window as unknown as { genesisSurface: { telemetry(): { mode: string } } }).genesisSurface.telemetry().mode)).toBe('mast');
  await page.keyboard.press('KeyV');
  // Step out and walk on foot, then climb back in.
  type Tele = { telemetry(): { explorer: string; foot: { x: number; z: number; grounded: boolean } } };
  await page.waitForTimeout(500);
  await page.keyboard.press('KeyF');
  await expect(page.getByTestId('visor')).toBeVisible();
  await expect(page.getByTestId('foot-hint')).toBeVisible();
  const start = await page.evaluate(() => (window as unknown as { genesisSurface: Tele }).genesisSurface.telemetry().foot);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1200);
  await page.keyboard.up('KeyW');
  const end = await page.evaluate(() => (window as unknown as { genesisSurface: Tele }).genesisSurface.telemetry().foot);
  expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeGreaterThan(0.3);
  await page.screenshot({ path: 'test-results/07d-on-foot.png' });
  await page.keyboard.press('KeyF');
  await expect(page.getByTestId('visor')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { genesisSurface: Tele }).genesisSurface.telemetry().explorer)).toBe('rover');
  await page.getByTestId('leave-surface').click();
  await expect(page.getByTestId('system-panel')).toBeVisible();
});
