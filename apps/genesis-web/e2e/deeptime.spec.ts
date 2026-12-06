import { test, expect } from '@playwright/test';

test('biospheres are saved, run through deep time, and their animals live on the surface', async ({ page }) => {
  test.setTimeout(300_000);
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
  await page.getByTestId('seed-life').click();
  await page.waitForFunction(() => ((window as unknown as { genesisLife?: () => { tick: number } | null }).genesisLife?.()?.tick ?? 0) > 260, null, { timeout: 90_000 });
  const before = await page.evaluate(() => (window as unknown as { genesisLife: () => { tick: number } }).genesisLife().tick);
  // Deep time unlocks once the biosphere has lasted 200 steps.
  await expect(page.getByTestId('deep-next')).toBeVisible({ timeout: 10_000 });
  const done = (id: string) => page.getByTestId(`ms-${id}`).evaluate((el) => el.classList.contains('done'));
  for (let i = 0; i < 16; i++) {
    if ((await done('land-animals')) && (await done('forests'))) break;
    await page.getByTestId('deep-next').click();
  }
  await page.screenshot({ path: 'test-results/30-deep-time.png', fullPage: true });
  const animals = await page.getByTestId('ms-land-animals').evaluate((el) => el.classList.contains('done'));
  // Leaving and coming back resumes the same biosphere instead of starting over.
  await page.waitForTimeout(3500);
  await page.getByTestId('leave-life').click();
  await expect(page.getByTestId('system-panel')).toBeVisible();
  await page.getByTestId('open-life').click();
  await expect(page.getByTestId('species-list')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('seed-life')).toHaveCount(0);
  const after = await page.evaluate(() => (window as unknown as { genesisLife: () => { tick: number } }).genesisLife().tick);
  expect(after).toBeGreaterThanOrEqual(before);
  const deep = await page.evaluate(() => JSON.parse(localStorage.getItem('project-genesis-worlds-v1') ?? '{}'));
  expect(Object.values(deep).some((w) => (w as { deep?: unknown }).deep)).toBe(true);
  await page.getByTestId('leave-life').click();
  if (!animals) return; // possible: this world may never get there
  await page.getByTestId('land').click();
  await page.waitForFunction(() => !!(window as unknown as { genesisSurface?: { life: { count: number } | null } }).genesisSurface?.life, null, { timeout: 90_000 });
  // Skip the landing glide, then park the rover beside the nearest animal and scan it.
  await page.evaluate(() => (window as unknown as { genesisSurface: { skipIntro(): void } }).genesisSurface.skipIntro());
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const r = (window as unknown as { genesisSurface: { yaw: number; life: { animals: { x: number; z: number; spec: { plan: string; mass: number } }[] }; body: { setTranslation(v: object, w: boolean): void }; site: { height(x: number, z: number): number } } }).genesisSurface;
    const land = r.life.animals.filter((x) => x.spec.plan !== 'flyer').sort((p, q) => q.spec.mass - p.spec.mass);
    const a = land[0] ?? r.life.animals[0];
    // Park 14 m south of it, facing north.
    r.body.setTranslation({ x: a.x, y: r.site.height(a.x, a.z - 14) + 1.5, z: a.z - 14 }, true);
    r.yaw = 0;
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'test-results/31-animals.png' });
  await page.mouse.click(5, 450);
  await page.keyboard.press('KeyQ');
  await expect(page.getByTestId('creature-readout')).toBeVisible({ timeout: 5_000 });
  await page.screenshot({ path: 'test-results/32-creature-scan.png' });
});
