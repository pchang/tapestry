// The object panel's surface and top bar (design system spec 1, Translucent surfaces, and 4.4, Top bar).
import { expect, test } from '@playwright/test';
import { cardFor } from './cards';

test('the panel is glass, and its top bar stays in reach while the object scrolls beneath it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  await page.goto('/');
  await cardFor(page, 'SC-004').locator('.pf-v6-c-card__body').first().click({ position: { x: 4, y: 4 } });
  const panel = page.locator('.app-object-panel');
  const heading = panel.getByRole('heading', { level: 2 }).first();
  await expect(heading).toBeVisible();
  const surface = await panel.evaluate((el) => {
    const style = getComputedStyle(el);
    return { color: style.backgroundColor, blur: style.backdropFilter };
  });
  expect(surface.blur).toContain('blur');
  expect(surface.color).toMatch(/\/ 0\.72\)$/);

  const close = panel.getByRole('button', { name: 'Close', exact: true });
  // Its place in the panel, which may itself still be sliding in.
  const place = async () => (await close.boundingBox())!.y - (await panel.boundingBox())!.y;
  const before = await place();
  await panel.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  await expect(heading).not.toBeInViewport();
  expect(await place()).toBeCloseTo(before, 0);
  // Nothing of the object shows above the bar.
  const gap = await panel.evaluate((el) => el.querySelector('.app-object-panel__head')!.getBoundingClientRect().top - el.getBoundingClientRect().top);
  expect(gap).toBeLessThanOrEqual(1);
  await close.click();
  await expect(panel.getByRole('heading', { level: 2 })).toHaveCount(0);
});

test('a list bar in the panel sticks just below the top bar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 400 });
  await page.goto('/');
  await cardFor(page, 'SC-004').locator('.pf-v6-c-card__body').first().click({ position: { x: 4, y: 4 } });
  const panel = page.locator('.app-object-panel');
  await panel.getByRole('tab', { name: /^Products/ }).click();
  const bar = panel.locator('.pf-v6-c-toolbar.pf-m-sticky');
  await expect(bar).toBeVisible();
  await expect(bar).not.toHaveClass(/app-is-stuck/);
  // Down to the list's end, so the bar has met the top.
  await panel.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  await expect(bar).toHaveClass(/app-is-stuck/);
  const head = (await panel.locator('.app-object-panel__head').boundingBox())!;
  const top = (await bar.boundingBox())!.y;
  expect(Math.abs(top - (head.y + head.height))).toBeLessThanOrEqual(1);
});
