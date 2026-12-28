import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';

// The verdict worded by a model (platform spec 3.3, Briefings; design system spec 4.4), in the life sciences world served
// beside the Studio, whose verdict model is a stand-in (e2e-studio/gateway.ts). The gateway and its checks are the platform's own.
test.setTimeout(90_000);
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

const WORLD = '/worlds/life-sciences/';
const panel = (page: Page) => page.locator('.app-object-panel');

async function openObject(page: Page, person: string, type: string, id: string) {
  await page.goto(WORLD);
  await page.getByRole('button', { name: /^Profile/ }).click({ timeout: 30_000 });
  await page.getByRole('option', { name: new RegExp(`^${person}`) }).click();
  await page.goto(`${WORLD}#/type/${type}`);
  const card = page.locator('.pf-v6-c-card').filter({ has: page.getByText(id, { exact: true }) });
  await card.first().locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 }, timeout: 30_000 });
}
async function axeViolations(page: Page) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => {
    const { violations } = await (window as unknown as { axe: { run(root: string): Promise<{ violations: { id: string; nodes: { html: string }[] }[] }> } }).axe.run('.app-object-panel');
    return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`);
  });
}

const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

test('the rules\u2019 sentence stands until the model\u2019s takes its place, and nothing below it moves', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1100 });
  await openObject(page, 'Ben Okafor', 'Study', 'ST-01');
  await expect(panel(page).getByText(/^\d+ overdue visits\.$/)).toBeVisible({ timeout: 30_000 });
  await expect(panel(page).getByText('Worded by AI')).toHaveCount(0);
  const below = panel(page).getByRole('heading', { name: 'Your move' });
  await shot(page, 'verdict-rules');
  const inPanel = async () => (await below.boundingBox())!.y - (await panel(page).getByRole('tab', { name: 'Overview' }).boundingBox())!.y;
  const before = await inPanel();

  await expect(panel(page).getByText(/^Start with SITE-1: it holds 6 of the 14 data records/)).toBeVisible({ timeout: 10_000 });
  await expect(panel(page).getByText('Worded by AI')).toBeVisible();
  // The health is the rules', whatever the sentence says.
  const health = panel(page).getByText('At risk', { exact: true }).first();
  await expect(health).toBeVisible();
  const whole = () => health.evaluate((el) => el.scrollWidth <= el.clientWidth);
  expect(await whole()).toBe(true);
  expect(Math.abs((await inPanel()) - before)).toBeLessThan(1);
  await page.waitForTimeout(400);
  await shot(page, 'verdict-model');
  expect(await axeViolations(page)).toEqual([]);

  await panel(page).getByRole('button', { name: 'Why this overview' }).click();
  await expect(panel(page).getByText(/^Its opening sentence was worded by verdict-stand-in/)).toBeVisible();

  await page.setViewportSize({ width: 320, height: 800 });
  await panel(page).getByRole('tab', { name: 'Overview' }).scrollIntoViewIfNeeded();
  await expect(panel(page).getByText('Worded by AI')).toBeVisible();
  expect(await whole()).toBe(true);
  await page.waitForTimeout(400);
  await shot(page, 'verdict-phone');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('a sentence that does not pass is never shown, and the overview says why where it explains itself', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1100 });
  await openObject(page, 'Chlo\u00e9 Martin', 'Product', 'P-101');
  await expect(panel(page).getByText(/^\d+ objects rely on it/)).toBeVisible({ timeout: 30_000 });
  await panel(page).getByRole('button', { name: 'Why this overview' }).click();
  await expect(panel(page).getByText(/did not pass the platform\u2019s checks/)).toBeVisible({ timeout: 15_000 });
  await expect(panel(page).getByText(/4321/)).toHaveCount(0);
  await expect(panel(page).getByText(/^\d+ objects rely on it/)).toBeVisible();
});
