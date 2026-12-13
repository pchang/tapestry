import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

// J12, Importing a CRO's people (domain spec section 10; platform spec 3.3, Both directions): Kai imports Northbridge's
// export. Two new people get role matches; Hana holds a grant nobody has mapped, so the import names it. Kai maps it with
// a change set, Amara approves and applies it, and Kai imports the same export again: only Hana gets a new match.
test.setTimeout(300_000);

const EXPORT = fileURLToPath(new URL('../../../templates/life-sciences/data/exports/northbridge-edc-export.csv', import.meta.url));

async function actAs(page: Page, person: string) {
  await page.getByRole('button', { name: /^Profile/ }).click();
  await page.getByRole('option', { name: new RegExp(`^${person}`) }).click();
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: new RegExp(person.split(' ')[0]) })).toBeVisible({ timeout: 30_000 });
}

async function openNorthbridge(page: Page) {
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: /^Outside Systems/ }).click();
  const card = page.getByRole('main').locator('.pf-v6-c-card').filter({ hasText: 'Northbridge EDC' });
  await expect(card).toBeVisible({ timeout: 30_000 });
  await card.locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 } });
  await expect(page.locator('.app-object-panel').getByRole('heading', { level: 2, name: 'Northbridge EDC' })).toBeVisible({ timeout: 30_000 });
}

async function importExport(page: Page, why: string, shot?: string) {
  const panel = page.locator('.app-object-panel');
  await panel.getByRole('button', { name: 'Import an export', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: /^Import an export/ });
  await dialog.locator('input[type="file"]').setInputFiles(EXPORT);
  await expect(dialog.getByText(/^northbridge-edc-export\.csv, \d+ bytes$/)).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole('textbox', { name: 'Why' }).fill(why);
  await expect(dialog.getByText(/^GrantsImport-\d+, imports from: OutsideSystem-1/)).toBeVisible({ timeout: 30_000 });
  if (shot) {
    await page.waitForTimeout(500);
    await page.screenshot({ path: shot });
  }
  await dialog.getByRole('button', { name: 'Import an export' }).last().click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
}

test('an Access Steward imports a CRO’s people, maps the grant that stopped one, and imports again', async ({ page }) => {
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 400)));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: 'Your work' })).toBeVisible({ timeout: 30_000 });
  await actAs(page, 'Kai Nakamura');
  const panel = page.locator('.app-object-panel');

  // The import: two matches made, Hana stopped by EDC Site Admin.
  await openNorthbridge(page);
  await importExport(page, 'Northbridge monitors join the Phase II study', 'test-results/imports-1-import.png');
  await panel.getByRole('tab', { name: /^Grants Imports 1/ }).click();
  await panel.getByRole('tabpanel').getByText(/northbridge-edc-export\.csv/).first().click();
  await expect(panel.getByRole('heading', { level: 2, name: /northbridge-edc-export\.csv/ })).toBeVisible({ timeout: 30_000 });
  await panel.getByRole('tab', { name: /^Imported People 3/ }).click();
  const people = panel.getByRole('tabpanel');
  await expect(people.getByText('Hana Ito').first()).toBeVisible({ timeout: 30_000 });
  await expect(people.getByText(/grant not mapped/).first()).toBeVisible();
  await expect(people.getByText(/role match made/)).toHaveCount(2);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/imports-2-people.png' });

  // Kai maps EDC Site Admin to editing sites; the mapping starts from nothing.
  await openNorthbridge(page);
  await panel.getByRole('button', { name: 'Map a grant', exact: true }).first().click();
  const map = page.getByRole('dialog', { name: /^Map a grant/ });
  await map.getByRole('textbox', { name: 'Grant, as the outside system names it' }).fill('EDC Site Admin');
  await map.getByRole('button', { name: /^Show \d+ types it does not reach$/ }).click();
  const site = map.getByRole('group', { name: 'Site', exact: true });
  await site.getByRole('checkbox', { name: 'Reach site', exact: true }).check();
  await site.getByRole('checkbox', { name: 'Edit site', exact: true }).check();
  await map.getByRole('textbox', { name: 'Why' }).fill('Site admins keep site details current');
  await expect(map.getByText(/Map "EDC Site Admin" of Northbridge EDC to 2 permissions/).first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/imports-3-map.png' });
  await map.getByRole('button', { name: 'Map a grant' }).last().click();
  await expect(map).toBeHidden({ timeout: 30_000 });

  // Amara approves and applies it; its impact names Hana.
  await actAs(page, 'Amara Osei');
  const proposed = page.getByRole('main').locator('.pf-v6-c-card').filter({ hasText: 'EDC Site Admin' });
  await expect(proposed).toBeVisible({ timeout: 30_000 });
  await proposed.locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 } });
  await panel.getByRole('button', { name: 'Approve', exact: true }).first().click();
  const approve = page.getByRole('dialog', { name: /^Approve/ });
  await approve.getByRole('button', { name: 'Approve' }).last().click();
  await expect(approve).toBeHidden({ timeout: 30_000 });
  await panel.getByRole('button', { name: 'Apply', exact: true }).first().click();
  const apply = page.getByRole('dialog', { name: /^Apply/ });
  await expect(apply.getByText(/Hana Ito, imported in GrantsImport-1: holds EDC Site Admin/)).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/imports-4-apply.png' });
  await apply.getByRole('button', { name: 'Apply' }).last().click();
  await expect(apply).toBeHidden({ timeout: 30_000 });

  // Kai imports the same export again: Sofia and Tomás are skipped, Hana gets her match.
  await actAs(page, 'Kai Nakamura');
  await openNorthbridge(page);
  await importExport(page, 'EDC Site Admin is mapped now');
  await panel.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(panel).toBeHidden({ timeout: 15_000 });
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: /^Role Matches/ }).click();
  const hana = page.getByRole('main').locator('.pf-v6-c-card').filter({ hasText: 'Hana Ito' });
  await expect(hana).toBeVisible({ timeout: 30_000 });
  await hana.locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 } });
  await expect(panel.getByText('Status: matched').first()).toBeVisible({ timeout: 30_000 });
  await panel.getByRole('tab', { name: /^Proposed Holdings 1/ }).click();
  await expect(panel.getByRole('tabpanel').getByText(/Clinical Research Associate/).first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/imports-5-match.png' });
});
