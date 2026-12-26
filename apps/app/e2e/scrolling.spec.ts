import { expect, test, type Page } from '@playwright/test';
import { cardFor } from './cards';

// Each area scrolls by itself, the one under the pointer (design system spec 4.5), and an outcome can be put away once
// read (design system spec 5.1, After every commit).
test.setTimeout(90_000);

const PAGE = '.app-object-drawer__content';
const PANEL = '.app-object-panel';
const MENU = '.app-header-menu';

async function home(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: 'Your work' })).toBeVisible({ timeout: 30_000 });
  await expect(cardFor(page, 'SC-004')).toBeVisible();
}

/** How far what scrolls around, or is, an element has been scrolled, and how far it can be. */
const scrolled = (page: Page, selector: string) =>
  page.evaluate((s) => {
    let e: Element | null = document.querySelector(s);
    while (e && !(e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement;
    return e ? { top: Math.round(e.scrollTop), most: e.scrollHeight - e.clientHeight } : { top: 0, most: 0 };
  }, selector);

/** Turns the wheel over an element's middle, as far as asked, letting each turn land. */
async function wheel(page: Page, selector: string, by: number) {
  const box = (await page.locator(selector).first().boundingBox())!;
  const y = Math.min(Math.max(box.y, 0) + 200, 700);
  await page.mouse.move(box.x + 40, y);
  for (let turned = 0; turned < Math.abs(by); turned += 400) {
    await page.mouse.wheel(0, Math.sign(by) * 400);
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(250);
}

async function openPanel(page: Page) {
  await cardFor(page, 'SC-004').locator('.pf-v6-c-card__body').first().click({ position: { x: 4, y: 4 } });
  await expect(page.locator(PANEL).getByRole('heading', { level: 2 }).first()).toBeVisible();
  // The panel slides in over the page.
  await page.waitForTimeout(600);
}

test('the page and the object panel scroll apart, each under the pointer', async ({ page }) => {
  await home(page, 1280);
  await openPanel(page);
  const start = await scrolled(page, PAGE);

  // Past the panel's end: the panel stops there, and the page behind has not moved.
  await wheel(page, PANEL, 6000);
  const panel = await scrolled(page, PANEL);
  expect(panel.most).toBeGreaterThan(0);
  expect(Math.abs(panel.top - panel.most)).toBeLessThanOrEqual(1);
  expect((await scrolled(page, PAGE)).top).toBe(start.top);

  // Over the page beside the panel, only the page moves.
  await wheel(page, PAGE, start.top > 400 ? -400 : 400);
  expect((await scrolled(page, PAGE)).top).not.toBe(start.top);
  expect((await scrolled(page, PANEL)).top).toBe(panel.top);

  // The next object starts at its top, though the last one was scrolled to its end. Next is pressed without scrolling up to it.
  await page.locator(PANEL).getByRole('button', { name: 'Next', exact: true }).dispatchEvent('click');
  await page.waitForTimeout(800);
  expect((await scrolled(page, PANEL)).top).toBe(0);
});

for (const width of [390, 1280]) {
  test(`the Profile menu scrolls inside itself, never the page, at ${width}px`, async ({ page }) => {
    await home(page, width);
    const start = (await scrolled(page, PAGE)).top;
    await page.getByRole('button', { name: /^Profile/ }).click();
    await expect(page.locator(MENU)).toBeVisible();
    await page.waitForTimeout(300);
    const box = (await page.locator(MENU).boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(800);

    await wheel(page, MENU, 6000);
    const menu = await scrolled(page, MENU);
    expect(menu.most).toBeGreaterThan(0);
    expect(Math.abs(menu.top - menu.most)).toBeLessThanOrEqual(1);
    expect((await scrolled(page, PAGE)).top).toBe(start);
    expect(await page.evaluate(() => document.scrollingElement!.scrollTop)).toBe(0);
    // The last person in the menu can be reached and chosen.
    await expect(page.locator(MENU).getByRole('option').last()).toBeInViewport();
  });
}

test('an outcome is put away with its close button, on the page and in the panel, and focus stays where the person is', async ({ page }) => {
  await home(page, 1280);
  await cardFor(page, 'SC-004').getByRole('button', { name: 'Triage' }).click();
  const dialog = page.getByRole('dialog', { name: 'Triage SC-004' });
  await dialog.getByRole('radiogroup', { name: 'Seriousness' }).getByLabel('serious', { exact: true }).check();
  await dialog.getByRole('radiogroup', { name: 'Expectedness' }).getByLabel('unexpected').check();
  await dialog.getByRole('button', { name: 'Triage' }).click();
  await expect(dialog).toBeHidden();
  const outcome = page.getByText('Triage done on SC-004');
  await expect(outcome).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Assess SC-004' })).toBeVisible();

  // With the panel open it shows in both; closing it in the panel puts both away.
  await openPanel(page);
  await expect(outcome).toHaveCount(2);
  await page.locator(PANEL).getByRole('button', { name: 'Close: Triage done on SC-004' }).click();
  await expect(outcome).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Assess SC-004' })).toHaveCount(0);
  await expect(page.locator(PANEL).getByRole('heading', { level: 2 }).first()).toBeFocused();
});
