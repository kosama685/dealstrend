#!/usr/bin/env node
/**
 * SEO meta gate: every indexable page gets a <title> of at most 60 characters and a meta description of
 * 140-160 characters. Pages that already comply are never touched, so the tool is idempotent.
 *
 *   node tools/seo-meta-normalize.mjs                 fix everything, print gate counts before/after
 *   node tools/seo-meta-normalize.mjs --check         change nothing; exit 1 if a page would still change or any stays out of range
 *   node tools/seo-meta-normalize.mjs --check --budget 100   tolerate up to 100 pages that need hand-written copy
 *   node tools/seo-meta-normalize.mjs b p             limit to some directories
 *   node tools/seo-meta-normalize.mjs --report f.csv  log every change: file, field, before, after, reason
 *
 * Rules: nothing is invented. A shortened title keeps the page's own words, drops only the tail, and never
 * ends on a dangling word. A short description is extended only with sentences that already appear in the
 * page's own copy, or with the fixed facts the page states (cash on delivery, 7-day returns, prices in PKR).
 * Only the <head> is rewritten (title, og/twitter title and description), so the shared header and footer
 * markup, which lives in <body>, cannot change.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TITLE_MAX = 60, DESC_MIN = 140, DESC_MAX = 160;
const SITE = 'https://dealstrend.com';
const SKIP_DIRS = new Set(['node_modules', '.git', '.github', '.tmp', 'backup', 'staging', 'private', 'test', 'editorial', 'assets', 'partials', 'data', 'docs', 'reports', 'scripts', 'tools', 'workers', 'edge', 'apps-script', 'github-bk', 'examples', 'artifacts']);
const DANGLING = new Set('for with and & of in on to the a an by from - – — | , + or at as per vs'.split(' '));

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', middot: '·' };
export const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
  return ENT[e.toLowerCase()] ?? m;
});
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Cut to at most n characters on a word boundary; no dangling word, no open bracket, no trailing punctuation. */
export function trimWords(s, n, { punct: preferPunct = true } = {}) {
  if (s.length <= n) return s;
  let cut = /\s/.test(s[n]) ? s.slice(0, n) : s.slice(0, n).replace(/\s+\S*$/, '');
  const punct = Math.max(cut.lastIndexOf(', '), cut.lastIndexOf('; '), cut.lastIndexOf(': '), cut.lastIndexOf(' – '), cut.lastIndexOf(' - '));
  if (preferPunct && punct >= n * 0.7) cut = cut.slice(0, punct);
  for (;;) {
    const before = cut;
    cut = cut.replace(/[\s,;:–—-]+$/, '');
    const last = cut.split(/\s+/).pop().toLowerCase();
    if (cut.includes(' ') && DANGLING.has(last)) cut = cut.slice(0, cut.length - last.length).trimEnd();
    for (const [a, b] of [['(', ')'], ['[', ']']]) if (cut.split(a).length > cut.split(b).length) cut = cut.slice(0, cut.lastIndexOf(a)).trimEnd();
    if (cut === before) break;
  }
  return cut;
}

export function fitTitle(title, { dropBrand = false } = {}) {
  let t = title.replace(/\s+/g, ' ').trim();
  if (dropBrand) t = t.replace(/\s\|\sDeals Trend$/, '');
  if (t.length <= TITLE_MAX) return t;
  const bm = t.match(/^(.*?)(\s\|\sDeals Trend)$/);
  let main = bm ? bm[1] : t;
  const brand = bm ? bm[2] : '';
  const pageTok = (main.match(/(?:\s[—–-]\s+page \d+|\s\(page \d+\))$/i) || [''])[0];   // keep "page N" so paginated titles stay unique
  if (pageTok) main = main.slice(0, -pageTok.length);
  const budget = TITLE_MAX - brand.length - pageTok.length;
  const done = (m) => m + pageTok + brand;
  const visa = main.match(/^(.+? Visa for Pakistanis): .*Guide$/i);   // country visa guides
  if (visa && done(`${visa[1]}: Guide`).length <= TITLE_MAX) main = `${visa[1]}: Guide`;
  const locale = main.match(/^(.*) – (buy (?:online )?in Pakistan)$/i);   // category locale suffix: shorten, then drop, never cut mid-phrase
  if (locale && main.length > budget) {
    const short = `${locale[1]} – buy in Pakistan`;
    main = short.length <= budget ? short : locale[1];
  }
  if (main.length <= budget) return done(main);
  const variant = main.match(/^(.*) – (.{1,35})$/);                      // "Product – option": keep the option
  if (variant) {
    const head = trimWords(variant[1], budget - variant[2].length - 3);
    if (head.length >= 15) return done(`${head} – ${variant[2]}`);
  }
  const trimmed = trimWords(main, budget);
  return trimmed.length >= 12 ? done(trimmed) : trimWords(t, TITLE_MAX);
}

const PRODUCT = /^(.*)\. (Rs [\d,]+)\. Cash on delivery across Pakistan, 7-day returns\.$/;
/* Short true statements the site itself makes on these page types, used only to lift a short description into range. */
export const FACTS = {
  product: ['Prices in PKR.', 'Order on WhatsApp.', 'Order online or on WhatsApp.', 'Shop online at Deals Trend.', 'Cash on delivery across Pakistan.', '7-day returns.'],
  category: ['Products can be returned within 7 days.', 'Returns accepted within 7 days.', '7-day returns.', 'Cash on delivery across Pakistan.'],
  global: ['Confirm stock and shipping before you pay.', 'Final price confirmed before payment.', 'Confirm stock before you pay.', 'Prices are estimates.'],
  blog: ['A Deals Trend guide.', 'Deals Trend guide.', 'Read more on Deals Trend.'],
  blogPk: ['Prices in PKR.', 'Cash on delivery across Pakistan.'],
  livetv: ['Open the streaming player.', 'Watch live TV.'],
};
const VISA_TAILS = ['Step-by-step visit, work, study, family and investment routes, documents checklist and FAQ.', 'Step-by-step visit, work, study and investment routes, documents checklist and FAQ.',
  'Visit, work, study and investment routes, documents checklist and FAQ.', 'Step-by-step visit and work routes, documents checklist and FAQ.', 'Visit and work routes, documents checklist and FAQ.',
  'Step-by-step routes, documents checklist and FAQ.', 'Routes, documents checklist and FAQ.'];

const factKey = (x) => x.toLowerCase().replace(/[.!?]$/, '').slice(0, 24);
function fill(d, pool) {                                                  // the one or two additions that land closest to 150 characters
  pool = pool.filter((x) => !d.toLowerCase().includes(factKey(x)));
  let best = null;
  const consider = (extra, items) => {
    const len = d.length + extra;
    if (len >= DESC_MIN && len <= DESC_MAX && (!best || Math.abs(len - 150) < Math.abs(best.len - 150))) best = { len, items };
  };
  for (const x of pool) consider(1 + x.length, [x]);
  if (!best) for (let i = 0; i < pool.length; i++) for (let j = 0; j < pool.length; j++) if (i !== j) consider(2 + pool[i].length + pool[j].length, [pool[i], pool[j]]);
  if (best) return d + ' ' + best.items.join(' ');
  while (d.length < DESC_MIN) {                                           // no exact fit: add what fits, closest to 150 first
    const fits = pool.filter((x) => d.length + 1 + x.length <= DESC_MAX);
    if (!fits.length) break;
    fits.sort((x, y) => Math.abs(d.length + 1 + x.length - 150) - Math.abs(d.length + 1 + y.length - 150));
    d += ' ' + fits[0]; pool.splice(pool.indexOf(fits[0]), 1);
  }
  return d;
}

/** ctx: { kind: 'product'|'category'|'global'|'blog'|'livetv'|'other', sentences: [page copy sentences] } */
export function fitDescription(desc, ctx = {}) {
  let d = desc.replace(/\s+/g, ' ').trim();
  if (d.length >= DESC_MIN && d.length <= DESC_MAX) return d;
  const pm = d.match(PRODUCT);
  if (pm) {
    const tail = `. ${pm[2]}. Cash on delivery across Pakistan, 7-day returns.`;
    if (d.length > DESC_MAX) d = trimWords(pm[1], DESC_MAX - tail.length) + tail;
    return fill(d, [...FACTS.product]);
  }
  if (ctx.kind === 'livetv') {
    d = d.replace(/(\w) (Compare available sources)/, '$1. $2');   // generator drops the full stop
    if (d.length > DESC_MAX) d = d.replace('Compare available sources and find supplied programme listings.', 'Compare sources and find programme listings.');
  }
  const visa = d.match(/^(.+?\)\.) Step-by-step .*(?:documents checklist and FAQ\.|…)$/);
  if (visa) for (const tail of VISA_TAILS) { const v = `${visa[1]} ${tail}`; if (v.length >= DESC_MIN && v.length <= DESC_MAX) return v; }
  if (d.length > DESC_MAX) {
    const cut = d.slice(0, DESC_MAX);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '), /[.!?]$/.test(cut) ? cut.length - 1 : -1);
    if (end + 1 >= DESC_MIN) return d.slice(0, end + 1);
    return trimWords(d, DESC_MAX - 1, { punct: false }) + '…';   // never below 140: a cut must not leave it "too short" for the next pass
  }
  if (!/[.!?…]$/.test(d)) d += '.';
  const bank = ctx.kind === 'blog' && /Pakistan/.test(d) ? [...FACTS.blog, ...FACTS.blogPk] : (FACTS[ctx.kind] || []);
  return fill(d, [...(ctx.sentences || []), ...bank]);
}

const JUNK = /No products match|Choose another category|andere Kategorie|No results|Nothing found|Loading|page \d+ of|Filter by|Add to cart|Buy now|Open the|Show more|Load more|Sign in|Next|Previous|cookie|©|channel records|^Page \d|http|WhatsApp us|Order on WhatsApp/i;
export function pageSentences(mainHtml) {
  const out = [];
  let paragraphs = 0;
  for (const m of mainHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    if (++paragraphs > 4) break;                                  // intro copy only, never empty states or widgets further down
    const text = decode(m[1].replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
    for (const s of text.split(/(?<=[.!?])\s+/)) if (s.length >= 18 && s.length <= 115 && /[.!?]$/.test(s) && !JUNK.test(s) && !out.includes(s)) out.push(s);
    if (out.length >= 12) break;
  }
  return out;
}

const metaPatterns = (name, attr) => new RegExp(`(<meta\\s+${attr}="${name}"\\s+content=")([^"]*)(")`, 'i');
const TITLE_RE = /(<title>)([^<]*)(<\/title>)/i;
const DESC = [metaPatterns('description', 'name'), metaPatterns('og:description', 'property'), metaPatterns('twitter:description', 'name')];
const TTL = [TITLE_RE, metaPatterns('og:title', 'property'), metaPatterns('twitter:title', 'name')];

export function inspect(html) {
  const end = html.search(/<\/head>/i);
  if (end < 0) return null;
  const head = html.slice(0, end);
  const t = head.match(TITLE_RE), d = head.match(DESC[0]);
  if (!t || !d) return null;
  const robots = (head.match(/<meta\s+name="robots"\s+content="([^"]*)"/i) || [])[1] || '';
  if (/noindex/i.test(robots) || /http-equiv="refresh"/i.test(head)) return null;
  const canonical = (head.match(/<link\s+rel="canonical"\s+href="([^"]*)"/i) || [])[1] || '';
  return { head, rest: html.slice(end), title: decode(t[2]).trim(), desc: decode(d[2]).trim(), canonical };
}

const kindOf = (rel) => rel.startsWith('p/') ? 'product' : rel.startsWith('live-tv/') ? 'livetv' : rel.startsWith('c/global/') || rel.startsWith('global/') ? 'global'
  : rel.startsWith('c/') ? 'category' : rel.startsWith('b/') ? 'blog' : 'other';
const mainOf = (html) => (html.match(/<main\b[\s\S]*?<\/main>/i) || [''])[0];

function* walk(dir, rel = '') {
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    if (e.isDirectory()) { if (!(rel === '' && SKIP_DIRS.has(e.name)) && !e.name.startsWith('.')) yield* walk(dir, path.join(rel, e.name)); }
    else if (e.name.endsWith('.html')) yield path.join(rel, e.name).replace(/\\/g, '/');
  }
}
const urlOf = (rel) => rel === 'index.html' ? `${SITE}/` : rel.endsWith('/index.html') ? `${SITE}/${rel.slice(0, -10)}` : `${SITE}/${rel}`;

/* Invariant: only the title / description meta tags may differ. Everything after </head> (the shared header and footer
   markup) is byte-identical, and so is the rest of the <head>. */
const maskMeta = (head) => head
  .replace(/<title>[^<]*<\/title>/i, '<title></title>')
  .replace(/(<meta\s+(?:name|property)="(?:description|og:description|twitter:description|og:title|twitter:title)"\s+content=")[^"]*(")/gi, '$1$2');
export function assertOnlyMetaChanged(rel, before, after) {
  const b = before.search(/<\/head>/i), a = after.search(/<\/head>/i);
  if (b < 0 || a < 0 || before.slice(b) !== after.slice(a) || maskMeta(before.slice(0, b)) !== maskMeta(after.slice(0, a))) throw new Error(`${rel}: refusing to write, something other than title/description meta would change`);
}

export function processPage(rel, html, { dropBrand = false } = {}) {
  const info = inspect(html);
  if (!info || (info.canonical && info.canonical.replace(/\/$/, '') !== urlOf(rel).replace(/\/$/, ''))) return null;
  const main = mainOf(html);
  let rawTitle = info.title;
  const cutEntity = /^(.*?)&amp(?![;a-z0-9])(.*)$/.exec((html.match(TITLE_RE) || [])[2] || '');   // generator cut "&amp;" off a long name
  if (cutEntity) {
    const h1 = decode(((main.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
    const stem = decode(cutEntity[1]).trim();
    if (h1.startsWith(stem)) rawTitle = h1 + decode(cutEntity[2]);
  }
  const title = fitTitle(rawTitle, { dropBrand });
  const desc = fitDescription(info.desc, { kind: kindOf(rel), sentences: info.desc.length < DESC_MIN ? pageSentences(main) : [] });
  let head = info.head;
  const changes = [];
  const apply = (pats, oldV, newV, field, reason) => {
    if (oldV === newV) return;
    for (const re of pats) head = head.replace(re, (m, a, v, c) => (decode(v).trim() === oldV ? a + esc(newV) + c : m));
    changes.push({ file: rel, field, before: oldV, after: newV, reason });
  };
  apply(TTL, info.title, title, 'title', rawTitle !== info.title ? 'truncated name repaired from the page H1; title shortened to fit' : `title over ${TITLE_MAX} characters`);
  apply(DESC, info.desc, desc, 'description', info.desc.length > DESC_MAX ? `description over ${DESC_MAX} characters` : `description under ${DESC_MIN} characters`);
  const out = head + info.rest;
  assertOnlyMetaChanged(rel, html, out);
  return { before: { title: info.title, desc: info.desc }, after: { title, desc }, html: out, changes };
}

const tally = () => ({ pages: 0, titleOver60: 0, descUnder140: 0, descOver160: 0 });
const count = (t, title, desc) => { t.pages++; if (title.length > TITLE_MAX) t.titleOver60++; if (desc.length < DESC_MIN) t.descUnder140++; if (desc.length > DESC_MAX) t.descOver160++; };

function main() {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const reportAt = args.includes('--report') ? args[args.indexOf('--report') + 1] : '';
  const dirs = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--report' && args[i - 1] !== '--budget');
  const before = tally(), after = tally(), log = [], titleSeen = new Map(), titleBefore = new Map();
  let changed = 0;
  const files = [];
  for (const rel of walk(ROOT)) if (rel !== '404.html' && (!dirs.length || dirs.some((d) => rel === d || rel.startsWith(d.replace(/\/?$/, '/'))))) files.push(rel);
  // Pass 1: which shortened titles would collide with another page's title? Those lose the brand suffix to keep more of the name.
  const proposed = new Map(), orig = new Map();
  for (const rel of files) {
    const info = inspect(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
    if (!info) continue;
    const t = fitTitle(info.title);
    orig.set(rel, info.title);
    if (!proposed.has(t)) proposed.set(t, []);
    proposed.get(t).push(rel);
  }
  const dropBrand = new Set([...proposed.values()].filter((g) => g.length > 1).flat().filter((rel) => fitTitle(orig.get(rel)) !== orig.get(rel)));
  for (const rel of files) {
    const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const r = processPage(rel, html, { dropBrand: dropBrand.has(rel) });
    if (!r) continue;
    count(before, r.before.title, r.before.desc); count(after, r.after.title, r.after.desc);
    titleSeen.set(r.after.title, (titleSeen.get(r.after.title) || 0) + 1);
    titleBefore.set(r.before.title, (titleBefore.get(r.before.title) || 0) + 1);
    if (r.html !== html) { changed++; log.push(...r.changes); if (!check) fs.writeFileSync(path.join(ROOT, rel), r.html); }
  }
  const dup = [...titleSeen.values()].filter((n) => n > 1).length;
  const dupBefore = [...titleBefore.values()].filter((n) => n > 1).length;
  if (reportAt) {
    const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
    fs.mkdirSync(path.dirname(path.resolve(reportAt)), { recursive: true });
    fs.writeFileSync(reportAt, 'file,field,before,after,reason\n' + log.map((c) => [c.file, c.field, c.before, c.after, c.reason].map(q).join(',')).join('\n') + '\n');
  }
  console.log(JSON.stringify({ mode: check ? 'check' : 'write', scanned: before.pages, before, after, pagesChanged: changed, duplicateTitleGroups: { before: dupBefore, after: dup } }));
  const remaining = after.titleOver60 + after.descUnder140 + after.descOver160;
  const budget = args.includes('--budget') ? Number(args[args.indexOf('--budget') + 1]) : 0;
  if (check && (changed || remaining > budget)) process.exit(1);   // --budget N tolerates N pages that need hand-written copy
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
