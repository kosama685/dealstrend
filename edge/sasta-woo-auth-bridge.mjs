/**
 * WooCommerce authorization paths are private WordPress routes on a domain
 * whose default origin is GitHub Pages. This narrow Worker forwards only the
 * WC Auth v1 handshake to the retained Namecheap origin. It never grants
 * access itself and never handles cart, checkout, API or static pages.
 */
const PUBLIC_HOST = 'dealstrend.com';
const ORIGIN_HOST = 'origin.sastamilaga.com';
const ROUTE = /^\/wc-auth\/v1\/(login|authorize|access_granted)\/?$/i;
const METHODS = new Set(['GET', 'HEAD', 'POST']);
const privateHeaders = { 'cache-control': 'private, no-store, max-age=0', 'cloudflare-cdn-cache-control': 'no-store', 'x-robots-tag': 'noindex' };

function unavailable(method) {
  const body = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex"><title>Authorization unavailable</title><h1>Authorization temporarily unavailable</h1><p>No application access has been granted. Please try again later.</p></html>';
  return new Response(method === 'HEAD' ? null : body, {
    status: 503, headers: { ...privateHeaders, 'content-type': 'text/html; charset=utf-8', 'retry-after': '60', 'x-sasta-commerce-origin': 'unavailable' },
  });
}

export default {
  async fetch(request) {
    const incoming = new URL(request.url);
    if (incoming.hostname !== PUBLIC_HOST && !incoming.hostname.endsWith('.workers.dev')) return new Response('Not found', { status: 404 });
    const match = ROUTE.exec(incoming.pathname);
    if (!match) return new Response('Not found', { status: 404, headers: privateHeaders });
    if (!METHODS.has(request.method)) return new Response('Method not allowed', { status: 405, headers: { ...privateHeaders, allow: [...METHODS].join(', ') } });

    // WC_Auth reads these query variables before template routing. This also
    // works when WordPress rewrite rules have not been refreshed.
    const target = new URL(request.url);
    target.protocol = 'https:';
    target.hostname = PUBLIC_HOST;
    target.port = '';
    target.pathname = '/';
    target.searchParams.set('wc-auth-version', '1');
    target.searchParams.set('wc-auth-route', match[1].toLowerCase());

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
      // Never log or expose the authorization URL's user_id or callback URL.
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
