#!/usr/bin/env node
/**
 * Sitemap-driven SEO audit for dealstrend.com.
 *
 *   node tools/seo-audit.mjs                # sample 120 URLs across the sitemap
 *   node tools/seo-audit.mjs --all          # every URL (slow, ~24k requests)
 *   node tools/seo-audit.mjs --base=http://127.0.0.1:8000
 *
 * Fails (exit 1) when a checked URL is non-200, canonicalises elsewhere by
 * accident, is noindex when it should not be, or is missing description /
 * Open Graph / Twitter card basics.
 */
const BASE = (process.argv.find(a => a.startsWith('--base=')) || '--base=https://dealstrend.com').slice(7);
const ALL = process.argv.includes('--all');
const SAMPLE = 120;
const CONCURRENCY = 8;
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; SastaSeoAudit/1.0)' };

const norm = u => u.replace(/\/$/, '');

async function text(url) {
  const res = await fetch(url, { headers: UA, redirect: 'follow' });
  return { status: res.status, body: res.status === 200 ? await res.text() : '' };
}

function pick(html, re) {
  const m = html.match(re);
  return m ? m[1] : null;
}

function audit(html) {
  const title = pick(html, /<title>([\s\S]*?)<\/title>/);
  const desc = pick(html, /name="description" content="([^"]*)"/);
  return {
    title: title ? title.trim() : null,
    titleLen: title ? title.trim().length : 0,
    descLen: desc ? desc.length : 0,
    robots: pick(html, /name="robots" content="([^"]*)"/),
    canonical: pick(html, /rel="canonical" href="([^"]*)"/),
    ogImage: !!pick(html, /property="og:image" content="([^"]*)"/),
    ogLocale: pick(html, /property="og:locale" content="([^"]*)"/),
    twitterImage: !!pick(html, /name="twitter:image" content="([^"]*)"/),
    hreflang: [...html.matchAll(/<link[^>]+hreflang="([^"]+)"/g)].map(m => m[1]),
    lang: pick(html, /<html[^>]*\blang="([^"]*)"/),
    jsonld: (html.match(/application\/ld\+json/g) || []).length,
  };
}

async function main() {
  const idx = await text(`${BASE}/sitemap.xml`);
  if (idx.status !== 200) throw new Error(`sitemap index ${idx.status}`);
  let urls = [...idx.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);

  let locs = [];
  if (ALL) {
    for (const child of urls) {
      const res = await text(child);
      if (res.status !== 200) { console.log(`child ${res.status} ${child}`); continue; }
      locs.push(...[...res.body.matchAll(/<loc>([^<]+)</g)].map(m => m[1]));
    }
  } else {
    const step = Math.max(1, Math.floor(urls.length / SAMPLE));
    for (const child of urls.filter((_, i) => i % step === 0).slice(0, SAMPLE)) {
      const res = await text(child);
      if (res.status !== 200) continue;
      locs.push([...res.body.matchAll(/<loc>([^<]+)</g)].map(m => m[1])[0]);
    }
    locs = locs.filter(Boolean);
  }

  console.log(`checking ${locs.length} URLs from ${urls.length} child sitemaps on ${BASE}`);

  const problems = [];
  let done = 0;
  const queue = [...locs];

  async function worker() {
    while (queue.length) {
      const url = queue.shift();
      const res = await text(url).catch(() => ({ status: 0, body: '' }));
      done++;
      if (done % 25 === 0) process.stdout.write(`  ${done}/${locs.length}\r`);
      if (res.status !== 200) { problems.push({ url, kind: 'status', detail: res.status }); continue; }
      const a = audit(res.body);
      const self = norm(url) === norm(a.canonical || '');
      if (!a.canonical) problems.push({ url, kind: 'canonical-missing', detail: '' });
      else if (!self) problems.push({ url, kind: 'canonical-elsewhere', detail: a.canonical });
      if (a.robots && /noindex/i.test(a.robots)) problems.push({ url, kind: 'noindex', detail: a.robots });
      if (!a.title) problems.push({ url, kind: 'title-missing', detail: '' });
      else if (a.titleLen > 65) problems.push({ url, kind: 'title-long', detail: a.titleLen });
      if (!a.descLen) problems.push({ url, kind: 'desc-missing', detail: '' });
      else if (a.descLen < 70 || a.descLen > 165) problems.push({ url, kind: 'desc-length', detail: a.descLen });
      if (!a.ogImage) problems.push({ url, kind: 'og-image-missing', detail: '' });
      if (!a.ogLocale) problems.push({ url, kind: 'og-locale-missing', detail: '' });
      if (!a.twitterImage) problems.push({ url, kind: 'twitter-image-missing', detail: '' });
      if (!a.lang) problems.push({ url, kind: 'html-lang-missing', detail: '' });
      if (a.hreflang.length && !a.hreflang.includes('x-default')) problems.push({ url, kind: 'x-default-missing', detail: a.hreflang.join(',') });
      if (a.jsonld === 0) problems.push({ url, kind: 'jsonld-missing', detail: '' });
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  process.stdout.write('\n');

  const byKind = problems.reduce((acc, p) => (acc[p.kind] = (acc[p.kind] || 0) + 1, acc), {});
  console.log('summary:', JSON.stringify(byKind, null, 0));
  for (const [kind, n] of Object.entries(byKind)) {
    console.log(`\n${kind} (${n})`);
    problems.filter(p => p.kind === kind).slice(0, 5).forEach(p => console.log(`  ${p.detail || ''} ${p.url}`));
  }
  if (problems.length) process.exitCode = 1;
}

main().catch(err => { console.error(err); process.exit(1); });
