import { test, expect } from '@playwright/test';

test('chemistry lab: periodic table, reactions, kinetics and molecules', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('open-lab-create').click();
  await expect(page.getByTestId('ptable').locator('button')).toHaveCount(118);
  await page.getByTestId('el-Fe').click();
  await expect(page.getByTestId('element-card')).toContainText('Iron');
  await expect(page.getByTestId('element-card')).toContainText('55.84');
  await page.getByTestId('ptable-colour').selectOption('phase');
  await page.screenshot({ path: 'test-results/lab-table.png' });

  await page.getByTestId('lab-tab-reactions').click();
  await page.getByTestId('reaction-input').fill('CH4(g) + O2(g) -> CO2(g) + H2O(l)');
  await expect(page.getByTestId('balanced')).toHaveText('CH4(g) + 2 O2(g) → CO2(g) + 2 H2O(l)');
  await expect(page.locator('.lab')).toContainText('-890');
  await page.screenshot({ path: 'test-results/lab-reactions.png' });

  await page.getByTestId('lab-tab-kinetics').click();
  await expect(page.getByTestId('kinetics-plot').locator('polyline')).toHaveCount(2);

  await page.getByTestId('lab-tab-molecules').click();
  await page.getByTestId('mol-benzene').click();
  await expect(page.locator('.lab')).toContainText('C6H6');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/lab-molecules.png' });
  await page.getByTestId('leave-lab').click();
  await expect(page.getByTestId('lab')).toHaveCount(0);
});
