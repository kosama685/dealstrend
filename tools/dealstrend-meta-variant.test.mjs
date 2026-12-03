import test from 'node:test';
import assert from 'node:assert/strict';
import { productVariant, categoryVariant, blogVariant, processPage } from './dealstrend-meta-variant.mjs';

const within = (d) => d.length >= 140 && d.length <= 160;

test('product: title gains "Buy", description is reworded from the same facts and fits the gate', () => {
  const r = productVariant('Steel Water Bottle 1L – Blue | Deals Trend',
    'Steel Water Bottle 1L insulated, keeps drinks cold for 24 hours. Rs 1,299. Cash on delivery across Pakistan, 7-day returns.');
  assert.match(r.title, /^Buy Steel Water Bottle 1L/);
  assert.ok(r.title.endsWith(' | Deals Trend') && r.title.length <= 60);
  assert.match(r.desc, /^Order .* for Rs 1,299 at Deals Trend\. Cash on delivery across Pakistan, 7-day returns\./);
  assert.ok(within(r.desc), r.desc.length);
});

test('product: already rewritten pages are left alone (idempotent)', () => {
  const first = productVariant('Lamp | Deals Trend', 'Bedside lamp with warm light and fabric shade for small rooms. Rs 900. Cash on delivery across Pakistan, 7-day returns.');
  const again = productVariant(first.title, first.desc);
  assert.equal(again.title, null);
  assert.equal(again.desc, null);
});

test('category: local and global pages', () => {
  const l = categoryVariant('Automotive – buy online in Pakistan | Deals Trend',
    'Shop 938 Automotive products at Deals Trend with prices in PKR and cash on delivery across Pakistan. Every order is cash on delivery in Pakistan.');
  assert.equal(l.title, 'Automotive deals – shop online in Pakistan | Deals Trend');
  assert.ok(within(l.desc) && l.desc.startsWith('Browse 938 Automotive deals'));
  const g = categoryVariant('3D Pens – global shop | Deals Trend',
    'Explore 3D Pens supplier listings at Deals Trend. Compare options, check destination availability and confirm stock, shipping and final price before ordering.');
  assert.equal(g.title, '3D Pens – worldwide supplier deals | Deals Trend');
  assert.ok(within(g.desc) && g.desc.startsWith('Find 3D Pens from global suppliers'));
});

test('blog: brand sentence leads; unchanged when it cannot fit', () => {
  const r = blogVariant('Umrah checklist', 'A practical Umrah checklist: passport and visa documents, what to pack for Makkah and Madinah, health preparation and booking tips. Deals Trend guide.');
  assert.ok(r.desc.startsWith('Deals Trend guide: A practical Umrah checklist') && within(r.desc));
  assert.equal(blogVariant('x', r.desc).desc, null);
});

test('noindex pages and pages outside p/, c/, b/ are not touched', () => {
  const html = '<html><head><meta name="robots" content="noindex"><title>Lamp | Deals Trend</title></head></html>';
  assert.equal(processPage('p/lamp.html', html), null);
  assert.equal(processPage('about/index.html', '<html><head><title>About | Deals Trend</title></head></html>'), null);
});
