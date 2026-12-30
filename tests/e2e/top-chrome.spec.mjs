// PR-10 — compressed top chrome.
//
// The standalone .persona-hero strip is gone. The active persona's
// avatar + name + tagline now live inside the topbar's left edge
// (#topbar-persona). The synthetic disclaimer is a 4 px stripe at the
// page top plus a "SYNTHETIC ⓘ" chip in the topbar's run-state area;
// clicking the chip opens a popover with the full text; Esc closes it.
//
// EXP-22 regression guard: clicking the chip (which is the new
// dismissable affordance equivalent) must NOT write to localStorage —
// the previous .banner localStorage carve-out is removed.

import { test, expect, loadPersona, openPhonePersonas } from './_fixtures.mjs';

test.describe('top chrome compression (PR-10)', () => {
  test('topbar carries the active persona slot, no standalone hero', async ({ page }) => {
    await loadPersona(page, { persona: 'gig_variable_income' });
    // The persona name is rendered inside #topbar-persona-name.
    const name = page.locator('#topbar-persona-name');
    await expect(name).toBeVisible();
    await expect(name).toContainText('Priya');
    // Standalone hero is gone.
    await expect(page.locator('#persona-hero')).toHaveCount(0);
    await expect(page.locator('.persona-hero')).toHaveCount(0);
  });

  test('topbar persona refreshes on persona-card click', async ({ page }) => {
    await loadPersona(page, { persona: 'salaried_expat_mid' });
    await expect(page.locator('#topbar-persona-name')).toContainText('Sara');
    // PR-11 — the dropdown is gone; persona switching is driven solely by
    // clicking a card in the left-pane persona library.
    await openPhonePersonas(page);
    await page.locator('.persona-card[data-persona-id="hnw_multicurrency"]').click();
    await expect(page.locator('#topbar-persona-name')).toContainText('Layla');
  });

  test('persona dropdown is removed (PR-11)', async ({ page }) => {
    await loadPersona(page);
    await expect(page.locator('#persona-select')).toHaveCount(0);
    // The persona showcase still renders inside .controls-scenario so the
    // merged pill stays intact.
    await expect(page.locator('.controls-scenario #topbar-persona')).toBeVisible();
  });

  test('SYNTHETIC chip opens and closes the disclaimer popover', async ({ page }) => {
    await loadPersona(page);
    const chip = page.locator('#banner-chip');
    await expect(chip).toBeVisible();
    await expect(chip).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#banner-popover')).toBeHidden();

    await chip.click();
    await expect(chip).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#banner-popover')).toBeVisible();
    await expect(page.locator('#banner-popover')).toContainText('UAE Open Finance Standards v2.1');

    // Esc closes.
    await page.keyboard.press('Escape');
    await expect(page.locator('#banner-popover')).toBeHidden();
    await expect(chip).toHaveAttribute('aria-expanded', 'false');
  });

  test('SYNTHETIC popover moves focus in on open + returns it on close (PR-16 Greptile P1)', async ({
    page,
  }) => {
    await loadPersona(page);
    await page.locator('#banner-chip').focus();
    await page.locator('#banner-chip').click();
    await expect(page.locator('#banner-popover')).toBeVisible();
    // Focus is on the dialog node so screen readers announce its
    // content; ARIA APG dialog pattern requirement.
    const insideId = await page.evaluate(() => document.activeElement?.id ?? '');
    expect(insideId).toBe('banner-popover');
    // aria-modal is set so virtual-cursor navigation can't escape the dialog.
    await expect(page.locator('#banner-popover')).toHaveAttribute('aria-modal', 'true');
    // Esc closes and focus returns to the chip trigger.
    await page.keyboard.press('Escape');
    await expect(page.locator('#banner-popover')).toBeHidden();
    const focusedId = await page.evaluate(() => document.activeElement?.id ?? '');
    expect(focusedId).toBe('banner-chip');
  });

  test('thin synthetic stripe is at the page top, always visible', async ({ page }) => {
    await loadPersona(page);
    const stripe = page.locator('.banner-stripe');
    await expect(stripe).toBeVisible();
    const height = await stripe.evaluate((el) => el.getBoundingClientRect().height);
    expect(height).toBeLessThanOrEqual(6);
    expect(height).toBeGreaterThanOrEqual(2);
  });

  test('opening the SYNTHETIC popover writes nothing to storage (EXP-22)', async ({
    page,
    context,
  }) => {
    await loadPersona(page);
    await page.locator('#banner-chip').click();
    await expect(page.locator('#banner-popover')).toBeVisible();
    await page.keyboard.press('Escape');
    const ls = await page.evaluate(() => Object.keys(window.localStorage));
    const ss = await page.evaluate(() => Object.keys(window.sessionStorage));
    expect(ls).toEqual([]);
    expect(ss).toEqual([]);
    const cookies = await context.cookies('http://127.0.0.1:8765');
    expect(cookies).toEqual([]);
  });

  test('top menu stays locked to the viewport — the document never scrolls it off (iPad Safari guard)', async ({
    page,
  }) => {
    // iPad-landscape-ish viewport, deliberately short so the chrome + panes
    // would overflow a naive 100vh shell. The app shell is sized to the
    // visible viewport (svh / -webkit-fill-available, with 100vh fallback)
    // and locked with overflow:hidden, so the document itself must not gain
    // a vertical scroll that could push the top menu off-screen — the
    // failure mode reported on iPadOS Safari, where 100vh resolves to the
    // larger toolbar-retracted viewport.
    await page.setViewportSize({ width: 1024, height: 690 });
    await loadPersona(page);

    const topbar = page.locator('.topbar');
    await expect(topbar).toBeVisible();
    // The locked chrome sits flush against the top edge of the viewport.
    // The slim 4px .banner-stripe is the first element in the flex column,
    // so it — not the top menu — is what hugs y=0; the top menu sits
    // immediately beneath it. Capture the menu's resting offset so we can
    // assert it never moves, regardless of the stripe's height.
    const stripeTop = await page
      .locator('.banner-stripe')
      .evaluate((el) => el.getBoundingClientRect().top);
    expect(stripeTop).toBe(0);
    const top = await topbar.evaluate((el) => el.getBoundingClientRect().top);

    // The page (document) carries no vertical scroll — the locked chrome
    // fits within the visible area, so there is nothing to scroll.
    const overflow = await page.evaluate(() => {
      const el = document.scrollingElement || document.documentElement;
      return {
        scroll: el.scrollHeight - el.clientHeight,
        bodyOverflowY: getComputedStyle(document.body).overflowY,
      };
    });
    expect(overflow.scroll).toBeLessThanOrEqual(1);
    expect(overflow.bodyOverflowY).toBe('hidden');

    // Even if a scroll is forced, the chrome cannot be dragged away — the
    // top menu stays exactly where it was, locked to the viewport.
    await page.evaluate(() => window.scrollTo(0, 600));
    const topAfter = await topbar.evaluate((el) => el.getBoundingClientRect().top);
    expect(topAfter).toBe(top);
    const scrollY = await page.evaluate(() => window.scrollY);
    expect(scrollY).toBe(0);
  });

  test('attribution is in the site bar and footer, not repeated in the topbar', async ({
    page,
  }) => {
    await loadPersona(page);
    await expect(page.locator('.site-bar')).toContainText('Data Sandbox');
    const footer = page.locator('footer.footer');
    await expect(footer).toContainText('Open Finance Data Sandbox');
    await expect(footer).toContainText('OpenFinance-OS Commons');
    await expect(page.locator('.topbar-attribution')).toHaveCount(0);
    await expect(page.locator('.brand')).toHaveCount(0);
  });
});
