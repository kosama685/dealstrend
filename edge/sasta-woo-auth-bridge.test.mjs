import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './sasta-woo-auth-bridge.mjs';

test('WC Auth v1 routes preserve provider parameters and pass only to WordPress', async () => {
  const oldFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (request, options) => {
    calls.push({ url: request.url, spoofed: request.headers.get('x-forwarded-host'), origin: options.cf.resolveOverride });
    return new Response('Access denied: missing parameter', { status: 401, headers: { 'content-type': 'text/html' } });
  };
  try {
    for (const route of ['login', 'authorize', 'access_granted']) {
      const request = new Request(`https://dealstrend.com/wc-auth/v1/${route}?app_name=Probe&user_id=opaque&callback_url=https%3A%2F%2Fexample.test%2F`, { headers: { 'x-forwarded-host': 'evil.test' } });
      const response = await worker.fetch(request);
      assert.equal(response.status, 401);
      assert.equal(response.headers.get('x-sasta-commerce-origin'), 'namecheap');
      assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0');
      const target = new URL(calls.at(-1).url);
      assert.equal(target.pathname, '/');
      assert.equal(target.searchParams.get('wc-auth-version'), '1');
      assert.equal(target.searchParams.get('wc-auth-route'), route);
      assert.equal(target.searchParams.get('user_id'), 'opaque');
      assert.equal(calls.at(-1).origin, 'origin.sastamilaga.com');
      assert.equal(calls.at(-1).spoofed, null);
    }
  } finally { globalThis.fetch = oldFetch; }
});

test('unknown paths and methods are refused without touching the origin', async () => {
  for (const path of ['/', '/cart/', '/wp-json/', '/wc-auth/v2/authorize', '/wc-auth/v1/unknown']) {
    assert.equal((await worker.fetch(new Request(`https://dealstrend.com${path}`))).status, 404, path);
  }
  assert.equal((await worker.fetch(new Request('https://dealstrend.com/wc-auth/v1/authorize', { method: 'DELETE' }))).status, 405);
});

test('origin failure returns a no-store 503 with no grant', async () => {
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw Error('network'); };
  try {
    const result = await worker.fetch(new Request('https://dealstrend.com/wc-auth/v1/authorize?user_id=private'));
    assert.equal(result.status, 503);
    assert.equal(result.headers.get('x-sasta-commerce-origin'), 'unavailable');
    assert.doesNotMatch(await result.text(), /private/);
  } finally { globalThis.fetch = oldFetch; }
});
