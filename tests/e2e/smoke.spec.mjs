// Phase 0 e2e smoke + a11y. Loads the sandbox, asserts the persona list and
// payload table render, switches to the transactions endpoint and asserts the
// row count, then runs axe-core (EXP-23 acceptance gate).
//
// Console / pageerror catcher is provided globally by `_fixtures.mjs` — any
// console error fails the test.

import { test, expect, loadPersona, openPhoneNav, openPhonePersonas } from './_fixtures.mjs';
import AxeBuilder from '@axe-core/playwright';

test('renders Sara, switches endpoints, no console errors, axe-clean', async ({ page }) => {
  await page.goto('/src/index.html');

  // PR #2 — tour auto-launches on cold landing; dismiss it so the rest
  // of the test interacts with the navigator unobstructed.
  await expect(page.locator('#tour-overlay .tour-skip')).toBeVisible();
  await page.locator('#tour-overlay .tour-skip').click();
  await expect(page.locator('#tour-overlay')).toHaveCount(0);

  // Persona list rendered.
  await openPhonePersonas(page);
  await expect(page.locator('.persona-card').first()).toBeVisible();
  await expect(page.locator('.persona-card.active')).toHaveCount(1);

  // Top bar pin shows the spec version + SHA. Allow an optional `-errataN`
  // suffix so the assertion survives the periodic CBUAE errata bumps
  // (e.g. v2.1-errata2 at the time of writing) without churning the test.
  await expect(page.locator('#version-pin')).toContainText(/^v2\.1(?:-errata\d+)? @ [0-9a-f]{7}/);

  // PR #5 — banking cold landing now defaults to Underwriting Summary;
  // navigate to /accounts explicitly to verify the spec table renders.
  await openPhoneNav(page);
  await page.locator('.nav-endpoint', { hasText: '/accounts' }).first().click();
  await expect(page.locator('.payload-rendered table')).toBeVisible();
  await expect(page.locator('.field-name', { hasText: 'AccountId' }).first()).toBeVisible();
  expect(await page.locator('.pill-solid').count()).toBeGreaterThan(0);

  // Switch to transactions.
  await openPhoneNav(page);
  await page.locator('.nav-endpoint', { hasText: '/transactions' }).first().click();
  await expect(page.locator('#endpoint-label')).toContainText('/transactions');
  const rowCount = await page.locator('.payload-rendered table tbody tr').count();
  expect(rowCount).toBeGreaterThanOrEqual(20);

  // Field card opens on click.
  await page.locator('.field-name', { hasText: 'TransactionId' }).first().click();
  await expect(page.locator('#fc-content')).toBeVisible();
  await expect(page.locator('#fc-content')).toContainText('Mandatory');

  // axe-core a11y scan — Phase 0 acceptance for EXP-23.
  const axeResults = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  if (axeResults.violations.length > 0) {
    console.error('axe violations:', JSON.stringify(axeResults.violations, null, 2));
  }
  expect(axeResults.violations).toEqual([]);
});

test('determinism — same URL produces same coverage on two loads', async ({ page }) => {
  await loadPersona(page, { persona: 'salaried_expat_mid', lfi: 'median', seed: '4729' });
  const first = await page.locator('#coverage-pct').textContent();
  await page.reload();
  await page.waitForFunction(() => document.getElementById('coverage-pct')?.textContent !== '—');
  const second = await page.locator('#coverage-pct').textContent();
  expect(first).toBe(second);
});

test('transactions filter narrows the row set — EXP-11', async ({ page }) => {
  await loadPersona(page, {
    persona: 'hnw_multicurrency',
    lfi: 'median',
    seed: '1',
    endpoint: '/transactions',
  });
  const rows = page.locator('.payload-rendered tbody tr');
  const beforeCount = await rows.count();
  expect(beforeCount).toBeGreaterThan(0);
  await page.locator('select[name="type"]').selectOption('InternationalTransfer');
  // Wait for the filtered set to settle below the original count rather than
  // sleeping a wall-clock 150 ms.
  await expect.poll(() => rows.count()).toBeLessThan(beforeCount);
  const afterCount = await rows.count();
  expect(afterCount).toBeGreaterThan(0);
});

test('cross-link from standing-orders highlights matching transactions — EXP-12', async ({
  page,
}) => {
  await loadPersona(page, {
    persona: 'salaried_emirati_affluent',
    lfi: 'median',
    seed: '1',
    endpoint: '/standing-orders',
  });
  await page.locator('.payload-rendered tbody tr').first().click();
  await expect(page.locator('.cross-link-banner')).toBeVisible();
  await expect(page.locator('#endpoint-label')).toContainText('/transactions');
  // Back button restores the prior endpoint.
  await page.locator('.cross-link-banner button').click();
  await expect(page.locator('#endpoint-label')).toContainText('/standing-orders');
});

test('embed page renders chrome-less view with status badges — EXP-27', async ({ page }) => {
  await page.goto(
    '/src/embed.html?persona=salaried_expat_mid&lfi=median&endpoint=/accounts/{AccountId}/transactions&seed=4729&height=600',
  );
  await expect(page.locator('.embed-strip')).toBeVisible();
  await expect(page.locator('.payload-rendered table')).toBeVisible();
  expect(await page.locator('.pill-solid').count()).toBeGreaterThan(0);
  expect(await page.locator('.payload-rendered tbody tr').count()).toBeGreaterThan(5);
  // No topbar, no persona library.
  await expect(page.locator('.persona-pane')).toHaveCount(0);
});

test('identity posture — no cookies / localStorage writes / non-static fetches — EXP-22', async ({
  page,
  context,
}) => {
  const fetchedUrls = [];
  page.on('request', (req) => {
    if (req.frame() === page.mainFrame()) fetchedUrls.push(req.url());
  });
  await loadPersona(page, { persona: 'salaried_expat_mid', lfi: 'median', seed: '4729' });

  // Cookies — none should be set by the app on this origin.
  const cookies = await context.cookies('http://127.0.0.1:8765');
  expect(cookies, 'cookies present').toEqual([]);

  // localStorage / sessionStorage — empty.
  const ls = await page.evaluate(() => Object.keys(window.localStorage));
  const ss = await page.evaluate(() => Object.keys(window.sessionStorage));
  expect(ls).toEqual([]);
  expect(ss).toEqual([]);

  // Fetched URLs — every same-origin request must be a static asset under
  // /src or /dist (no analytics calls in Phase 1; PostHog wiring lands later).
  for (const url of fetchedUrls) {
    if (!url.startsWith('http://127.0.0.1:8765')) continue;
    const ok =
      url.includes('/src/') ||
      url.includes('/dist/') ||
      url.includes('favicon.ico') ||
      url.endsWith('/fixtures/v1/manifest.json');
    expect(ok, `unexpected same-origin fetch: ${url}`).toBe(true);
  }
});

test('about page renders with live spec metadata', async ({ page }) => {
  await page.goto('/src/about.html');
  await page.waitForFunction(() => document.getElementById('meta-sha')?.textContent !== '—');
  const sha = await page.locator('#meta-sha').textContent();
  expect(sha?.length).toBeGreaterThan(20);
  // Total + mandatory field counts pulled from SPEC.json must be numeric.
  const total = parseInt((await page.locator('#meta-fields').textContent()) ?? '0', 10);
  const mandatory = parseInt((await page.locator('#meta-mandatory').textContent()) ?? '0', 10);
  expect(total).toBeGreaterThan(100);
  expect(mandatory).toBeGreaterThan(50);
  expect(mandatory).toBeLessThan(total);
});

test('insurance domain renders motor persona, switches endpoints, no console errors', async ({
  page,
}) => {
  // Insurance personas don't drive coverage-pct, so use a raw goto + body wait
  // instead of the loadPersona helper (which polls #coverage-pct).
  await page.goto(
    '/src/index.html?domain=insurance&persona=motor_comprehensive_mid&lfi=median&seed=4729',
  );

  // Active persona card is the motor one.
  await openPhonePersonas(page);
  await expect(page.locator('.persona-card.active').first()).toBeVisible();

  // Insurance navigator is in place with the expected endpoint set.
  await openPhoneNav(page);
  await expect(
    page.locator('.nav-endpoint', { hasText: '/motor-insurance-policies' }).first(),
  ).toBeVisible();
  await expect(
    page.locator('.nav-endpoint', {
      hasText: '/motor-insurance-policies/{InsurancePolicyId}/payment-details',
    }),
  ).toBeVisible();

  // Payload renders an insurance record card with at least one field name.
  await expect(page.locator('.insurance-payload .insurance-record').first()).toBeVisible();
  await expect(page.locator('.insurance-payload .field-name').first()).toBeVisible();

  // Click into the payment-details endpoint and verify the body re-renders.
  await openPhoneNav(page);
  await page.locator('.nav-endpoint', { hasText: '/payment-details' }).first().click();
  await expect(page.locator('.insurance-payload')).toBeVisible();
});

test('tour walks through 5 steps and finishes cleanly', async ({ page }) => {
  await loadPersona(page);
  await page.locator('#tour-btn').click();
  // Step 1 visible.
  await expect(page.locator('#tour-overlay')).toBeVisible();
  await expect(page.locator('#tour-overlay .tour-step-num')).toContainText('Step 1 of 5');
  for (let i = 0; i < 4; i++) {
    await page.locator('#tour-overlay .tour-primary').click();
    await page.waitForTimeout(60);
  }
  // Final step now shows Finish.
  await expect(page.locator('#tour-overlay .tour-primary')).toHaveText('Finish');
  await page.locator('#tour-overlay .tour-primary').click();
  await expect(page.locator('#tour-overlay')).toHaveCount(0);
});

test('Cmd+K opens find box and field result jumps to the field card', async ({ page }) => {
  await loadPersona(page);
  await page.locator('#find-btn').click();
  await expect(page.locator('#find-overlay')).toBeVisible();
  await page.locator('.find-input').fill('Payroll');
  await expect(page.locator('.find-result').first()).toBeVisible();
  // Click the first result (an enum match for Flags)
  await page.locator('.find-result').first().click();
  await expect(page.locator('#find-overlay')).toHaveCount(0);
});

test('Compare-LFIs shows two side-by-side panels with diff classes — EXP-16', async ({ page }) => {
  await loadPersona(page, { endpoint: '/transactions' });
  // Compare is decoupled from the rendered/raw view-mode toggle (PRD §UX
  // audit recommendation #6) — '+ Compare' in the LFI segmented control
  // turns on a partner LFI and pivots renderPayload to the side-by-side.
  await page.locator('#compare-toggle').click();
  await expect(page.locator('.compare-pane')).toBeVisible();
  // Two halves visible.
  await expect(page.locator('.compare-half')).toHaveCount(2);
  // At least some diff cells must exist (Rich vs Sparse on Sara's transactions
  // will differ across MerchantDetails / Flags / etc.).
  expect(await page.locator('.diff-only-here').count()).toBeGreaterThan(0);
  expect(await page.locator('.diff-missing').count()).toBeGreaterThan(0);
});

test('Compare-N/A banner appears on derived pseudo-endpoints — PR #7', async ({ page }) => {
  // Underwriting summary is now the banking default landing (PR #5).
  await loadPersona(page);
  // Turn on compare-mode.
  await page.locator('#compare-toggle').click();
  // The compare-pane should NOT render on a derived view — the inline
  // banner explains why instead.
  await expect(page.locator('.compare-pane')).toHaveCount(0);
  const banner = page.locator('.compare-na-banner');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('field-level endpoints');
  await expect(banner).toContainText('Underwriting summary');

  // Navigate to a real spec endpoint → banner disappears, compare-pane renders.
  await openPhoneNav(page);
  await page.locator('.nav-endpoint', { hasText: '/transactions' }).first().click();
  await expect(page.locator('.compare-na-banner')).toHaveCount(0);
  await expect(page.locator('.compare-pane')).toBeVisible();
});

test('Stress-chip filter narrows the persona library', async ({ page }) => {
  await loadPersona(page);
  await openPhonePersonas(page);
  const fullCount = await page.locator('.persona-card').count();
  // PR #4 — stress chips live inside the "More about this persona"
  // disclosure on every card. Open Khalid's card first, then click the
  // chip.
  const khalidCard = page.locator('.persona-card', { hasText: 'Khalid' });
  await khalidCard.locator('summary.persona-more-summary').click();
  await khalidCard.locator('.stress-chip', { hasText: 'high DBR' }).first().click();
  const filteredCount = await page.locator('.persona-card').count();
  expect(filteredCount).toBeLessThan(fullCount);
  expect(filteredCount).toBeGreaterThan(0);
  await page.locator('#stress-filter-clear').click();
  expect(await page.locator('.persona-card').count()).toBe(fullCount);
});

test('Monthly summary roll-up renders one row per month of activity on /transactions', async ({
  page,
}) => {
  await loadPersona(page, { endpoint: '/transactions' });
  const rolled = page.locator('.tx-monthly');
  await expect(rolled).toBeVisible();
  await expect(rolled.locator('summary')).toContainText('Monthly summary');
  // One row per month in the persona's activity window. Phase R1 of the
  // enrichment-realism plan bumped HISTORY_MONTHS from 12 → 24, so the
  // bound is ~24 (allow ±1 for month-boundary jitter against the build
  // anchor).
  const rowCount = await rolled.locator('tbody tr').count();
  expect(rowCount).toBeGreaterThanOrEqual(23);
  expect(rowCount).toBeLessThanOrEqual(25);
});

test('Underwriting panel renders 4 signals — EXP-18', async ({ page }) => {
  await loadPersona(page);
  await openPhoneNav(page);
  await page.locator('.nav-endpoint', { hasText: 'Underwriting summary' }).click();
  await expect(page.locator('.uw-panel')).toBeVisible();
  await expect(
    page.locator('.uw-card-title', { hasText: 'Implied monthly net income' }),
  ).toBeVisible();
  await expect(
    page.locator('.uw-card-title', { hasText: 'Total fixed commitments' }),
  ).toBeVisible();
  await expect(page.locator('.uw-card-title', { hasText: 'Implied DBR' })).toBeVisible();
  await expect(page.locator('.uw-card-title', { hasText: 'NSF / distress' })).toBeVisible();
});

test('Senior persona triggers low-volume guard — EXP-18', async ({ page }) => {
  await loadPersona(page, { persona: 'senior_retiree' });
  await openPhoneNav(page);
  await page.locator('.nav-endpoint', { hasText: 'Underwriting summary' }).click();
  await expect(page.locator('.uw-guard')).toBeVisible();
  await expect(page.locator('.uw-guard')).toContainText('Low-volume guard');
  // DBR should be suppressed (—).
  const dbrCard = page.locator('.uw-card', { hasText: 'Implied DBR' });
  await expect(dbrCard.locator('.uw-card-value')).toHaveText('—');
});

test('collapsed nav-account stays collapsed across endpoint navigation (PR-13 Greptile P1)', async ({
  page,
}) => {
  // hnw_multicurrency has multiple accounts, so collapse is meaningful.
  await loadPersona(page, { persona: 'hnw_multicurrency' });
  await openPhoneNav(page);
  const accounts = page.locator('details.nav-account[data-account-id]');
  const count = await accounts.count();
  expect(count).toBeGreaterThanOrEqual(2);
  // Pick a non-owning account (not the first — that one is the selected
  // account and stays force-open).
  const target = accounts.nth(1);
  const targetId = await target.getAttribute('data-account-id');
  // Initially all per-account groups are open by default.
  await expect(target).toHaveJSProperty('open', true);
  // Collapse via the summary toggle.
  await target.locator('summary.nav-account-header').click();
  await expect(target).toHaveJSProperty('open', false);
  // Navigate to a different endpoint (re-renders the navigator).
  await openPhoneNav(page);
  await page.locator('.nav-endpoint', { hasText: '/transactions' }).first().click();
  // The collapsed account stays collapsed.
  const same = page.locator(`details.nav-account[data-account-id="${targetId}"]`);
  await expect(same).toHaveJSProperty('open', false);
});

test('field card shows all 9 elements + Report-an-issue link', async ({ page }) => {
  await loadPersona(page, { endpoint: '/transactions' });
  await page.locator('.field-name', { hasText: 'TransactionId' }).first().click();
  const fc = page.locator('#fc-content');
  await expect(fc).toBeVisible();
  // Status, Type, Format, Enum, Example, Conditional, Real LFIs, Spec, Feedback labels visible.
  for (const k of [
    'Status',
    'Type',
    'Format',
    'Enum',
    'Example',
    'Conditional',
    'Real LFIs',
    'Spec',
    'Feedback',
  ]) {
    await expect(fc).toContainText(k);
  }
  // Spec citation is a link to the upstream pinned SHA.
  const specLink = fc.locator('a').first();
  const href = await specLink.getAttribute('href');
  expect(href).toMatch(/^https:\/\/github\.com\/Nebras-Open-Finance\/api-specs\/blob\//);
  // Report-an-issue link goes to a github.com /issues/new prefilled URL.
  const reportLink = page.locator('.fc-report-link');
  const reportHref = await reportLink.getAttribute('href');
  expect(reportHref).toMatch(/^https:\/\/github\.com\/[^/]+\/[^/]+\/issues\/new\?/);
});
