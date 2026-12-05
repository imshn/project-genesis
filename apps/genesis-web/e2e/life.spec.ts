import { test, expect } from '@playwright/test';

test('check origin-of-life hypotheses and evolve a biosphere', async ({ page }) => {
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
  let found = false;
  for (let s = 0; s < 12 && !found; s++) {
    await visits.nth(s).click();
    await expect(page.getByTestId('system-panel')).toBeVisible({ timeout: 30_000 });
    for (let i = 0; i < 30; i++) {
      const btn = page.getByTestId(`planet-${i}`);
      if (!(await btn.count())) break;
      await btn.click();
      const life = page.getByTestId('open-life');
      if ((await life.count()) && (await life.textContent())?.includes('conditions met')) {
        await page.getByTestId('open-life').click();
        found = true;
        break;
      }
    }
    if (!found) {
      await page.getByTestId('back-to-galaxy').click();
      await expect(page.getByTestId('star-list')).toBeVisible({ timeout: 30_000 });
    }
  }
  expect(found).toBe(true);
  await expect(page.getByTestId('hyp-warm-little-pond')).toBeVisible();
  await page.screenshot({ path: 'test-results/09-hypotheses.png' });
  await page.getByTestId('seed-life').click();
  await page.waitForFunction(() => ((window as unknown as { genesisLife?: () => { tick: number } | null }).genesisLife?.()?.tick ?? 0) > 400, null, { timeout: 90_000 });
  await expect(page.getByTestId('species-list')).toBeVisible();
  await page.screenshot({ path: 'test-results/10-life.png' });
  await page.getByTestId('leave-life').click();
  await expect(page.getByTestId('system-panel')).toBeVisible();
});
