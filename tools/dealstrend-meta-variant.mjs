#!/usr/bin/env node
/**
 * Deals Trend meta variant: gives product, category and blog pages titles and meta descriptions that differ
 * from the Sasta Milaga copy of the same catalogue, so the two domains do not publish identical snippets.
 *
 *   node tools/dealstrend-meta-variant.mjs            rewrite pages in p/, c/, c/global/, b/
 *   node tools/dealstrend-meta-variant.mjs --check    change nothing; exit 1 if any page would still change
 *
 * Rules: nothing is invented. Only facts the page already states are used (name, price, product count,
 * cash on delivery, 7-day returns, prices in PKR, WhatsApp ordering). A rewrite that cannot meet the SEO gate
 * (title <= 60, description 140-160) is skipped, so the page keeps its current, compliant text.
 * Idempotent: rewritten pages match the variant patterns and are left alone on the next run.
 * Only <head> meta is changed: <title>, og:title, twitter:title, description, og:description, twitter:description.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { trimWords, fitTitle, decode, TITLE_MAX, DESC_MIN, DESC_MAX } from './seo-meta-normalize.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BRAND = ' | Deals Trend';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const meta = (name, attr) => new RegExp(`(<meta\\s+${attr}="${name}"\\s+content=")([^"]*)(")`, 'i');
const TITLES = [/(<title>)([^<]*)(<\/title>)/i, meta('og:title', 'property'), meta('twitter:title', 'name')];
const DESCS = [meta('description', 'name'), meta('og:description', 'property'), meta('twitter:description', 'name')];
const PAD = [' Prices are shown in PKR.', ' Order online or on WhatsApp.'];

const okTitle = (t) => t && t.length <= TITLE_MAX;
const okDesc = (d) => d && d.length >= DESC_MIN && d.length <= DESC_MAX;

/** Build "<head><name><tail>", trimming only the name to fit; pad with stated facts up to the minimum. */
function compose(head, name, tail, pads = PAD) {
  const room = DESC_MAX - head.length - tail.length;
  if (room < 12) return null;
  const n = trimWords(name, room);
  if (n.length < 2) return null;
  let d = head + n + tail;
  for (const p of pads) if (d.length < DESC_MIN && d.length + p.length <= DESC_MAX) d += p;
  return okDesc(d) ? d : null;
}

export function productVariant(title, desc) {
  let t = null, d = null;
  if (!/^Buy /.test(title) && title.endsWith(BRAND)) {
    const fitted = fitTitle(`Buy ${title.slice(0, -BRAND.length)}${BRAND}`);   // keeps "Product – option" endings
    if (/^Buy .{12,}/.test(fitted) && fitted.endsWith(BRAND)) t = fitted;
  }
  const m = desc.match(/^(.+?)\. (Rs [\d,]+)\. Cash on delivery across Pakistan, 7-day returns\./);
  if (m && !/^Order .* at Deals Trend\./.test(desc)) d = compose('Order ', m[1], ` for ${m[2]} at Deals Trend. Cash on delivery across Pakistan, 7-day returns.`);
  return { title: okTitle(t) ? t : null, desc: d };
}

export function categoryVariant(title, desc) {
  let t = null, d = null;
  const lt = title.match(/^(.+?) – buy (?:online )?in Pakistan \| Deals Trend$/);
  if (lt) for (const c of [`${lt[1]} deals – shop online in Pakistan${BRAND}`, `${lt[1]} deals in Pakistan${BRAND}`]) if (okTitle(c)) { t = c; break; }
  const gt = title.match(/^(.+?) – global shop \| Deals Trend$/);
  if (gt) for (const c of [`${gt[1]} – worldwide supplier deals${BRAND}`, `${gt[1]} – global deals${BRAND}`]) if (okTitle(c)) { t = c; break; }
  const ld = desc.match(/^Shop ([\d,]+) (.+?) products at Deals Trend\b/);
  if (ld) d = compose(`Browse ${ld[1]} `, ld[2], ' deals on Deals Trend with prices in PKR, cash on delivery across Pakistan and 7-day returns.', [' Order online or on WhatsApp.']);
  const gd = desc.match(/^Explore (.+?) supplier listings at Deals Trend\./);
  if (gd) d = compose('Find ', gd[1], ' from global suppliers on Deals Trend. Check destination availability and confirm stock, shipping and final price.', [' Compare options first.', ' Compare all options.']);
  return { title: t, desc: d };
}

/** Blog: the same facts in a different order - the closing sentence leads. */
export function blogVariant(title, desc) {
  if (/^Deals Trend guide:/.test(desc)) return { title: null, desc: null };
  const s = desc.match(/[^.!?]+[.!?]+(\s|$)/g);
  if (!s || s.length < 2) return { title: null, desc: null };
  const last = s[s.length - 1].trim();
  let d = null;
  if (/^Deals Trend guide\.?$/.test(last) && s.length >= 2) {
    const body = s.slice(0, -1).join('').trim();
    for (const c of [`Deals Trend guide: ${body}`]) if (okDesc(c)) d = c;
    if (!d) { const c = `Deals Trend guide: ${trimWords(body.replace(/[.!?]$/, ''), DESC_MAX - 20)}.`; if (okDesc(c)) d = c; }
  }
  return { title: null, desc: d };
}

function apply(html, res) {
  const head = html.match(/<head\b[\s\S]*?<\/head>/i);
  if (!head) return html;
  let h = head[0];
  if (res.title) for (const re of TITLES) h = h.replace(re, (all, a, v, b) => a + esc(res.title) + b);
  if (res.desc) for (const re of DESCS) h = h.replace(re, (all, a, v, b) => a + esc(res.desc) + b);
  return h === head[0] ? html : html.replace(head[0], h);
}

export function processPage(rel, html) {
  if (/<meta\s+name="robots"\s+content="[^"]*noindex/i.test(html)) return null;
  const title = decode((html.match(TITLES[0]) || [])[2] || '').trim();
  const desc = decode((html.match(DESCS[0]) || [])[2] || '').trim();
  if (!title) return null;
  const fn = rel.startsWith('p/') ? productVariant : rel.startsWith('c/') ? categoryVariant : rel.startsWith('b/') ? blogVariant : null;
  if (!fn) return null;
  const res = fn(title, desc);
  if (!res.title && !res.desc) return null;
  const out = apply(html, res);
  return out === html ? null : out;
}

function* walk(dir, rel) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (rel === 'c' && e.name === 'global') yield* walk(path.join(dir, e.name), `${rel}/${e.name}`); }
    else if (e.name.endsWith('.html')) yield `${rel}/${e.name}`;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  const counts = { scanned: 0, changed: 0 };
  for (const d of ['p', 'c', 'b']) for (const rel of walk(path.join(ROOT, d), d)) {
    counts.scanned++;
    const file = path.join(ROOT, rel);
    const out = processPage(rel, fs.readFileSync(file, 'utf8'));
    if (!out) continue;
    counts.changed++;
    if (!check) fs.writeFileSync(file, out);
  }
  console.log(JSON.stringify(counts));
  if (check && counts.changed) process.exit(1);
}
