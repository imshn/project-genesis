import { expect, test } from '@playwright/test';

test('the Big Bang plays from the first instant to first light and returns', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByTestId('watch-bigbang').click();
  await expect(page.getByTestId('bigbang-epoch')).toContainText('Planck epoch');
  const scrub = page.getByTestId('bigbang-scrub');
  const go = async (v: number) => {
    await scrub.evaluate((el, x) => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      set.call(el, String(x));
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, v);
  };
  await page.getByTestId('bigbang-play').click(); // pause
  await go(12);
  await expect(page.getByTestId('bigbang-epoch')).toContainText('Inflation');
  await go(19);
  await expect(page.getByTestId('bigbang-epoch')).toContainText('Reheating');
  await go(56);
  await expect(page.getByTestId('bigbang-epoch')).toContainText('The first nuclei');
  await go(76);
  await expect(page.getByTestId('bigbang-epoch')).toContainText('Recombination');
  await go(200);
  await expect(page.getByText('In about 100 million years')).toBeVisible();
  await page.getByTestId('bigbang-leave').click();
  await expect(page.getByTestId('create-universe')).toBeVisible();
  expect(errors).toEqual([]);
});
