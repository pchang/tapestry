import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';

// A world compiled from its description alone (platform spec 3.3, From the description, for each role): its overviews follow
// from what each role does there, with nobody having written one. Served beside the Studio (e2e-studio/gateway.ts).
test.setTimeout(90_000);
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const WORLD = '/worlds/described/';
const panel = (page: Page) => page.locator('.app-object-panel');

async function openPolicy(page: Page, person: string) {
  await page.goto(WORLD);
  await page.getByRole('button', { name: /^Profile/ }).click({ timeout: 30_000 });
  await page.getByRole('option', { name: new RegExp(`^${person}`) }).click();
  await page.goto(`${WORLD}#/type/Policy`);
  const card = page.locator('.pf-v6-c-card').filter({ has: page.getByText('POL-1', { exact: true }) });
  await card.first().locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 }, timeout: 30_000 });
  await expect(panel(page).getByRole('heading', { name: 'Vital signs' })).toBeVisible({ timeout: 30_000 });
}
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

for (const [person, sign, list] of [['Tomás Reyes', 'Claims waiting for you', 'What waits for you here?'], ['Kim Vale', 'Claims still open', 'What is still open here?']] as const) {
  test(`${person} is briefed on a policy by what their role does there`, async ({ page }) => {
    await openPolicy(page, person);
    await expect(panel(page).getByRole('button', { name: sign, exact: true })).toBeVisible();
    await expect(panel(page).getByRole('heading', { name: list })).toBeVisible();
    // Its claims' amounts add up, and open the claims they are from.
    await expect(panel(page).getByText('37,200', { exact: true })).toBeVisible();
    await expect(panel(page).getByText('in total, across 7 claims')).toBeVisible();
    await expect(panel(page).getByRole('heading', { name: 'How do the claims divide by kind?' })).toBeVisible();
    await shot(page, `described-${person.split(' ')[1]}`);
    await page.addScriptTag({ path: axePath });
    const problems = await page.evaluate(async () => (await (window as unknown as { axe: { run(root: string): Promise<{ violations: { id: string }[] }> } }).axe.run('.app-object-panel')).violations.map((v) => v.id));
    expect(problems).toEqual([]);
    await panel(page).getByRole('button', { name: 'Claim amount', exact: true }).click();
    await expect(panel(page).getByText('CLM-8', { exact: true })).toBeVisible();
  });
}
