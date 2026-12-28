import { expect, test, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { eyebrow } from './cards';

// Changing an overview (platform spec 3.3, Briefings; design system spec 4.4, Changing an overview), on the in-page gateway,
// which has no model: written by hand, sent, approved by another owner, put in use by the Structure Steward.
test.setTimeout(120_000);
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const panel = (page: Page) => page.locator('.app-object-panel');
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Change the overview: Site' });

test.beforeEach(({ page }) => page.setDefaultTimeout(30_000));

async function become(page: Page, person: string) {
  await page.getByRole('button', { name: /^Profile/ }).click();
  await page.getByRole('option', { name: new RegExp(`^${person}`) }).click();
}
async function openFromList(page: Page, type: string, id: string) {
  await page.evaluate((to) => { window.location.hash = to; }, `#/type/${type}`);
  const card = page.locator('.app-object-drawer__content .pf-v6-c-card').filter({ has: eyebrow(page, id) });
  await card.locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 }, timeout: 30_000 });
}
async function openEditor(page: Page) {
  await panel(page).getByRole('button', { name: 'Why this overview' }).click({ timeout: 30_000 });
  await panel(page).getByRole('button', { name: 'Change this overview' }).click();
  await expect(dialog(page).getByRole('heading', { name: 'What it answers' })).toBeVisible({ timeout: 30_000 });
}
async function axeViolations(page: Page, root: string) {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async (at) => {
    const { violations } = await (window as unknown as { axe: { run(root: string): Promise<{ violations: { id: string; nodes: { html: string }[] }[] }> } }).axe.run(at);
    return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`);
  }, root);
}
const shot = (page: Page, name: string) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined);

test('an owner writes an overview for a role, another approves it, and it is put in use', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1300 });
  await page.goto('/');
  await become(page, 'Ben Okafor');
  await openFromList(page, 'Site', 'SITE-1');
  await openEditor(page);
  const d = dialog(page);
  // The role Ben holds, started from what of the reference can be asked, seen on the site he came from.
  await expect(d.getByLabel('For the')).toHaveValue(/ClinicalDataManager$/);
  await expect(d.getByText('Drawing the overview')).toHaveCount(0, { timeout: 30_000 });
  await expect(d.getByRole('button', { name: 'Send for approval' })).toBeDisabled();
  await expect(d.getByText(/^Marcus Bell approves it, then/)).toBeVisible();
  await expect(d.getByRole('button', { name: /AI/ })).toHaveCount(0);
  await page.waitForTimeout(800);
  await shot(page, 'change-start');
  expect(await axeViolations(page, '.pf-v6-c-modal-box')).toEqual([]);

  await d.getByRole('button', { name: 'Add a figure' }).click();
  await d.getByLabel('Of what').selectOption({ label: 'Visits' });
  await d.getByLabel('Spread by').selectOption({ label: 'Status' });
  // What is missing is said beside the question, and it cannot be sent meanwhile.
  await expect(d.getByText(/needs a name and a sentence on what it counts/)).toBeVisible({ timeout: 30_000 });
  await expect(d.getByRole('button', { name: 'Send for approval' })).toBeDisabled();
  // Typed over the time the overview takes to be drawn again: the field keeps the focus and what was typed.
  await d.getByRole('textbox', { name: 'Name' }).click();
  await page.keyboard.type('Are the visits happening?', { delay: 60 });
  await page.waitForTimeout(1500);
  await expect(d.getByRole('textbox', { name: 'Name' })).toBeFocused();
  await expect(d.getByRole('textbox', { name: 'Name' })).toHaveValue('Are the visits happening?');
  await d.getByRole('textbox', { name: 'What it counts' }).fill('Visits of the site’s patients, by status.');
  await d.getByRole('textbox', { name: /^Why the Clinical Data Manager/ }).fill('A site that is behind is where to call.');
  await expect(d.getByRole('heading', { name: 'Are the visits happening?', level: 3 })).toBeVisible({ timeout: 30_000 });
  await expect(d.getByText(/needs a name/)).toHaveCount(0);
  // What they see stays in sight beside the question, however far down it is.
  await expect(d.getByRole('heading', { name: 'What they see' })).toBeInViewport();
  await shot(page, 'change-question');
  expect(await axeViolations(page, '.pf-v6-c-modal-box')).toEqual([]);
  await d.getByRole('button', { name: 'Done' }).click();

  // As it is now, beside it.
  await d.getByRole('button', { name: 'As it is now' }).click();
  await expect(d.getByRole('heading', { name: 'Are the visits happening?' })).toHaveCount(0);
  await d.getByRole('button', { name: 'As drafted' }).click();

  // Closing keeps the draft in the dock, also over a reload.
  await page.keyboard.press('Escape');
  await expect(d).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: /Change the overview: Site/ }).first().click({ timeout: 30_000 });
  await expect(d.getByRole('button', { name: 'Are the visits happening?' })).toBeVisible({ timeout: 30_000 });
  const send = d.getByRole('button', { name: 'Send for approval' });
  await expect(send).toBeEnabled({ timeout: 30_000 });
  await shot(page, 'change-ready');
  await send.click();
  await expect(d).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByText('The overview for the Clinical Data Manager is sent for approval').first()).toBeVisible({ timeout: 30_000 });
  await shot(page, 'change-sent');

  // Marcus owns sites too: sees it as an overview, then approves it.
  await become(page, 'Marcus Bell');
  const set = page.locator('.app-object-drawer__content .pf-v6-c-card').filter({ hasText: 'Brief the Clinical Data Manager on sites' });
  await page.evaluate(() => { window.location.hash = '#/type/p:ChangeSet'; });
  await set.locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 }, timeout: 30_000 });
  await panel(page).getByRole('button', { name: 'See the overview' }).click({ timeout: 30_000 });
  const proposed = page.getByRole('dialog', { name: 'The overview it would give the Clinical Data Manager' });
  await expect(proposed.getByText('A site that is behind is where to call.')).toBeVisible({ timeout: 30_000 });
  // Marcus may not read visits, so is told the overview has more than they see.
  await expect(proposed.getByText(/^Not shown here: .*Are the visits happening\?/)).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1000);
  await shot(page, 'change-proposed');
  expect(await axeViolations(page, '.pf-v6-c-modal-box')).toEqual([]);
  await proposed.getByRole('button', { name: 'Close', exact: true }).last().click();
  await panel(page).getByRole('button', { name: 'Approve' }).first().click();
  const approving = page.getByRole('dialog');
  await expect(approving.getByText('Sites for the Clinical Data Manager: a first version of its own, in place of Is relied on')).toBeVisible({ timeout: 30_000 });
  await shot(page, 'change-approve');
  await approving.getByRole('button', { name: /^Approve/ }).click();
  await expect(approving).toHaveCount(0, { timeout: 30_000 });

  await become(page, 'Noor Rahman');
  await page.evaluate(() => { window.location.hash = '#/type/p:ChangeSet'; });
  await set.locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 }, timeout: 30_000 });
  await panel(page).getByRole('button', { name: 'Apply' }).first().click({ timeout: 30_000 });
  const applying = page.getByRole('dialog');
  const apply = applying.getByRole('button', { name: /^Apply/ });
  await expect(apply).toBeEnabled({ timeout: 30_000 });
  await apply.click();
  await expect(applying).toHaveCount(0, { timeout: 30_000 });

  await become(page, 'Ben Okafor');
  await openFromList(page, 'Site', 'SITE-1');
  await expect(panel(page).getByRole('heading', { name: 'Are the visits happening?' })).toBeVisible({ timeout: 30_000 });
  await panel(page).getByRole('button', { name: 'Why this overview' }).click();
  await expect(panel(page).getByText(/^Site, for the Clinical Data Manager, version 1.0, for the Clinical Data Manager/)).toBeVisible();
  await shot(page, 'change-in-use');
});

test('it works on a phone, and says before anything is written when nobody may approve it', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/');
  await become(page, 'Ben Okafor');
  await openFromList(page, 'Study', 'ST-01');
  await panel(page).getByRole('button', { name: 'Why this overview' }).click({ timeout: 30_000 });
  await panel(page).getByRole('button', { name: 'Change this overview' }).click();
  const d = page.getByRole('dialog', { name: 'Change the overview: Study' });
  await expect(d.getByText('Nobody else who owns studies may approve a change to the structure.')).toBeVisible({ timeout: 30_000 });
  await d.getByRole('button', { name: 'Where is the unverified data?' }).click();
  await page.waitForTimeout(1500);
  await shot(page, 'change-phone');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(await d.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await axeViolations(page, '.pf-v6-c-modal-box')).toEqual([]);

  // Someone who does not own studies is not offered it.
  await d.getByRole('button', { name: 'Cancel' }).click();
  await become(page, 'Marcus Bell');
  await openFromList(page, 'Study', 'ST-01');
  await panel(page).getByRole('button', { name: 'Why this overview' }).click({ timeout: 30_000 });
  await expect(panel(page).getByRole('button', { name: 'Change this overview' })).toHaveCount(0);
});

test('an owner sees how a role uses its overview once three of its people have, and never who', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1300 });
  await page.goto('/');
  // Research associates in the seed are assigned to no site of their own yet, and all of them read protocols.
  const editor = page.getByRole('dialog', { name: 'Change the overview: Protocol' });
  // Two of its people read a protocol's overview, and one of them opens a figure.
  const read = async (person: string, opens: boolean) => {
    await become(page, person);
    await openFromList(page, 'Protocol', 'PROT-31');
    await expect(panel(page).getByRole('button', { name: 'Why this overview' })).toBeVisible();
    if (opens) {
      await panel(page).locator('.pf-v6-c-card').filter({ hasText: 'Where do the contributions stand?' }).getByRole('button').first().click();
      await expect(panel(page).getByRole('button', { name: 'Why this overview' })).toHaveCount(0);
    }
    await page.keyboard.press('Escape');
  };
  const look = async () => {
    await become(page, 'Ben Okafor');
    await openFromList(page, 'Protocol', 'PROT-31');
    await panel(page).getByRole('button', { name: 'Why this overview' }).click();
    await panel(page).getByRole('button', { name: 'Change this overview' }).click();
    await editor.getByRole('combobox', { name: 'For the' }).selectOption({ label: 'Clinical Research Associate' });
  };
  await read('Luc', true);
  await read('Omar', false);
  await look();
  await expect(editor.getByText('How the Clinical Research Associate uses it is counted once three people have read it, and never for one person.')).toBeVisible();
  await editor.getByRole('button', { name: 'Cancel' }).click();

  await read('Priya', false);
  await look();
  await expect(editor.getByText(/^Used in 3 visits by three people or more\. Nobody went on to ask about it\.$/)).toBeVisible();
  await expect(editor.getByText(/^(Where do the contributions stand\? )?Opened in 1 of 3 visits$/).first()).toBeVisible();
  await expect(editor.getByText(/Lucía|Omar|Priya/)).toHaveCount(0);
  expect(await axeViolations(page, '.pf-v6-c-modal-box')).toEqual([]);
  await shot(page, 'overview-use');
});
