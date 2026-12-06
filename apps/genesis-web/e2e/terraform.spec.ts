import { test, expect } from '@playwright/test';

test('terraform a world that meets at least one life condition', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await page.getByTestId('seed-input').fill('planet-seed');
  await page.getByRole('button', { name: /32³/ }).click();
  await page.getByTestId('create-universe').click();
  await expect(page.getByTestId('inspector')).toBeVisible({ timeout: 90_000 });
  await page.evaluate(() => (window as unknown as { genesis: { seek(t: number): void } }).genesis.seek(13.8e9 * 365.25 * 86400));
  await expect(page.getByTestId('time-readout')).toContainText('13.80 Gyr', { timeout: 30_000 });
  await page.screenshot({ path: 'test-results/20-cosmic-galaxies.png' });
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
    if (s === 0) {
      await page.waitForTimeout(3000);
      await page.screenshot({ path: 'test-results/21-system-sky.png' });
    }
    for (let i = 0; i < 30; i++) {
      const btn = page.getByTestId(`planet-${i}`);
      if (!(await btn.count())) break;
      await btn.click();
      if (await page.getByTestId('open-terraform').count()) {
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
  await page.getByTestId('open-terraform').click();
  await expect(page.getByTestId('terraform')).toBeVisible();
  const before = await page.getByTestId('tf-temp').textContent();
  // Mirrors change the temperature of any world; greenhouse gas needs air to hold it.
  await page.getByTestId('tf-mirror').fill('0.6');
  await page.getByTestId('tf-greenhouse').fill('2');
  await expect(page.getByTestId('tf-temp')).not.toHaveText(before ?? '');
  await page.screenshot({ path: 'test-results/22-terraform.png' });
  await page.getByTestId('tf-apply').click();
  await expect(page.getByTestId('terraform')).toHaveCount(0);
  await expect(page.locator('.tag-tf')).toBeVisible();
  const saved = await page.evaluate(() => localStorage.getItem('project-genesis-worlds-v1') ?? '');
  expect(saved).toContain('"mirror":0.6');
  // Undo: back to natural removes the tag.
  await page.getByTestId('open-terraform').click();
  await page.getByTestId('tf-reset').click();
  await page.getByTestId('tf-apply').click();
  await expect(page.locator('.tag-tf')).toHaveCount(0);
});
