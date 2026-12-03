import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './sasta-smcs-oauth-bridge.mjs';

test('discovery and consent go only to the WordPress origin', async () => {
  const old = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (request, options) => {
    calls.push({ url: request.url, origin: options.cf.resolveOverride, spoofed: request.headers.get('x-forwarded-host') });
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    for (const path of ['/.well-known/oauth-protected-resource', '/.well-known/oauth-authorization-server', '/smcs-oauth/authorize']) {
      const response = await worker.fetch(new Request(`https://dealstrend.com${path}?state=opaque`, { headers: { 'x-forwarded-host': 'evil.test' } }));
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0');
      const call = calls.at(-1);
      assert.equal(new URL(call.url).pathname, path === '/smcs-oauth/authorize'
        ? '/wp-json/smcs/v1/oauth/authorize' : `/wp-json/smcs/v1${path}`);
      assert.equal(new URL(call.url).searchParams.get('state'), 'opaque');
      assert.equal(call.origin, 'origin.sastamilaga.com');
      assert.equal(call.spoofed, null);
    }
  } finally { globalThis.fetch = old; }
});

test('unknown paths and unsafe methods are refused', async () => {
  for (const path of ['/', '/cart/', '/wp-json/', '/.well-known/other', '/smcs-oauth/other'])
    assert.equal((await worker.fetch(new Request(`https://dealstrend.com${path}`))).status, 404);
  assert.equal((await worker.fetch(new Request('https://dealstrend.com/.well-known/oauth-protected-resource', { method: 'POST' }))).status, 405);
});

test('origin outage fails closed without leaking OAuth parameters', async () => {
  const old = globalThis.fetch;
  globalThis.fetch = async () => { throw Error('network'); };
  try {
    const response = await worker.fetch(new Request('https://dealstrend.com/smcs-oauth/authorize?state=private'));
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('x-sasta-commerce-origin'), 'unavailable');
    assert.doesNotMatch(await response.text(), /private/);
  } finally { globalThis.fetch = old; }
});
