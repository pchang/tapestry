import { expect, test, type Page } from '@playwright/test';

// J9, Changing what a holding grants (domain spec section 10; platform spec 3.3, Who changes access): Kai unchecks Lock
// study on Ben's Clinical Data Manager holding. Nothing widens, so it takes effect at once, and Ben moves to a variant
// of the role made by the change.
test.setTimeout(180_000);

async function actAs(page: Page, person: string) {
  await page.getByRole('button', { name: /^Profile/ }).click();
  await page.getByRole('option', { name: new RegExp(`^${person}`) }).click();
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: new RegExp(person.split(' ')[0]) })).toBeVisible({ timeout: 30_000 });
}

test('an Access Steward changes what a holding grants, and its holder moves to a variant', async ({ page }) => {
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 400)));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: 'Your work' })).toBeVisible({ timeout: 30_000 });
  await actAs(page, 'Kai Nakamura');

  // Kai opens Ben's holding from the list of holdings.
  await page.getByRole('navigation').getByRole('link', { name: 'Holdings' }).first().click();
  const card = page.getByRole('main').locator('.pf-v6-c-card').filter({ hasText: 'Holding-2' }).filter({ hasText: 'Ben Okafor' });
  await expect(card).toBeVisible({ timeout: 30_000 });
  await card.locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 } });
  const panel = page.locator('.app-object-panel');
  await expect(panel.getByText('Ben Okafor as Clinical Data Manager').first()).toBeVisible({ timeout: 30_000 });

  // The change: the holding's permissions, checked for what it grants now, grouped by type.
  await panel.getByRole('button', { name: 'Change permissions', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: /^Change permissions/ });
  const study = dialog.getByRole('group', { name: 'Study', exact: true });
  const lock = study.getByRole('checkbox', { name: 'Lock study' });
  await expect(lock).toBeChecked({ timeout: 30_000 });
  // The types it only reads are collapsed; shown, they keep what the holding grants.
  const readsOnly = dialog.getByRole('button', { name: /^Show \d+ types it only reads$/ });
  await expect(readsOnly).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'Batch', exact: true })).toBeHidden();
  await readsOnly.click();
  await expect(dialog.getByRole('group', { name: 'Batch', exact: true }).getByRole('checkbox', { name: 'Reach batch' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Hide the types it only reads' }).click();
  await expect(dialog.getByRole('group', { name: 'Batch', exact: true })).toBeHidden();
  await lock.uncheck();
  await dialog.getByRole('textbox', { name: 'Why' }).fill('One person locks each study');
  await expect(dialog.getByText('Clinical Data Manager without Lock study').first()).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole('heading', { name: /^Change permissions/ }).scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/holding-change-1-dialog.png' });
  await dialog.getByRole('button', { name: 'Change permissions' }).last().click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  // Ben now holds the variant, from today.
  await actAs(page, 'Ben Okafor');
  await expect(page.getByRole('button', { name: 'Profile: Ben Okafor, Clinical Data Manager without Lock study' })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/holding-change-2-ben.png' });
});
