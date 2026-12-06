import { test, expect } from '@playwright/test';

type Campaign = { score: number; objectives: { objective: { id: string }; done: boolean }[] };
const done = (c: Campaign, id: string) => c.objectives.find((o) => o.objective.id === id)?.done;

test('the find-life campaign tracks visits, surveys and landings', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.getByTestId('seed-input').fill('campaign-seed');
  await page.getByRole('button', { name: /32³/ }).click();
  await page.getByTestId('create-universe').click();
  await expect(page.getByTestId('inspector')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId('mission-pill')).toContainText('First light');
  await expect(page.getByTestId('mission-score')).toHaveText('0 pts');

  await page.evaluate(() => (window as unknown as { genesis: { seek(t: number): void } }).genesis.seek(13.8e9 * 365.25 * 86400));
  await expect(page.getByTestId('time-readout')).toContainText('13.80 Gyr', { timeout: 30_000 });
  const id = await page.evaluate(() => {
    const w = window as unknown as { genesisRenderer: { galaxyList: { id: string; stellarMass: number }[] } };
    return [...w.genesisRenderer.galaxyList].sort((a, b) => b.stellarMass - a.stellarMass)[0].id;
  });
  await page.evaluate((gid) => (window as unknown as { genesis: { inspectGalaxy(id: string): void } }).genesis.inspectGalaxy(gid), id);
  await expect(page.getByTestId('star-list')).toBeVisible({ timeout: 30_000 });

  // Visit systems and inspect every planet until we have landed somewhere.
  const visits = page.getByTestId('star-list').getByRole('button', { name: 'Visit' });
  let landed = false;
  for (let s = 0; s < 6 && !landed; s++) {
    await visits.nth(s).click();
    await expect(page.getByTestId('system-panel')).toBeVisible({ timeout: 30_000 });
    if (s === 0) await expect(page.getByTestId('unlock-toast').filter({ hasText: 'First light' })).toBeVisible();
    for (let i = 0; i < 12; i++) {
      const btn = page.getByTestId(`planet-${i}`);
      if (!(await btn.count())) break;
      await btn.click();
    }
    for (let i = 0; i < 12 && !landed; i++) {
      const btn = page.getByTestId(`planet-${i}`);
      if (!(await btn.count())) break;
      await btn.click();
      if (await page.getByTestId('land').count()) {
        await page.getByTestId('land').click();
        landed = true;
      }
    }
    if (!landed) {
      await page.getByTestId('back-to-galaxy').click();
      await expect(page.getByTestId('star-list')).toBeVisible({ timeout: 30_000 });
    }
  }
  expect(landed).toBe(true);
  await expect(page.getByTestId('surface')).toBeVisible();
  await page.waitForFunction(() => {
    const c = (window as unknown as { genesisCampaign: () => Campaign }).genesisCampaign();
    return c.objectives.find((o) => o.objective.id === 'first-landing')?.done;
  }, null, { timeout: 15_000 });

  const c = await page.evaluate(() => (window as unknown as { genesisCampaign: () => Campaign }).genesisCampaign());
  expect(done(c, 'first-star')).toBe(true);
  expect(c.score).toBeGreaterThan(50);
  await expect(page.getByTestId('mission-score')).toHaveText(`${c.score} pts`);

  await page.getByTestId('mission-pill').click();
  await expect(page.getByTestId('mission-log')).toBeVisible();
  await expect(page.getByTestId('objective-first-landing')).toHaveClass(/done/);
  await page.screenshot({ path: 'test-results/11-mission-log.png' });
  await page.getByTestId('tab-theories').click();
  await expect(page.getByTestId('theories')).toContainText('The habitable zone');
  await page.getByTestId('mission-close').click();
  await expect(page.getByTestId('mission-log')).toBeHidden();

  // Settings: graphics presets persist and rebuild the surface scene.
  await page.getByTestId('settings-open').click();
  await expect(page.getByTestId('settings')).toBeVisible();
  await page.getByTestId('graphics-low').click();
  await expect(page.getByTestId('graphics-low')).toHaveClass(/active/);
  await page.getByTestId('settings-tab-audio').click();
  await page.screenshot({ path: 'test-results/12-settings.png' });
  await page.getByTestId('settings-close').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('project-genesis-settings-v1') ?? '{}').graphics)).toBe('low');
  await page.waitForFunction(() => (window as unknown as { genesisSurface?: { profile: { shadowMap: number } } }).genesisSurface?.profile.shadowMap === 0, null, { timeout: 30_000 });
});
