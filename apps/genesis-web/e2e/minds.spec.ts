import { test, expect } from '@playwright/test';

test('the lineage codex shows the human family with cited sources', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('codex-open').click();
  await expect(page.getByTestId('lineage-humans')).toBeVisible();
  await expect(page.getByTestId('species-card')).toContainText('Homo sapiens');
  await expect(page.getByTestId('lineage-calendar')).toContainText('December 31');
  await page.getByTestId('lb-au-afarensis').click();
  await expect(page.getByTestId('species-card')).toContainText('Lucy');
  await expect(page.getByTestId('species-card').getByRole('link').first()).toHaveAttribute('href', /^https:/);
  await page.screenshot({ path: 'test-results/40-codex-humans.png' });
  await page.getByTestId('codex-tab-whales').click();
  await expect(page.getByTestId('lineage-whales')).toBeVisible();
  await page.screenshot({ path: 'test-results/41-codex-whales.png' });
  await page.getByTestId('codex-tab-long-line').click();
  await expect(page.getByTestId('species-card')).toBeVisible();
  await page.getByTestId('codex-close').click();
  await expect(page.getByTestId('codex')).toHaveCount(0);
});

test('a living world can run on toward minds, or says what stops it', async ({ page }) => {
  test.setTimeout(400_000);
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
  await expect(page.getByTestId('deep-next')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('minds')).toBeVisible();
  for (let i = 0; i < 60; i++) {
    if (await page.getByTestId('mind-symbols').evaluate((el) => el.classList.contains('done'))) break;
    const next = page.getByTestId('minds-next');
    if (!(await next.count())) break;
    await next.click();
  }
  await page.getByTestId('minds').scrollIntoViewIfNeeded();
  await page.getByTestId('minds').screenshot({ path: 'test-results/42-minds.png' });
  const human = await page.getByTestId('mind-symbols').evaluate((el) => el.classList.contains('done'));
  const blocked = await page.getByTestId('minds-blocked').count();
  expect(human || blocked > 0 || (await page.getByTestId('minds-next').count()) > 0).toBe(true);
  if (human) await expect(page.getByTestId('minds-status')).toContainText('Thinking beings arose');
  await page.getByTestId('open-codex').click();
  await expect(page.getByTestId('codex')).toBeVisible();
});
