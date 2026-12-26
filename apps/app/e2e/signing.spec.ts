import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { eyebrow } from './cards';

// Several signers make one commit (platform spec 3.3, The notary practice; design system spec 5.1 and 4.4), on the life
// sciences template's Approve protocol: a Clinical Data Manager starts and signs, then a Clinical Scientist signs or declines.
test.setTimeout(120_000);
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

async function as(page: Page, name: string) {
  await page.getByRole('button', { name: /^Profile/ }).click();
  await page.getByRole('option', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Your work' })).toBeVisible({ timeout: 30_000 });
}
const card = (page: Page, id: string) => page.getByRole('main').locator('.pf-v6-c-card').filter({ has: eyebrow(page, id) });

/** Ben sends PROT-3 for review, approves it and signs first. */
async function firstSignature(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await as(page, 'Ben Okafor');
  await card(page, 'PROT-3').getByRole('button', { name: 'Send protocol for review' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Send protocol for review' }).click();
  await card(page, 'PROT-3').getByRole('button', { name: 'Approve protocol' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Next' }).click();
  await expect(dialog.getByText('Signs after you')).toBeVisible();
  await expect(dialog.getByText('Nothing changes until the last of them has signed.')).toBeVisible();
  await dialog.getByLabel('Type your full name to sign').fill('Ben Okafor');
  await dialog.getByRole('button', { name: 'Approve protocol' }).click();
  await expect(page.getByText('Signed. SigningRequest-1 waits for the Clinical Scientist to sign')).toBeVisible();
  await expect(page.getByText('Nothing has changed yet.', { exact: false })).toBeVisible();
}

test('a change waits on the next signer’s To do, and is made when they sign', async ({ page }) => {
  await firstSignature(page);
  await as(page, 'Nadia Haddad');
  const request = card(page, 'SigningRequest-1');
  await expect(request).toBeVisible();

  // Its page: who has signed, who has not, and no accessibility violations.
  await request.getByRole('button', { name: /Approve protocol on/ }).click();
  const panel = page.locator('.app-object-panel');
  await expect(panel.getByRole('heading', { level: 3, name: 'Signatures' })).toBeVisible();
  await expect(panel.getByText('Waiting for the Clinical Scientist')).toBeVisible();
  await page.addScriptTag({ path: axePath });
  const violations = await page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (ctx: string, opts: object) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
    const results = await axe.run('.app-object-panel', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } });
    return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  });
  expect(violations).toEqual([]);

  await panel.getByRole('button', { name: 'Sign', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('PROT-2', { exact: false }).first()).toBeVisible();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await expect(dialog.getByText('Signed already')).toBeVisible();
  await expect(dialog.getByText(/^Ben Okafor, /)).toBeVisible();
  await expect(dialog.getByText('Approval: I approve the scientific design of this protocol version.')).toBeVisible();
  await dialog.getByLabel('Type your full name to sign').fill('Nadia Haddad');
  await dialog.getByRole('button', { name: 'Sign', exact: true }).last().click();
  await expect(panel.getByText('SigningRequest-1 signed by everyone, and the change to PROT-3 is made')).toBeVisible();
  await expect(panel.getByText('Signed by: Ben Okafor, Nadia Haddad (development signatures, not valid)')).toBeVisible();
});

test('the next signer can decline with a reason', async ({ page }) => {
  await firstSignature(page);
  await as(page, 'Nadia Haddad');
  await card(page, 'SigningRequest-1').getByRole('button', { name: /Approve protocol on/ }).click();
  const panel = page.locator('.app-object-panel');
  await panel.getByRole('button', { name: 'Decline to sign' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Why' }).fill('The washout is too short');
  await dialog.getByRole('button', { name: 'Decline to sign' }).click();
  await expect(panel.getByText('The washout is too short')).toBeVisible();
});
