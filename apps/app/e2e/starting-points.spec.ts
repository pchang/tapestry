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

test('a new protocol takes the whole screen, waits in the dock across a reload, and is saved from there', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const dialog = await openNewProtocol(page);
  const dock = page.getByRole('region', { name: 'Processes set aside' });
  const box = async () => (await dialog.boundingBox())!;
  // Expanded at the first step, it stays so at the next, over the masthead, the sidebar and the dock.
  await dialog.getByRole('button', { name: 'Expand' }).click();
  await expect.poll(box).toEqual({ x: 0, y: 0, width: 1440, height: 1000 });
  await dialog.getByRole('radio', { name: 'From scratch' }).check({ force: true });
  await dialog.getByRole('button', { name: 'Continue' }).click();
  const name = dialog.getByRole('textbox', { name: /^Name/i });
  await name.fill('DUX-401 protocol');
  await expect.poll(box).toEqual({ x: 0, y: 0, width: 1440, height: 1000 });
  // Escape gives it its size back, and closes nothing.
  await name.press('Escape');
  await expect(dialog.getByRole('button', { name: 'Expand' })).toBeVisible();
  expect((await box()).width).toBeLessThan(1440);
  await dialog.getByRole('button', { name: 'Expand' }).click();

  await dialog.getByRole('button', { name: 'Minimize' }).click();
  await expect(dialog).toBeHidden();
  const entry = dock.getByRole('button', { name: 'New Protocol: DUX-401 protocol', exact: true });
  await expect(entry).toBeVisible();
  await expect(dock.getByText('1 of 2 required fields')).toBeVisible();

  // Another can be started beside it.
  await page.getByRole('main').getByRole('button', { name: 'New Protocol', exact: true }).first().click();
  await expect(dialog.getByRole('heading', { name: 'How do you want to start?' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Minimize' }).click();
  await expect(dock.getByText('Choosing how to start')).toBeVisible();
  await expect(dock.getByRole('listitem')).toHaveCount(2);

  await page.reload();
  await entry.click({ timeout: 30_000 });
  await expect(name).toHaveValue('DUX-401 protocol', { timeout: 30_000 });
  await expect(dialog.getByRole('button', { name: 'Restore' })).toBeVisible();
  await dialog.getByRole('textbox', { name: /^Version/i }).fill('0.1');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/Created .+, a new protocol$/)).toBeVisible({ timeout: 30_000 });
  await expect(dock.getByRole('listitem')).toHaveCount(1);
});
