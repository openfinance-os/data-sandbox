// Phone layout (≤760 px): the persona library and endpoint tree collapse into
// one-line disclosures so the first payload sits under the controls, not
// ~1,350 px down the page, and nothing widens the document.

import { test, expect, loadPersona } from './_fixtures.mjs';

test.describe('phone layout', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
  });

  test('payload starts within the first screen and a half', async ({ page }) => {
    await loadPersona(page);
    await expect(page.locator('#phone-persona-toggle')).toBeVisible();
    await expect(page.locator('#persona-list')).toBeHidden();
    await expect(page.locator('#nav-tree')).toBeHidden();
    await expect(page.locator('#phone-persona-current')).toContainText('Sara');
    const top = await page
      .locator('#payload-body')
      .evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    expect(top).toBeLessThan(900);
  });

  test('picking a customer closes the list and updates the label', async ({ page }) => {
    await loadPersona(page);
    const toggle = page.locator('#phone-persona-toggle');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#persona-list')).toBeVisible();
    await page.locator('.persona-card', { hasText: 'Domestic Worker' }).first().click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#persona-list')).toBeHidden();
    await expect(page.locator('#phone-persona-current')).toContainText('Domestic Worker');
  });

  test('picking an endpoint closes the tree; no horizontal overflow', async ({ page }) => {
    await loadPersona(page, { endpoint: '/transactions' });
    await expect(page.locator('#nav-tree')).toBeHidden();
    await expect(page.locator('#phone-nav-current')).toContainText('/transactions');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('seed and language fold behind one toggle', async ({ page }) => {
    await loadPersona(page);
    await expect(page.locator('#seed-input')).toBeHidden();
    await page.locator('#phone-settings-toggle').click();
    await expect(page.locator('#seed-input')).toBeVisible();
    await expect(page.locator('#phone-settings-toggle')).toHaveAttribute('aria-expanded', 'true');
  });

  test('compare row stays hidden until compare is switched on', async ({ page }) => {
    await loadPersona(page);
    await expect(page.locator('#lfi-compare-row')).toBeHidden();
  });

  test('desktop keeps the three panes and hides the phone toggles', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await loadPersona(page);
    await expect(page.locator('#phone-persona-toggle')).toBeHidden();
    await expect(page.locator('#persona-list')).toBeVisible();
    await expect(page.locator('#nav-tree')).toBeVisible();
    await expect(page.locator('#lfi-compare-row')).toBeHidden();
  });
});
