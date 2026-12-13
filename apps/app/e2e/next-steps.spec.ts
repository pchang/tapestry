import { expect, test, type Page } from '@playwright/test';
import { cardFor } from './cards';

// J14: next steps through a safety case, where the person is (platform spec 5.4 Next steps, design system spec "After every
// commit"). The in-page gateway has no model, so the steps are the methods the change opened, in To do order.
test.setTimeout(60_000);

async function openTodo(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: /Chloé/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('main').getByRole('heading', { level: 2 }).first()).toBeVisible({ timeout: 30_000 });
}

test('J14: triage offers Assess, and Assess offers the expedited report, where the person is', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openTodo(page);

  await cardFor(page, 'SC-004').getByRole('button', { name: 'Triage' }).click();
  let dialog = page.getByRole('dialog', { name: 'Triage SC-004' });
  await dialog.getByRole('radiogroup', { name: 'Seriousness' }).getByLabel('serious', { exact: true }).check();
  await dialog.getByRole('radiogroup', { name: 'Expectedness' }).getByLabel('unexpected').check();
  await dialog.getByRole('button', { name: 'Triage' }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText('Triage done on SC-004')).toBeVisible();
  await expect(page.getByText('Next steps', { exact: true })).toBeVisible();
  const assess = page.getByRole('button', { name: 'Assess SC-004' });
  await expect(assess).toBeVisible();
  await expect(page.getByText('Workflow is now triaged')).toBeVisible();
  // No model chose these, so nothing claims to be suggested by AI.
  await expect(page.getByText('Suggested by AI')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/next-steps-after-triage.png' });

  await assess.click();
  dialog = page.getByRole('dialog', { name: 'Assess SC-004' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('radiogroup', { name: 'Causality' }).getByLabel('probable', { exact: true }).check();
  await dialog.getByRole('button', { name: 'Assess' }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText('Assess done on SC-004')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Prepare expedited report SC-004' })).toBeVisible();
  await page.screenshot({ path: 'test-results/next-steps-after-assess.png' });
});
