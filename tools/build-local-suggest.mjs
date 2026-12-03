#!/usr/bin/env node
/* Header search suggestions for local (Pakistan) products on pages that do not load the 20 MB product data
 * (global category pages, content pages). Without this the dropdown showed "No suggestions" there even for
 * products that exist, e.g. "Coracode Triple Enzyme".
 *
 * Writes data/local-suggest/w/{prefix}.json (record numbers per 3-letter word prefix) and r/{n}.json (records
 * [name, product page file under p/, price in PKR, image, extra lowercase search text], 100 per file).
 * assets/js/search-suggest.js intersects the prefix lists of the typed words, then opens one or two record files.
 *   node tools/build-local-suggest.mjs [--check]
 * Only products whose static page exists are listed, so every suggestion opens a real page. */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const OUT = path.join(ROOT, 'data/local-suggest');
const check = process.argv.includes('--check');

export const slug = s => String(s || '').toLowerCase().trim().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/* Filler words never pick a shard (the browser skips them too); they still match inside a shard. */
export const STOP = new Set(['for', 'and', 'the', 'with', 'from', 'pcs', 'pack', 'set', 'new', 'size', 'free', 'all', 'one', 'two', 'per', 'you', 'your', 'our', 'its', 'are', 'not', 'can', 'use', 'off', 'out', 'top', 'mix', 'any']);
export const words = s => String(s || '').toLowerCase().replace(/[^a-z0-9\s-]+/g, ' ').split(/[\s-]+/).filter(Boolean);
/* Same price rule as app.js price(): published final price, else supplier price + 20% rounded up. */
export const price = p => {
  const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
  if (p.fp) return num(p.fp);
  const c = num(p.bp || p.sp);
  return c ? Math.ceil(c * 1.2) : c;
};
/* Same file name as search-suggest.js L.lp(). */
export const file = p => slug(p.h || p.n || p.id).slice(0, 80).replace(/-+$/, '') + '-' + slug(p.id) + '.html';

export const CHUNK = 100;
/* w/{prefix}.json: sorted record numbers of products with a word (3+ letters, not filler) starting with that prefix,
   in the name, category, leaf, store or tags. r/{n}.json: records n*CHUNK .. n*CHUNK+CHUNK-1. */
export function build(products, pageExists) {
  const index = new Map(), records = [];
  for (const p of products) {
    if (p.status === 'draft' || p.status === 'trash' || p.pub === false || !p.n || !p.id) continue;
    const f = file(p);
    if (!pageExists(f)) continue;
    const name = String(p.n).replace(/\s+/g, ' ').trim();
    const nameWords = new Set(words(name));
    const extraWords = [...new Set(words([p.m, p.leaf, p.store, ...(p.tags || [])].join(' ')))].filter(w => !nameWords.has(w));
    const n = records.length;
    records.push([name, f, price(p), String(p.img || (p.imgs && p.imgs[0]) || ''), extraWords.join(' ')]);
    for (const k of new Set([...nameWords, ...extraWords].filter(w => w.length >= 3 && !STOP.has(w)).map(w => w.slice(0, 3)))) {
      if (!index.has(k)) index.set(k, []);
      index.get(k).push(n);
    }
  }
  const files = new Map();
  for (const [k, ids] of index) files.set(`w/${k}.json`, JSON.stringify(ids));
  for (let c = 0; c * CHUNK < records.length; c++) files.set(`r/${c}.json`, JSON.stringify(records.slice(c * CHUNK, (c + 1) * CHUNK)));
  return { files, listed: records.length };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('build-local-suggest.mjs')) {
  const src = fs.readFileSync(path.join(ROOT, 'assets/data/products-lite.js'), 'utf8');
  const k = src.indexOf('window.SASTA_PRODUCTS=');
  if (k < 0) throw new Error('products-lite.js: window.SASTA_PRODUCTS not found');
  const products = JSON.parse(src.slice(k + 'window.SASTA_PRODUCTS='.length, src.lastIndexOf(']') + 1));
  const pages = new Set(fs.readdirSync(path.join(ROOT, 'p')));
  const { files: want, listed } = build(products, f => pages.has(f));
  const list = d => (fs.existsSync(path.join(OUT, d)) ? fs.readdirSync(path.join(OUT, d)).filter(f => f.endsWith('.json')).map(f => `${d}/${f}`) : []);
  const have = [...list('w'), ...list('r')];
  for (const f of fs.existsSync(OUT) ? fs.readdirSync(OUT) : []) if (f.endsWith('.json')) have.push(f);   // older flat layout
  const stale = have.filter(f => !want.has(f));
  const changed = [...want].filter(([f, body]) => !have.includes(f) || fs.readFileSync(path.join(OUT, f), 'utf8') !== body).map(([f]) => f);
  const sizes = [...want.values()].map(b => b.length).sort((a, b) => b - a);
  const summary = { products: products.length, listed, files: want.size, largestKB: Math.round(sizes[0] / 1024), totalMB: +(sizes.reduce((a, b) => a + b, 0) / 1048576).toFixed(1) };
  if (check) {
    if (changed.length || stale.length) { console.error(JSON.stringify({ ...summary, changed: changed.length, stale: stale.length })); process.exit(1); }
    console.log(JSON.stringify({ ...summary, ok: true }));
  } else {
    for (const d of ['w', 'r']) fs.mkdirSync(path.join(OUT, d), { recursive: true });
    for (const f of stale) fs.unlinkSync(path.join(OUT, f));
    for (const f of changed) fs.writeFileSync(path.join(OUT, f), want.get(f));
    console.log(JSON.stringify({ ...summary, written: changed.length, removed: stale.length }));
  }
}
