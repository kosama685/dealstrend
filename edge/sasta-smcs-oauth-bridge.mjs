/** Route only the live SM Commerce Suite OAuth discovery and consent URLs to WordPress. */
const PUBLIC_HOST = 'dealstrend.com';
const ORIGIN_HOST = 'origin.sastamilaga.com';
const DISCOVERY = /^\/\.well-known\/oauth-(protected-resource|authorization-server)\/?$/i;
const CONSENT = /^\/smcs-oauth\/authorize\/?$/i;
const privateHeaders = { 'cache-control': 'private, no-store, max-age=0', 'cloudflare-cdn-cache-control': 'no-store', 'x-robots-tag': 'noindex' };

function unavailable(method) {
  return new Response(method === 'HEAD' ? null : 'WordPress OAuth origin temporarily unavailable', {
    status: 503, headers: { ...privateHeaders, 'content-type': 'text/plain; charset=utf-8', 'retry-after': '60', 'x-sasta-commerce-origin': 'unavailable' },
  });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.hostname !== PUBLIC_HOST && !url.hostname.endsWith('.workers.dev')) return new Response('Not found', { status: 404 });
    const discovery = DISCOVERY.test(url.pathname), consent = CONSENT.test(url.pathname);
    if (!discovery && !consent) return new Response('Not found', { status: 404, headers: privateHeaders });
    const allowed = discovery ? ['GET', 'HEAD'] : ['GET', 'HEAD', 'POST'];
    if (!allowed.includes(request.method)) return new Response('Method not allowed', { status: 405, headers: { ...privateHeaders, allow: allowed.join(', ') } });

    const target = new URL(request.url);
    target.protocol = 'https:';
    target.hostname = PUBLIC_HOST;
    target.port = '';
    // The live host routes /wp-json/ to WordPress, while front-end paths are
    // served by Pages. The 1.1.0 plugin exposes these handlers on REST routes.
    target.pathname = consent
      ? '/wp-json/smcs/v1/oauth/authorize'
      : `/wp-json/smcs/v1${url.pathname.replace(/\/$/, '')}`;
    let response;
    try {
      const upstream = new Request(target, request);
      for (const name of ['x-forwarded-host', 'x-original-host', 'x-sasta-commerce-origin']) upstream.headers.delete(name);
      response = await fetch(upstream, {
        redirect: 'manual',
        cf: { resolveOverride: ORIGIN_HOST, cacheEverything: false, cacheTtlByStatus: { '100-599': -1 } },
        signal: AbortSignal.timeout(16000),
      });
    } catch {
      // OAuth URLs may contain authorization codes and client data; never log them.
      return unavailable(request.method);
    }
    if (response.status >= 500) {
      await response.body?.cancel().catch(() => {});
      return unavailable(request.method);
    }
    const outgoing = new Response(request.method === 'HEAD' ? null : response.body, response);
    for (const [key, value] of Object.entries(privateHeaders)) outgoing.headers.set(key, value);
    outgoing.headers.set('x-sasta-commerce-origin', 'namecheap');
    const location = outgoing.headers.get('location');
    if (location) {
      const redirect = new URL(location, `https://${PUBLIC_HOST}`);
      if (redirect.hostname === ORIGIN_HOST) {
        redirect.hostname = PUBLIC_HOST;
        outgoing.headers.set('location', redirect.toString());
      }
    }
    return outgoing;
  },
};
