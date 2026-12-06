import { test, expect } from '@playwright/test';

test('tutorial hints show once, queue, and can be dismissed', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.getByTestId('seed-input').fill('tips-seed');
  await page.getByRole('button', { name: /32³/ }).click();
  await page.getByTestId('create-universe').click();
  await expect(page.getByTestId('inspector')).toBeVisible({ timeout: 90_000 });
  await page.evaluate(() => (window as unknown as { genesis: { seek(t: number): void } }).genesis.seek(13.8e9 * 365.25 * 86400));
  const tip = page.getByTestId('tip');
  await expect(tip).toContainText('Welcome to Genesis', { timeout: 30_000 });
  await page.getByTestId('tip-dismiss').click();
  await expect(tip).toContainText('galaxies', { timeout: 5_000 });
  await page.getByTestId('tip-dismiss').click();
  await expect(tip).toContainText('saved on this device', { timeout: 5_000 });
  const seen = await page.evaluate(() => JSON.parse(localStorage.getItem('project-genesis-tips-v1') ?? '[]') as string[]);
  expect(seen).toEqual(expect.arrayContaining(['welcome', 'galaxies', 'save']));
  // Seen hints do not come back after a reload.
  await page.reload();
  await page.getByTestId('seed-input').fill('tips-seed');
  await page.getByRole('button', { name: /32³/ }).click();
  await page.getByTestId('create-universe').click();
  await expect(page.getByTestId('inspector')).toBeVisible({ timeout: 90_000 });
  await page.waitForTimeout(3000);
  await expect(tip).toHaveCount(0);
});
