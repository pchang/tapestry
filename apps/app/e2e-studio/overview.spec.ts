import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';

// An overview drafted by a model (platform spec 3.3, Briefings; design system spec 4.4, Changing an overview), in the life
// sciences world served beside the Studio, whose briefing model is a stand-in (e2e-studio/gateway.ts), over HTTP.
test.setTimeout(90_000);
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const WORLD = '/worlds/life-sciences/';

test('a model drafts it while it is set aside, changes one question as asked, and it is sent', async ({ page }) => {
  page.setDefaultTimeout(30_000);
  await page.setViewportSize({ width: 1280, height: 1100 });
  await page.goto(WORLD);
  await page.getByRole('button', { name: /^Profile/ }).click();
  await page.getByRole('option', { name: /^Ben Okafor/ }).click();
  await page.goto(`${WORLD}#/type/Site`);
  await page.locator('.pf-v6-c-card').filter({ has: page.getByText('SITE-1', { exact: true }) }).first().locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 } });
  const panel = page.locator('.app-object-panel');
  await panel.getByRole('button', { name: 'Why this overview' }).click();
  await panel.getByRole('button', { name: 'Change this overview' }).click();
  const d = page.getByRole('dialog', { name: 'Change the overview: Site' });

  // The draft is not lost by setting it aside while the model is at it.
  await d.getByRole('button', { name: 'Draft with AI' }).click();
  await expect(d.getByText(/^Drafting for the Clinical Data Manager/)).toBeVisible();
  await d.getByRole('button', { name: 'Minimize' }).click();
  await expect(d).toHaveCount(0);
  await expect(page.getByText('Draft ready')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: /Change the overview: Site/ }).first().click();
  await expect(d.getByText('Drafted by AI')).toBeVisible();
  await expect(d.getByText(/^How are the unicorns\?: .*Unicorn/)).toBeVisible();
  await expect(d.getByRole('heading', { name: 'Are the visits happening?' })).toBeVisible();

  await d.getByRole('button', { name: 'Are the visits happening?' }).click();
  await d.getByRole('textbox', { name: 'Or say what is wrong with it' }).fill('It is not only about visits.');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/overview-drafted.png` });
  await d.getByRole('button', { name: 'Change it with AI' }).click();
  await expect(d.getByRole('textbox', { name: 'Name' })).toHaveValue('Where is it going wrong?');
  await page.addScriptTag({ path: axePath });
  expect(await page.evaluate(async () => (await (window as unknown as { axe: { run(root: string): Promise<{ violations: { id: string }[] }> } }).axe.run('.pf-v6-c-modal-box')).violations.map((v) => v.id))).toEqual([]);

  const send = d.getByRole('button', { name: 'Send for approval' });
  await expect(send).toBeEnabled();
  await send.click();
  await expect(d).toHaveCount(0);
  await page.getByRole('button', { name: 'See the change set' }).first().click();
  await expect(panel.getByText(/Brief the Clinical Data Manager on sites/).first()).toBeVisible();
  // Its drafter does not own the approval, but owns sites, so sees what was sent.
  await expect(panel.getByRole('button', { name: 'See the overview' })).toBeVisible();
});
