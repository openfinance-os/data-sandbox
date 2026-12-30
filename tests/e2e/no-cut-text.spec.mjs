// Nothing the reader needs may be shortened, and no page may scroll sideways.
import { test, expect } from './_fixtures.mjs';

const EXPLORER = '/src/index.html?persona=emirati_takaful_multi&lfi=median';
const PAGES = [EXPLORER, '/src/index.html?domain=atm'].concat(
  ['about', 'labs', 'connect', 'integrate'].map((p) => `/src/${p}.html`),
);

test.describe('no cut text, no sideways scroll', () => {
  for (const width of [360, 390, 700, 820, 1024, 1440]) {
    test(`at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      for (const url of PAGES) {
        // Leaving mid-request makes WebKit log an error, so let each page finish.
        await page.goto(url, { waitUntil: 'networkidle' });
        if (url.includes('index.html')) {
          await expect(page.locator('#payload-body')).not.toBeEmpty();
        }
        const result = await page.evaluate(() => {
          const names = '.topbar-persona *, .persona-name, .atm-row *, .phone-disclosure-value';
          const cut = [...document.querySelectorAll(names)].filter((el) => {
            const clips = getComputedStyle(el).overflowX !== 'visible';
            return clips && el.scrollWidth > el.clientWidth + 1;
          });
          const root = document.documentElement;
          return {
            sideways: root.scrollWidth - root.clientWidth,
            cut: cut.map((el) => el.textContent.trim()),
          };
        });
        expect(result, url).toEqual({ sideways: 0, cut: [] });
      }
    });
  }
});
