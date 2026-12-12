import { expect, test } from '@playwright/test';

// Profile's list of people, grouped by the work domain each person's first role is mainly in, each listed once with every
// role they hold (design system spec 4.1, Profile; platform spec 3.3, Many hats).
test('the persona list is grouped by domain, and choosing someone still opens their Home', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: 'Your work' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: /^Profile/ }).click();
  for (const domain of ['Clinical Development', 'Design and Plan', 'Safety and Regulatory', 'Scientific Innovation', 'Access', 'Structure']) {
    await expect(page.getByRole('listbox', { name: new RegExp(`: ${domain}$`) })).toBeVisible();
  }
  await expect(page.getByRole('listbox', { name: /: Structure$/ }).getByRole('option', { name: /^Noor Rahman/ })).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/profile-groups.png' });
  await page.getByRole('listbox', { name: /: Design and Plan$/ }).getByRole('option', { name: /^Marcus Bell/ }).click();
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: /Marcus/ })).toBeVisible({ timeout: 30_000 });
});

test('a person with two roles is listed once, and acts with both: no role to choose', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: 'Your work' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: /^Profile/ }).click();
  const rosa = page.getByRole('option', { name: /^Rosa Ferreira/ });
  await expect(rosa).toHaveCount(1);
  await expect(rosa).toContainText('Clinical Scientist and Medical Writer');
  await rosa.click();
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: /Rosa/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Profile: Rosa Ferreira, Clinical Scientist and Medical Writer' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText(/you as Clinical Scientist and Medical Writer/);
});
