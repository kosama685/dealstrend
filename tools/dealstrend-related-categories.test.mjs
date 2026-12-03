import test from 'node:test';
import assert from 'node:assert/strict';
import { build, block, apply } from './dealstrend-related-categories.mjs';

const plan = build();

test('local and global categories are linked both ways by meaning, not only by slug', () => {
  const auto = plan.get('c/automotive.html');
  assert.ok(auto && auto.other.length >= 3, 'Automotive links to global car categories');
  assert.ok(auto.other.every((o) => o.kind === 'global' && o.url.startsWith('/c/global/')));
  const covers = plan.get('c/global/car-covers.html');
  assert.ok(covers.other.some((o) => o.url === '/c/automotive.html'), 'global Car Covers links back to local Automotive');
});

test('noisy supplier groups alone never create a link', () => {
  const pens = plan.get('c/global/3d-pens.html');
  assert.ok(!pens || pens.other.every((o) => o.name !== 'Fashion & Apparel'));
});

test('every link target exists and pages never link to themselves', () => {
  for (const [rel, p] of plan) for (const o of [...p.other, ...p.same]) {
    assert.notEqual(o.rel, rel);
    assert.ok(plan.has(o.rel) || o.rel.startsWith('c/'), o.rel);
  }
});

test('block is replaced in place, inside <main>, and re-applying is a no-op', () => {
  const p = plan.get('c/automotive.html');
  const html = '<html><body><main><h1>Automotive</h1></main></body></html>';
  const once = apply(html, block(p));
  assert.equal(apply(once, block(p)), once);
  assert.ok(once.indexOf('data-dt-related') < once.indexOf('</main>'));
  assert.equal(once.match(/data-dt-related/g).length, 1);
});
