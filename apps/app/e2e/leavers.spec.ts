import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

// J13, A CRO's data manager leaves (domain spec section 10; platform spec 3.3, Who left): Kai imports Meridian's December
// export. Lena is unchanged; Rafael is missing, so the import proposes ending the holding that came from Meridian, and
// Kai ends it at once.
test.setTimeout(240_000);

const DECEMBER = fileURLToPath(new URL('../../../templates/life-sciences/data/exports/meridian-edc-export-2026-12.csv', import.meta.url));

async function actAs(page: Page, person: string) {
  await page.getByRole('button', { name: /^Profile/ }).click();
  await page.getByRole('option', { name: new RegExp(`^${person}`) }).click();
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: new RegExp(person.split(' ')[0]) })).toBeVisible({ timeout: 30_000 });
}

test('an Access Steward ends the holding of a person a later export no longer lists', async ({ page }) => {
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 400)));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: 'Your work' })).toBeVisible({ timeout: 30_000 });
  await actAs(page, 'Kai Nakamura');
  const panel = page.locator('.app-object-panel');

  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: /^Outside Systems/ }).click();
  const card = page.getByRole('main').locator('.pf-v6-c-card').filter({ hasText: 'Meridian EDC' });
  await card.locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 } });
  await expect(panel.getByRole('heading', { level: 2, name: 'Meridian EDC' })).toBeVisible({ timeout: 30_000 });

  // The import: going ahead only if few are missing is chosen already; one of two is not more than half.
  await panel.getByRole('button', { name: 'Import an export', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: /^Import an export/ });
  await dialog.locator('input[type="file"]').setInputFiles(DECEMBER);
  await dialog.getByRole('textbox', { name: 'Why' }).fill('Meridian’s December export');
  await expect(dialog.getByRole('radio', { name: 'only if few people are missing' })).toBeChecked();
  await expect(dialog.getByText(/people no longer listed: 1, endings proposed: 1/)).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/leavers-1-import.png' });
  await dialog.getByRole('button', { name: 'Import an export' }).last().click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  // The new import names Rafael and proposes ending his holding.
  await panel.getByRole('tab', { name: /^Grants Imports 2/ }).click();
  await panel.getByRole('tabpanel').getByText(/meridian-edc-export-2026-12\.csv/).first().click();
  await panel.getByRole('tab', { name: /^Proposed Endings 1/ }).click();
  await panel.getByRole('tabpanel').getByText("Rafael Costa's holding").first().click();
  await expect(panel.getByText('Status: proposed').first()).toBeVisible({ timeout: 30_000 });

  // Kai ends it: at once, with no second approval.
  await panel.getByRole('button', { name: 'End holding', exact: true }).first().click();
  const end = page.getByRole('dialog', { name: /^End holding/ });
  await end.getByRole('textbox', { name: 'Last day' }).fill('2026-12-13');
  await end.getByRole('textbox', { name: 'Why' }).fill('Left Meridian, no longer in its export');
  await expect(end.getByText(/proposed → ended/)).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/leavers-2-end.png' });
  await end.getByRole('button', { name: 'End holding' }).last().click();
  await expect(end).toBeHidden({ timeout: 30_000 });
  await expect(panel.getByText('Status: ended').first()).toBeVisible({ timeout: 30_000 });
});
