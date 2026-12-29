// Narrowing a list (platform spec 5.2; design system spec 4.3): Filter, assembled from the listed objects, and Ask about these.
import { createRequire } from 'node:module';
import { expect, test, type Locator, type Page } from '@playwright/test';

const require = createRequire(import.meta.url);
const axePath = require.resolve('axe-core/axe.min.js');
test.setTimeout(90_000);

const main = (page: Page) => page.getByRole('main');
const bar = (page: Page) => main(page).locator('.pf-v6-c-toolbar');
const cards = (page: Page) => main(page).locator('.app-openable-card');
const ask = (page: Page, plural = 'safety cases') => bar(page).getByRole('button', { name: `Ask about these ${plural}` });
const field = (page: Page, plural = 'safety cases') => bar(page).getByRole('textbox', { name: `Ask about these ${plural}` });

async function openCases(page: Page) {
  await page.goto('/#/type/SafetyCase');
  await expect(cards(page).first()).toBeVisible({ timeout: 30_000 });
  await expect(bar(page).getByRole('button', { name: /^Filter these/ })).toBeVisible();
}

async function axe(page: Page) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => {
    // @ts-expect-error axe is on the page
    const { violations } = await window.axe.run(document, { rules: { 'color-contrast': { enabled: true } } });
    return violations.filter((v: { impact: string }) => ['serious', 'critical'].includes(v.impact)).map((v: { id: string; nodes: { html: string }[] }) => `${v.id}: ${v.nodes[0].html}`);
  });
}

test('Filter offers what the listed objects have, narrows by it, and shows what it is narrowed by', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openCases(page);
  const total = await cards(page).count();
  // At the bar's end, directly before the toggle: Filter, then Ask about these.
  const [filterAt, askAt, toggleAt] = await Promise.all([bar(page).getByRole('button', { name: /^Filter these/ }), ask(page), bar(page).getByRole('button', { name: 'Cards' })].map(async (l) => (await l.boundingBox())!));
  expect(filterAt.x + filterAt.width).toBeLessThanOrEqual(askAt.x);
  expect(askAt.x + askAt.width).toBeLessThanOrEqual(toggleAt.x);
  expect(toggleAt.x - filterAt.x).toBeLessThan(200);
  const selectAt = (await bar(page).getByRole('button', { name: 'Select', exact: true }).boundingBox())!;
  expect(Math.abs(selectAt.y + selectAt.height / 2 - (toggleAt.y + toggleAt.height / 2))).toBeLessThan(4);
  await bar(page).getByRole('button', { name: /^Filter these/ }).click();
  const menu = page.locator('.pf-v6-c-menu');
  await expect(menu.getByText('Workflow', { exact: true })).toBeVisible();
  await expect(menu.getByText('Reaction', { exact: true })).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/narrow-menu.png' });
  expect(await axe(page)).toEqual([]);
  // Values within an attribute widen; the menu stays open while choosing, and its counts follow the other choices.
  await menu.getByRole('menuitem', { name: /^received/ }).click();
  await expect(cards(page)).toHaveCount(3);
  await menu.getByRole('menuitem', { name: /^triaged/ }).click();
  await expect(cards(page)).toHaveCount(4);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(main(page).getByText(`4 of ${total} safety cases`).first()).toBeVisible();
  await page.screenshot({ path: 'test-results/narrow-chosen.png' });
  // Each value can be taken away on its own.
  await main(page).getByRole('button', { name: 'Remove Workflow: triaged' }).click();
  await expect(cards(page)).toHaveCount(3);
  // What is chosen in the list is among what is shown.
  await bar(page).getByRole('button', { name: 'Select', exact: true }).click();
  await bar(page).getByRole('checkbox', { name: 'Select all' }).click();
  await expect(bar(page).getByText('3 selected')).toBeVisible();
  await expect(bar(page).getByRole('button', { name: /^Filter/ })).toHaveCount(0);
  await bar(page).getByRole('button', { name: 'Stop selecting' }).click();
  await main(page).getByRole('button', { name: 'Clear all' }).click();
  await expect(cards(page)).toHaveCount(total);
  // Going to another list starts afresh, with that list's own attributes.
  await bar(page).getByRole('button', { name: /^Filter these/ }).click();
  await menu.getByRole('menuitem', { name: /^received/ }).click();
  await page.goto('/#/type/MedicalInquiry');
  await expect(ask(page, 'medical inquiries')).toBeVisible({ timeout: 30_000 });
  await expect(main(page).getByRole('button', { name: 'Clear all' })).toHaveCount(0);
});

test('Ask about these opens from its icon like a search field, grows downward as it is typed in, and finds objects in the list', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openCases(page);
  const total = await cards(page).count();
  const below = (await cards(page).first().boundingBox())!.y;
  await expect(field(page)).toHaveCount(0);
  await ask(page).click();
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveAttribute('placeholder', 'Ask about these safety cases');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/ask-open.png' });
  const one = (await field(page).boundingBox())!;
  expect(one.height).toBeLessThan(44);
  await field(page).fill('Which of these are waiting on a reviewer, and of those which have been waiting the longest since they were received from the site?');
  const many = (await field(page).boundingBox())!;
  expect(many.width).toBeCloseTo(one.width, 0);
  expect(many.y).toBeCloseTo(one.y, 0);
  expect(many.height).toBeGreaterThan(one.height * 2);
  // Over the list, never pushing it.
  expect((await cards(page).first().boundingBox())!.y).toBeCloseTo(below, 0);
  await page.screenshot({ path: 'test-results/ask-long.png' });
  expect(await axe(page)).toEqual([]);
  // Shift and Enter is a new line; Escape closes, and focus goes back to the icon.
  await field(page).fill('rash');
  await page.keyboard.press('Shift+Enter');
  await expect(field(page)).toHaveValue('rash\n');
  await page.keyboard.press('Escape');
  await expect(ask(page)).toBeFocused();

  await ask(page).click();
  await field(page).fill('headache');
  await page.keyboard.press('Enter');
  await expect(main(page).getByText(/^\d+ of \d+ safety cases$/).first()).toBeVisible();
  const found = await cards(page).count();
  expect(found).toBeGreaterThan(0);
  expect(found).toBeLessThan(total);
  await expect(cards(page).first()).toContainText('Matched:');
  await expect(ask(page)).toBeFocused();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/ask-found.png' });
  await main(page).getByRole('button', { name: 'Remove “headache”' }).click();
  await expect(cards(page)).toHaveCount(total);

  // Nothing found: it says so, the list stays, and the field opens with the question again, to be put another way.
  await ask(page).click();
  await field(page).fill('zebra stripes on the forearm that came back after every single dose');
  await bar(page).getByRole('button', { name: 'Send' }).click();
  await expect(main(page).getByText(/^Nothing in these safety cases matches/).first()).toBeVisible();
  await expect(main(page).getByText('No model is connected to answer questions, so the question was searched.')).toBeVisible();
  await expect(field(page)).toHaveCount(0);
  await expect(cards(page)).toHaveCount(total);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/ask-nothing.png' });
  await ask(page).click();
  await expect(field(page)).toHaveValue(/^zebra stripes/);
  // Closed and opened quickly, one line is one line: it is never measured on its way open.
  await field(page).fill('');
  await page.keyboard.press('Escape');
  await ask(page).click();
  await field(page).fill('zebra');
  expect((await field(page).boundingBox())!.height).toBeLessThan(44);
});

test('a tab in the object panel narrows its own list', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#/type/Product');
  await cards(page).first().getByRole('heading').getByRole('button').click();
  const panel = page.locator('.app-object-panel');
  await panel.getByRole('tab').filter({ hasText: /Safety Cases/ }).click();
  await panel.getByRole('button', { name: 'Ask about these safety cases' }).click();
  const box = (await panel.getByRole('textbox', { name: 'Ask about these safety cases' }).boundingBox())!;
  const edge = (await panel.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(edge.x);
  expect(box.x + box.width).toBeLessThanOrEqual(edge.x + edge.width);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/ask-panel.png' });
  await panel.getByRole('textbox', { name: 'Ask about these safety cases' }).fill('received');
  await page.keyboard.press('Enter');
  await expect(panel.getByRole('button', { name: 'Remove “received”' })).toBeVisible();
});

test('it works on a phone and in the dark, in a list of several types', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('option', { name: /^Dark/ }).click();
  await expect(ask(page, 'objects')).toBeVisible({ timeout: 30_000 });
  await ask(page, 'objects').click();
  await field(page, 'objects').fill('A longer question that needs more than one line to be read in the field');
  await field(page, 'objects').scrollIntoViewIfNeeded();
  const box = (await field(page, 'objects').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  // Beside the view toggle, never over it.
  const toggle = (await bar(page).getByRole('button', { name: 'Cards' }).boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(toggle.x);
  expect(Math.abs(toggle.y - box.y)).toBeLessThan(12);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: 'test-results/ask-phone.png' });
  expect(await axe(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await bar(page).getByRole('button', { name: /^Filter these/ }).click();
  await expect(page.getByRole('menu', { name: 'Type' })).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/narrow-phone.png' });
  const menu = (await page.locator('.pf-v6-c-menu').boundingBox())!;
  expect(menu.x).toBeGreaterThanOrEqual(0);
  expect(menu.x + menu.width).toBeLessThanOrEqual(390);
});

test('Ask in the bar above a list has the color of the masthead’s Ask, and keeps the brand color on an object', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openCases(page);
  const color = (name: string | RegExp, within = page.locator('body')) => within.getByRole('button', { name, exact: true }).first().locator('svg').evaluate((e) => getComputedStyle(e).color);
  const regular = await color('Ask', page.getByRole('banner'));
  await page.mouse.move(0, 0);
  await expect.poll(() => color('Ask about these safety cases', bar(page))).toBe(regular);
  expect(await color(/^Ask about SC-/, main(page))).not.toBe(regular);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ask-bar.png` });
  await bar(page).getByRole('button', { name: 'Select', exact: true }).click();
  await main(page).getByRole('checkbox').nth(1).check();
  await expect.poll(() => color(/^Ask about the \d+ selected$/, bar(page))).toBe(regular);
});

test('every list has a filter, whether or not its objects differ in the usual ways', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 });
  for (const type of ['SafetyCase', 'MedicalInquiry', 'Product', 'Signal', 'Submission', 'QualityEvent']) {
    await page.goto(`/#/type/${type}`);
    await expect(bar(page).getByRole('button', { name: /^Filter these/ }), type).toBeVisible({ timeout: 30_000 });
  }
  // A list of one: what it is can still be seen, and chosen.
  await bar(page).getByRole('button', { name: /^Filter these/ }).click();
  await expect(page.locator('.pf-v6-c-menu').getByRole('menuitem').first()).toBeVisible();
});

const summary = (page: Page) => main(page).locator('.pf-v6-c-card', { has: page.getByRole('button', { name: /^Summary/ }) }).first();

test('the summary of a list describes it, narrows it as Filter does, and can be put away', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openCases(page);
  const total = await cards(page).count();
  const box = summary(page);
  await expect(box.getByRole('heading', { name: 'Workflow' })).toBeVisible();
  await expect(box.getByRole('heading', { name: 'Reaction' })).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/summary.png' });
  // Every figure's first bar is on one line, and so are the first words beneath.
  const line = async (l: Locator) => (await l.boundingBox())!.y;
  const first = [box.getByRole('button', { name: /^received/ }), box.getByRole('button', { name: /^urgent/ }), box.getByRole('button', { name: /^nausea/ })];
  for (const one of first.slice(1)) expect(Math.abs((await line(one)) - (await line(first[0])))).toBeLessThan(2);
  const bars = await box.locator('.pf-v6-l-grid__item').evaluateAll((items) => items.map((i) => i.querySelector('svg')!.getBoundingClientRect().y));
  expect(Math.max(...bars) - Math.min(...bars)).toBeLessThan(2);
  // Words are nearer their own bar than the next one down.
  const words = (await first[2].boundingBox())!;
  const [own, next] = await box.locator('.pf-v6-l-grid__item', { has: page.getByRole('heading', { name: 'Reaction' }) }).locator('path[role="presentation"]').evaluateAll((all) => [...new Set(all.map((p) => Math.round(p.getBoundingClientRect().y)))].sort((a, b) => a - b).map((y) => y + 4));
  expect(words.y + words.height / 2 - own).toBeLessThan(next - (words.y + words.height / 2));
  const height = (await box.boundingBox())!.height;
  const received = box.getByRole('button', { name: /^received/ });
  await received.click();
  await expect(cards(page)).toHaveCount(3);
  await expect(received).toHaveAttribute('aria-pressed', 'true');
  // Set apart by its surface as well as its weight.
  expect(await received.evaluate((b) => getComputedStyle(b).backgroundColor)).not.toBe(await box.getByRole('button', { name: /^closed/ }).evaluate((b) => getComputedStyle(b).backgroundColor));
  await expect(box.getByRole('button', { name: `Summary of 3 of ${total} safety cases` })).toBeVisible();
  await expect(main(page).getByRole('button', { name: 'Remove Workflow: received' })).toBeVisible();
  await expect(box.getByRole('button', { name: 'triaged 0' })).toBeVisible();
  // It follows the list in place: nothing below it moves.
  expect(Math.abs((await box.boundingBox())!.height - height)).toBeLessThan(2);
  await page.screenshot({ path: 'test-results/summary-narrowed.png' });
  expect(await axe(page)).toEqual([]);
  await received.click();
  await expect(cards(page)).toHaveCount(total);
  // Put away, it stays so on every list and after a reload.
  await box.getByRole('button', { name: 'Summary' }).click();
  await expect(box.getByRole('heading', { name: 'Reaction' })).toBeHidden();
  await page.reload();
  await expect(box.getByRole('button', { name: 'Summary' })).toHaveAttribute('aria-expanded', 'false', { timeout: 30_000 });
});

test('on a phone the summary starts put away, and opens to one figure a row; in dark mode it reads as well', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await openCases(page);
  const toggle = summary(page).getByRole('button', { name: 'Summary' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(summary(page).getByRole('heading', { name: 'Workflow' })).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/summary-phone.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(await axe(page)).toEqual([]);
});

test('the summary in the object panel follows the room it has: two to a row, and all on one once expanded', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: /^Profile/ }).click();
  await page.getByRole('option', { name: /Ben Okafor/ }).click();
  await page.goto('/#/type/Study');
  await cards(page).first().locator('.app-card-open').click();
  const panel = page.locator('.app-object-panel');
  await panel.getByRole('tab', { name: /^Patients/ }).click();
  const names = ['Enrollment', 'Site', 'Arm'].map((name) => panel.getByRole('heading', { name, exact: true }));
  await expect(names[0]).toBeVisible();
  const rows = async () => new Set(await Promise.all(names.map(async (n) => Math.round((await n.boundingBox())!.y)))).size;
  await expect.poll(rows).toBe(2);
  await panel.getByRole('button', { name: 'Expand' }).click();
  await expect.poll(rows).toBe(1);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/summary-expanded.png' });
  await panel.getByRole('button', { name: 'Restore' }).click();
  await expect.poll(rows).toBe(2);
  // It is the panel's room that counts, not the window's: on a wide screen it needs no expanding.
  await page.setViewportSize({ width: 1920, height: 1000 });
  await expect.poll(rows).toBe(1);
});
