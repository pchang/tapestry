// One primary method (design system spec 4.3): a method looks the same on its card and in the panel the card opens.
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
