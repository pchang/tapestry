import { expect, test, type Page } from '@playwright/test';
import { cardFor, eyebrow } from './cards';

// J14 and J15: next steps and work handed on, where the person is (platform spec 5.4 Next steps, design system spec "After
// every commit"). The in-page gateway has no model, so the steps are what the change opened, in To do order.
test.setTimeout(120_000);

async function openTodo(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: /Chloé/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('main').getByRole('heading', { level: 2 }).first()).toBeVisible({ timeout: 30_000 });
}

test('J14: triage offers Assess, and Assess offers the expedited report, where the person is', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openTodo(page);

  await cardFor(page, 'SC-004').getByRole('button', { name: 'Triage' }).click();
  let dialog = page.getByRole('dialog', { name: 'Triage SC-004' });
  await dialog.getByRole('radiogroup', { name: 'Seriousness' }).getByLabel('serious', { exact: true }).check();
  await dialog.getByRole('radiogroup', { name: 'Expectedness' }).getByLabel('unexpected').check();
  await dialog.getByRole('button', { name: 'Triage' }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText('Triage done on SC-004')).toBeVisible();
  await expect(page.getByText('Next steps', { exact: true })).toBeVisible();
  const assess = page.getByRole('button', { name: 'Assess SC-004' });
  await expect(assess).toBeVisible();
  await expect(page.getByText('Workflow is now triaged')).toBeVisible();
  // No model chose these, so nothing claims to be suggested by AI.
  await expect(page.getByText('Suggested by AI')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/next-steps-after-triage.png' });

  await assess.click();
  dialog = page.getByRole('dialog', { name: 'Assess SC-004' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('radiogroup', { name: 'Causality' }).getByLabel('probable', { exact: true }).check();
  await dialog.getByRole('button', { name: 'Assess' }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText('Assess done on SC-004')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Prepare expedited report SC-004' })).toBeVisible();
  await page.screenshot({ path: 'test-results/next-steps-after-assess.png' });

  // Preparing the report creates a submission; sending it for review is offered on it.
  await page.getByRole('button', { name: 'Prepare expedited report SC-004' }).click();
  dialog = page.getByRole('dialog', { name: 'Prepare expedited report SC-004' });
  await dialog.getByRole('button', { name: 'Prepare expedited report' }).click();
  await expect(dialog).toBeHidden();
  const send = page.getByRole('button', { name: /^Send for review Submission-\d+$/ });
  await expect(send).toBeVisible();
  const submission = (await send.textContent())!.replace('Send for review ', '');

  // Once it is with Dev for review, nothing is offered to Chloé: Handed on says where it went and why it is not hers.
  await send.click();
  dialog = page.getByRole('dialog', { name: `Send for review ${submission}` });
  await dialog.getByLabel('Reviewer').selectOption({ label: 'Dev Raman' });
  await dialog.getByRole('button', { name: 'Send for review' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(`Send for review done on ${submission}`)).toBeVisible();
  await expect(page.getByText('Handed on', { exact: true })).toBeVisible();
  await expect(page.getByText(`Submit ${submission} · with Dev Raman, the reviewer you named`)).toBeVisible();
  await expect(page.getByText('Prepared by you, so someone else must submit it')).toBeVisible();
  await expect(page.getByText('Next steps', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: `Submit ${submission}` })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/next-steps-handed-on.png' });
});

async function actAs(page: Page, person: string) {
  await page.getByRole('button', { name: /^Profile/ }).click();
  await page.getByRole('option', { name: new RegExp(`^${person}`) }).click();
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: new RegExp(person.split(' ')[0]) })).toBeVisible({ timeout: 30_000 });
}

test('J15: a new patient offers Add Visit, which opens the visit form inside it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openTodo(page);
  await actAs(page, 'Sam Whitfield');
  await page.goto('/#/type/Study');
  await page.getByRole('main').locator('.pf-v6-c-card').filter({ has: eyebrow(page, 'ST-01') }).locator('.pf-v6-c-card__body').click({ position: { x: 4, y: 4 } });
  const panel = page.locator('.app-object-panel');
  await panel.getByRole('tab', { name: /^Patients/ }).click();
  await panel.getByRole('button', { name: 'Add Patient' }).click();

  let dialog = page.getByRole('dialog', { name: 'New Patient' });
  await expect(dialog.getByText(/^In ST-01/)).toBeVisible();
  const site = dialog.getByLabel('Site');
  await site.selectOption({ index: 1 });
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });

  // The new patient holds nothing yet: Consent, which it opened, then Add Visit inside it.
  // The outcome shows in the panel, where Sam is.
  const add = panel.getByRole('button', { name: /^Add Visit to Patient-\d+$/ });
  await expect(add).toBeVisible();
  const patient = (await add.textContent())!.replace('Add Visit to ', '');
  await expect(panel.getByRole('button', { name: `Consent ${patient}` })).toBeVisible();
  await expect(panel.getByText(`${patient} was just created`).first()).toBeVisible();
  await expect(panel.getByText('Handed on', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/next-steps-add-visit.png' });

  await add.click();
  dialog = page.getByRole('dialog', { name: 'New Visit' });
  await expect(dialog.getByText(new RegExp(`^In ${patient}`))).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Visit' }).fill('Screening visit');
  await expect(dialog.getByText('What will be created')).toBeVisible();
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
});
