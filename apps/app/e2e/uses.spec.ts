import { expect, test, type Page } from '@playwright/test';
import { cardFor as card } from './cards';

// The uses a problem class adds to the pattern its archetype draws, end to end on the in-page gateway (design system spec 5.1).
test.setTimeout(60_000);

async function home(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('main').getByRole('heading', { level: 2 }).first()).toBeVisible({ timeout: 30_000 });
}

async function actAs(page: Page, name: string) {
  await page.getByRole('button', { name: /^Profile/ }).click();
  await page.getByRole('option', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole('main').getByRole('heading', { level: 2 }).first()).toBeVisible({ timeout: 30_000 });
}

test('Give a reason: a reason is a text area in the person’s own words, never pre-filled', async ({ page }) => {
  await home(page);
  await actAs(page, 'Elena');
  await page.goto('/#/type/Batch');
  await card(page, 'B-001').getByRole('button', { name: 'Quarantine batch' }).click();
  const dialog = page.getByRole('dialog', { name: 'Quarantine batch B-001' });
  const reason = dialog.getByRole('textbox', { name: 'Reason' });
  await expect(reason).toHaveValue('');
  expect(await reason.evaluate((e) => e.tagName)).toBe('TEXTAREA');
  await expect(dialog.getByText('In your own words. It is recorded with the change.')).toBeVisible();
  await expect(dialog.getByText("This can't be undone")).toHaveCount(0);
});

test('Irreversible commit: the Sign step of a point of no return says it can’t be undone, above the name', async ({ page }) => {
  await home(page);
  await card(page, 'SUB-1').getByRole('button', { name: 'Send for review' }).click();
  const send = page.getByRole('dialog', { name: 'Send for review SUB-1' });
  await send.getByLabel('Reviewer').selectOption({ label: 'Dev Raman' });
  await expect(send.getByText('draft → in review')).toBeVisible();
  // Sending for review can be taken back, so it says nothing.
  await expect(send.getByText("This can't be undone")).toHaveCount(0);
  await send.getByRole('button', { name: 'Send for review' }).click();
  await expect(page.getByText('Send for review done on SUB-1')).toBeVisible();

  await actAs(page, 'Dev Raman');
  await card(page, 'SUB-1').getByRole('button', { name: 'Submit' }).click();
  const dialog = page.getByRole('dialog', { name: 'Submit SUB-1' });
  await expect(dialog.getByText('in review → submitted')).toBeVisible();
  await expect(dialog.getByText("This can't be undone")).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Next' }).click();
  const warning = dialog.getByText("This can't be undone");
  await expect(warning).toBeVisible();
  await expect(dialog.getByText('There is no method that reverses it.')).toBeVisible();
  const name = dialog.getByLabel('Type your full name to sign');
  expect((await warning.boundingBox())!.y).toBeLessThan((await name.boundingBox())!.y);
});

test('Why you’re asked this: each step with why, and who chose them, collapsed at the end of the dialog', async ({ page }) => {
  await home(page);
  await actAs(page, 'Elena');
  await page.goto('/#/type/Batch');
  await card(page, 'B-001').getByRole('button', { name: 'Quarantine batch' }).click();
  const dialog = page.getByRole('dialog', { name: 'Quarantine batch B-001' });
  const toggle = dialog.getByRole('button', { name: 'Why you’re asked this' });
  await expect(dialog.getByText('It is your own reason, recorded with the change.')).toBeHidden();
  await toggle.click();
  await expect(dialog.getByText('Explain why', { exact: true })).toBeVisible();
  await expect(dialog.getByText('It is your own reason, recorded with the change.')).toBeVisible();
  await expect(dialog.getByText('Go-ahead', { exact: true })).toBeVisible();
  // No model is connected in the page, so the rules chose.
  await expect(dialog.getByText('By the rules')).toBeVisible();
});
