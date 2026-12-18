import { expect, test, type Page } from '@playwright/test';

// The Studio's journeys (spec/domain-studio.md, 4. Journeys), against a gateway server holding the Studio. The guide's
// model is a stand-in that asks two questions and proposes the claims world (e2e-studio/gateway.ts); everything else, the
// page, the gateway, the compiler and the preview world, is the platform's own.
test.setTimeout(120_000);
test.describe.configure({ mode: 'serial' });

const STUDIO = '/worlds/studio/';

async function newProject(page: Page, name: string) {
  await page.goto(STUDIO);
  await expect(page.getByRole('heading', { level: 1, name: /Ava/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('link', { name: /^Projects/ }).click();
  await page.getByRole('button', { name: 'New Project' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByRole('textbox', { name: 'About' }).fill(`Our ${name.toLowerCase()} work.`);
  await page.getByRole('button', { name: 'Create' }).click();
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
  await newProject(page, 'Claims');

  // Creating the project creates its world model, and the next step is to shape it; the count in the sidebar follows.
  await expect(page.getByText(/Created PRJ-\d+, a new project/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('link', { name: /^Projects 1/ })).toBeVisible();
  await page.getByRole('button', { name: /^Shape the world model WM-\d+$/ }).first().click();

  // Talk it through: the guide asks, one question at a time, with why.
  await expect(page.getByRole('heading', { level: 1, name: /Shape the world model · WM-\d+/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('What does your team keep track of?')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('The things come first.')).toBeVisible();
  // The page starts where its content does, never cut off at its start.
  const heading = await page.getByRole('heading', { level: 1, name: /Shape the world model/ }).boundingBox();
  const content = await page.locator('.app-talk').boundingBox();
  expect(heading!.x).toBeGreaterThanOrEqual(content!.x);
  expect(content!.x).toBeGreaterThan(290);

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
  await expect(page.getByText(/Shape the world model done on WM-\d+/).first()).toBeVisible({ timeout: 30_000 });
  // The outcome names the world rather than spelling out its description.
  await expect(page.getByText(/the world Claims, as reviewed/).first()).toBeVisible();
  await expect(page.getByText(/\{"world"/)).toHaveCount(0);

  // The version previews as a world of its own, in a new tab.
  await page.getByRole('button', { name: 'Claims', exact: true }).click();
  await page.getByRole('tab', { name: /World models/ }).click();
  await page.getByRole('button', { name: /World model of Claims/ }).first().click();
  await expect(page.getByText('Status: drafted').first()).toBeVisible();
  await page.getByRole('tab', { name: /World model versions/ }).click();
  await page.getByRole('button', { name: /^Drafted/ }).first().click();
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
  await newProject(page, 'Hiring');
  await expect(page.getByText(/Created PRJ-\d+, a new project/).first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: /^Shape the world model WM-\d+$/ }).first().click();
  await expect(page.getByText('What does your team keep track of?')).toBeVisible({ timeout: 30_000 });
  await answer(page, things);
  await expect(page.getByText('Which stages does a claim pass through, from first to last?')).toBeVisible({ timeout: 30_000 });

  // She is called away; the page reloads. A reload never opens a process over the page (processes.ts):
  // the conversation comes back in the dock, with how far along it is, and restoring it opens it where it was.
  await page.reload();
  const dock = page.getByRole('region', { name: 'Processes set aside' });
  await expect(dock.getByText('1 question answered').first()).toBeVisible({ timeout: 30_000 });
  await dock.getByRole('button', { name: /^Shape the world model WM-\d+$/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Shape the world model · WM-\d+/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(things, { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Which stages does a claim pass through, from first to last?')).toBeVisible();

  // And she carries on where she was.
  await answer(page, stages);
  await expect(page.getByRole('heading', { name: 'Review the proposal' })).toBeVisible({ timeout: 30_000 });
});
