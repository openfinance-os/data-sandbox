// The header, filters and coverage meter keep their place when the data
// arrives. The mobile Lighthouse gate fails when they do not.
import { test, expect } from './_fixtures.mjs';

test.describe('no layout shift on first load', () => {
  for (const [width, height] of [
    [360, 640],
    [390, 844],
    [820, 1180],
    [1440, 900],
  ]) {
    test(`at ${width}px`, async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'layout-shift entries are Chromium only');
      await page.setViewportSize({ width, height });
      await page.route('**/dist/data.json', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 500));
        await route.continue();
      });
      await page.addInitScript(() => {
        window.__shift = 0;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shift += e.value;
        }).observe({ type: 'layout-shift', buffered: true });
      });
      await page.goto('/src/index.html');
      await expect(page.locator('#tour-overlay')).toBeVisible();
      expect(await page.evaluate(() => window.__shift)).toBeLessThan(0.1);
    });
  }

  test('the placeholder in the header is the persona a first visit opens on', async ({ page }) => {
    const read = (html) =>
      /id="topbar-persona-(name|tagline)"[^>]*>([^<]*)</g[Symbol.matchAll](html);
    const html = await (await page.request.get('/src/index.html')).text();
    await page.goto('/src/index.html');
    await expect(page.locator('#tour-overlay')).toBeVisible();
    const placeholders = [...read(html)];
    expect(placeholders).toHaveLength(2);
    for (const [, part, text] of placeholders) {
      await expect(page.locator(`#topbar-persona-${part}`)).toHaveText(text);
    }
  });
});
