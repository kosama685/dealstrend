#!/usr/bin/env node
/**
 * Gate for the 18 global hub pages (global/all/, global/videos/, global/g/<group>/): each must carry a
 * CollectionPage whose mainEntity ItemList matches the visible list in <main> item for item, and every
 * listed page must exist in this repository.
 *
 *   node tools/verify-global-hub-schema.mjs        prints {pages, pass, fail, failures}; exit 1 on any failure
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://dealstrend.com';
const hubs = ['global/all', 'global/videos', ...fs.readdirSync(path.join(ROOT, 'global/g'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => `global/g/${e.name}`)];

const jsonLd = (html) => [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1].trim()).filter(Boolean).map((t) => { try { return JSON.parse(t); } catch { return null; } });
const types = (node, out = new Set()) => { if (Array.isArray(node)) node.forEach((n) => types(n, out)); else if (node && typeof node === 'object') { [].concat(node['@type'] || []).forEach((t) => out.add(t)); Object.values(node).forEach((v) => types(v, out)); } return out; };
const exists = (url) => { const rel = decodeURIComponent(new URL(url).pathname).replace(/^\/+/, ''); return fs.existsSync(path.join(ROOT, rel.endsWith('/') ? rel + 'index.html' : rel)); };

const failures = [];
for (const hub of hubs) {
  const file = path.join(ROOT, hub, 'index.html');
  const fail = (why) => failures.push({ page: `${hub}/`, why });
  if (!fs.existsSync(file)) { fail('page missing'); continue; }
  const html = fs.readFileSync(file, 'utf8');
  const blocks = jsonLd(html);
  if (blocks.includes(null)) fail('invalid JSON-LD block');
  const coll = blocks.flat().flatMap((b) => (b && b['@graph']) || [b]).find((b) => b && [].concat(b['@type']).includes('CollectionPage'));
  if (!coll) { fail(`no CollectionPage (found ${[...types(blocks)].join('|') || 'none'})`); continue; }
  const list = coll.mainEntity;
  if (!list || list['@type'] !== 'ItemList' || !Array.isArray(list.itemListElement) || !list.itemListElement.length) { fail('CollectionPage has no ItemList items'); continue; }
  const main = (html.match(/<main\b[\s\S]*?<\/main>/i) || [''])[0];
  const visible = [...main.matchAll(/<li><a href="([^"]+)">([^<]*)<\/a>/g)].map((m) => ({ url: m[1], name: m[2].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<') }));
  const items = list.itemListElement;
  if (list.numberOfItems !== items.length) fail('numberOfItems does not match the list');
  if (items.length !== visible.length) fail(`ItemList has ${items.length} items, the page shows ${visible.length}`);
  else if (!items.every((it, i) => it.position === i + 1 && it.url === visible[i].url && it.name === visible[i].name)) fail('ItemList items differ from the visible list');
  const h1 = decodeURIComponent((main.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]?.replace(/<[^>]*>/g, '') || '').replace(/&amp;/g, '&').trim();
  if (coll.url !== `${SITE}/${hub}/` || !h1.startsWith(String(coll.name).replace(/&amp;/g, '&'))) fail('CollectionPage url or name does not match the page');
  const missing = visible.filter((v) => v.url.startsWith(SITE) && !exists(v.url));
  if (missing.length) fail(`${missing.length} listed pages do not exist, e.g. ${missing[0].url}`);
}
const out = { pages: hubs.length, pass: hubs.length - new Set(failures.map((f) => f.page)).size, fail: new Set(failures.map((f) => f.page)).size, failures: failures.slice(0, 5) };
console.log(JSON.stringify(out));
if (out.fail) process.exit(1);
