import { expect, test } from '@playwright/test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

// Design system spec, section 5.4: tested at 320px, md and xl, with an accessibility scan.
const require = createRequire(import.meta.url);
const componentsFile = JSON.parse(readFileSync(new URL('../../../packs/patternfly/catalog/components.json', import.meta.url), 'utf8')) as { components: { id: string }[] };
const axePath = require.resolve('axe-core/axe.min.js');

const widths = [
  { label: '320px', width: 320 },
  { label: 'md', width: 768 },
  { label: 'xl', width: 1200 },
];

const modes = ['light', 'dark'] as const;

for (const mode of modes) for (const { label, width } of widths) {
  test.describe(`catalog preview at ${label} in ${mode} mode`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((m) => localStorage.setItem('tapestry.appearance', m), mode);
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/#/catalog');
      await expect(page.getByRole('heading', { level: 1, name: 'Design system catalog' })).toBeVisible();
    });

    test('shows every component', async ({ page }) => {
      for (const { id } of componentsFile.components) {
        await expect(page.getByRole('heading', { level: 3, name: id, exact: true })).toBeVisible();
      }
    });

    test('never scrolls sideways', async ({ page }) => {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBe(0);
    });

    test('has no accessibility violations', async ({ page }) => {
      await page.addScriptTag({ path: axePath });
      const violations = await page.evaluate(async () => {
        const axe = (window as unknown as { axe: { run: (ctx: Document, opts: object) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
        const results = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } });
        return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
      });
      expect(violations).toEqual([]);
    });
  });
}

test('tooltip opens on keyboard focus', async ({ page }) => {
  await page.goto('/#/catalog');
  await expect(page.getByRole('heading', { level: 1, name: 'Design system catalog' })).toBeVisible();
  // The catalog is drawn again once the person's context loads, which can drop a focus that came first; focus again
  // until the page has settled.
  const button = page.getByRole('button', { name: 'Deadline' });
  await expect(async () => {
    await button.blur();
    await button.focus();
    await expect(page.getByRole('tooltip')).toHaveText('Expedited report due in 3 days', { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
});

test('the logo returns home from the catalog', async ({ page }) => {
  await page.goto('/#/catalog');
  await page.getByRole('link', { name: 'Medidata LS&H Ecosystem' }).click();
  await expect(page.getByRole('heading', { name: 'Design system catalog' })).toHaveCount(0);
});
