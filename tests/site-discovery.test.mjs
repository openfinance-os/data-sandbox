import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { discoveryFiles, EXPLORER_PATH, GUIDE_PATH, ORIGIN } from '../tools/site-discovery.mjs';

const guide = fs.readFileSync(new URL('../src/integrate.html', import.meta.url), 'utf8');
const explorer = fs.readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
const files = discoveryFiles(guide, explorer);

describe('production discovery contract', () => {
  it('lists only the explorer and the guide, each with its absolute canonical', () => {
    const urls = [...files['sitemap.xml'].matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
    expect(urls).toEqual([ORIGIN + EXPLORER_PATH, ORIGIN + GUIDE_PATH]);
    expect(files['sitemap.xml']).toContain('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"');
    expect(explorer).toContain(`rel="canonical" href="${urls[0]}"`);
    expect(guide).toContain(`rel="canonical" href="${urls[1]}"`);
  });

  it('lets search engines list the explorer through its redirect', () => {
    expect(files['index.html']).not.toContain('noindex');
    expect(explorer).not.toMatch(/name="robots"/);
    expect(explorer).toMatch(/<meta name="description" content="[^"]{70,160}"/);
    expect(files['index.html']).toContain(`href="${ORIGIN}/src/index.html"`);
    expect(files['index.html']).toContain('content="0; url=src/index.html"');
    // Redirects before paint and keeps shared scenario parameters.
    expect(files['index.html']).toContain(
      "location.replace('src/index.html' + location.search + location.hash)",
    );
    // No visible interstitial text for script-enabled browsers.
    expect(files['index.html']).toMatch(/<body><noscript>.*Continue to.*<\/noscript><\/body>/);
    expect(files['sitemap.xml']).not.toMatch(/fixtures|labs|connect|embed/);
    expect(files['robots.txt']).toBe(`User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);
  });

  it('repairs the public guide link without duplicating contents', () => {
    expect(files['integrate.html']).toContain(`content="0; url=${GUIDE_PATH.slice(1)}"`);
    expect(files['integrate.html']).toContain(`location.replace('${GUIDE_PATH.slice(1)}'`);
    expect(files['embed.html']).toContain(
      "location.replace('src/embed.html' + location.search + location.hash)",
    );
    expect(files['embed.html']).toContain('name="robots" content="noindex"');
    expect(files['integrate.html']).toContain(`href="${ORIGIN}${GUIDE_PATH}"`);
  });

  it('keeps the embed and the labs out of search', () => {
    for (const page of ['embed', 'labs']) {
      const html = fs.readFileSync(new URL(`../src/${page}.html`, import.meta.url), 'utf8');
      expect(html).toContain('name="robots" content="noindex"');
    }
  });

  it('fails closed when a listed page becomes noindex', () => {
    for (const meta of [
      '<meta name="robots" content="noindex">',
      '<meta content="noindex, follow" name="robots">',
    ]) {
      expect(() => discoveryFiles(meta + guide, explorer)).toThrow(/guide is noindex/);
      expect(() => discoveryFiles(guide, meta + explorer)).toThrow(/Explorer is noindex/);
    }
  });
});
