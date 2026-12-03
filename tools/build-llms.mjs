#!/usr/bin/env node
/**
 * Build the AI-readable layer from the pages in this repository:
 *   llms.txt        curated index (llmstxt.org layout)
 *   llms-full.txt   readable markdown of the highest-priority pages
 *   *.md            clean markdown mirror of each key page, blog post and category
 *                   (append .md to an .html URL; /dir/ pages use /dir.md; home is /index.md)
 * It also adds <link rel="alternate" type="text/markdown"> to the <head> of pages that have a
 * mirror and are not rebuilt by another generator. The shared header and footer are never touched.
 *
 *   node tools/build-llms.mjs            write everything
 *   node tools/build-llms.mjs --check    fail if any generated file is out of date
 *
 * Nothing is invented: titles, descriptions and text come from each page. A link is kept only if
 * it resolves to a file in this repository (the same rule tools/validate-ai-site-index.mjs applies).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://dealstrend.com';
const CHECK = process.argv.includes('--check');
const BRAND = /\s*[|–-]\s*Deals Trend\s*$/i;
const MD_CAP = { page: 60000, category: 30000 };
const FULL_LIMITS = { key: 12000, blog: 6000, category: 2500, total: 500, bytes: 3_000_000 };
const NO_LINK = new Set(['/shop/', '/global-shop/', '/ur/', '/ar/']);
// tools/ai-reference-integrity.test.mjs forbids these phrases in the AI reference documents; skip any copied line that has one.
const REFERENCE_GUARD = /11,763|free above Rs|https:\/\/dealstrend\.com\/#\//;

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

// ---------------------------------------------------------------- html -> markdown
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', middot: '·', copy: '©', times: '×' };
export const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }
  return ENT[e.toLowerCase()] ?? m;
});
const SKIP = new Set(['nav', 'script', 'style', 'noscript', 'svg', 'form', 'button', 'select', 'option', 'input', 'textarea', 'iframe', 'template', 'dialog', 'picture', 'video', 'audio', 'canvas', 'img']);
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'source', 'area', 'base', 'col', 'embed', 'wbr']);
const BLOCK = new Set(['p', 'div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'figure', 'figcaption', 'details', 'summary', 'address', 'dl', 'dt', 'dd']);

/** Resolve an href against the page URL; return an absolute canonical URL or '' when it must be dropped. */
export function resolveLink(href, pageUrl, fileExists = exists) {
  if (!href || /^(#|mailto:|tel:|javascript:|sms:|whatsapp:)/i.test(href)) return '';
  let u;
  try { u = new URL(href, pageUrl); } catch { return ''; }
  if (u.hostname === 'www.dealstrend.com') u.hostname = 'dealstrend.com';
  if (u.origin !== SITE) return /^https?:$/.test(u.protocol) ? u.href : '';
  if (u.hash.startsWith('#/') || NO_LINK.has(u.pathname) || u.pathname.startsWith('/category/')) return '';
  const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
  if (rel.includes('..')) return '';
  const file = rel.endsWith('/') || rel === '' ? rel + 'index.html' : rel;
  if (!fileExists(file)) return '';
  return SITE + u.pathname; // drop query and fragment: canonical form only
}

export function htmlToMarkdown(html, pageUrl, fileExists = exists) {
  const tokens = html.match(/<!--[\s\S]*?-->|<\/?[a-zA-Z][^<>]*>|[^<]+|</g) || [];
  const out = [];
  let line = '';
  let skipDepth = 0, skipTag = '';
  const lists = []; // {ordered, n}
  const links = []; // open link stack: {href, start}
  const fmt = []; // open strong/em stack: {tag, mark, start}
  let table = null;
  let quote = 0;
  const flush = () => {
    const t = line.replace(/[ \t]+/g, ' ').trim();
    line = '';
    if (t) out.push(t);
  };
  const blank = () => { flush(); if (out.length && out[out.length - 1] !== '') out.push(''); };
  const text = (s) => { line += s; };
  for (const tok of tokens) {
    if (tok.startsWith('<!--')) continue;
    const m = tok.match(/^<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^<>]*)>$/);
    if (!m) { if (!skipDepth) text(decode(tok).replace(/\s+/g, ' ')); continue; }
    const close = m[1] === '/', tag = m[2].toLowerCase(), attrs = m[3];
    const selfClosed = /\/\s*$/.test(attrs) || VOID.has(tag);
    if (skipDepth) {
      if (tag === skipTag && !selfClosed) skipDepth += close ? -1 : 1;
      continue;
    }
    if (!close && (SKIP.has(tag) || /\saria-hidden\s*=\s*["']true["']|\shidden(\s|=|$)|class\s*=\s*["'][^"']*\b(sm-card__price|sr-only|visually-hidden)\b/i.test(attrs)) && !selfClosed) {
      skipDepth = 1; skipTag = tag; continue;
    }
    if (!close && SKIP.has(tag)) continue;
    if (/^h[1-6]$/.test(tag)) {
      if (close) { const t = line.trim(); line = ''; if (t) { out.push('#'.repeat(Number(tag[1])) + ' ' + t); out.push(''); } }
      else { blank(); line = ''; }
      continue;
    }
    switch (tag) {
      case 'br': flush(); break;
      case 'hr': blank(); break;
      case 'ul': case 'ol':
        if (close) { lists.pop(); blank(); } else { flush(); lists.push({ ordered: tag === 'ol', n: 0 }); }
        break;
      case 'li':
        if (close) flush();
        else { flush(); const l = lists[lists.length - 1] || { ordered: false, n: 0 }; l.n++; line = '  '.repeat(Math.max(0, lists.length - 1)) + (l.ordered ? `${l.n}. ` : '- '); }
        break;
      case 'blockquote': flush(); quote += close ? -1 : 1; if (close) blank(); break;
      case 'a':
        if (close) {
          const l = links.pop();
          if (l) {
            const label = line.slice(l.start).trim();
            line = line.slice(0, l.start);
            if (label) line += l.url ? `[${label.replace(/[\[\]]/g, '')}](${l.url})` : label;
          }
        } else {
          const href = (attrs.match(/\shref\s*=\s*"([^"]*)"/i) || attrs.match(/\shref\s*=\s*'([^']*)'/i) || [])[1];
          links.push({ start: line.length, url: resolveLink(href && decode(href), pageUrl, fileExists) });
        }
        break;
      case 'strong': case 'b': case 'em': case 'i': case 'summary': {
        const mark = tag === 'em' || tag === 'i' ? '*' : '**';
        if (tag === 'summary') { if (close) { /* handled below */ } else flush(); }
        if (!close) fmt.push({ tag, mark, start: line.length });
        else {
          const i = fmt.map((f) => f.tag).lastIndexOf(tag);
          if (i >= 0) {
            const [f] = fmt.splice(i, 1);
            const inner = line.slice(f.start).trim();
            line = line.slice(0, f.start) + (inner ? `${f.mark}${inner}${f.mark} ` : '');
          }
          if (tag === 'summary') blank();
        }
        break;
      }
      case 'table': if (close) { renderTable(table, out); table = null; blank(); } else { blank(); table = []; } break;
      case 'tr': if (table) { if (close) { const row = table.cur; if (row && row.length) table.push(row); table.cur = null; } else table.cur = []; } break;
      case 'th': case 'td':
        if (table) { if (close) { const t = line.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim(); line = ''; (table.cur ||= []).push({ t, head: tag === 'th' }); } else { line = ''; } }
        break;
      case 'caption': if (close && table) { const t = line.trim(); line = ''; if (t) out.push(`**${t}**`, ''); } else if (!close) { line = ''; } break;
      default:
        if (BLOCK.has(tag)) blank();
    }
    if (quote && line === '' && !close && (tag === 'p' || tag === 'blockquote')) line = '> ';
  }
  flush();
  // Tidy: collapse blank runs and duplicated consecutive lines, repair emphasis spacing.
  const res = [];
  for (const l of out) {
    const v = l.replace(/\*\*\s*\*\*/g, '').replace(/ +([.,;:!?)])/g, '$1');
    if (v === '' && (res.length === 0 || res[res.length - 1] === '')) continue;
    if (v !== '' && v === res[res.length - 1]) continue;
    res.push(v);
  }
  while (res.length && res[res.length - 1] === '') res.pop();
  return res.join('\n');
}

function renderTable(rows, out) {
  if (!rows || !rows.length) return;
  const width = Math.max(...rows.map((r) => r.length));
  const cells = rows.map((r) => Array.from({ length: width }, (_, i) => r[i]?.t ?? ''));
  const headIdx = rows[0].some((c) => c.head) ? 0 : -1;
  const head = headIdx === 0 ? cells[0] : Array.from({ length: width }, () => '');
  out.push('| ' + head.join(' | ') + ' |', '| ' + head.map(() => '---').join(' | ') + ' |');
  for (const r of cells.slice(headIdx === 0 ? 1 : 0)) out.push('| ' + r.join(' | ') + ' |');
}

// ---------------------------------------------------------------- page model
const between = (html, open, close) => { const i = html.search(open); if (i < 0) return ''; const rest = html.slice(i); const j = rest.search(close); return j < 0 ? rest : rest.slice(0, j); };
export function pageInfo(rel, html) {
  const main = (html.match(/<main\b[\s\S]*?<\/main>/i) || [''])[0];
  const meta = (name) => decode((html.match(new RegExp(`<meta[^>]+name="${name}"[^>]+content="([^"]*)"`, 'i')) || [])[1] || '');
  const title = decode((html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '').replace(BRAND, '').trim();
  const h1 = decode(((main.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
  const canonical = (html.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i) || [])[1] || '';
  const date = (html.match(/"datePublished"\s*:\s*"(\d{4}-\d{2}-\d{2})/) || [])[1] || '';
  return { rel, main, title: h1 || title, description: meta('description').replace(/\s+/g, ' ').trim(), canonical, date, robots: meta('robots') };
}
const urlFor = (rel) => rel === 'index.html' ? SITE + '/' : rel.endsWith('/index.html') ? `${SITE}/${rel.slice(0, -11)}/` : `${SITE}/${rel}`;
const mdPathFor = (rel) => rel === 'index.html' ? 'index.md' : rel.endsWith('/index.html') ? `${rel.slice(0, -11)}.md` : `${rel}.md`;
const clip = (s, n) => (s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…');
const oneLine = (s, n = 160) => clip(String(s || '').replace(/\s+/g, ' ').trim(), n);

const KEY = ['about', 'faq', 'how-to-order', 'shipping', 'returns', 'return-policy', 'contact', 'terms', 'privacy', 'track', 'safe-shopping', 'deals', 'travel', 'visa', 'live-tv'];
const PRIORITY_CATS = ['home-and-living', 'electronics-and-appliances', 'fashion-and-apparel', 'health-and-beauty'];

export function collectPages() {
  const pages = [];
  const add = (rel, kind) => {
    if (!exists(rel)) return;
    const html = read(rel);
    const info = pageInfo(rel, html);
    if (!info.main || !info.title) return;
    if (/noindex/i.test(info.robots)) return;
    if (info.canonical && info.canonical.replace(/\/$/, '') !== urlFor(rel).replace(/\/$/, '')) return; // only canonical pages
    pages.push({ ...info, kind, url: urlFor(rel), md: mdPathFor(rel), html });
  };
  add('index.html', 'key');
  for (const d of KEY) add(`${d}/index.html`, 'key');
  const blog = fs.readdirSync(path.join(ROOT, 'b')).filter((f) => f.endsWith('.html')).sort();
  for (const f of blog.filter((x) => !/^page-\d+\.html$/.test(x))) add(`b/${f}`, f === 'index.html' ? 'key' : 'blog'); // skip blog pagination
  const cats = (dir) => fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith('.html') && f !== 'index.html')
    .filter((f) => !(/-\d+\.html$/.test(f) && exists(`${dir}/${f.replace(/-\d+\.html$/, '.html')}`))); // pagination copies
  for (const f of cats('c').sort()) add(`c/${f}`, 'category');
  add('c/global/index.html', 'key');
  for (const f of cats('c/global').sort()) add(`c/global/${f}`, 'globalcat');
  return pages;
}

function bodyMarkdown(page) {
  const cap = page.kind === 'category' || page.kind === 'globalcat' ? MD_CAP.category : MD_CAP.page;
  let body = htmlToMarkdown(page.main, page.url);
  const h = body.split('\n').findIndex((l) => l.startsWith('# '));
  body = h >= 0 ? body.split('\n').slice(h).join('\n') : `# ${page.title}\n\n${body}`; // drop breadcrumb / eyebrow text before the H1
  if (body.length > cap) body = clip(body, cap) + '\n\n[Truncated. Read the full page at ' + page.url + ']';
  const [first, ...rest] = body.split('\n');
  const desc = page.description && !body.includes(page.description.slice(0, 40)) ? `\n\n> ${page.description}` : '';
  return { first, text: first + desc + '\n' + rest.join('\n') };
}

export function buildMarkdown(page) {
  const head = [`Source: ${page.url}`, 'Format: markdown copy of the page content; navigation, scripts and forms removed.'];
  if (page.date) head.push(`Published: ${page.date}`);
  return `${head.join('\n')}\n\n${bodyMarkdown(page).text}`.replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

// ---------------------------------------------------------------- llms.txt / llms-full.txt
const li = (p, desc) => `- [${p.title}](${p.url}): ${oneLine(desc ?? p.description ?? p.title)}`;

export function buildLlms(pages) {
  const by = (kind) => pages.filter((p) => p.kind === kind);
  const key = (d) => pages.find((p) => p.rel === `${d}/index.html`);
  const catBySlug = (s) => pages.find((p) => p.rel === `c/${s}.html`);
  const blog = by('blog').sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.rel.localeCompare(b.rel));
  const guides = blog.filter((p) => !/practical-shopping-guide|compatibility-checklist/.test(p.rel));
  const regional = blog.filter((p) => /practical-shopping-guide|compatibility-checklist/.test(p.rel));
  const sec = (title, rows) => rows.length ? `## ${title}\n${rows.join('\n')}\n` : '';
  const hero = PRIORITY_CATS.map(catBySlug).filter(Boolean);
  const globalIdx = pages.find((p) => p.rel === 'c/global/index.html');
  const home = pages.find((p) => p.rel === 'index.html');
  const rows = {
    products: [
      home && `- [Homepage](${home.url}): overview of shopping, travel and media services.`,
      globalIdx && `- [Global product categories](${globalIdx.url}): supplier discovery by category; not a live availability guarantee.`,
      ...hero.map((p) => li(p, 'Local product discovery with cash on delivery in Pakistan.')),
    ].filter(Boolean),
    categories: [
      `- [All local categories](${SITE}/sitemap.html): full list of Pakistan local product categories.`,
      `- [Sitemap index](${SITE}/sitemap.xml): every public page.`,
      `- [Qualified supplier product sitemap](${SITE}/sitemap-global-qualified.xml): eligible subset only.`,
    ].filter(() => exists('sitemap.html') && exists('sitemap.xml')),
    guides: [key('faq') && li(key('faq'), 'Product, payment and order questions.'), key('how-to-order') && li(key('how-to-order'), 'The order process step by step.'),
      key('safe-shopping') && li(key('safe-shopping')), ...guides.slice(0, 20).map((p) => li(p))].filter(Boolean),
    deals: [key('deals') && li(key('deals'))].filter(Boolean),
    about: [key('about') && li(key('about'), 'Store identity and fulfilment model.'), key('shipping') && li(key('shipping'), 'Delivery policy; the final address-specific quote controls availability.'),
      key('returns') && li(key('returns'), 'Published return terms and applicable consumer rights.'), key('return-policy') && li(key('return-policy')),
      key('track') && li(key('track'), 'Order tracking.'), key('contact') && li(key('contact'), 'Official support and corrections.'),
      key('terms') && li(key('terms')), key('privacy') && li(key('privacy'))].filter(Boolean),
    media: [key('travel') && li(key('travel'), 'Travel enquiries and available service routes.'), key('visa') && li(key('visa'), 'Destination information; confirm current requirements with official immigration authorities.'),
      key('live-tv') && li(key('live-tv'), 'Channel discovery; playback and rights may vary by country.')].filter(Boolean),
  };
  const optional = [
    ...by('category').filter((p) => !hero.includes(p)).sort((a, b) => a.title.localeCompare(b.title)).map((p) => li(p)),
    ...guides.slice(20).map((p) => li(p)),
    ...regional.map((p) => li(p)),
  ];
  const identity = 'Deals Trend provides local shopping in Pakistan, international supplier product discovery, travel enquiries and a live TV directory. Product availability, delivery, payment eligibility and final prices must be confirmed for the selected item and destination.';
  const txt = [
    '# Deals Trend', '', `> ${identity}`, '',
    'Deals Trend runs a Pakistan local catalogue (prices in PKR, cash on delivery) and a separate global supplier catalogue for product discovery and enquiry. It does not make the products it lists. Delivery, stock and final price are confirmed per item and destination.', '',
    'Every page linked below also has a clean markdown copy: add .md to an .html address, use /about.md for the /about/ page, and /index.md for the home page. Product detail pages do not have markdown copies.', '',
    sec('Products', rows.products), sec('Categories', rows.categories), sec('Guides and FAQs', rows.guides), sec('Deals', rows.deals), sec('About, policies and contact', rows.about), sec('Travel, visa and media', rows.media),
    '## Discovery and attribution',
    `- [Extended reference](${SITE}/llms-full.txt): readable text of the main pages, source limitations and citation guidance.`,
    `- [Sitemap index](${SITE}/sitemap.xml): public page discovery.`,
    `- [Robots policy](${SITE}/robots.txt): crawler directives, including which AI crawlers may fetch pages.`, '',
    sec('Optional', optional),
    'When referencing a page, attribute the named author where available, otherwise Deals Trend as publisher. Use the canonical URL and an actual publication or revision date when displayed; otherwise give the date accessed. Verify volatile facts against the current product, policy or official source. Do not treat this file as permission to train, bypass crawler restrictions, or a guarantee of indexing, delivery or availability.',
  ].filter((x) => x !== undefined).join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';

  // llms-full.txt: keep the curated source guide, then the readable text of the priority pages.
  let preface = '';
  try { preface = (read('llms-full.txt').split('\n<!-- pages -->')[0] || '').trimEnd(); } catch { /* first run */ }
  const ordered = [
    ...pages.filter((p) => p.kind === 'key'),
    ...hero,
    ...blog.slice(0, 60),
    ...by('category').filter((p) => !hero.includes(p)),
    ...by('globalcat'),
  ].slice(0, FULL_LIMITS.total);
  const parts = [preface, '\n<!-- pages -->', `\n## Page contents (${ordered.length} pages)\n`, 'Each section starts with the canonical URL. Text is copied from the page; confirm volatile facts on the page itself.\n'];
  let bytes = parts.join('\n').length, count = 0;
  for (const p of ordered) {
    const lim = p.kind === 'key' ? FULL_LIMITS.key : p.kind === 'blog' ? FULL_LIMITS.blog : FULL_LIMITS.category;
    const { text } = bodyMarkdown(p);
    const md = text.split('\n').slice(1).filter((l) => !REFERENCE_GUARD.test(l)).join('\n').trim().replace(/^(#{1,6}) /gm, (m, h) => '#'.repeat(Math.min(6, h.length + 3)) + ' ');
    const chunk = `\n---\n\n### ${p.title}\nURL: ${p.url}\n\n${clip(md, lim)}\n`;
    if (bytes + chunk.length > FULL_LIMITS.bytes) break;
    parts.push(chunk); bytes += chunk.length; count++;
  }
  const full = parts.join('\n').replace(/\n{3,}/g, '\n\n').replace(`(${ordered.length} pages)`, `(${count} pages)`).trimEnd() + '\n';
  return { txt, full, count };
}

// ---------------------------------------------------------------- head advertisement (never touches header/footer)
export function addAlternate(html, mdUrl) {
  const tag = `<link rel="alternate" type="text/markdown" href="${mdUrl}">`;
  if (/rel="alternate"\s+type="text\/markdown"/i.test(html)) return html.replace(/<link rel="alternate" type="text\/markdown" href="[^"]*">/i, tag);
  const canon = html.match(/<link[^>]+rel="canonical"[^>]*>/i);
  if (canon) return html.replace(canon[0], canon[0] + '\n' + tag);
  return html;
}

// ---------------------------------------------------------------- main
function main() {
  const pages = collectPages();
  const writes = new Map();
  for (const p of pages) writes.set(p.md, buildMarkdown(p));
  const { txt, full, count } = buildLlms(pages);
  writes.set('llms.txt', txt); writes.set('llms-full.txt', full);
  // Advertise mirrors on pages no other generator rebuilds (blog posts get theirs from tools/build-blog.mjs).
  const HAND_MAINTAINED = new Set(['about', 'faq', 'how-to-order', 'shipping', 'returns', 'return-policy', 'contact', 'terms', 'privacy', 'safe-shopping', 'deals', 'track', 'visa'].map((d) => `${d}/index.html`));
  for (const p of pages.filter((x) => HAND_MAINTAINED.has(x.rel))) {
    const next = addAlternate(p.html, SITE + '/' + p.md);
    if (next !== p.html) writes.set(p.rel, next);
  }
  let stale = 0, written = 0;
  for (const [rel, content] of writes) {
    const file = path.join(ROOT, rel);
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (current === content) continue;
    stale++;
    if (!CHECK) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); written++; }
  }
  const kinds = pages.reduce((a, p) => ((a[p.kind] = (a[p.kind] || 0) + 1), a), {});
  console.log(JSON.stringify({ pages: pages.length, kinds, markdown_files: pages.length, llms_txt_bytes: txt.length, llms_full_bytes: full.length, llms_full_pages: count, changed: stale, written }));
  if (CHECK && stale) { console.error(`${stale} generated file(s) are out of date; run node tools/build-llms.mjs`); process.exit(1); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
