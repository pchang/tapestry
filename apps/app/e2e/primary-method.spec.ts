// Primary methods (design system spec 4.3): a method looks the same on its card and in the panel the card opens.
import { expect, test } from '@playwright/test';
import { cardFor } from './cards';

test('the main action is filled, and first, on the card and in the panel alike', async ({ page }) => {
  await page.goto('/');
  const card = cardFor(page, 'SC-004');
  await expect(card.getByRole('button', { name: 'Triage', exact: true })).toHaveClass(/pf-m-primary/);
  await card.locator('.pf-v6-c-card__body').first().click({ position: { x: 4, y: 4 } });
  const panel = page.locator('.app-object-panel');
  const triage = panel.getByRole('button', { name: 'Triage', exact: true });
  const flag = panel.getByRole('button', { name: 'Flag duplicate', exact: true });
  await expect(triage).toHaveClass(/pf-m-primary/);
  await expect(flag).toHaveClass(/pf-m-secondary/);
  expect((await triage.boundingBox())!.x).toBeLessThan((await flag.boundingBox())!.x);
});

test('two equal answers to the same work are filled alike, on the card, in the row and in the panel', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  const card = cardFor(page, 'SIG-1');
  await card.getByRole('button', { name: 'Evaluate signal' }).click();
  await page.getByRole('dialog', { name: 'Evaluate signal SIG-1' }).getByRole('button', { name: 'Evaluate signal' }).click();
  for (const name of ['Confirm signal', 'Refute signal']) await expect(card.getByRole('button', { name, exact: true })).toHaveClass(/pf-m-primary/);
  await page.getByRole('main').getByRole('button', { name: 'List', exact: true }).click();
  const row = page.getByRole('main').getByRole('row').filter({ hasText: 'SIG-1' });
  for (const name of ['Confirm signal', 'Refute signal']) await expect(row.getByRole('button', { name, exact: true })).toHaveClass(/pf-m-primary/);
  await page.screenshot({ path: 'test-results/equal-row.png' });
  await page.getByRole('main').getByRole('button', { name: 'Cards', exact: true }).click();
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/equal-card.png' });
  await card.locator('.app-card-open').click();
  for (const name of ['Confirm signal', 'Refute signal']) await expect(page.locator('.app-object-panel').getByRole('button', { name, exact: true })).toHaveClass(/pf-m-primary/);
});
