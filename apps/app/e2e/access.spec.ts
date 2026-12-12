import { expect, test, type Page } from '@playwright/test';

// J8, Granting access (domain spec section 10; platform spec 3.3, Who changes access): Kai's grant of the Clinical Data
// Manager role to Marcus reaches patient data, so it waits for the other Access Steward. Amara approves it, and Marcus
// acts with both roles at once.
test.setTimeout(180_000);

async function actAs(page: Page, person: string) {
  await page.getByRole('button', { name: /^Profile/ }).click();
  await page.getByRole('option', { name: new RegExp(`^${person}`) }).click();
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: new RegExp(person.split(' ')[0]) })).toBeVisible({ timeout: 30_000 });
}

test('a second Access Steward approves a grant of personal data, and the person then acts with both roles', async ({ page }) => {
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 400)));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: 'Your work' })).toBeVisible({ timeout: 30_000 });

  // Before: Marcus is the Clinical Operations Lead only.
  await actAs(page, 'Marcus Bell');
  await expect(page.getByRole('button', { name: 'Profile: Marcus Bell, Clinical Operations Lead' })).toBeVisible();

  // Kai made the grant, so it is not his to approve: nothing waits for him.
  await actAs(page, 'Kai Nakamura');
  await expect(page.getByRole('main').locator('.pf-v6-c-card').filter({ hasText: 'Holding-20' })).toHaveCount(0);

  // Amara sees it waiting on her Home, with its reason, and approves it.
  await actAs(page, 'Amara Osei');
  await expect(page.getByRole('main').getByText('Grants awaiting approval').first()).toBeVisible();
  const grant = page.getByRole('main').locator('.pf-v6-c-card').filter({ hasText: 'Holding-20' });
  await expect(grant).toBeVisible({ timeout: 30_000 });
  await grant.locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 } });
  const panel = page.locator('.app-object-panel');
  await expect(panel.getByText('Covers data management for the Phase II study through its lock')).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/access-1-grant.png' });
  await panel.getByRole('button', { name: 'Approve', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: /^Approve/ });
  await expect(dialog.getByText('granted').first()).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole('button', { name: 'Approve' }).last().click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect(panel.getByText('Status: granted').first()).toBeVisible({ timeout: 30_000 });

  // After: Marcus acts as both, with no role to choose.
  await actAs(page, 'Marcus Bell');
  await expect(page.getByRole('button', { name: 'Profile: Marcus Bell, Clinical Data Manager and Clinical Operations Lead' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText(/you as Clinical Data Manager and Clinical Operations Lead/);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/access-2-marcus.png' });
});
