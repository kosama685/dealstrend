#!/usr/bin/env node
/**
 * Semantic category interlinking for Deals Trend.
 * Local categories (c/*.html, cash on delivery in Pakistan) and global supplier categories (c/global/*.html) are named
 * differently, so they almost never link to each other. This adds a "Related categories" block to each indexable
 * category page: the closest categories on the other side (and on its own side), scored by shared words weighted by
 * how rare each word is (IDF), using only the category names the pages already publish.
 *
 *   node tools/dealstrend-related-categories.mjs           rewrite pages
 *   node tools/dealstrend-related-categories.mjs --check   exit 1 if any page would change
 * Idempotent: the block is marked data-dt-related and replaced in place; pagination and noindex pages are skipped.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STOP = new Set(['and', 'for', 'the', 'of', 'with', 'in', 'to', 'a', 'an', 'other', 'others', 'more', 'accessories', 'accessory', 'products', 'product', 'items', 'set', 'sets', 'kit', 'kits', 's']);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#0?39;|&#x27;|&apos;/gi, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const stem = (w) => w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 3 && w.endsWith('es') && /(ch|sh|x|ss)es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
// Same-meaning words mapped to one form, so "Automotive" meets "Car Electronics" and "Haircare" meets "Hair Clips".
const SYN = { automotive: 'car', automobile: 'car', auto: 'car', vehicle: 'car', motorbike: 'motorcycle', haircare: 'hair', skincare: 'skin',
  cosmetic: 'makeup', fragrance: 'perfume', cookware: 'kitchen', cooking: 'kitchen', dining: 'kitchen', baking: 'kitchen', infant: 'baby',
  kid: 'kids', children: 'kids', child: 'kids', toddler: 'kids', dog: 'pet', cat: 'pet', animal: 'pet', mobile: 'phone', cellphone: 'phone',
  headset: 'headphone', earphone: 'headphone', airpod: 'headphone', smartwatch: 'watch', game: 'gaming', gamepad: 'gaming',
  luggage: 'travel', fitness: 'sport', gym: 'sport', sports: 'sport', woman: 'women', ladies: 'women', man: 'men', mens: 'men', womens: 'women',
  wear: 'clothing', apparel: 'clothing', clothes: 'clothing', decoration: 'decor', bed: 'bedding', linen: 'bedding', stationery: 'office',
  diy: 'tool', handbag: 'bag', backpack: 'bag', camera: 'photography', photo: 'photography', gift: 'gift', gifting: 'gift' };
const tokens = (name) => [...new Set(name.toLowerCase().replace(/&/g, ' ').replace(/'s\b/g, '').split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w)).map(stem).map((w) => SYN[w] || w).filter((w) => w.length > 1))];

function groupsOf() {
  try {
    const js = fs.readFileSync(path.join(ROOT, 'data/cj/manifest.js'), 'utf8');
    const m = JSON.parse(js.slice(js.indexOf('{'), js.lastIndexOf('}') + 1));
    return new Map(m.cats.map((c) => [c.s, c.g || '']));
  } catch { return new Map(); }
}

function load(dir, kind) {
  const groups = kind === 'global' ? groupsOf() : new Map();
  const out = [];
  for (const f of fs.readdirSync(path.join(ROOT, dir))) {
    if (!f.endsWith('.html') || f === 'index.html' || /-\d+\.html$/.test(f)) continue;
    const rel = `${dir}/${f}`, html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    if (/<meta\s+name="robots"\s+content="[^"]*noindex/i.test(html) || !html.includes('</main>')) continue;
    const h1 = html.match(/<h1[^>]*>([^<]+)/);
    if (!h1) continue;
    const name = decode(h1[1]).trim();
    const g = groups.get(f.replace(/\.html$/, '')) || '';
    out.push({ rel, kind, name, url: `/${rel}`, toks: tokens(name), gtoks: tokens(g).filter((t) => !tokens(name).includes(t)) });
  }
  return out;
}

export function build() {
  const local = load('c', 'local'), global = load('c/global', 'global'), all = [...local, ...global];
  const df = new Map();
  for (const c of all) for (const t of c.toks) df.set(t, (df.get(t) || 0) + 1);
  const idf = (t) => Math.log(all.length / (df.get(t) || 1));
  // IDF-weighted cosine similarity; a global category's group name ("Tools & DIY") counts at 0.6 weight.
  const vec = (c) => { const v = new Map(); for (const t of c.toks) v.set(t, idf(t)); for (const t of c.gtoks || []) v.set(t, 0.6 * idf(t)); return v; };
  for (const c of all) { c.v = vec(c); c.norm = Math.sqrt([...c.v.values()].reduce((s, x) => s + x * x, 0)) || 1; }
  const score = (a, b) => { let s = 0; for (const [t, w] of a.v) if (b.v.has(t)) s += w * b.v.get(t); return s / (a.norm * b.norm); };
  // Supplier group labels are noisy (the catalogue files 3D Pens under Fashion & Apparel), so a link also needs a shared name word.
  const best = (c, pool, n, min) => pool.filter((o) => o.rel !== c.rel && o.toks.some((t) => c.toks.includes(t))).map((o) => [score(c, o), o]).filter(([s]) => s >= min)
    .sort((x, y) => y[0] - x[0] || x[1].name.localeCompare(y[1].name)).slice(0, n).map(([, o]) => o);
  const plan = new Map();
  for (const c of all) {
    const other = best(c, c.kind === "local" ? global : local, 6, 0.38), same = best(c, c.kind === "local" ? local : global, 4, 0.5);
    if (other.length || same.length) plan.set(c.rel, { c, other, same });
  }
  return plan;
}

export function block({ c, other, same }) {
  const li = (o) => `<li><a href="${esc(o.url)}">${esc(o.name)}</a></li>`;
  const otherTitle = c.kind === 'local' ? `${c.name} from global suppliers` : `${c.name} in Pakistan with cash on delivery`;
  const otherNote = c.kind === 'local' ? 'Prepaid, delivered worldwide; shipping confirmed before you pay.' : 'Local stock, prices in PKR, cash on delivery and 7-day returns.';
  const parts = [];
  if (other.length) parts.push(`<div><h3>${esc(otherTitle)}</h3><p>${otherNote}</p><ul>${other.map(li).join('')}</ul></div>`);
  if (same.length) parts.push(`<div><h3>Similar categories</h3><ul>${same.map(li).join('')}</ul></div>`);
  return `<section class="sm-page sm-page--wide dt-related-cats" data-dt-related aria-labelledby="dt-rel-h"><h2 id="dt-rel-h">Related categories</h2>` +
    `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:24px">${parts.join('')}</div></section>`;
}

const RE = /<section class="sm-page sm-page--wide dt-related-cats" data-dt-related[\s\S]*?<\/section>/;   // the block holds no nested <section>

export function apply(html, b) {
  const clean = html.replace(RE, '');
  const i = clean.lastIndexOf('</main>');
  return clean.slice(0, i) + b + clean.slice(i);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  let changed = 0, links = 0;
  for (const [rel, p] of build()) {
    const file = path.join(ROOT, rel), html = fs.readFileSync(file, 'utf8'), out = apply(html, block(p));
    links += p.other.length + p.same.length;
    if (out !== html) { changed++; if (!check) fs.writeFileSync(file, out); }
  }
  console.log(JSON.stringify({ pages: build().size, links, changed }));
  if (check && changed) process.exit(1);
}
