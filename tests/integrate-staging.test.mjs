// EXP-28..EXP-31 staging contract — verifies the build:site pipeline lays
// out _site/ in the shape the integration guide and the worked example
// promise to TPP integrators. If this test fails after a stage-site.mjs
// change, the integration guide URLs / example fetches will 404 in prod.

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { repoRoot } from '../tools/load-fixtures.mjs';

const SITE = path.join(repoRoot, '_site');
const SITE_STAGED = fs.existsSync(path.join(SITE, 'src/index.html'));

function need(rel) {
  const p = path.join(SITE, rel);
  return { p, exists: fs.existsSync(p) };
}

// describe.skipIf still invokes the body, so wrap with a top-level guard.
if (!SITE_STAGED) {
  describe.skip("EXP-28..EXP-31 staging contract (run 'npm run build:site' to enable)", () => {
    it.skip('_site/ not staged — run `npm run build:site`', () => {});
  });
} else
  describe('EXP-28..EXP-31 staging contract', () => {
    it('stages the sitemap, robots.txt and redirects for the explorer and guide', () => {
      const sitemap = fs.readFileSync(need('sitemap.xml').p, 'utf8');
      const guide = fs.readFileSync(need('src/integrate.html').p, 'utf8');
      const root = fs.readFileSync(need('index.html').p, 'utf8');
      const alias = fs.readFileSync(need('integrate.html').p, 'utf8');
      const canonical = 'https://data-sandbox.openfinance-os.org/src/integrate.html';
      expect([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1])).toEqual([
        'https://data-sandbox.openfinance-os.org/src/index.html',
        canonical,
      ]);
      expect(guide).toContain(`rel="canonical" href="${canonical}"`);
      expect(alias).toContain('content="0; url=src/integrate.html"');
      expect(root).not.toContain('noindex');
      expect(fs.readFileSync(need('robots.txt').p, 'utf8')).toContain('Sitemap: https://');
      const headers = fs.readFileSync(need('_headers').p, 'utf8');
      expect(headers).toMatch(/^https:\/\/:project\.pages\.dev\/\*\n  X-Robots-Tag: noindex$/m);
      expect(root).toContain('href="https://data-sandbox.openfinance-os.org/src/index.html"');
    });

    it('vendors only the exact PostHog slim bundle, not the full SDK', () => {
      const sdk = fs.readFileSync(
        path.join(repoRoot, 'node_modules/posthog-js/dist/module.slim.js'),
      );
      const hash = createHash('sha256').update(sdk).digest('hex').slice(0, 8);
      const vendorDir = path.join(SITE, 'src/vendor');
      const sdkFiles = fs.readdirSync(vendorDir).filter((file) => /^posthog-js-.*\.js$/.test(file));
      expect(sdkFiles).toEqual([`posthog-js-${hash}.js`]);
      expect(fs.readFileSync(path.join(vendorDir, sdkFiles[0])).equals(sdk)).toBe(true);
    });

    it('integration guide files are staged (EXP-31)', () => {
      expect(need('src/integrate.html').exists, 'integrate.html').toBe(true);
      expect(need('src/integrate.js').exists, 'integrate.js').toBe(true);
      const html = fs.readFileSync(need('src/integrate.html').p, 'utf8');
      // Top-bar nav linkage from the sandbox.
      const indexHtml = fs.readFileSync(need('src/index.html').p, 'utf8');
      expect(indexHtml).toContain('href="integrate.html"');
      // Disclaimer is in the page.
      expect(html).toMatch(/Not endorsed by[\s\S]*Nebras/);
      // All four plug points are documented.
      expect(html).toMatch(/Path 1.*iframe/);
      expect(html).toMatch(/Path 2.*npm/);
      expect(html).toMatch(/Path 3.*PyPI/);
      expect(html).toMatch(/Path 4.*raw/);
    });

    it('worked example is staged at /examples/tpp-budgeting-demo/', () => {
      expect(need('examples/tpp-budgeting-demo/index.html').exists).toBe(true);
      expect(need('examples/tpp-budgeting-demo/app.js').exists).toBe(true);
      expect(need('examples/tpp-budgeting-demo/README.md').exists).toBe(true);
      expect(need('examples/tpp-budgeting-demo/postman.json').exists).toBe(true);
    });

    it('raw HTTPS fixture URLs are staged at /fixtures/v1/ (EXP-28)', () => {
      expect(need('fixtures/v1/manifest.json').exists).toBe(true);
      expect(need('fixtures/v1/spec.json').exists).toBe(true);
      expect(need('fixtures/v1/index.json').exists).toBe(true);

      const manifest = JSON.parse(fs.readFileSync(need('fixtures/v1/manifest.json').p, 'utf8'));
      expect(manifest.specVersion).toBe('v2.1-errata2');
      // 21 banking (18 + restored v1.5 trio: domestic_worker, pep_flagged,
      // returning_expat) + 9 insurance GA + 8 multi-domain (Phase 2.2)
      // + 1 atm sentinel (Phase 2.3 GA) = 39 personas × 3 LFIs = 117 fixtures.
      expect(Object.keys(manifest.personas).length).toBe(39);
      expect(Object.keys(manifest.fixtures).length).toBe(117);
      expect(manifest.domains).toEqual(expect.arrayContaining(['banking', 'insurance', 'atm']));
      const byDomain = { banking: 0, insurance: 0, multi: 0, atm: 0 };
      for (const info of Object.values(manifest.personas)) {
        byDomain[info.domain] = (byDomain[info.domain] ?? 0) + 1;
      }
      expect(byDomain).toEqual({ banking: 21, insurance: 9, multi: 8, atm: 1 });

      const index = JSON.parse(fs.readFileSync(need('fixtures/v1/index.json').p, 'utf8'));
      expect(index.lfiProfiles).toEqual(['rich', 'median', 'sparse']);
      expect(index.endpoints).toContain('/accounts');
      expect(index.endpoints).toContain('/parties');
      expect(index.endpoints.some((e) => e.includes('{AccountId}'))).toBe(true);
      expect(index.pin).toBe('manifest.json.version');
      expect(index.pathContract).toMatch(/\/fixtures\/v1\/bundles/);
    });

    it("the example's sample fetch chain resolves end-to-end against staged fixtures", () => {
      const persona = 'salaried_expat_mid';
      const lfi = 'median';
      const manifest = JSON.parse(fs.readFileSync(need('fixtures/v1/manifest.json').p, 'utf8'));
      const seed = manifest.personas[persona].default_seed;
      const base = `fixtures/v1/bundles/${persona}/${lfi}/seed-${seed}`;

      // /parties + /accounts (the demo's first parallel pair).
      const parties = JSON.parse(fs.readFileSync(need(`${base}/parties.json`).p, 'utf8'));
      expect(parties.Data?.Party?.PartyId).toBeTruthy();

      const accounts = JSON.parse(fs.readFileSync(need(`${base}/accounts.json`).p, 'utf8'));
      const ids = (accounts.Data?.Account ?? []).map((a) => a.AccountId);
      expect(ids.length).toBeGreaterThan(0);

      // Per-account chain (the demo's second parallel pair, per AccountId).
      for (const id of ids) {
        for (const suffix of ['balances', 'transactions', 'standing-orders']) {
          const file = need(`${base}/accounts__${id}__${suffix}.json`);
          expect(file.exists, `${base}/accounts__${id}__${suffix}.json`).toBe(true);
          const env = JSON.parse(fs.readFileSync(file.p, 'utf8'));
          expect(env.Data?.AccountId).toBe(id);
        }
      }
    });

    it('CORS + cache headers cover /fixtures/v1/* (EXP-28)', () => {
      const headers = fs.readFileSync(need('_headers').p, 'utf8');
      expect(headers).toMatch(/\/fixtures\/v1\/\*/);
      expect(headers).toMatch(/Access-Control-Allow-Origin: \*/);
      expect(headers).toMatch(/Cache-Control: public/);
    });

    it('stages the v2.2-rc2 preview beside, not instead of, /fixtures/v1/', () => {
      const base = 'fixtures/preview/v2.2-rc2';
      const index = JSON.parse(fs.readFileSync(need(`${base}/index.json`).p, 'utf8'));
      expect(index.status).toBe('preview');
      expect(index.baseline).toBe('v2.2-rc2');
      const spec = JSON.parse(fs.readFileSync(need(`${base}/spec.json`).p, 'utf8'));
      expect(spec.specVersion).toBe('v2.2-rc2');
      expect(index.domains).toEqual(['banking', 'insurance']);
      const insuranceSpec = JSON.parse(
        fs.readFileSync(need(`${base}/spec.insurance.json`).p, 'utf8'),
      );
      expect(insuranceSpec.specVersion).toBe('v2.2-rc2');
      const persona = index.personas.banking[0];
      const manifest = JSON.parse(fs.readFileSync(need(`${base}/manifest.json`).p, 'utf8'));
      const entry = Object.values(manifest.fixtures).find((f) => f.personaId === persona);
      const accounts = need(`${base}/${entry.endpoints['/accounts']}`);
      expect(accounts.exists).toBe(true);
      const stable = JSON.parse(fs.readFileSync(need('fixtures/v1/index.json').p, 'utf8'));
      expect(stable.specVersion).toMatch(/^v2\.1/);
      const headers = fs.readFileSync(need('_headers').p, 'utf8');
      expect(headers).toMatch(/\/fixtures\/preview\/\*\n[^\n]*\n  Access-Control-Allow-Origin: \*/);
    });

    it('TPP demo panel snippet patterns are exercised by url.js (EXP-30)', async () => {
      const url = await import('../src/url.js');
      const fixtureUrl = url.encodeFixtureUrl({
        origin: 'https://openfinance-os.org',
        personaId: 'salaried_expat_mid',
        lfi: 'median',
        seed: 4729,
        endpoint: '/accounts/{AccountId}/transactions',
      });
      // The same URL the panel offers in the curl row, modulo the origin.
      expect(fixtureUrl).toBe(
        'https://openfinance-os.org/fixtures/v1/bundles/salaried_expat_mid/median/seed-4729/accounts__AccountId__transactions.json',
      );
    });
  });
