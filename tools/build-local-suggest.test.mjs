import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build, file, price, CHUNK } from './build-local-suggest.mjs';

const P = [
  { id: 'hhc-1', n: 'Coracode Triple Enzyme Exfoliating Gel (100g)', m: 'Health & Beauty', leaf: 'Skincare', store: 'HHC', tags: ['face'], fp: 399 },
  { id: 'hhc-2', n: 'Plain Cotton Bedsheet for Kids', m: 'Home', bp: 1000 },
  { id: 'hhc-3', n: 'Hidden Draft', status: 'draft', fp: 5 },
  { id: 'hhc-4', n: 'No Page Product', fp: 5 },
];
const pages = new Set(P.map(file).filter(f => !f.startsWith('no-page')));

test('price follows app.js: final price, else supplier price + 20% rounded up', () => {
  assert.equal(price({ fp: 399 }), 399);
  assert.equal(price({ bp: 1001 }), 1202);
  assert.equal(price({}), 0);
});

test('only published products with an existing page are listed', () => {
  const { listed, files } = build(P, f => pages.has(f));
  assert.equal(listed, 2);
  const recs = JSON.parse(files.get('r/0.json'));
  assert.deepEqual(recs.map(r => r[1]), [file(P[0]), file(P[1])]);
  assert.equal(recs[0][2], 399);
});

test('prefix lists cover name, category and tags but skip filler words', () => {
  const { files } = build(P, f => pages.has(f));
  for (const k of ['cor', 'tri', 'enz', 'hea', 'ski', 'fac']) assert.deepEqual(JSON.parse(files.get(`w/${k}.json`)), [0], k);
  assert.deepEqual(JSON.parse(files.get('w/bed.json')), [1]);
  assert.equal(files.has('w/for.json'), false);
  assert.equal(files.has('w/hid.json'), false);
});

test('record files hold CHUNK records each', () => {
  const many = Array.from({ length: CHUNK + 5 }, (_, i) => ({ id: `x-${i}`, n: `Item number ${i}`, fp: 1 }));
  const { files } = build(many, () => true);
  assert.equal(JSON.parse(files.get('r/0.json')).length, CHUNK);
  assert.equal(JSON.parse(files.get('r/1.json')).length, 5);
});

test('client script reads the same layout and file naming', () => {
  const js = fs.readFileSync(new URL('../assets/js/search-suggest.js', import.meta.url), 'utf8');
  assert.match(js, /data\/local-suggest\//);
  assert.match(js, /CHUNK = 100/);
  assert.equal(CHUNK, 100);
  assert.match(js, /if \(p\._file\) return BASE \+ 'p\/' \+ p\._file;/);
});
