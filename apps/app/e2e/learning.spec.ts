import { expect, test, type Page } from '@playwright/test';

// J10, Learning from variants (domain spec section 10; platform spec 3.3, Learning from variants): Kai dismisses the
// suggestion about Dev's variant, held by one by design, and makes the monitors' Re-query variant the role's default.
// Noor reads the impact, where nobody's access changes, approves it and applies it.
test.setTimeout(240_000);

async function actAs(page: Page, person: string) {
  await page.getByRole('button', { name: /^Profile/ }).click();
  await page.getByRole('option', { name: new RegExp(`^${person}`) }).click();
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: new RegExp(person.split(' ')[0]) })).toBeVisible({ timeout: 30_000 });
}

test('an Access Steward accepts a common variant as a new default, and applying it changes nobody’s access', async ({ page }) => {
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 400)));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: 'Your work' })).toBeVisible({ timeout: 30_000 });
  await actAs(page, 'Kai Nakamura');
  const main = page.getByRole('main');
  const panel = page.locator('.app-object-panel');

  // Two suggestions wait on Kai's Home.
  await expect(main.getByText('Suggestions to review').first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/learning-1-home.png' });

  // Dev's variant is held by one by design: Kai dismisses it, with why.
  const heldByOne = main.locator('.pf-v6-c-card').filter({ hasText: 'Held by one: Drug Safety Physician who does not unblind' });
  await expect(heldByOne).toBeVisible({ timeout: 30_000 });
  await heldByOne.locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 } });
  await panel.getByRole('button', { name: 'Dismiss', exact: true }).first().click();
  const dismiss = page.getByRole('dialog', { name: /^Dismiss/ });
  await dismiss.getByRole('textbox', { name: 'Why' }).fill('By design: one physician per study unblinds');
  await dismiss.getByRole('button', { name: 'Dismiss' }).last().click();
  await expect(dismiss).toBeHidden({ timeout: 30_000 });
  await expect(panel.getByText('Status: dismissed').first()).toBeVisible({ timeout: 30_000 });

  // Three of the four monitors hold Re-query: Kai makes it the default.
  await panel.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(panel).toBeHidden({ timeout: 30_000 });
  const common = main.locator('.pf-v6-c-card').filter({ hasText: 'Common: Clinical Research Associate who also runs Re-query' });
  await expect(common).toBeVisible({ timeout: 30_000 });
  await common.locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 } });
  await expect(panel.getByText('people holding the variant').first()).toBeVisible({ timeout: 30_000 });
  await panel.getByRole('button', { name: 'Make it the default', exact: true }).first().click();
  const accept = page.getByRole('dialog', { name: /^Make it the default/ });
  await accept.getByRole('textbox', { name: 'Why' }).fill('Monitors reopen answers to their own queries');
  await expect(accept.getByText('accepted').first()).toBeVisible({ timeout: 30_000 });
  await accept.getByRole('button', { name: 'Make it the default' }).last().click();
  await expect(accept).toBeHidden({ timeout: 30_000 });
  await expect(panel.getByText('Status: accepted').first()).toBeVisible({ timeout: 30_000 });

  // Roles are the Structure Steward's: Noor reads the impact, where nobody's access changes, and approves it.
  await actAs(page, 'Noor Rahman');
  await main.getByText(/^Make "Clinical Research Associate who also runs Re-query" the defaults/).first().click();
  await panel.getByRole('button', { name: 'Approve' }).first().click();
  const approve = page.getByRole('dialog', { name: /^Approve/ });
  await expect(approve.getByRole('heading', { name: 'Impact' })).toBeVisible({ timeout: 30_000 });
  await expect(approve.getByText(/its defaults become the permissions of Clinical Research Associate who also runs Re-query\. Nobody's access changes\./)).toBeVisible();
  await expect(approve.getByText('Clinical Research Associate who also runs Re-query merges into Clinical Research Associate')).toBeVisible();
  await expect(approve.getByText('Holding-6 (Priya Natarajan): now holds Clinical Research Associate without Re-query, with the same permissions')).toBeVisible();
  await expect(approve.getByText(/LS&H life sciences roles 0\.2\.0 → 0\.3\.0/)).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/learning-2-impact.png' });
  await approve.getByRole('button', { name: 'Approve' }).last().click();
  await expect(approve).toBeHidden({ timeout: 30_000 });

  await panel.getByRole('button', { name: 'Apply' }).first().click();
  const apply = page.getByRole('dialog', { name: /^Apply/ });
  await expect(apply.getByText('Clinical Research Associate who also runs Re-query merges into Clinical Research Associate')).toBeVisible({ timeout: 30_000 });
  await apply.getByRole('button', { name: 'Apply' }).last().click();
  await expect(apply).toBeHidden({ timeout: 60_000 });
  await expect(panel.getByText('Status: applied').first()).toBeVisible({ timeout: 30_000 });

  // The monitors hold the role itself now; Priya keeps exactly what she had, as the variant that undoes the change.
  await actAs(page, 'Lucía Gómez');
  await expect(page.getByRole('button', { name: 'Profile: Lucía Gómez, Clinical Research Associate' })).toBeVisible({ timeout: 30_000 });
  await actAs(page, 'Priya Natarajan');
  await expect(page.getByRole('button', { name: 'Profile: Priya Natarajan, Clinical Research Associate without Re-query' })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/learning-3-priya.png' });
});
