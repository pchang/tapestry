import { expect, test, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { eyebrow } from './cards';

// The briefing that opens an object's overview (platform spec 3.3, Briefings; design system spec 4.4), on the in-page gateway.
test.setTimeout(90_000);
const require = createRequire(import.meta.url);
const axePath = require.resolve('axe-core/axe.min.js');

const panel = (page: Page) => page.locator('.app-object-panel');

async function openStudy(page: Page, person: string, appearance: 'Light' | 'Dark' = 'Light') {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('option', { name: new RegExp(`^${appearance}`) }).click();
  await page.getByRole('button', { name: /^Profile/ }).click();
  await page.getByRole('option', { name: new RegExp(`^${person}`) }).click();
  await page.goto('/#/type/Study');
  const card = page.locator('.app-object-drawer__content .pf-v6-c-card').filter({ has: eyebrow(page, 'ST-01') });
  await card.locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 }, timeout: 30_000 });
  await expect(panel(page).getByRole('button', { name: 'Why this overview' })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
}

async function axeViolations(page: Page) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => {
    const { violations } = await (window as unknown as { axe: { run(root: string): Promise<{ violations: { id: string; nodes: { html: string }[] }[] }> } }).axe.run('.app-object-panel');
    return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`);
  });
}

const shot = (page: Page, name: string) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined);

test('two people open one study and are each briefed for their own work', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1900 });
  await openStudy(page, 'Ben Okafor');
  const signs = panel(page).locator('.app-openable-card');
  await expect(signs.filter({ hasText: 'Open data queries' })).toContainText('3');
  await expect(panel(page).getByRole('heading', { name: 'Where is the unverified data?' })).toBeVisible();
  await expect(panel(page).getByText('10 of 240 planned enrollment', { exact: true })).toBeVisible();
  // The details follow the briefing.
  await expect(panel(page).getByRole('heading', { name: 'Details' })).toBeVisible();
  await shot(page, 'ben-light');
  expect(await axeViolations(page)).toEqual([]);

  await openStudy(page, 'Marcus Bell');
  await expect(panel(page).getByText('1 site with payment overdue.')).toBeVisible();
  await expect(panel(page).getByText('10 of 240 planned enrollment', { exact: true })).toBeVisible();
  await expect(panel(page).getByText('As reported for Nov 9, 2026')).toBeVisible();
  // Nothing drawn from the patients, whom this role does not reach.
  await expect(panel(page).getByText(/data quer|data record|adverse event|See the/i)).toHaveCount(0);
  await shot(page, 'marcus-light');
  expect(await axeViolations(page)).toEqual([]);
});

test('a figure opens exactly its objects, and the way back returns to it, from an object too', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await openStudy(page, 'Ben Okafor');
  // A tile is chosen anywhere.
  const tile = panel(page).locator('.app-openable-card').filter({ hasText: 'Open data queries' });
  await tile.getByText('3', { exact: true }).click();
  const heading = panel(page).getByRole('heading', { name: 'Open data queries' });
  await expect(heading).toBeFocused();
  await expect(panel(page).getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
  for (const q of ['Q-01', 'Q-02', 'Q-03']) await expect(panel(page).getByText(q, { exact: false }).first()).toBeVisible();
  await shot(page, 'figure');
  expect(await axeViolations(page)).toEqual([]);

  // Into an object it counts, and back to the figure.
  await panel(page).locator('.app-openable-card').first().locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 } });
  await panel(page).getByRole('button', { name: 'Back to ST-01' }).click();
  await expect(heading).toBeVisible();
  await panel(page).getByRole('button', { name: 'Back to overview' }).click();
  await expect(panel(page).getByRole('button', { name: 'Open data queries' })).toBeFocused();

  // A part of a spread, by keyboard.
  const part = panel(page).getByRole('button', { name: /^answered 3$/ });
  await part.focus();
  await page.keyboard.press('Enter');
  await expect(panel(page).getByRole('heading', { name: 'How are the queries moving? answered' })).toBeFocused();
});

for (const appearance of ['Light', 'Dark'] as const) {
  test(`fits a phone, in ${appearance.toLowerCase()} mode`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 2600 });
    await openStudy(page, 'Ben Okafor', appearance);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // A part of a figure is a target of at least 24 by 24 pixels (design system spec 5.1, Figures).
    for (const name of [/^answered 3$/, /^Clinical Research Associate \d+$/]) {
      const box = await panel(page).getByRole('button', { name }).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(24);
      expect(box!.width).toBeGreaterThanOrEqual(24);
    }
    await shot(page, `phone-${appearance}`);
    expect(await axeViolations(page)).toEqual([]);
  });
}
