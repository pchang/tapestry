import { expect, test, type Page } from '@playwright/test';

// J11, From permissions to roles (domain spec section 10; platform spec 3.3, Both directions): Kai makes a role match for
// Hana, who joins from a CRO, and enters what she could do there. The match proposes the monitors' Re-query variant; Kai
// grants it, and since it reaches patient data, Amara approves it.
test.setTimeout(240_000);

async function actAs(page: Page, person: string) {
  await page.getByRole('button', { name: /^Profile/ }).click();
  await page.getByRole('option', { name: new RegExp(`^${person}`) }).click();
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: new RegExp(person.split(' ')[0]) })).toBeVisible({ timeout: 30_000 });
}

test('an Access Steward matches a newcomer’s permissions to the closest role and grants it', async ({ page }) => {
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 400)));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: 'Your work' })).toBeVisible({ timeout: 30_000 });
  await actAs(page, 'Kai Nakamura');
  const panel = page.locator('.app-object-panel');

  // A match for Hana, with why.
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: /^Role Matches/ }).click();
  await page.getByRole('main').getByRole('button', { name: 'New Role Match' }).click();
  const create = page.getByRole('dialog', { name: 'New Role Match' });
  await create.getByRole('combobox', { name: 'Person' }).selectOption({ label: 'Hana Ito' });
  await create.getByRole('textbox', { name: 'Why' }).fill('Joins as a monitor from the CRO');
  await expect(create.getByRole('button', { name: 'Create' })).toBeEnabled({ timeout: 15_000 });
  await create.getByRole('button', { name: 'Create' }).click();
  await expect(create).toBeHidden({ timeout: 30_000 });
  const card = page.getByRole('main').locator('.pf-v6-c-card').filter({ hasText: 'Hana Ito' });
  await expect(card).toBeVisible({ timeout: 30_000 });
  await card.locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 } });
  await expect(panel.getByText('Status: waiting for permissions').first()).toBeVisible({ timeout: 30_000 });

  // The form already reaches every type that holds no personal data; Kai adds what the CRO's list says.
  await panel.getByRole('button', { name: 'Enter permissions', exact: true }).first().click();
  const enter = page.getByRole('dialog', { name: /^Enter permissions/ });
  await enter.getByRole('button', { name: /^Show \d+ types it does not reach$/ }).click();
  const group = (name: string) => enter.getByRole('group', { name, exact: true });
  for (const [type, label] of [['Patient', 'Reach patient'], ['Visit', 'Reach visit'], ['Data Record', 'Reach data record'], ['Data Query', 'Reach data query'], ['Adverse Event', 'Reach adverse event']]) {
    await group(type).getByRole('checkbox', { name: label, exact: true }).check();
  }
  for (const [type, label] of [['Data Record', 'Verify data record'], ['Data Record', 'Raise query'], ['Adverse Event', 'Verify adverse event'], ['Data Query', 'Re-query']]) {
    await group(type).getByRole('checkbox', { name: label, exact: true }).check();
  }
  await expect(enter.getByText('waiting for permissions → matched')).toBeVisible({ timeout: 30_000 });
  await enter.getByRole('heading', { name: /^Enter permissions/ }).scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/matching-1-enter.png' });
  await enter.getByRole('button', { name: 'Enter permissions' }).last().click();
  await expect(enter).toBeHidden({ timeout: 30_000 });
  await expect(panel.getByText('Status: matched').first()).toBeVisible({ timeout: 30_000 });

  // One proposal: the monitors' existing variant, granted from today.
  await panel.getByRole('tab', { name: /^Proposed Holdings 1/ }).click();
  const proposal = panel.getByRole('tabpanel').getByText('Clinical Research Associate who also runs Re-query').first();
  await expect(proposal).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/matching-2-match.png' });
  await proposal.click();
  await expect(panel.getByRole('heading', { level: 2, name: 'Clinical Research Associate who also runs Re-query' })).toBeVisible({ timeout: 30_000 });
  await panel.getByRole('button', { name: 'Grant', exact: true }).first().click();
  const grant = page.getByRole('dialog', { name: /^Grant/ });
  await grant.getByRole('textbox', { name: 'From' }).fill('2026-12-13');
  await grant.getByRole('textbox', { name: 'Why' }).fill('Monitors VELOCITY-3 sites for the CRO');
  await expect(grant.getByText('granted').first()).toBeVisible({ timeout: 30_000 });
  await grant.getByRole('button', { name: 'Grant' }).last().click();
  await expect(grant).toBeHidden({ timeout: 30_000 });
  await expect(panel.getByText('Status: granted').first()).toBeVisible({ timeout: 30_000 });

  // It reaches patient data, so Amara approves it; then Hana holds the variant.
  await actAs(page, 'Amara Osei');
  const waiting = page.getByRole('main').locator('.pf-v6-c-card').filter({ hasText: 'Hana Ito' });
  await expect(waiting).toBeVisible({ timeout: 30_000 });
  await waiting.locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 } });
  await panel.getByRole('button', { name: 'Approve', exact: true }).first().click();
  const approve = page.getByRole('dialog', { name: /^Approve/ });
  await approve.getByRole('button', { name: 'Approve' }).last().click();
  await expect(approve).toBeHidden({ timeout: 30_000 });
  await actAs(page, 'Hana Ito');
  await expect(page.getByRole('button', { name: 'Profile: Hana Ito, Clinical Research Associate who also runs Re-query' })).toBeVisible({ timeout: 30_000 });
});
