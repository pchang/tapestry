import { expect, test, type Page } from '@playwright/test';
import { paletteOf } from '@tapestry/core/design/palette';

// The Studio's journeys (spec/domain-studio.md, 4. Journeys), against a gateway server holding the Studio. The guides'
// model is a stand-in (e2e-studio/gateway.ts); everything else, the page, the gateway, the compiler, the combiner and the
// preview world, is the platform's own.
test.setTimeout(120_000);
test.describe.configure({ mode: 'serial' });

const STUDIO = '/worlds/studio/';

async function newDomainModel(page: Page, name: string) {
  await page.goto(STUDIO);
  await expect(page.getByRole('heading', { level: 1, name: /Ava/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('link', { name: /^Domain models/ }).first().click();
  await page.getByRole('button', { name: 'New Domain model' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByRole('textbox', { name: 'About' }).fill(`Our ${name.toLowerCase()} work.`);
  await page.getByRole('button', { name: 'Create' }).click();
}

/** Chooses one of the three ways in by its card, as a person does: the card is the radio button's label. */
async function chooseWay(page: Page, way: string) {
  await page.locator('.pf-v6-c-card').filter({ has: page.getByRole('heading', { name: way }) }).click();
  await expect(page.getByRole('radio', { name: way })).toBeChecked();
}

/** Three ways in (design system spec 5.1): Help me describe it, then Start. Nothing is asked of the guide before. */
async function helpMe(page: Page) {
  await expect(page.getByRole('heading', { name: 'How do you want to start?' })).toBeVisible({ timeout: 30_000 });
  await chooseWay(page, 'Help me describe it');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
}

/** Answers the guide's latest question, and waits for what comes next. */
async function answer(page: Page, text: string) {
  const box = page.getByRole('textbox', { name: 'Answer in your own words' });
  await box.fill(text);
  await box.press('Enter');
  await expect(page.getByText(text, { exact: true })).toBeVisible();
}

const things = 'We keep track of claims, policies and adjusters.';
const stages = 'A claim is open, then assessed, settled and closed, unless we deny it.';

test('S1: from words to a working application', async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await newDomainModel(page, 'Claims');

  // The next step after creating a domain model is to shape it; the count in the sidebar follows.
  await expect(page.getByText(/Created DM-\d+, a new domain model/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('link', { name: /^Domain models 1/ })).toBeVisible();
  await page.getByRole('button', { name: /^Shape the domain model DM-\d+$/ }).first().click();

  // Talk it through: the guide asks, one question at a time, with why.
  await expect(page.getByRole('heading', { level: 1, name: /Shape the domain model · DM-\d+/ })).toBeVisible({ timeout: 30_000 });
  await helpMe(page);
  await expect(page.getByText('What does your team keep track of?')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('The things come first.')).toBeVisible();
  // A large modal over the page, never in its place: it has a close button, and the Studio's navigation stays behind it.
  const talk = page.getByRole('dialog', { name: /Shape the domain model · DM-\d+/ });
  await expect(talk.getByRole('button', { name: 'Close' })).toBeVisible();
  await expect(talk.getByRole('button', { name: 'Minimize' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Domain models 1/, includeHidden: true })).toBeAttached();

  await answer(page, things);
  await expect(page.getByText('Which stages does a claim pass through, from first to last?')).toBeVisible({ timeout: 30_000 });
  await answer(page, stages);

  // The proposal reads part by part in her terms, each part with the sentence it came from; never as its form.
  await expect(page.getByRole('heading', { name: 'Review the proposal' })).toBeVisible({ timeout: 30_000 });
  for (const section of ['The world', 'The things', 'How they relate', 'The changes and their rules', 'Who does what', 'The people'])
    await expect(page.getByRole('heading', { name: section, exact: true })).toBeVisible();
  await expect(page.getByText('Status: open, then assessed, then settled, then closed; it can end early as denied.')).toBeVisible();
  await expect(page.getByText('Each claim is made under one policy, and is part of it.')).toBeVisible();
  await expect(page.locator('blockquote').filter({ hasText: stages })).toBeVisible();
  await expect(page.getByText('"label"')).toHaveCount(0);

  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByText(/Shape the domain model done on DM-\d+/).first()).toBeVisible({ timeout: 30_000 });
  // The outcome names the world rather than spelling out its description.
  await expect(page.getByText(/the world Claims, as reviewed/).first()).toBeVisible();
  await expect(page.getByText(/\{"world"/)).toHaveCount(0);

  // The version previews as a world of its own, in a new tab.
  await page.getByRole('button', { name: 'Claims', exact: true }).first().click();
  await expect(page.getByText('Status: drafted').first()).toBeVisible();
  await page.getByRole('tab', { name: /Domain model versions/ }).click();
  await page.getByRole('button', { name: /, drafted \d{4}-/ }).first().click();
  const [preview] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Preview' }).click()]);
  await preview.waitForURL(/\/worlds\/preview-[0-9a-f]{16}\//, { timeout: 60_000 });
  expect(await preview.evaluate(() => window.opener)).toBeNull();
  await preview.setViewportSize({ width: 1440, height: 1000 });

  // As an adjuster, she opens a claim and moves it to its next stage.
  await expect(preview.getByRole('heading', { level: 1, name: /Ava/ })).toBeVisible({ timeout: 30_000 });
  await preview.getByRole('button', { name: /^Profile/ }).click();
  await preview.getByRole('option', { name: /^Tomás Reyes/ }).click();
  await expect(preview.getByRole('heading', { level: 1, name: /Tomás/ })).toBeVisible({ timeout: 30_000 });
  await preview.getByRole('link', { name: /^Policies/ }).first().click();
  await preview.getByRole('button', { name: 'Harbor Bakery' }).click();
  await preview.getByRole('tab', { name: /Claims/ }).click();
  await preview.getByRole('button', { name: /Water damage/ }).first().click();
  await preview.getByRole('button', { name: 'Assess claim' }).first().click();
  const dialog = preview.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: /Assess claim CLM-1/ })).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Finding' }).fill('Burst pipe in the storeroom; covered.');
  await dialog.getByRole('button', { name: 'Assess claim' }).click();
  await expect(preview.getByText('Assess claim done on CLM-1').first()).toBeVisible({ timeout: 30_000 });
  await expect(preview.getByText('Status: assessed').first()).toBeVisible();
});

test('S3: a break in the middle, and the conversation is where she left it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await newDomainModel(page, 'Hiring');
  await expect(page.getByText(/Created DM-\d+, a new domain model/).first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: /^Shape the domain model DM-\d+$/ }).first().click();
  await helpMe(page);
  await expect(page.getByText('What does your team keep track of?')).toBeVisible({ timeout: 30_000 });
  await answer(page, things);
  await expect(page.getByText('Which stages does a claim pass through, from first to last?')).toBeVisible({ timeout: 30_000 });

  // She is called away; the page reloads. A reload never opens a process over the page (processes.ts):
  // the conversation comes back in the dock, with how far along it is, and restoring it opens it where it was.
  await page.reload();
  const dock = page.getByRole('region', { name: 'Processes set aside' });
  await expect(dock.getByText('1 question answered').first()).toBeVisible({ timeout: 30_000 });
  await dock.getByRole('button', { name: /^Shape the domain model DM-\d+$/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Shape the domain model · DM-\d+/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(things, { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Which stages does a claim pass through, from first to last?')).toBeVisible();

  // And she carries on where she was.
  await answer(page, stages);
  await expect(page.getByRole('heading', { name: 'Review the proposal' })).toBeVisible({ timeout: 30_000 });
});

/** A two-page PDF, enough of its structure for its pages to be counted. The platform never reads its text. */
function note(): Buffer {
  const pages = [3, 4].map((n) => `${n} 0 obj << /Type /Page /Parent 2 0 R >> endobj`);
  return Buffer.from(['%PDF-1.7', '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj', '2 0 obj << /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >> endobj', ...pages, '%%EOF'].join('\n'));
}

test('S4: from a document', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await newDomainModel(page, 'Fraud');
  await expect(page.getByText(/Created DM-\d+, a new domain model/).first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: /^Shape the domain model DM-\d+$/ }).first().click();

  // She uploads her note; anything but a PDF is refused, saying why.
  await expect(page.getByRole('heading', { name: 'How do you want to start?' })).toBeVisible({ timeout: 30_000 });
  await chooseWay(page, 'Upload a document');
  const draft = page.getByRole('button', { name: 'Draft it' });
  await expect(draft).toBeDisabled();
  await page.locator('input[type="file"]').setInputFiles({ name: 'fraud-note.pdf', mimeType: 'application/pdf', buffer: note() });
  await expect(page.getByText(/^fraud-note\.pdf, \d+ bytes$/)).toBeVisible();
  await draft.click();

  // The proposal comes back in one go, the three assumptions first.
  await expect(page.getByRole('heading', { name: 'Review the proposal' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('I have drafted it from fraud-note.pdf. Review it below, the assumptions first.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Not in your document' })).toBeVisible();
  await expect(page.getByText('Assumed', { exact: true })).toHaveCount(3);
  const accept = page.getByRole('button', { name: 'Accept', exact: true });
  await expect(accept).toBeDisabled();
  await expect(page.getByText('Accept or change each assumption first')).toBeVisible();

  // She accepts two and changes the third in a sentence.
  await page.getByRole('button', { name: 'Accept Example REF-1' }).click();
  await expect(page.getByText('Accepted', { exact: true })).toHaveCount(1, { timeout: 30_000 });
  await page.getByRole('button', { name: 'Accept Inès Okoro' }).click();
  await expect(page.getByText('Accepted', { exact: true })).toHaveCount(2, { timeout: 30_000 });
  await page.getByRole('button', { name: 'Change Referral' }).click();
  const closed = 'A referral is closed when the investigation ends, whatever it found.';
  await page.getByRole('textbox', { name: 'What Referral should be' }).fill(closed);
  await page.getByRole('button', { name: 'Change it' }).click();
  await expect(page.getByText('I have changed Referral as you said. Review it below.')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Change Referral' })).toHaveCount(0);

  // The rest cite their pages; then she accepts.
  await expect(page.locator('blockquote').filter({ hasText: 'Page 1: We look into referrals of suspicious claims.' }).first()).toBeVisible();
  await expect(page.locator('blockquote').filter({ hasText: closed })).toBeVisible();
  await expect(accept).toBeEnabled();
  await accept.click();
  await expect(page.getByText(/Shape the domain model done on DM-\d+/).first()).toBeVisible({ timeout: 30_000 });
});

/** Opens a domain model from its list and accepts it, confirming. */
async function acceptDomainModel(page: Page, name: string) {
  await page.goto(STUDIO);
  await page.getByRole('link', { name: /^Domain models/ }).first().click();
  await page.getByRole('button', { name, exact: true }).first().click();
  await page.locator('.app-object-panel').getByRole('button', { name: 'Accept the domain model' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Accept the domain model' }).click();
  await expect(page.getByText(/Accept the domain model done on DM-\d+/).first()).toBeVisible({ timeout: 30_000 });
}

test('S5: joining two areas', async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  // Claims handling and fraud referrals, each shaped and accepted, so the journey stands on its own.
  for (const [name, things, stages] of [
    ['Claims handling', 'We keep track of claims, policies and adjusters.', 'A claim is open, then assessed, settled and closed, unless we deny it.'],
    ['Fraud', 'We look into referrals of suspicious claims.', 'A referral is open, then investigating, until it is closed.'],
  ]) {
    await newDomainModel(page, name);
    await page.getByRole('button', { name: /^Shape the domain model DM-\d+$/ }).first().click();
    await helpMe(page);
    await expect(page.getByText('What does your team keep track of?')).toBeVisible({ timeout: 30_000 });
    await answer(page, things);
    await expect(page.getByText('Which stages does a claim pass through, from first to last?')).toBeVisible({ timeout: 30_000 });
    await answer(page, stages);
    await expect(page.getByRole('heading', { name: 'Review the proposal' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Accept' }).click();
    await expect(page.getByText(/Shape the domain model done on DM-\d+/).first()).toBeVisible({ timeout: 30_000 });
    await acceptDomainModel(page, name);
  }

  // A world model joining the two: the versions it may join are offered as checkboxes, one each.
  await page.goto(STUDIO);
  await page.getByRole('link', { name: /^World models/ }).first().click();
  await page.getByRole('button', { name: 'New World model' }).click();
  const form = page.getByRole('dialog');
  await form.getByRole('textbox', { name: 'Name' }).fill('Claims operation');
  await form.getByRole('textbox', { name: 'About' }).fill('Claims and the fraud they sometimes hide.');
  const versions = form.getByRole('group', { name: /Domain model versions/ }).getByRole('checkbox');
  await expect(versions).toHaveCount(2);
  for (const box of await versions.all()) await box.check();
  await form.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByText(/Created WM-\d+, a new world model/).first()).toBeVisible({ timeout: 30_000 });

  // Shape the joins: one question, then the joins read part by part, in her terms.
  await page.getByRole('button', { name: /^Shape the joins WM-\d+$/ }).first().click();
  await helpMe(page);
  await expect(page.getByText('Is a claim in claims handling the same claim that fraud refers to?')).toBeVisible({ timeout: 30_000 });
  const same = 'Yes, it is the same claim in both.';
  await answer(page, same);
  await expect(page.getByRole('heading', { name: 'Review the proposal' })).toBeVisible({ timeout: 30_000 });
  for (const section of ['The world', 'One thing in both', 'Working across areas']) await expect(page.getByRole('heading', { name: section, exact: true })).toBeVisible();
  await expect(page.getByText('The Claim of Claims and the Claim of Fraud are one thing, called Claim.')).toBeVisible();
  await expect(page.getByText('Also sees Referral.')).toBeVisible();
  await expect(page.getByText('"same"')).toHaveCount(0);
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByText(/Shape the joins done on WM-\d+/).first()).toBeVisible({ timeout: 30_000 });

  // The version previews as one world, joined: the adjuster sees referrals.
  await page.getByRole('button', { name: 'Claims operation', exact: true }).first().click();
  await page.getByRole('tab', { name: /World model versions/ }).click();
  await page.getByRole('button', { name: /, drafted \d{4}-/ }).first().click();
  const [preview] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Preview' }).click()]);
  await preview.waitForURL(/\/worlds\/preview-[0-9a-f]{16}\//, { timeout: 60_000 });
  await preview.setViewportSize({ width: 1440, height: 1000 });
  await expect(preview.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 });
  await preview.getByRole('button', { name: /^Profile/ }).click();
  await preview.getByRole('option', { name: /^Tomás Reyes/ }).click();
  await expect(preview.getByRole('heading', { level: 1, name: /Tomás/ })).toBeVisible({ timeout: 30_000 });
  await expect(preview.getByRole('link', { name: 'Referrals 1 referral' })).toBeVisible();
});

test('S6: a look of her own', async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  // S5's world model, accepted, so a project may use its current version.
  await page.goto(STUDIO);
  await page.getByRole('link', { name: /^World models/ }).first().click();
  await page.getByRole('button', { name: 'Claims operation', exact: true }).first().click();
  await page.locator('.app-object-panel').getByRole('button', { name: 'Accept the world model' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Accept the world model' }).click();
  await expect(page.getByText(/Accept the world model done on WM-\d+/).first()).toBeVisible({ timeout: 30_000 });

  // A variation: the form is beside a sample of the look, in light and dark mode.
  await page.goto(STUDIO);
  await page.getByRole('link', { name: /^Design system variations/ }).first().click();
  await page.getByRole('button', { name: 'New Design system variation' }).click();
  const form = page.getByRole('dialog');
  await form.getByRole('textbox', { name: 'Name', exact: true }).fill('Northwind');
  await form.getByRole('textbox', { name: 'Product name' }).fill('Northwind Claims');
  await expect(form.getByRole('heading', { name: 'How it looks' })).toBeVisible();
  const light = form.frameLocator('iframe[title="A sample in this look, in light mode"]');
  const darkSample = form.frameLocator('iframe[title="A sample in this look, in dark mode"]');
  await expect(light.getByRole('heading', { name: 'Northwind Claims' })).toBeAttached();
  await expect(darkSample.locator('html.pf-v6-theme-dark')).toBeAttached();

  // A teal too light on white is refused, naming the pairs, with a darker teal offered; she takes it.
  const color = form.getByRole('textbox', { name: 'Brand color' });
  await color.fill('#2EC4B6');
  await expect(color).toHaveAttribute('aria-invalid', 'true');
  await expect(form.getByText(/^#2EC4B6 is too light: the color against white is 2\.\d\d:1, under 4\.5:1/)).toBeVisible();
  const use = form.getByRole('button', { name: /^Use #[0-9A-F]{6}$/ });
  const nearest = (await use.textContent())!.replace('Use ', '').toLowerCase();
  await use.click();
  await expect(color).toHaveValue(nearest);
  await expect(color).not.toHaveAttribute('aria-invalid', 'true');

  // Round corners and roomy density: the sample changes as they are chosen.
  const radius = () => light.locator('html').evaluate((html) => getComputedStyle(html).getPropertyValue('--pf-t--global--border--radius--300').trim());
  await expect.poll(radius).toBe('16px');
  for (const choice of ['Inter', 'Round', 'Roomy', 'Translucent']) await form.getByRole('radio', { name: choice, exact: true }).check();
  await expect.poll(radius).toBe('24px');
  const brand = (frame: typeof light) => frame.locator('html').evaluate((html) => getComputedStyle(html).getPropertyValue('--pf-t--global--color--brand--default').trim().toLowerCase());
  await expect.poll(() => brand(light)).toBe(nearest);
  await expect.poll(() => brand(darkSample)).toBe(paletteOf(nearest).dark100);
  await page.screenshot({ path: 'test-results/s6-variation-form.png' });
  await form.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByText(/Created DSV-\d+, a new design system variation/).first()).toBeVisible({ timeout: 30_000 });

  // A project from the world model's current version, in that variation.
  await page.goto(STUDIO);
  await page.getByRole('link', { name: /^Projects/ }).first().click();
  await page.getByRole('button', { name: 'New Project' }).click();
  const project = page.getByRole('dialog');
  await project.getByRole('textbox', { name: 'Name', exact: true }).fill('Northwind claims desk');
  await project.getByRole('textbox', { name: 'About' }).fill('Claims and fraud, for Northwind.');
  await project.getByRole('combobox', { name: 'World model version' }).selectOption({ index: 1 });
  await project.getByRole('combobox', { name: 'Design system variation' }).selectOption({ label: 'DSV-1 · Northwind' });
  await project.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByText(/Created PRJ-\d+, a new project/).first()).toBeVisible({ timeout: 30_000 });

  // Its preview is in its look: the product name in the masthead, and the brand color she took.
  await page.getByRole('button', { name: 'Northwind claims desk', exact: true }).first().click();
  const [preview] = await Promise.all([context.waitForEvent('page'), page.locator('.app-object-panel').getByRole('button', { name: 'Preview' }).click()]);
  await preview.waitForURL(/\/worlds\/preview-[0-9a-f]{16}\//, { timeout: 60_000 });
  await preview.setViewportSize({ width: 1440, height: 1000 });
  await expect(preview.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 });
  await expect(preview.getByRole('banner').getByText('Northwind Claims')).toBeVisible();
  await expect(preview.locator('html[data-look]')).toBeAttached();
  const previewBrand = () => preview.locator('html').evaluate((html) => getComputedStyle(html).getPropertyValue('--pf-t--global--color--brand--default').trim().toLowerCase());
  // In light mode the brand is the color she took; in dark mode, the lighter step derived from it.
  const dark = await preview.locator('html').evaluate((html) => html.classList.contains('pf-v6-theme-dark'));
  await expect.poll(previewBrand).toBe(dark ? paletteOf(nearest).dark100 : nearest);
  await preview.screenshot({ path: 'test-results/s6-preview.png' });
});
