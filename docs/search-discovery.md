# Search discovery and the staged site

Search engines may list two pages, and the sitemap names exactly those two:

- the explorer, https://data-sandbox.openfinance-os.org/src/index.html
- the integration guide, https://data-sandbox.openfinance-os.org/src/integrate.html

Listing the explorer was decided on 30 December 2026. Before that it was
`noindex`. Each page has an absolute canonical that matches its sitemap address,
so shared scenario links (`?persona=…&lfi=…&seed=…`) and the GitHub mirror point
search engines to one address.

The staging pipeline (`tools/site-discovery.mjs`) writes `robots.txt`,
`sitemap.xml` and the HTML redirects for `/`, `/integrate.html` and
`/embed.html`. The sitemap does not enumerate fixtures, personas, scenarios,
query parameters, simulation routes or examples. The embed and the guided labs
remain **noindex**. Staging fails if either listed page acquires a noindex
directive; change the sitemap contract instead of overriding that check.

Copies on `*.pages.dev` send `X-Robots-Tag: noindex` from `_headers`, which only
Cloudflare Pages reads. The production hostname is not matched by those rules.

Redirect navigation stays relative for local/subpath staging; canonical URLs
always name production. The redirects are HTML refreshes, not HTTP 301
responses. A sitemap and canonical do not prove indexing or citation. After a
deployment, verify 200 at `/robots.txt` and `/sitemap.xml`, the listed pages and
redirect targets, and noindex on the embed and labs.
