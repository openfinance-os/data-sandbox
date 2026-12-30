// Production discovery contract: search engines may list the explorer (decided
// 30 December 2026) and the integration guide. Embed and labs stay noindex.
export const ORIGIN = 'https://data-sandbox.openfinance-os.org';
export const GUIDE_PATH = '/src/integrate.html';
export const EXPLORER_PATH = '/src/index.html';

function isNoindex(html) {
  return (html.match(/<meta\b[^>]*>/gi) ?? []).some(
    (tag) => /name\s*=\s*["']robots["']/i.test(tag) && /content\s*=\s*["'][^"']*noindex/i.test(tag),
  );
}

export function discoveryFiles(guideHtml, explorerHtml) {
  // Fail closed if a page listed in the sitemap asks not to be indexed.
  if (isNoindex(guideHtml)) {
    throw new Error('Integration guide is noindex: review the sitemap contract.');
  }
  if (isNoindex(explorerHtml)) {
    throw new Error('Explorer is noindex: review the sitemap contract.');
  }
  // Static hosting has no server-side redirect, so the redirect runs in the
  // <head> before anything paints: location.replace keeps the query string
  // and hash (shared scenario links) and leaves no extra history entry. The
  // meta refresh and the link are fallbacks for clients without scripts, so
  // the page shows no "Continue to…" text to people with a normal browser.
  const redirect = (target, title, noindex = false) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/>
<title>${title}</title>
${noindex ? '<meta name="robots" content="noindex"/>' : ''}
<script>location.replace('${target.slice(1)}' + location.search + location.hash);</script>
<noscript><meta http-equiv="refresh" content="0; url=${target.slice(1)}"/></noscript>
<link rel="canonical" href="${ORIGIN}${target}"/>
<style>body{margin:0;background:#fafaf7}@media (prefers-color-scheme:dark){body{background:#121614}}</style>
</head><body><noscript><p>Continue to <a href="${target.slice(1)}">${title}</a>.</p></noscript></body></html>
`;
  return {
    'index.html': redirect(EXPLORER_PATH, 'Open Finance Data Sandbox'),
    'integrate.html': redirect(GUIDE_PATH, 'Integration guide'),
    // Older copy of the integration guide pointed iframes at /embed.html.
    // Keep that URL working (query string included) for anyone who pasted it.
    'embed.html': redirect('/src/embed.html', 'Embedded payload view', true),
    'robots.txt': `User-agent: *
Allow: /

Sitemap: ${ORIGIN}/sitemap.xml
`,
    'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${ORIGIN}${EXPLORER_PATH}</loc></url>
  <url><loc>${ORIGIN}${GUIDE_PATH}</loc></url>
</urlset>
`,
  };
}
