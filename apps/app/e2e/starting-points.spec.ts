import { expect, test, type Page } from '@playwright/test';
import { cardFor } from './cards';

// Starting points (platform spec 3.3; design system spec 5.1): New Protocol asks how to begin, as the Start a protocol
// skill names (domain spec 3.9): upload, or create from a template or from scratch. The page has no model, so nothing can
// be uploaded, and it says why.
test.setTimeout(120_000);

const panel = (page: Page) => page.locator('.app-object-panel');

async function openNewProtocol(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: 'Your work' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: /^Profile/ }).click();
  await page.getByRole('option', { name: /^Grace Oyelaran/ }).click();
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: /Grace/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: /^Protocols/ }).click();
  await page.getByRole('main').getByRole('button', { name: 'New Protocol' }).click();
  return page.getByRole('dialog', { name: 'New Protocol' });
}

test('a protocol begins from a template, without what the person leaves out', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const dialog = await openNewProtocol(page);
  await expect(dialog.getByRole('heading', { name: 'How do you want to start?' })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Upload a protocol' })).toBeVisible();
  await expect(dialog.getByText('Not available')).toHaveCount(1);
  await expect(dialog.getByRole('radio', { name: 'Create a protocol' })).toBeChecked();
  await dialog.getByRole('radio', { name: 'From a template' }).check({ force: true });
  await dialog.getByRole('radio', { name: 'Dose finding' }).check({ force: true });
  const go = dialog.getByRole('button', { name: 'Continue' });
  await expect(go).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Investigational product' }).fill('Duxalate');
  await dialog.getByRole('textbox', { name: 'Condition' }).fill('plaque psoriasis');
  await dialog.getByRole('textbox', { name: 'Primary measure' }).fill('PASI score');
  await go.click();

  // It opens at its top, where the authoring tool's place is said.
  await expect(dialog.getByText('Protocol authoring tool is not connected yet')).toBeInViewport();
  const name = dialog.getByRole('textbox', { name: /^Name/i });
  await expect(name).toHaveValue('Duxalate in plaque psoriasis, dose-finding protocol');
  await name.fill('DUX-201 protocol');
  await dialog.getByRole('button', { name: 'Arms (4)' }).click();
  await dialog.getByRole('checkbox', { name: 'Duxalate, middle dose' }).uncheck();
  await expect(dialog.getByRole('button', { name: 'Arms (3 of 4)' })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: '36 parts' })).toBeVisible();

  // Back and on again keeps what was changed.
  await dialog.getByRole('button', { name: 'Back' }).click();
  await expect(dialog.getByRole('radio', { name: 'Dose finding' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(name).toHaveValue('DUX-201 protocol');
  await expect(dialog.getByRole('heading', { name: '36 parts' })).toBeVisible();

  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/Created .+, a new protocol, with 36 parts/)).toBeVisible({ timeout: 30_000 });
  // Its panel shows it.
  await cardFor(page, 'Protocol-7').locator('.pf-v6-c-card__body').first().click({ position: { x: 4, y: 4 } });
  await expect(panel(page).getByRole('heading', { level: 2, name: 'DUX-201 protocol, version 0.1' })).toBeVisible();
});

test('a protocol begins from scratch, on a phone, with no parts', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const dialog = await openNewProtocol(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await dialog.getByRole('radio', { name: 'From scratch' }).check({ force: true });
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(dialog.getByText('It starts with no parts.', { exact: false })).toBeVisible();
  const save = dialog.getByRole('button', { name: 'Save' });
  await expect(save).toBeDisabled();
  await dialog.getByRole('textbox', { name: /^Name/i }).fill('DUX-301 protocol');
  await dialog.getByRole('textbox', { name: /^Version/i }).fill('0.1');
  // Nothing is wider than the phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await save.click();
  await expect(page.getByText(/Created .+, a new protocol$/)).toBeVisible({ timeout: 30_000 });
});
