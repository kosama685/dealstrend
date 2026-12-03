/* ============================================================
   DEALS TREND – app.js v2.1 (Formspree Integration)
   Features: Routing · Products · Cart · Wishlist · Chatbot
             Dynamic SEO · JSON-LD Schema · Social Share
             Category Pages · PWA · Performance Optimised
             Formspree Checkout
   ============================================================ */

'use strict';

/* ── Safety guard: ensure SASTA_PRODUCTS is always an array ── */
const PRODUCTS_RAW = (typeof window !== 'undefined' && Array.isArray(window.SASTA_PRODUCTS))
  ? window.SASTA_PRODUCTS
  : [];

const PKR        = new Intl.NumberFormat('en-PK', { style: 'currency', currency: 'PKR', maximumFractionDigits: 0 });
const SITE_URL   = 'https://dealstrend.com';
const LIVE_URL   = 'https://dealstrend.com';
const SITE_NAME  = 'Deals Trend';
const WA_NUMBER  = '966510451995';
const ADMIN_EMAIL = 'kosama685@gmail.com';

/* ── Fallback SVG image ── */
const fallbackImg = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="700">' +
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
  '<stop stop-color="#1b2f5b"/><stop offset=".55" stop-color="#2d457a"/>' +
  '<stop offset="1" stop-color="#c8a96e"/></linearGradient></defs>' +
  '<rect width="100%" height="100%" fill="#06090e"/>' +
  '<circle cx="720" cy="140" r="230" fill="url(#g)" opacity=".4"/>' +
  '<text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" ' +
  'fill="#c8a96e" font-family="Arial" font-size="48" font-weight="900">Deals Trend</text>' +
  '</svg>'
);

/* ── DOM helpers ── */
const $  = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));

/* ── App state ── */
const state = {
  route: 'home',
  limit: 60,
  view: 'grid',
  base: [],
  filters: { q: '', category: '', tag: '', store: '', min: '', max: '', stock: false, video: false, sort: 'relevant' },
  activeMega: null
};

/* ============================================================
   UTILITY FUNCTIONS
   ============================================================ */
function num(v)      { const n = Number(v); return Number.isFinite(n) ? n : 0; }
function esc(s)      { return String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); }
function slug(s)     { return String(s || '').toLowerCase().trim().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
function unSlug(s)   { return String(s || '').replace(/-/g, ' '); }
function titleCase(s){ return String(s || '').replace(/\w\S*/g, t => t.charAt(0).toUpperCase() + t.slice(1)); }
function truncate(str, len){ return str && str.length > len ? str.slice(0, len).trim() + '…' : (str || ''); }

/* 20% commission, applied only when a product has no published final price, so a row can
   never fall back to showing the supplier's raw cost. Rounded up to the rupee, matching the
   checkout. Keep in sync with data/shipping/couriers.json → storeRules.commissionPercent. */
const COMMISSION_RATE = 1.20;
function withCommission(cost) {
  const c = num(cost);
  return c ? Math.ceil(c * COMMISSION_RATE) : c;
}
function price(p)    { return p.fp ? num(p.fp) : withCommission(p.bp || p.sp); }
function oldPrice(p) { return Math.max(num(p.sp), num(p.bp), price(p)); }
function discount(p) { const o = oldPrice(p), f = price(p); return o > f ? Math.round((o - f) / o * 100) : 0; }
function img(p)      { return (p && (p.img || (p.imgs && p.imgs[0]))) || fallbackImg; }
function isPublished(p){ return p.status !== 'draft' && p.status !== 'trash' && p.pub !== false; }
function productText(p){ return `${p.n} ${p.m} ${p.leaf} ${p.path} ${p.store} ${(p.tags || []).join(' ')} ${p.sd} ${p.seoT}`.toLowerCase(); }

/* ============================================================
   PRODUCT DATA — build derived maps & collections
   ============================================================ */
const products = PRODUCTS_RAW.filter(isPublished).map((p, i) => ({
  ...p,
  _i       : i,
  _slug    : slug(p.h || p.n || p.id),
  _catSlug : slug(p.m),
  _leafSlug: slug(p.leaf),
  _storeSlug: slug(p.store),
  _search  : ''
}));
products.forEach(p => { p._search = productText(p); });

const byHandle = new Map();
products.forEach(p => {
  byHandle.set(p._slug, p);
  byHandle.set(slug(p.id), p);
  if (p.h) byHandle.set(slug(p.h), p);
});

const categories = [...new Set(products.map(p => p.m).filter(Boolean))].map(name => {
  const list   = products.filter(p => p.m === name);
  const leaves = [...new Set(list.map(p => p.leaf).filter(Boolean))].slice(0, 24);
  return { name, slug: slug(name), count: list.length, image: img(list.find(p => img(p)) || list[0]), leaves };
}).sort((a, b) => b.count - a.count);

const stores    = [...new Set(products.map(p => p.store).filter(Boolean))];
const tagCounts = {};
products.forEach(p => (p.tags || []).forEach(t => { if (t.length > 1) tagCounts[t] = (tagCounts[t] || 0) + 1; }));
const topTags = Object.entries(tagCounts).sort((a, b) => b[1] - a[1]).slice(0, 80).map(([name, count]) => ({ name, slug: slug(name), count }));

/* Crawlable static page for a product (generated by tools/build_pages.py with the same rule). */
function pagePath(p)     { return `p/${slug(p.h || p.n || p.id).slice(0, 80).replace(/-+$/, '')}-${slug(p.id)}.html`; }
function pageUrl(p)      { return `${SITE_URL}/${pagePath(p)}`; }

/* ============================================================
   CLEAN URLS (no #). Every clean URL is a real file on GitHub Pages:
     p/<product>.html, c/<category>.html, c/global/<category>.html, b/<post>.html  (generated pages)
     <section>/index.html  (shop/, global/, live-tv/ …: copies of the app shell, see tools/build-sections.py)
   In the app, links use these URLs and navigate with the History API; old #/ links still work and are
   switched to the clean address. Routes with parameters (search, filters, cart) keep #/.
   ============================================================ */
const APP_BASE = (() => { try { return new URL('.', document.currentScript.src).pathname; } catch (e) { return location.pathname.replace(/[^/]*$/, ''); } })();
const CLEAN_SECTIONS = ['shop', 'deals', 'videos', 'travel', 'live-tv', 'global', 'about', 'faq', 'contact', 'how-to-order', 'shipping',
  'returns', 'return-policy', 'privacy', 'terms', 'cookies', 'track', 'seller', 'earn-points', 'daily-spin', 'seller-rules', 'careers', 'press', 'sitemap',
  'cart', 'checkout', 'wishlist', 'account', 'thank-you',   /* private pages: real URLs but noindex and not in the sitemap */
  'visa', 'rewards', 'search', 'global/all', 'global/videos', 'global/search', 'safe-shopping', 'tours', 'global-shop', 'christmas', 'new-year', 'christmas/catalog', 'new-year/catalog'];
/* Content pages whose text is in the page HTML itself (about/, faq/, ur/about/ …): the browser loads them as real pages; the app does not render them. */
const SEASONAL_STATIC = /^(?:christmas|new-year)(?:\/catalog)?$/;
const STATIC_PAGES = new Set(['earn-points', 'daily-spin', 'seller-rules', 'about', 'contact', 'faq', 'how-to-order', 'privacy', 'terms', 'safe-shopping', 'tours']);
/* Sections whose real URL may carry a query string (search text, page number, travel tab) without becoming another page. */
const QUERY_OK = new Set(['search', 'travel', 'shop', 'deals', 'videos', 'visa', 'rewards', 'global/all', 'global/search']);
let _byPage = null;
function productByPage(file) { if (!_byPage) { _byPage = new Map(); products.forEach(p => _byPage.set(pagePath(p), p)); } return _byPage.get(file); }
function blogPublished(s) { const today = new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10); return (window.SM_BLOG || []).some(b => b.slug === s && b.publish <= today); }
/* '#/shop' -> 'shop/', '#/product/x' -> 'p/x-id.html' … ; null when the route has no clean page. */
/* On dealstrend.com the paths /cart/ and /checkout/ are served by WordPress (WooCommerce). The site's own cart and checkout therefore stay
   on #/cart and #/checkout there, so a reload or a shared link keeps the static checkout (PayPal / card link, cash on delivery, Formspree).
   On the GitHub Pages copy cart/ and checkout/ are static pages and keep their clean URLs. */
var WP_OWNED_PATHS = new Set(/(^|\.)dealstrend\.com$/i.test(location.hostname) ? ['cart', 'checkout'] : []);
function hashToClean(hash) {
  const full = String(hash || '').replace(/^#?\/?/, ''), qi = full.indexOf('?');
  const raw = qi < 0 ? full : full.slice(0, qi), qs = qi < 0 ? '' : full.slice(qi + 1);
  const parts = raw.split('/').filter(Boolean);
  const withQuery = path => (qs ? (QUERY_OK.has(path.replace(/\/$/, '')) ? `${path}?${qs}` : null) : path);
  if (!parts.length || parts[0] === 'home') return qs ? null : '';
  if (qs && !QUERY_OK.has(parts.join('/'))) return null;      /* filters and other parameter routes keep #/ */
  if (parts[0] === 'product' && parts[1]) { const p = byHandle.get(parts.slice(1).join('/')); return p ? pagePath(p) : null; }
  if (parts[0] === 'category' && parts[1] && parts.length === 2) return categories.some(c => c.slug === parts[1]) ? `c/${parts[1]}.html` : null;
  if (parts[0] === 'global' && parts.length === 1) return withQuery('global/');
  if (parts[0] === 'global' && parts[1] === 'c' && parts[2] && parts.length === 3) return `c/global/${parts[2]}.html`;
  if (parts[0] === 'global' && parts[1] === 'g' && parts[2] && parts.length === 3) return (!window.SM_CJ || window.SM_CJ.groups.some(g => g.s === parts[2])) ? `global/g/${parts[2]}/` : null;
  if (parts[0] === 'global' && parts[1] === 'p' && parts[2] && parts[3] && parts.length === 4) return `global/p/${parts[2]}/${parts[3]}`;   /* served by 404.html: a real path, a genuine 404 status, not indexed */
  if (parts[0] === 'global' && parts.length === 2 && CLEAN_SECTIONS.includes(`global/${parts[1]}`)) return withQuery(`global/${parts[1]}/`);
  if (parts[0] === 'blog' && parts.length === 1) return 'b/';
  if (parts[0] === 'blog' && parts[1]) return blogPublished(parts[1]) ? `b/${parts[1]}.html` : null;
  if (SEASONAL_STATIC.test(parts.join('/'))) return qs ? null : parts.join('/') + '/';
  if (parts.length === 1 && WP_OWNED_PATHS.has(parts[0])) return null;   /* /cart/ and /checkout/ are WordPress pages on the live domain: keep #/cart, #/checkout */
  if (parts.length === 1 && CLEAN_SECTIONS.includes(parts[0])) return withQuery(`${parts[0]}/`);
  return null;
}
/* Path of a clean URL -> app route ('shop', 'product/x', …); null when it is not an app page. */
function cleanToRoute(pathname) {
  if (!pathname.startsWith(APP_BASE)) return null;
  const rel = decodeURIComponent(pathname.slice(APP_BASE.length));
  if (rel === '' || rel === 'index.html') return 'home';
  // The global directory is a real server-rendered index, not a category called "index".
  if (rel === 'c/global/index.html') return null;
  let m;
  if ((m = rel.match(/^p\/([^/]+\.html)$/))) { const p = productByPage(`p/${m[1]}`); return p ? `product/${p._slug}` : null; }
  if ((m = rel.match(/^c\/global\/([a-z0-9-]+)\.html$/))) return `global/c/${m[1]}`;
  if ((m = rel.match(/^c\/([a-z0-9-]+)\.html$/))) { const s = m[1], base = s.replace(/-\d+$/, ''); return categories.some(c => c.slug === s) ? `category/${s}` : categories.some(c => c.slug === base) ? `category/${base}` : null; }
  if (/^b\/(index\.html)?$/.test(rel)) return 'blog';
  if ((m = rel.match(/^b\/([a-z0-9-]+)\.html$/))) return `blog/${m[1]}`;
  if ((m = rel.match(/^global\/p\/([a-z0-9-]+)\/([A-Za-z0-9%_-]+)$/))) return `global/p/${m[1]}/${m[2]}`;
  const sec = rel.replace(/\/(index\.html)?$/, '');
  if (rel !== sec && (CLEAN_SECTIONS.includes(sec) || /^global\/g\/[a-z0-9-]+$/.test(sec))) return sec;
  return null;
}
/* Navigate inside the app to a route ('shop', 'search?q=x', …): clean URL when there is one, else #/route. */
function go(routeStr, replace) {
  const clean = hashToClean('#/' + routeStr);
  const url = clean !== null ? APP_BASE + clean : APP_BASE + '#/' + routeStr;
  // Product pages are authoritative static documents; do not swap SPA DOM on click.
  // A full same-origin navigation preserves cookies, localStorage and the Woo cart.
  if (!replace && clean && SEASONAL_STATIC.test(clean.replace(/\/$/, ''))) { location.assign(url); return; }
  if (!replace && clean && /^p\/[a-z0-9-]+\.html$/i.test(clean)) { location.assign(url); return; }
  // Content pages (about, contact, faq …) carry no product data: leaving them is a normal page load, which brings the data in.
  const appEl0 = document.getElementById('app');
  if (appEl0 && appEl0.dataset.static && (!window.SASTA_PRODUCTS || /^(?:christmas|new-year)$/.test(appEl0.dataset.static)) && !replace) { location.assign(url); return; }
  history[replace ? 'replaceState' : 'pushState']({ r: routeStr }, '', url);
  route();
}
/* Rewrite #/ links in rendered content to clean URLs (crawlers see real links; the click handler keeps app speed). */
function cleanLinks(root) {
  (root || document).querySelectorAll('a[href^="#/"]').forEach(a => {
    const h = a.getAttribute('href'), c = hashToClean(h);
    if (c !== null) { a.dataset.route = h.slice(2); a.setAttribute('href', APP_BASE + c); }
  });
}
function waLink(text)    { return `https://wa.me/${(window.SMContact && window.SMContact.number()) || WA_NUMBER}?text=${encodeURIComponent(text)}`; }   // the visitor's regional team
function orderText(p, qty) { return `Assalam o Alaikum! I want to order:\n${p.n}\nSKU: ${p.sku || p.id}\nQuantity: ${qty || 1}\nPrice: ${PKR.format(price(p))}\n${pageUrl(p)}`; }

function productsForCategory(cat){ return products.filter(p => p._catSlug === cat || slug(p.m) === cat); }
function productsForTag(tag)     { return products.filter(p => (p.tags || []).some(t => slug(t) === tag)); }
function productsForStore(store) { return products.filter(p => p._storeSlug === store); }

/* ============================================================
   SEO HELPERS
   ============================================================ */
/* Pages that must not be indexed: private pages, and search results (infinite near-duplicate URLs). */
const NOINDEX_ROUTES = new Set(['cart', 'checkout', 'wishlist', 'account', 'thank-you', 'search']);
function setSEO({ title, description, image, url, ldJson, robots }) {
  setMetaName('robots', robots || (NOINDEX_ROUTES.has(window.__route) ? 'noindex, follow' : 'index, follow, max-image-preview:large'));
  document.title = title
    ? `${title} | ${SITE_NAME}`
    : `${SITE_NAME} – Global & Local Shopping, Travel & Live TV`;

  setMetaName('description', truncate(description, 160));
  // Canonical/og:url always use the clean URL when the route has one (never a #/ address).
  if (url && url.includes('/#/')) { const c = hashToClean(url.slice(url.indexOf('/#/') + 1)); url = c !== null ? `${SITE_URL}/${c}` : url; }
  setOrCreateLink('canonical', url || SITE_URL);

  setMetaProp('og:type',        'website');
  setMetaProp('og:site_name',   SITE_NAME);
  setMetaProp('og:title',       title || SITE_NAME);
  setMetaProp('og:description', truncate(description, 200));
  setMetaProp('og:image',       image || `${SITE_URL}/assets/brand/og-default-1200x630.jpg`);
  setMetaProp('og:url',         url || SITE_URL);

  setMetaName('twitter:card',        'summary_large_image');
  setMetaName('twitter:title',       title || SITE_NAME);
  setMetaName('twitter:description', truncate(description, 200));
  setMetaName('twitter:image',       image || `${SITE_URL}/assets/brand/og-default-1200x630.jpg`);

  const ldEl = $('#ld-dynamic');
  // Do not carry a previous Product JSON-LD graph into a route without its own schema.
  if (ldEl) ldEl.textContent = ldJson ? JSON.stringify(ldJson) : '';
}

function setMetaName(name, content) {
  let el = $(`meta[name="${name}"]`);
  if (!el) { el = document.createElement('meta'); el.setAttribute('name', name); document.head.appendChild(el); }
  el.setAttribute('content', content || '');
}

function setMetaProp(prop, content) {
  let el = $(`meta[property="${prop}"]`);
  if (!el) { el = document.createElement('meta'); el.setAttribute('property', prop); document.head.appendChild(el); }
  el.setAttribute('content', content || '');
}

function setOrCreateLink(rel, href) {
  let el = $(`link[rel="${rel}"]`);
  if (!el) { el = document.createElement('link'); el.setAttribute('rel', rel); document.head.appendChild(el); }
  el.setAttribute('href', href || '');
}

/* ── JSON-LD builders ── */
function productLdJson(p) {
  const pUrl   = pageUrl(p);
  const pImg   = img(p);
  const pPrice = price(p);
  const schema = {
    '@context': 'https://schema.org',
    '@type'   : 'Product',
    'name'    : p.seoT || p.n,
    'description': truncate(p.d || p.sd || p.seoD || `${p.n} available at Deals Trend Pakistan`, 500),
    'image'   : pImg !== fallbackImg ? [pImg] : undefined,
    'sku'     : p.sku || p.id,
    'mpn'     : p.id,
    'brand'   : { '@type': 'Brand', 'name': SITE_NAME },
    'category': p.path || p.m,
    'url'     : pUrl,
    'offers'  : {
      '@type'           : 'Offer',
      'url'             : pUrl,
      'priceCurrency'   : 'PKR',
      'price'           : String(pPrice || 0),
      'priceValidUntil' : new Date(Date.now() + 30 * 24 * 3600000).toISOString().slice(0, 10),
      'availability'    : (p.in || num(p.stock) > 0) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      'itemCondition'   : 'https://schema.org/NewCondition',
      'seller'          : { '@type': 'Organization', 'name': SITE_NAME },
      'hasMerchantReturnPolicy': {
        '@type': 'MerchantReturnPolicy',
        'returnPolicyCategory': 'https://schema.org/MerchantReturnFiniteReturnWindow',
        'merchantReturnDays': 7,
        'returnMethod': 'https://schema.org/ReturnByMail',
        'returnFees': 'https://schema.org/RestockingFees'
      }
    }
  };
  if (oldPrice(p) > pPrice) {
    schema.offers.priceSpecification = {
      '@type': 'UnitPriceSpecification', 'price': String(oldPrice(p)), 'priceCurrency': 'PKR'
    };
  }
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type'   : 'BreadcrumbList',
    'itemListElement': [
      { '@type': 'ListItem', 'position': 1, 'name': 'Home',       'item': `${SITE_URL}/` },
      { '@type': 'ListItem', 'position': 2, 'name': p.m || 'Products', 'item': `${SITE_URL}/c/${p._catSlug}.html` },
      { '@type': 'ListItem', 'position': 3, 'name': p.n,          'item': pUrl }
    ]
  };
  if (!pPrice) delete schema.offers; /* no listed price: don't publish a Rs 0 offer */
  return { '@context': 'https://schema.org', '@graph': [schema, breadcrumb] };
}

function categoryLdJson(cat) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type'      : 'CollectionPage',
        'name'       : `${cat.name} – ${SITE_NAME}`,
        'description': `Browse ${cat.count} ${cat.name} products at best prices in Pakistan.`,
        'url'        : `${SITE_URL}/c/${cat.slug}.html`
      },
      {
        '@type': 'BreadcrumbList',
        'itemListElement': [
          { '@type': 'ListItem', 'position': 1, 'name': 'Home',     'item': `${SITE_URL}/` },
          { '@type': 'ListItem', 'position': 2, 'name': cat.name, 'item': `${SITE_URL}/c/${cat.slug}.html` }
        ]
      }
    ]
  };
}

function returnPolicyLdJson() {
  return {
    '@context': 'https://schema.org',
    '@type': 'MerchantReturnPolicy',
    'name': 'Deals Trend 7-Day Return Policy',
    'applicableCountry': 'PK',
    'returnPolicyCategory': 'https://schema.org/MerchantReturnFiniteReturnWindow',
    'merchantReturnDays': 7,
    'returnMethod': 'https://schema.org/ReturnByMail',
    'returnFees': 'Customers bear return shipping costs (PKR 250) unless item is defective.',
    'refundType': 'https://schema.org/FullRefund',
    'itemCondition': ['https://schema.org/NewCondition', 'https://schema.org/DamagedCondition']
  };
}

/* ============================================================
   SOCIAL SHARE BAR
   ============================================================ */
function buildShareBar(p) {
  const url      = encodeURIComponent(pageUrl(p));
  const title    = encodeURIComponent(`${p.seoT || p.n} – ${PKR.format(price(p))}`);
  const img_url  = encodeURIComponent(img(p) !== fallbackImg ? img(p) : `${SITE_URL}/assets/brand/og-default-1200x630.jpg`);
  const waText   = encodeURIComponent(`Check out ${p.n} at Deals Trend: ${PKR.format(price(p))}\n${pageUrl(p)}`);

  return `<div class="share-bar" id="share-bar-${esc(p.id)}">
    <span>Share:</span>
    <a class="share-btn whatsapp" href="https://wa.me/?text=${waText}" target="_blank" rel="noopener" aria-label="Share on WhatsApp" title="Share on WhatsApp">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
      <span>WhatsApp</span>
    </a>
    <a class="share-btn facebook" href="https://www.facebook.com/sharer/sharer.php?u=${url}" target="_blank" rel="noopener" aria-label="Share on Facebook">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
      <span>Facebook</span>
    </a>
    <a class="share-btn twitter" href="https://twitter.com/intent/tweet?text=${title}&url=${url}&hashtags=DealsTrend,PakistanShopping" target="_blank" rel="noopener" aria-label="Share on X">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.748l7.73-8.835L1.254 2.25H8.08l4.259 5.63zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
      <span>X / Twitter</span>
    </a>
    <a class="share-btn pinterest" href="https://pinterest.com/pin/create/button/?url=${url}&media=${img_url}&description=${title}" target="_blank" rel="noopener" aria-label="Save on Pinterest">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.373 0 0 5.373 0 12c0 5.084 3.163 9.426 7.627 11.174-.105-.949-.2-2.405.042-3.441.218-.937 1.407-5.965 1.407-5.965s-.359-.719-.359-1.782c0-1.668.967-2.914 2.171-2.914 1.023 0 1.518.769 1.518 1.69 0 1.029-.655 2.568-.994 3.995-.283 1.194.599 2.169 1.777 2.169 2.133 0 3.772-2.249 3.772-5.495 0-2.873-2.064-4.882-5.012-4.882-3.414 0-5.418 2.561-5.418 5.207 0 1.031.397 2.138.893 2.738a.36.36 0 01.083.345l-.333 1.36c-.053.22-.174.267-.402.161-1.499-.698-2.436-2.889-2.436-4.649 0-3.785 2.75-7.262 7.929-7.262 4.163 0 7.398 2.967 7.398 6.931 0 4.136-2.607 7.464-6.227 7.464-1.216 0-2.359-.632-2.75-1.378l-.748 2.853c-.271 1.043-1.002 2.35-1.492 3.146C9.57 23.812 10.763 24 12 24c6.627 0 12-5.373 12-12S18.627 0 12 0z"/></svg>
      <span>Pinterest</span>
    </a>
    <button class="share-btn copy-link" onclick="copyProductLink('${esc(p._slug)}')" aria-label="Copy product link" title="Copy link">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>
      <span>Copy Link</span>
    </button>
  </div>`;
}

window.copyProductLink = function (productSlug) {
  const p = byHandle.get(productSlug);
  const url = p ? pageUrl(p) : `${SITE_URL}/#/product/${productSlug}`;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(() => toast('🔗 Link copied!')).catch(() => fallbackCopy(url));
  } else {
    fallbackCopy(url);
  }
};

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); toast('🔗 Link copied!'); } catch (e) { toast('Copy failed – please copy manually'); }
  document.body.removeChild(ta);
}


/* ============================================================
   STATIC-SITE PAGES: travel, Live TV, account, how to order,
   language, catalogue CSV tools
   ============================================================ */
function pageHead(title, lead, crumbs) {
  return `<nav class="sm-crumbs" aria-label="Breadcrumb"><a href="./">Home</a>${(crumbs || []).map(c => ` <span aria-hidden="true">/</span> ${c}`).join('')} <span aria-hidden="true">/</span> <span aria-current="page">${esc(title)}</span></nav>
    <header class="sm-page-head"><h1>${esc(title)}</h1>${lead ? `<p>${lead}</p>` : ''}</header>`;
}

/* Travel uses the live search form on the home view (travel.js is bound to it once). */
function renderTravel(qs) {
  if (!($('#home-view') || {}).firstElementChild) { location.assign(APP_BASE + 'travel/' + (qs ? '?' + qs : '')); return; }   // this page does not carry the search box
  showView('home');
  const home = $('#home-view');
  const travel = home && home.querySelector('.sm-travel');
  if (home && travel) {
    home.classList.add('is-travel-only');
    const content = travel.parentElement;
    Array.from(content.children).forEach(el => { if (el !== travel && !el.hidden) { el.hidden = true; el.setAttribute('data-travel-hidden', ''); } });
    const tab = new URLSearchParams(qs || '').get('tab');
    if (tab) { const b = travel.querySelector(`.sm-travel-tab[data-tab="${tab}"], .sm-travel-tab[data-smx-tab="${tab}"], [data-tab="${tab}"]`); if (b) b.click(); }
    travel.scrollIntoView({ block: 'start' });
  }
  setSEO({
    title: 'Flights, hotels, Umrah and visas',
    description: 'Search flights and hotel stays, plan Umrah and check visa options with the Deals Trend travel team. Your trip details go to our team on WhatsApp; you confirm the final price before you pay.',
    url: `${SITE_URL}/#/travel`,
    ldJson: { '@context': 'https://schema.org', '@type': 'TravelAgency', 'name': 'Deals Trend Travel', 'url': `${SITE_URL}/#/travel`, 'telephone': '+966510451995', 'parentOrganization': { '@id': `${SITE_URL}/#organization` } }
  });
}

/* Live TV: the live hub markup is in index.html; hub.js (approved channels from the live API) loads on first visit. */
function renderLiveTV() {
  if (!($('#view-livetv') || {}).firstElementChild) { location.assign(APP_BASE + 'live-tv/'); return; }
  showView('tv');
  const tvTitle = $('#view-livetv [data-sm-h1]');
  if (tvTitle && tvTitle.tagName === 'H2') { const h = document.createElement('h1'); [...tvTitle.attributes].forEach(a => h.setAttribute(a.name, a.value)); h.innerHTML = tvTitle.innerHTML; tvTitle.replaceWith(h); }
  setSEO({
    title: 'Live TV – watch channels online',
    description: 'Watch reviewed live TV channels online: news, sports, kids, religious and entertainment channels from Pakistan and around the world.',
    url: `${SITE_URL}/#/live-tv`
  });
  if (window.__sltvLoaded) return;
  window.__sltvLoaded = true;
  window.SLTV_CFG = { api: 'https://sastamilaga.com/wp-json/sltv/v1/', frames: ['www.youtube-nocookie.com', 'player.vimeo.com', 'player.twitch.tv', 'www.dailymotion.com'] };
  const hls = document.createElement('script');
  hls.src = 'assets/vendor/hls-1.5.17.min.js';
  hls.onload = hls.onerror = () => { const s = document.createElement('script'); s.src = 'assets/js/live-tv-hub.js?v=world-tv-20261122'; document.body.appendChild(s); };
  document.body.appendChild(hls);
}

function renderAccount() {
  setSEO({ title: 'Your account', description: 'Your saved items, cart and order help at Deals Trend.', url: `${SITE_URL}/#/account` });
  const cartN = getCart().reduce((a, x) => a + (x.qty || 0), 0), wishN = getWish().length;
  renderApp(`<section class="sm-page">${pageHead('Your account', 'This shop keeps your cart and saved items on this device. Orders are confirmed with you by phone or WhatsApp.')}
    <div class="sm-tiles">
      <a class="sm-tile" href="#/cart"><strong>Cart</strong><small>${cartN} item${cartN === 1 ? '' : 's'}</small></a>
      <a class="sm-tile" href="#/wishlist"><strong>Saved items</strong><small>${wishN} item${wishN === 1 ? '' : 's'}</small></a>
      <a class="sm-tile" href="#/track"><strong>Track your order</strong><small>Parcel status and help</small></a>
      <a class="sm-tile" href="${waLink('Assalam o Alaikum! I need help with my Deals Trend order.')}" target="_blank" rel="noopener"><strong>Order help on WhatsApp</strong><small>+966510451995</small></a>
    </div></section>`);
}

function renderHowToOrder() {
  setSEO({ title: 'How to order', description: 'Order from Deals Trend in three steps: pick your products, place the order with your delivery details, then confirm payment and delivery.', url: `${SITE_URL}/#/how-to-order`,
    ldJson: { '@context': 'https://schema.org', '@type': 'HowTo', 'name': 'How to order from Deals Trend', 'step': [
      { '@type': 'HowToStep', 'name': 'Pick your products', 'text': 'Add products to your cart from any category or search.' },
      { '@type': 'HowToStep', 'name': 'Place the order', 'text': 'Enter your name, phone and delivery address at checkout. Cash on delivery is available in Pakistan.' },
      { '@type': 'HowToStep', 'name': 'Confirm payment and delivery', 'text': 'Our team confirms the order with you by phone or WhatsApp before dispatch.' }] } });
  renderApp(`<section class="sm-page">${pageHead('How to order', 'Three steps from cart to your door.')}
    <ol class="sm-steps-list">
      <li><h2>Pick your products</h2><p>Browse categories or search, then choose <b>Add to cart</b>. Your cart stays on this device.</p></li>
      <li><h2>Place the order</h2><p>At checkout, enter your name, phone and full delivery address. Cash on delivery is available across Pakistan; bank transfer and wallets also work.</p></li>
      <li><h2>Confirm payment and delivery</h2><p>Our team calls or messages you on WhatsApp to confirm the order, delivery charge and timing before dispatch.</p></li>
    </ol>
    <p class="sm-page-actions"><a class="sm-btn" href="#/shop">Start shopping</a> <a class="sm-btn sm-btn--ghost" href="${waLink('Assalam o Alaikum! I want to order from Deals Trend.')}" target="_blank" rel="noopener">Order on WhatsApp</a></p></section>`);
}

const LANGS = [['en', 'English'], ['ur', 'اردو'], ['ar', 'العربية'], ['hi', 'हिन्दी'], ['bn', 'বাংলা'], ['fa', 'فارسی'], ['tr', 'Türkçe'], ['fr', 'Français'], ['de', 'Deutsch'], ['es', 'Español'], ['zh', '中文'], ['ru', 'Русский'], ['id', 'Bahasa Indonesia'], ['ms', 'Bahasa Melayu'], ['ps', 'پښتو'], ['sd', 'سنڌي'], ['pa', 'ਪੰਜਾਬੀ'], ['it', 'Italiano'], ['pt', 'Português'], ['ja', '日本語'], ['ko', '한국어']];
function renderLanguage() {
  setSEO({ title: 'Language', description: 'Choose the language for Deals Trend. Prices are shown in Pakistani rupees (PKR).', url: `${SITE_URL}/#/language` });
  const cur = (document.cookie.match(/(?:^|; )sm_lang=([^;]*)/) || [])[1] || 'en';
  renderApp(`<section class="sm-page">${pageHead('Language', 'Pages are translated in your browser. Prices, product codes and order totals stay in Pakistani rupees (PKR).')}
    <ul class="sm-lang-grid" role="list">${LANGS.map(([c, n]) => `<li><a href="?gdcs_lang=${c}#/home" lang="${c}" ${c === cur ? 'aria-current="true"' : ''}>${n}</a></li>`).join('')}</ul></section>`);
}

/* ---------- CSV: export the catalogue (WooCommerce columns) and convert CSV files into products.js records ---------- */
const CSV_COLS = ['Type', 'SKU', 'Name', 'Published', 'Short description', 'Description', 'In stock?', 'Regular price', 'Categories', 'Tags', 'Images', 'Meta: _sasta_source_store', 'Meta: rank_math_title', 'Meta: rank_math_description', 'Meta: _sasta_video_urls', 'Meta: _sasta_page_url'];
function csvCell(v) { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
function productsToCsv(list) {
  const rows = list.map(p => [p.t === 'variation' ? 'simple' : (p.t || 'simple'), p.sku || p.id, p.n, p.pub === false ? 0 : 1, p.sd, p.d, (p.in || num(p.stock) > 0) ? 1 : 0, price(p), p.path || p.m, (p.tags || []).join(', '), (p.imgs && p.imgs.length ? p.imgs : [p.img]).filter(Boolean).join(', '), p.store, p.seoT, p.seoD, (p.vids || []).join(', '), pageUrl(p)]);
  return '\ufeff' + [CSV_COLS, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
}
function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = (rows.shift() || []).map(h => h.replace(/^\ufeff/, '').trim());
  return rows.filter(r => r.some(Boolean)).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
/* WooCommerce and Shopify CSV rows -> products.js records (same 29-field schema, prices = supplier price + 12% + delivery). */
function csvRowToRecord(r) {
  const get = (...k) => { for (const x of k) if (r[x] != null && String(r[x]).trim() !== '') return String(r[x]).trim(); return ''; };
  const sku = get('SKU', 'Variant SKU', 'Handle'); const name = get('Name', 'Title');
  const sp = num(get('Regular price', 'Variant Price', 'Price'));
  if (!sku || !name || !sp) return null;
  const path = (get('Categories', 'Product Category', 'Type') || 'Uncategorized').split(',')[0].trim();
  const parts = path.split('>').map(s => s.trim()); const del = 150;
  const imgs = get('Images', 'Image Src').split(',').map(s => s.trim()).filter(Boolean);
  const strip = s => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const d = strip(get('Description', 'Body (HTML)'));
  const inStock = !/^(0|no|false|outofstock)$/i.test(get('In stock?', 'Variant Inventory Policy') || '1');
  return { id: sku, sku, h: slug(get('Slug', 'Handle') || name), t: get('Type') === 'variable' ? 'variable' : 'simple', n: name, m: parts[0], path, leaf: parts[parts.length - 1],
    store: get('Meta: _sasta_source_store', 'Vendor'), sp, bp: sp, cp: 12, cf: 0, del, fp: Math.round((sp * 1.12 + del) * 100) / 100,
    stock: inStock ? 999 : 0, in: inStock, pub: !/^(0|false)$/i.test(get('Published') || '1'), status: 'active',
    sd: strip(get('Short description')) || d.slice(0, 160), d, tags: get('Tags').split(',').map(s => s.trim()).filter(Boolean),
    img: imgs[0] || '', imgs, vids: get('Meta: _sasta_video_urls').split(',').map(s => s.trim()).filter(Boolean), alt: [name],
    seoT: get('Meta: rank_math_title', 'Meta: _yoast_wpseo_title', 'SEO Title') || name.slice(0, 65),
    seoD: get('Meta: rank_math_description', 'Meta: _yoast_wpseo_metadesc', 'SEO Description') || d.slice(0, 160), updated: new Date().toISOString().slice(0, 10) };
}
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function renderCatalogTools() {
  setSEO({ title: 'Catalogue CSV tools', description: 'Export the Deals Trend catalogue as a WooCommerce-compatible CSV, or convert WooCommerce and Shopify CSV files into products.js records.', url: `${SITE_URL}/#/catalog-tools` });
  renderApp(`<section class="sm-page">${pageHead('Catalogue CSV tools', `Export ${products.length.toLocaleString()} products with their SEO metadata, or turn a WooCommerce or Shopify CSV into an updated <code>products.js</code>. Everything runs in your browser; nothing is uploaded.`)}
    <div class="sm-tiles">
      <div class="sm-tile"><strong>Export catalogue</strong><small>WooCommerce columns, including SEO title and description, videos and page URL.</small>
        <p class="sm-page-actions"><button type="button" class="sm-btn" id="csvExportAll">Download all products (CSV)</button> <a class="sm-btn sm-btn--ghost" href="products.csv" download>Download published products.csv</a></p></div>
      <div class="sm-tile"><strong>Import CSV</strong><small>Rows are matched by SKU: existing products are updated, new SKUs are added. Prices follow the site rule: supplier price + 12% + delivery.</small>
        <label class="sm-file"><span>Choose a CSV file</span><input type="file" id="csvImport" accept=".csv,text/csv"></label>
        <div id="csvReport" class="sm-report" role="status" aria-live="polite"></div></div>
    </div></section>`);
  $('#csvExportAll').onclick = () => download(`sasta-milaga-products-${new Date().toISOString().slice(0, 10)}.csv`, productsToCsv(products), 'text/csv;charset=utf-8');
  $('#csvImport').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    const rep = $('#csvReport'); rep.textContent = 'Reading file…';
    f.text().then(text => {
      const rows = parseCsv(text).filter(r => !/variation/i.test(r.Type || ''));
      const recs = rows.map(csvRowToRecord).filter(Boolean);
      const bySku = new Map(PRODUCTS_RAW.map(p => [p.sku || p.id, p]));
      let upd = 0, add = 0;
      const merged = PRODUCTS_RAW.map(p => ({ ...p }));
      const idx = new Map(merged.map((p, i) => [p.sku || p.id, i]));
      recs.forEach(r => {
        if (idx.has(r.sku)) { const m = merged[idx.get(r.sku)]; m.seoT = r.seoT || m.seoT; m.seoD = r.seoD || m.seoD; if (r.store && !m.store) m.store = r.store; upd++; }
        else if (!bySku.has(r.sku)) { merged.push(r); idx.set(r.sku, merged.length - 1); add++; }
      });
      rep.innerHTML = `<p><b>${rows.length.toLocaleString()}</b> rows read, <b>${recs.length.toLocaleString()}</b> usable (SKU, name and price present). <b>${upd.toLocaleString()}</b> existing products updated, <b>${add.toLocaleString()}</b> new products. Total after merge: <b>${merged.length.toLocaleString()}</b>.</p><button type="button" class="sm-btn" id="csvSaveJs">Download updated products.js</button>`;
      $('#csvSaveJs').onclick = () => {
        const header = window.SASTA_PRODUCT_LOCALIZATION ? `window.SASTA_PRODUCT_LOCALIZATION=${JSON.stringify(window.SASTA_PRODUCT_LOCALIZATION)};\n` : '';
        download('products.js', `/* Sasta visitor-language integration: source catalog remains English. */\n${header}window.SASTA_PRODUCTS=${JSON.stringify(merged)};\n`, 'text/javascript;charset=utf-8');
      };
    }).catch(() => { rep.textContent = 'This file could not be read. Save it as UTF-8 CSV and try again.'; });
  };
}

/* Shared helpers for assets/js/global.js, blog.js and checkout.js (loaded after app.js). */
window.SMSearch = { state, refresh() { state.limit = 60; drawResults(); } };
window.SMApp = { productCard, cleanRoute: cleanToRoute, hashToClean, go, APP_BASE, esc, slug, renderApp, setSEO, toast, waLink, pageHead, showView, getCart, setCart, price, products, PKR, SITE_URL, LIVE_URL, WA_NUMBER, route: () => route() };

/* Hooks used by the live video quick-view modal and other theme scripts. */
window.smStatic = {
  addToCart(id, qty, silent) { if (products.some(p => p.id === id)) { addToCart(id, qty || 1); if (silent) return; } }
};

/* ============================================================
   INIT
   ============================================================ */
function init() {
  ensureAppRoot();
  updateCounts();
  bindEvents();
  renderMega();
  drawChatChips();
  route();
  
  addBotMessage(
    `Hi! 👋 I can help you find products from <b>${products.length.toLocaleString()}</b> items. ` +
    `Try: <i>"mobile under 5000"</i>, <i>"cosmetics deals"</i>, <i>"fashion with video"</i>, or ask about delivery, payments &amp; returns.`
  );
}

/* Ensure #app div exists for Blogger (Blogger uses b:section, not a plain div) */
function ensureAppRoot() {
  if (!$('#app')) {
    const div = document.createElement('div');
    div.id = 'app';
    const main = $('#main') || $('main') || document.body;
    main.appendChild(div);
  }
}

function bindEvents() {
  const hdrSearch = document.querySelector('form.smh-search');
  if (hdrSearch && !hdrSearch.dataset.smBound) {
    hdrSearch.dataset.smBound = '1';
    hdrSearch.addEventListener('submit', e => {
      const field = hdrSearch.querySelector('input[type="search"],input[name="s"]'),
            cat = (hdrSearch.querySelector('select') || {}).value || '',
            q = field ? String(field.value || '').trim() : '';
      e.preventDefault();
      if (!q && !cat) return;
      if (!q) { go('category/' + encodeURIComponent(cat)); return; }
      go('search?q=' + encodeURIComponent(q));
    });
  }
  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);

  /* App navigation without page loads: clean links to app pages, and #/ links (search, cart, …).
     Ctrl/Cmd/middle click, target=_blank and downloads keep normal browser behaviour. */
  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest('a[href]'); if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
    const href = a.getAttribute('href');
    if (href.startsWith('#') && !href.startsWith('#/')) {   // in-page anchor (with <base> on section pages)
      const t = document.getElementById(decodeURIComponent(href.slice(1))); if (t) { e.preventDefault(); t.scrollIntoView({ behavior: 'smooth' }); } return;
    }
    if (href.startsWith('#/')) { e.preventDefault(); go(href.slice(2)); return; }
    let u; try { u = new URL(a.href); } catch (x) { return; }
    if (u.origin !== location.origin) return;
    // Let the browser load canonical /p/*.html on the FIRST click. The SPA
    // otherwise renders a different gallery than a direct reload.
    if (/^\/p\/[a-z0-9-]+\.html$/i.test(u.pathname)) return;
    const r = a.dataset.route || (u.search ? null : cleanToRoute(u.pathname));
    if (r && (STATIC_PAGES.has(String(r).split('?')[0]) || SEASONAL_STATIC.test(String(r)))) return;    // real content page: let the browser load it
    if (r) { e.preventDefault(); go(r); }
  });
  /* Keep rendered links clean as views change. */
  let linkQueued = false;
  new MutationObserver(() => { if (linkQueued) return; linkQueued = true; requestAnimationFrame(() => { linkQueued = false; cleanLinks(document); }); })
    .observe(document.body, { childList: true, subtree: true });
  cleanLinks(document);

  /* Load the shared autocomplete and global search index on every app shell. */
  if (!window.SMCJSearch && !document.querySelector('script[data-sm-search-index]')) {
    const script = document.createElement('script'); script.src = new URL('assets/js/search-suggest.js?v=discovery-20261203', document.baseURI).href; script.dataset.smSearchIndex = '1'; document.head.appendChild(script);
  }
  /* Header search (live theme form): search this catalogue, optionally inside a category */
  $$('form.smh-search, #topSearchForm').forEach(form => {
    form.addEventListener('submit', e => {
      e.preventDefault();
      e.stopImmediatePropagation();
      const q   = (form.querySelector('input[type="search"], #topSearch') || {}).value || '';
      const cat = (form.querySelector('select') || {}).value || '';
      if (!q.trim() && !cat) { form.querySelector('input[type="search"], #topSearch')?.focus(); return; }
      if (window.SMMarket && window.SMMarket.state().country !== 'PK') { location.hash = '#/global/search?q=' + encodeURIComponent(q.trim()) + (cat ? '&group=' + encodeURIComponent(cat) : ''); return; }
      location.hash = cat
        ? `#/category/${cat}${q.trim() ? '?q=' + encodeURIComponent(q.trim()) : ''}`
        : '#/search?q=' + encodeURIComponent(q.trim());
    }, true);
  });

  /* Shopping destination button: this catalogue is Pakistan/PKR, so it opens the language settings */
  $$('[data-gdcs-market]').forEach(btn => {
    if (btn.tagName !== 'BUTTON') return;
    btn.addEventListener('click', e => { e.preventDefault(); location.hash = '#/language'; });
  });

  /* Mobile app bar search button focuses the header search */
  $$('.sm-appbar__search').forEach(btn => btn.addEventListener('click', () => {
    const q = $('#smh-q'); if (q) { scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(() => q.focus(), 250); }
  }));

  /* Mega menu */
  const megaTrigger = $('#megaTrigger');
  const megaMenu    = $('#megaMenu');
  if (megaTrigger && megaMenu) {
    megaTrigger.addEventListener('click', () => {
      const isOpen = megaMenu.classList.toggle('open');
      megaTrigger.setAttribute('aria-expanded', String(isOpen));
    });
    document.addEventListener('click', e => {
      if (!e.target.closest('.mega-menu') && !e.target.closest('#megaTrigger')) {
        megaMenu.classList.remove('open');
        megaTrigger.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /* Mobile search */
  const mobileSearchBtn = $('#mobileSearchBtn');
  if (mobileSearchBtn) {
    mobileSearchBtn.addEventListener('click', () => {
      if ($('#topSearch')) $('#topSearch').focus();
      scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  /* Chatbot */
  const openBot  = $('#openBot');
  const closeBot = $('#closeBot');
  const chatbot  = $('#chatbot');
  if (openBot && chatbot)  openBot.addEventListener('click',  () => { const open = !chatbot.classList.contains('open'); chatbot.classList.toggle('open', open); chatbot.setAttribute('aria-hidden', String(!open)); openBot.setAttribute('aria-expanded', String(open)); if (open && $('#chatInput')) $('#chatInput').focus(); });
  if (closeBot && chatbot) closeBot.addEventListener('click', () => { chatbot.classList.remove('open'); chatbot.setAttribute('aria-hidden', 'true'); if (openBot) { openBot.setAttribute('aria-expanded', 'false'); openBot.focus(); } });

  /* Chat form */
  const chatForm = $('#chatForm');
  if (chatForm) {
    chatForm.addEventListener('submit', e => {
      e.preventDefault();
      const input = $('#chatInput');
      const q     = (input ? input.value : '').trim();
      if (!q) return;
      if (input) input.value = '';
      addBotMessage(esc(q), true);
      answerBot(q);
    });
  }

  /* Delegated body events */
  document.body.addEventListener('click', e => {
    if (e.target.closest('[data-close-modal]')) { closeModal(); return; }
    const quick = e.target.closest('[data-quick]');
    if (quick) { openQuick(quick.dataset.quick); return; }
    const addCart = e.target.closest('[data-add-cart]');
    if (addCart) { addToCart(addCart.dataset.addCart, Number(addCart.dataset.qty || 1)); return; }
    const wish = e.target.closest('[data-wish]');
    if (wish) { toggleWish(wish.dataset.wish); return; }
    const thumb = e.target.closest('[data-gallery]');
    if (thumb) { setGallery(thumb.dataset.gallery, thumb.dataset.type); return; }
    const wa = e.target.closest('[data-wa-order]');
    if (wa) { const p = products.find(x => x.id === wa.dataset.waOrder); if (p) wa.href = waLink(orderText(p, Number((($('#qty') || {}).textContent) || 1))); }
  });

  /* Keyboard: Escape closes modal */
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
}

/* ============================================================
   ROUTER
   ============================================================ */
function renderNotFound() {
  setSEO({ title: 'Page not found', description: 'This page does not exist. Try the shop, the global shop or search.', url: SITE_URL, robots: 'noindex, follow' });
  // Preserve the accessible, SEO-safe 404 customer rescue generated from the canonical partial.
  if (document.documentElement.hasAttribute('data-nf') && document.getElementById('sm-recovery')) return;
  renderApp(`<section class="sm-page">${pageHead('Page not found', 'We could not find that page. It may have moved, or the address may be mistyped.')}
    <p class="sm-page-actions"><a class="sm-btn" href="${APP_BASE}">Home</a> <a class="sm-btn sm-btn--ghost" href="${APP_BASE}shop/">Shop</a> <a class="sm-btn sm-btn--ghost" href="${APP_BASE}global/">Global shop</a> <a class="sm-btn sm-btn--ghost" href="${APP_BASE}search/">Search</a></p></section>`);
}

/* A full page load that starts while the browser is animating a page transition rejects that transition: harmless, not an error. */
window.addEventListener('unhandledrejection', e => { if (e.reason && /^(AbortError|InvalidStateError)$/.test(e.reason.name) && /transition/i.test(String(e.reason.message))) e.preventDefault(); });

let searchProLoading = false;
function mountSearchPro(qs) {
  if (window.SMSearchPro) { window.SMSearchPro.mount(qs); return; }
  if (searchProLoading) return;
  searchProLoading = true;
  const el = document.createElement('script');
  el.src = APP_BASE + 'assets/js/search-pro.js?v=searchpro-20261130';
  el.async = true;
  el.dataset.smSearchPro = '1';
  el.onload = () => { searchProLoading = false; if (window.SMSearchPro) window.SMSearchPro.mount(qs); };
  el.onerror = () => { searchProLoading = false; };
  document.head.appendChild(el);
}

function route() {
  const megaMenu = $('#megaMenu');
  if (megaMenu) megaMenu.classList.remove('open');

  /* In-page anchors (e.g. #categories, #main) are not routes */
  if (location.hash && !location.hash.startsWith('#/')) {
    const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (target) { if (!$('#home-view') || !$('#home-view').hidden) { target.scrollIntoView({ behavior: 'smooth' }); return; } }
  }
  const appEl = document.getElementById('app');
  if (appEl && /^(?:christmas|new-year)$/.test(appEl.dataset.static || '') && !location.hash.startsWith('#/') && SEASONAL_STATIC.test(cleanToRoute(location.pathname) || '')) { showView('app'); return; }
  if (appEl && /^(?:christmas|new-year)$/.test(appEl.dataset.static || '') && location.hash.startsWith('#/')) { const cl = hashToClean(location.hash); location.replace(cl !== null ? APP_BASE + cl : APP_BASE + location.hash); return; }
  if (appEl && appEl.dataset.static) {     // a content page already in the HTML (about/, ur/faq/ …)
    if (!window.__staticShown) { window.__staticShown = 1; showView('app'); return; }
    // Another route on a content page that has no product data (header search, a #/ link): load the real page, which brings the data.
    if (!window.SASTA_PRODUCTS && location.hash.startsWith('#/')) { const cl = hashToClean(location.hash); location.replace(cl !== null ? APP_BASE + cl : APP_BASE + location.hash); return; }
    delete appEl.dataset.static;
  }
  let raw;
  if (location.hash.startsWith('#/')) {
    raw = location.hash.replace(/^#\/?/, '');
    // Old #/ address with a clean equivalent: show the clean URL instead (same page, no reload).
    const c = hashToClean(location.hash);
    if (c !== null) history.replaceState({ r: raw }, '', APP_BASE + c);
  } else {
    raw = cleanToRoute(location.pathname);
    if (document.documentElement.hasAttribute('data-nf') && SEASONAL_STATIC.test(raw || '')) { const q = raw.startsWith('christmas') ? 'christmas' : 'new year'; location.replace(APP_BASE + 'global/search/?q=' + encodeURIComponent(q) + '&plain=1'); return; }
    if (!raw && document.documentElement.hasAttribute('data-nf')) { renderNotFound(); return; }   /* 404.html: unknown address */
    raw = raw || 'home';
    // Query string of a clean URL (/search/?q=x, /global/all/?page=2, /travel/?tab=flights); the language switch param is not part of the route.
    const sp = new URLSearchParams(location.search); sp.delete('gdcs_lang');
    const q = sp.toString(); if (q && raw !== 'home' && QUERY_OK.has(raw)) raw += '?' + q;
  }
  const [path, qs] = raw.split('?');
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'global-shop') parts[0] = 'global';   // the old WordPress address of the global shop shows the same page
  window.__route = parts[0] || 'home';

  if (SEASONAL_STATIC.test(path)) { location.replace(APP_BASE + path + '/'); return; }
  if (STATIC_PAGES.has(parts[0])) { location.replace(APP_BASE + parts[0] + '/'); return; }   // old #/about bookmark etc.: load the real page
  state.limit = 60;
  state.view  = 'grid';
  window.scrollTo({ top: 0 });
  document.querySelectorAll('.smh-mega').forEach(m => { m.hidden = true; });
  document.querySelectorAll('[data-smh-toggle]').forEach(b => b.setAttribute('aria-expanded', 'false'));
  document.documentElement.classList.remove('smh-lock');

  // ── Push virtual page view to GTM dataLayer for SPA navigation tracking ──
  // GTM needs this so History Change triggers and page view tags fire
  // on every hash-based route change (since the page never fully reloads).
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({
    event      : 'virtual_page_view',
    page_path  : location.pathname + location.hash,
    page_title : document.title
  });

  if      (parts[0] === 'category') renderListing('category', parts[1] || '', qs);
  else if (parts[0] === 'tag')      renderListing('tag',      parts[1] || '', qs);
  else if (parts[0] === 'search')   { renderListing('search', '', qs); if (window.SMGlobal && window.SMGlobal.searchBlock) window.SMGlobal.searchBlock(qs); try { mountSearchPro(qs); } catch (e) { } }   /* Pakistan results plus the global catalogue */
  else if (parts[0] === 'deals')    renderListing('deals',    '',             qs);
  else if (parts[0] === 'store')    renderListing('store',    parts[1] || '', qs);
  else if (parts[0] === 'product')  renderPDP(parts.slice(1).join('/'));
  else if (parts[0] === 'cart')     renderCart();
  else if (parts[0] === 'wishlist') renderWishlist();
  else if (parts[0] === 'checkout') renderCheckout();
  else if (parts[0] === 'thank-you') renderThankYou(); // firePurchaseConversions() called inside
  else if (parts[0] === 'faq')      renderFAQ();
  else if (parts[0] === 'about')    renderAbout();
  else if (parts[0] === 'return-policy') { if (window.SMPages) window.SMPages.route('returns', qs); else renderReturnPolicy(); }
  else if (parts[0] === 'visa' || parts[0] === 'rewards') { if (window.SMPages) window.SMPages.route(parts[0], qs); else renderApp(`<section class="sm-page">${pageHead('Loading…', 'This page is loading. Reload if this message stays.')}</section>`); }
  else if (parts[0] === 'blog')     { if (window.SMBlog) window.SMBlog.route(parts[1]); else renderBlog(); }
  else if (parts[0] === 'careers')  renderCareers();
  else if (parts[0] === 'press')    renderPress();
  else if (parts[0] === 'contact')  renderContact();
  else if (parts[0] === 'returns')  { if (window.SMPages) window.SMPages.route('returns', qs); else renderReturns(); }
  else if (parts[0] === 'shipping') { if (window.SMPages) window.SMPages.route('shipping', qs); else renderShipping(); }
  else if (parts[0] === 'track')    renderTrackOrder();
  else if (parts[0] === 'seller')   renderSeller();
  else if (parts[0] === 'privacy')  renderPrivacy();
  else if (parts[0] === 'terms')    renderTerms();
  else if (parts[0] === 'cookies')  renderCookies();
  else if (parts[0] === 'sitemap')  renderSitemap();
  else if (parts[0] === 'shop')     renderListing('shop',     '',             qs);
  else if (parts[0] === 'videos')   renderListing('videos',   '',             qs);
  else if (parts[0] === 'travel')   renderTravel(qs);
  else if (parts[0] === 'live-tv')  renderLiveTV();
  else if (parts[0] === 'account')  renderAccount();
  else if (parts[0] === 'how-to-order') renderHowToOrder();
  else if (parts[0] === 'language') renderLanguage();
  else if (parts[0] === 'catalog-tools') renderCatalogTools();
  else if (parts[0] === 'global')   { if (window.SMGlobal) window.SMGlobal.route(parts.slice(1), qs); else renderApp(`<section class="sm-page">${pageHead('Global shop', 'The global catalogue is still loading. Reload the page if this message stays.')}</section>`); }  else renderHome();
}

/* ============================================================
   RETURN POLICY PAGE (NEW)
   ============================================================ */
function renderReturnPolicy() {
  setSEO({
    title: 'Return & Refund Policy – 7 Day Easy Returns',
    description: 'Deals Trend Pakistan Return Policy. 7-day return window. Flat PKR 250 return fee. Free returns for defective items.',
    url: `${SITE_URL}/#/return-policy`,
    ldJson: returnPolicyLdJson()
  });

  renderApp(`
    <section class="section">
      <div class="section-head" style="text-align:center">
        <span class="eyebrow">Customer Care</span>
        <h1>Return & Refund Policy</h1>
        <p>Hassle-free returns within 7 days of delivery.</p>
      </div>

      <div class="about-grid" style="margin: 24px 0">
        <div class="about-card">
          <h3 style="color:var(--gold2)">7-Day Window</h3>
          <p style="color:var(--muted2);margin-top:8px">You have 7 days from the date of delivery to initiate a return request.</p>
        </div>
        <div class="about-card">
          <h3 style="color:var(--gold2)">Return Cost</h3>
          <p style="color:var(--muted2);margin-top:8px">Standard return shipping is <b>PKR 250</b>. Returns are free if the item is defective or damaged.</p>
        </div>
        <div class="about-card">
          <h3 style="color:var(--gold2)">Refund Method</h3>
          <p style="color:var(--muted2);margin-top:8px">Refunds are processed to your original payment method (Bank Transfer/EasyPaisa) within 7-10 business days.</p>
        </div>
      </div>

      <div class="faq-accordion">
        <div class="faq-item">
          <button class="faq-title" onclick="toggleFaq(this)">What is the return window? <span>+</span></button>
          <div class="faq-content">
            You can return any item within <b>7 days</b> of receiving your order. The item must be unused, in original packaging, and with tags attached.
          </div>
        </div>
        <div class="faq-item">
          <button class="faq-title" onclick="toggleFaq(this)">Who pays for return shipping? <span>+</span></button>
          <div class="faq-content">
            For "Change of Mind" returns, the customer bears the shipping cost of <b>PKR 250</b>. If the item is defective, damaged, or incorrect, Deals Trend covers the return shipping cost.
          </div>
        </div>
        <div class="faq-item">
          <button class="faq-title" onclick="toggleFaq(this)">How do I initiate a return? <span>+</span></button>
          <div class="faq-content">
            Simply contact our WhatsApp support at <b>+966510451995</b> or email us at <b>${ADMIN_EMAIL}</b> with your Order ID. We will guide you through the process.
          </div>
        </div>
         <div class="faq-item">
          <button class="faq-title" onclick="toggleFaq(this)">Can I get a refund to my Bank Account? <span>+</span></button>
          <div class="faq-content">
            Yes. Once we receive the returned item, we will process the refund to your Bank Account, JazzCash, or EasyPaisa within 7-10 working days.
          </div>
        </div>
      </div>
    </section>
  `);
}

/* ============================================================
   MEGA MENU
   ============================================================ */
function renderMega() {
  state.activeMega = categories[0] ? categories[0].slug : '';
  const panel = $('#megaMenu');
  if (!panel) return;

  panel.innerHTML = `<div class="mega-grid">
    <div class="mega-tabs">${categories.map((c, i) =>
      `<button class="mega-tab ${i === 0 ? 'active' : ''}" data-mega="${esc(c.slug)}" aria-label="${esc(c.name)} category">
        ${esc(c.name)} <small>(${c.count})</small>
      </button>`
    ).join('')}</div>
    <div id="megaMain"></div>
    <div class="mega-tags">${topTags.slice(0, 28).map(t =>
      `<a class="tag-chip" href="#/tag/${t.slug}">#${esc(t.name)}</a>`
    ).join('')}</div>
  </div>`;

  function draw(slugName) {
    const c    = categories.find(x => x.slug === slugName) || categories[0];
    if (!c) return;
    const list     = productsForCategory(c.slug);
    const featured = list.find(p => img(p)) || list[0];
    const megaMain = $('#megaMain');
    if (!megaMain) return;
    megaMain.innerHTML = `
      <div class="mega-feature">
        <img src="${esc(img(featured))}" alt="${esc(c.name)}" onerror="this.src=window.fallbackImg" loading="lazy">
        <div>
          <span class="eyebrow">Browse Category</span>
          <h2>${esc(c.name)}</h2>
          <p>${c.count.toLocaleString()} products · filter by sub-category, tags, price &amp; deals.</p>
          <a class="primary-btn" href="#/category/${c.slug}">Open ${esc(c.name)} →</a>
        </div>
      </div>
      <div class="mega-list" style="margin-top:14px">
        ${c.leaves.map(l =>
          `<a href="#/category/${c.slug}?leaf=${encodeURIComponent(slug(l))}${qFromUrl ? '&q=' + encodeURIComponent(qFromUrl) : ''}">${esc(l)}</a>`
        ).join('')}
      </div>`;
  }

  draw(state.activeMega);

  $$('.mega-tab').forEach(btn => {
    btn.addEventListener('mouseenter', () => {
      $$('.mega-tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      draw(btn.dataset.mega);
    });
  });
}

/* ============================================================
   RENDER HELPER
   ============================================================ */
/* Which of the three views is visible: the live home page, SPA pages, or Live TV. */
function showView(name) {
  const views = { home: $('#home-view'), app: $('#app'), tv: $('#view-livetv') };
  Object.entries(views).forEach(([k, el]) => { if (el) el.hidden = k !== name; });
  const home = views.home;
  if (home) {
    home.classList.remove('is-travel-only');
    home.querySelectorAll('[data-travel-hidden]').forEach(el => { el.hidden = false; el.removeAttribute('data-travel-hidden'); });
  }
  document.body.classList.toggle('home', name === 'home');
  document.body.dataset.view = name;
  document.dispatchEvent(new CustomEvent('sasta:view', { detail: { view: name } }));
}

function renderApp(html) {
  const app = $('#app');
  if (!app) { console.warn('#app not found'); return; }
  showView('app');
  const privateView = /^#\/(?:cart|checkout|account|order)(?:\/|$)/.test(location.hash);
  app.classList.toggle('notranslate', privateView);
  app.setAttribute('translate', privateView ? 'no' : 'yes');
  app.innerHTML = html;
  document.dispatchEvent(new CustomEvent('sasta:rendered'));
}

/* ============================================================
   HOME PAGE
   ============================================================ */
function renderHome() {
  if (!($('#home-view') || {}).firstElementChild) { location.assign(APP_BASE); return; }   // section pages do not carry the home markup
  showView('home');
  setSEO({
    title: '',
    description: 'Explore global and local products, from fashion and beauty to electronics and home essentials. Check destination availability, delivery and payment options. Discover travel services and Live TV.',
    url: `${SITE_URL}/`,
    ldJson: {
      '@context': 'https://schema.org',
      '@type'   : 'ItemList',
      'name'    : 'Deals Trend shopping and services',
      'itemListElement': [['Global products', '/c/global/index.html'], ['Local products', '/shop/'], ['Travel services', '/travel/'], ['Shipping and delivery', '/shipping/']].map(([name, path], i) => ({ '@type': 'ListItem', 'position': i + 1, 'name': name, 'url': SITE_URL + path }))
    }
  });
  fillHome();
}

/* "All products" switch: local catalogue (products.js) vs global catalogue (data/cj/c/*.js, 572 category files).
   GLOBAL_TOTAL matches data/cj/manifest.js; the global page reads the live number from the manifest. */
const GLOBAL_TOTAL = 451812;
function catalogueSwitch(active) {
  const all = (products.length + GLOBAL_TOTAL).toLocaleString();
  return `<div class="sm-catswitch" role="tablist" aria-label="Catalogue">
    <a role="tab" href="#/shop" aria-selected="${active === 'local'}" class="${active === 'local' ? 'is-on' : ''}"><b>Local products</b><small>${products.length.toLocaleString()} · PKR · cash on delivery</small></a>
    <a role="tab" href="#/global/all" aria-selected="${active === 'global'}" class="${active === 'global' ? 'is-on' : ''}"><b>Global products</b><small>${GLOBAL_TOTAL.toLocaleString()} · worldwide · US$ estimates</small></a>
  </div><p class="sm-catswitch__total">${all} products in total.</p>`;
}
window.SMCatalogueSwitch = catalogueSwitch;

/* Home: global shop groups with their real counts from data/cj/manifest.js (all 451,812 CJ products), shown under the local categories. */
function fillGlobalCats(localList) {
  const render = m => {
    if (document.getElementById('sm-home-global')) return;
    const total = products.length + m.total;
    const grid = m.groups.map(g => {
      const c = m.cats.filter(x => x.g === g.n).sort((a, b) => b.c - a.c)[0] || {};
      return `<li><a class="sm-cat" href="#/global/g/${esc(g.s)}"><span class="sm-cat__img"><img src="${esc(c.img || '')}" alt="${esc(g.n)} – global shop" width="300" height="300" loading="lazy" decoding="async" onerror="this.src=window.fallbackImg"></span><span class="sm-cat__name">${esc(g.n)}</span><span class="sm-cat__count">${g.c.toLocaleString()} global products</span></a></li>`;
    }).join('');
    localList.insertAdjacentHTML('afterend', `<p data-market-local-home class="sm-cat-total">${products.length.toLocaleString()} local products in ${categories.length} categories, plus ${m.total.toLocaleString()} global products: ${total.toLocaleString()} in total.</p>
      <div id="sm-home-global" class="sm-home-global"><div class="sm-home-global__head"><h3>Global shop by category</h3><a href="#/global">View all ${m.cats.length} global categories</a></div>
      <ul class="${esc(localList.className)}" role="list">${grid}</ul></div>`);
  };
  if (window.SM_CJ) return render(window.SM_CJ);
  const s = document.createElement('script'); s.src = 'data/cj/manifest.js'; s.async = true;
  s.onload = () => window.SM_CJ && render(window.SM_CJ); document.head.appendChild(s);
}

/* Fill the live home sections (hero stack, videos, categories, rails) from products.js, once. */
function fillHome() {
  const home = $('#home-view');
  if (!home || home.dataset.filled) return;
  home.dataset.filled = '1';
  /* One card per product name/image: the catalogue has near-duplicate listings from different stores */
  const seen = new Set();
  const withImg  = products.filter(p => {
    if (img(p) === fallbackImg || p.in === false) return false;
    const k1 = String(p.n || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').slice(0, 4).join(' '), k2 = img(p);
    if (seen.has(k1) || seen.has(k2)) return false;
    seen.add(k1); seen.add(k2); return true;
  });
  const newest   = [...withImg].sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')) || b._i - a._i);
  const stack = home.querySelector('[data-fill="stack"]');
  if (stack) {
    const depth = ['0.6', '1', '0.35'];
    stack.insertAdjacentHTML('afterbegin', newest.slice(0, 3).map((p, i) =>
      `<a class="sm-stack__card sm-stack__card--${i + 1}" data-depth="${depth[i]}" href="#/product/${p._slug}"><img src="${esc(img(p))}" alt="${esc(p.n)}" width="800" height="800" ${i ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async" onerror="this.src=window.fallbackImg"><span class="sm-stack__meta"><span class="sm-stack__name">${esc(p.n)}</span><span class="sm-stack__price">${PKR.format(price(p))}</span></span></a>`).join(''));
  }
  const vids = home.querySelector('[data-fill="videos"]');
  if (vids) vids.innerHTML = videoCards(withImg.filter(p => (p.vids || []).length).slice(0, 12));
  const cats = home.querySelector('[data-fill="cats"]');
  if (cats) cats.innerHTML = categories.slice(0, 16).map(c =>
    `<li><a class="sm-cat" href="#/category/${c.slug}"><span class="sm-cat__img"><img src="${esc(c.image)}" alt="${esc(c.name)} category" width="300" height="300" loading="lazy" decoding="async" onerror="this.src=window.fallbackImg"></span><span class="sm-cat__name">${esc(c.name)}</span><span class="sm-cat__count">${c.count.toLocaleString()} products</span></a></li>`).join('');
  if (cats) fillGlobalCats(cats);
  const fresh = home.querySelector('[data-fill="fresh"]');
  if (fresh) fresh.innerHTML = newest.slice(0, 12).map(productCard).join('');
  const homeRail = home.querySelector('[data-fill="home"]');
  if (homeRail) homeRail.innerHTML = withImg.filter(p => /home|kitchen/i.test(p.m)).slice(0, 12).map(productCard).join('');
  document.dispatchEvent(new CustomEvent('sasta:rendered'));
}

/* "Watch before you buy" cards in the live markup; the live video quick-view modal opens them. */
function videoCards(list) {
  return list.map(p => `<li class="smhv-card" data-vm-src="${esc(p.vids[0])}" data-vm-poster="${esc(img(p))}" data-vm-name="${esc(p.n)}" data-vm-price="${esc(PKR.format(price(p)))}" data-vm-url="#/product/${p._slug}" data-vm-q="${esc(p.id)}" data-vm-max="10" data-vm-supplier="local">
    <a href="#/product/${p._slug}" class="smhv-link"><span class="smhv-media"><img src="${esc(img(p))}" alt="${esc(p.n)}" width="420" height="420" loading="lazy" decoding="async" onerror="this.src=window.fallbackImg"><span class="smhv-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span></span><span class="smhv-body"><span class="smhv-name">${esc(p.n)}</span><span class="smhv-price">${PKR.format(price(p))}</span></span></a></li>`).join('');
}

function categoryCard(c) {
  return `<a class="category-card" href="#/category/${c.slug}" title="${esc(c.name)} – ${c.count} products">
    <img src="${esc(c.image)}" alt="${esc(c.name)}" loading="lazy" onerror="this.src=window.fallbackImg">
    <div><b>${esc(c.name)}</b><small>${c.count.toLocaleString()} products</small></div>
  </a>`;
}

/* ============================================================
   LISTING PAGE — Category / Tag / Search / Deals / Store
   ============================================================ */
function renderListing(type, val, qs) {
  qs = qs || '';
  const params      = new URLSearchParams(qs);
  const qFromUrl    = params.get('q') || params.get('s') || '';
  const leafFromUrl = params.get('leaf') || '';
  let base = [], title = '', subtitle = '', cat = null;

  if (type === 'category') {
    cat      = categories.find(c => c.slug === val);
    base     = productsForCategory(val);
    if (leafFromUrl) base = base.filter(p => p._leafSlug === leafFromUrl);
    title    = cat ? cat.name : titleCase(unSlug(val));
    subtitle = `${base.length.toLocaleString()} products in this category`;
    setSEO({
      title      : `${title} – Buy Online at Best Prices in Pakistan`,
      description: `Shop ${base.length.toLocaleString()} ${title} products online in Pakistan at Deals Trend. Compare prices, filter by brand, price range and more.`,
      image      : cat ? cat.image : undefined,
      url        : cat ? `${SITE_URL}/c/${val}.html` : `${SITE_URL}/#/category/${val}`,
      ldJson     : cat ? categoryLdJson(cat) : undefined
    });
  } else if (type === 'tag') {
    const tag = topTags.find(t => t.slug === val) || { name: titleCase(unSlug(val)) };
    base      = productsForTag(val);
    title     = `#${tag.name}`;
    subtitle  = `${base.length.toLocaleString()} products matched by tag`;
    setSEO({
      title      : `${tag.name} Products – Best Prices Pakistan`,
      description: `Find ${base.length.toLocaleString()} ${tag.name} products at Deals Trend Pakistan.`,
      url        : `${SITE_URL}/#/tag/${val}`,
      ldJson     : { '@context': 'https://schema.org', '@type': 'CollectionPage', 'name': `${tag.name} Products`, 'url': `${SITE_URL}/#/tag/${val}` }
    });
  } else if (type === 'store') {
    base      = productsForStore(val);
    title     = (base[0] && base[0].store) || titleCase(unSlug(val));
    subtitle  = `${base.length.toLocaleString()} products from this store`;
    setSEO({
      title      : `${title} – Official Store at Deals Trend Pakistan`,
      description: `Browse all ${base.length.toLocaleString()} products from ${title} at Deals Trend.`,
      url        : `${SITE_URL}/#/store/${val}`
    });
  } else if (type === 'deals') {
    base     = getDeals();
    title    = '⚡ Flash Deals';
    subtitle = 'Biggest discounts, in-stock products';
    setSEO({
      title      : 'Best Deals & Discounts – Deals Trend Pakistan',
      description: `Save big on ${base.length.toLocaleString()} discounted products at Deals Trend. Up to 70% off on fashion, electronics, beauty and more.`,
      url        : `${SITE_URL}/#/deals`
    });
  } else if (type === 'shop' || type === 'videos') {
    base     = type === 'videos' ? products.filter(p => (p.vids || []).length) : products;
    title    = type === 'videos' ? 'Product videos' : 'All products';
    subtitle = type === 'videos' ? `${base.length.toLocaleString()} products with a video: see the size, colour and how it works` : `${base.length.toLocaleString()} products across ${categories.length} categories`;
    setSEO({
      title      : type === 'videos' ? 'Product videos – watch before you buy' : 'Shop all products',
      description: type === 'videos' ? `Watch videos of ${base.length.toLocaleString()} products before you buy at Deals Trend. Prices in PKR, cash on delivery in Pakistan.` : `Shop ${base.length.toLocaleString()} products in PKR at Deals Trend with cash on delivery across Pakistan.`,
      url        : `${SITE_URL}/#/${type}`
    });
  } else {
    base     = products;
    title    = qFromUrl ? `Search: "${qFromUrl}"` : 'Search Everything';
    subtitle = 'Search by name, category, store, description and tags';
    setSEO({
      title      : qFromUrl ? `"${qFromUrl}" – Search Results at Deals Trend` : 'Search All Products – Deals Trend Pakistan',
      description: `Search results for "${qFromUrl}" at Deals Trend Pakistan.`,
      url        : `${SITE_URL}/#/search?q=${encodeURIComponent(qFromUrl)}`
    });
  }

  state.base = base;
  state.filters.q = qFromUrl;
  state.searchMode = type === 'search';

  const heroImg   = img(base.find(p => img(p)) || products[0]);
  const leafChips = (cat && cat.leaves && cat.leaves.length > 1)
    ? `<div style="margin-top:16px;display:flex;gap:8px;flex-wrap:wrap">
        <a class="tag-chip ${!leafFromUrl ? 'active' : ''}" href="#/category/${val}${qFromUrl ? '?q=' + encodeURIComponent(qFromUrl) : ''}" style="${!leafFromUrl ? 'background:rgba(200,169,110,.22);border-color:rgba(200,169,110,.5)' : ''}">All</a>
        ${cat.leaves.slice(0, 20).map(l =>
          `<a class="tag-chip ${slug(l) === leafFromUrl ? 'active' : ''}" href="#/category/${val}?leaf=${encodeURIComponent(slug(l))}" style="${slug(l) === leafFromUrl ? 'background:rgba(200,169,110,.22);border-color:rgba(200,169,110,.5)' : ''}">${esc(l)}</a>`
        ).join('')}
       </div>`
    : '';

  renderApp([
    '<section class="hero sm-shop-hero">',
      '<div class="hero-content">',
        `<span class="eyebrow">${type === 'tag' ? 'Tag page' : type === 'category' ? 'Category page' : 'Results'}</span>`,
        `<h1>${esc(title)}</h1>`,
        `<p>${esc(subtitle)}. Filter by price, store, recorded stock and layout.</p>`,
        type === 'shop' ? catalogueSwitch('local') : '',
        leafChips,
      '</div>',
      `<div class="blast-badge" aria-hidden="true">${base.length.toLocaleString()}<br>Items</div>`,
      `<div class="hero-float-grid" aria-hidden="true"><span class="float-card" style="right:80px;top:40px"><img src="${esc(heroImg)}" onerror="this.src=window.fallbackImg" alt="${esc(title)}"><b>${esc(title)}</b></span></div>`,
    '</section>',

    '<section class="section listing-shell">',
      '<aside class="filter-panel" aria-label="Product filters">',
        '<h2 style="margin:0 0 8px;font-size:1.3rem">Filters</h2>',
        '<p style="color:var(--muted2);margin:0 0 14px;font-size:.82rem">Filter by price, tags, store, recorded stock &amp; video.</p>',

        '<div class="filter-group">',
          '<label for="filterQ">Search inside results</label>',
          `<input id="filterQ" value="${esc(state.filters.q)}" placeholder="Search products…" aria-label="Search within results">`,
        '</div>',

        '<div class="filter-group">',
          '<label>Price range (PKR)</label>',
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">',
            '<input id="minP" type="number" min="0" placeholder="Min" aria-label="Minimum price">',
            '<input id="maxP" type="number" min="0" placeholder="Max" aria-label="Maximum price">',
          '</div>',
        '</div>',

        '<div class="filter-group">',
          '<label for="sortBy">Sort by</label>',
          '<select id="sortBy" aria-label="Sort products">',
            '<option value="relevant">Most Relevant</option>',
            '<option value="low">Lowest Price</option>',
            '<option value="high">Highest Price</option>',
            '<option value="discount">Biggest Discount</option>',
            '<option value="new">Newest</option>',
            '<option value="media">Most Visual</option>',
          '</select>',
        '</div>',

        '<div class="filter-group">',
          '<label>Popular Tags</label>',
          '<div class="chip-cloud" id="filterTags"></div>',
        '</div>',

        '<div class="filter-group">',
          '<label for="storeFilter">Store (not manufacturer brand)</label>',
          '<select id="storeFilter" aria-label="Filter by store"><option value="">All Stores</option></select>',
        '</div>',

        '<div class="filter-group">',
          '<label><input id="stockOnly" type="checkbox" style="width:auto;margin-right:6px"> Recorded in stock only (not a live stock check)</label>',
          '<label style="margin-top:8px;display:block"><input id="videoOnly" type="checkbox" style="width:auto;margin-right:6px"> Video available</label>',
        '</div>',

        '<p class="product-meta">Local catalogue delivery is subject to destination and order confirmation. Use the global shop for international supplier delivery checks.</p>',
        '<button class="primary-btn" id="applyFilters" style="width:100%;margin-top:16px">Apply Filters</button>',
        '<button class="ghost-btn" id="clearFilters" style="width:100%;margin-top:8px">Clear All</button>',
      '</aside>',

      '<div class="content-panel">',
        '<div class="listing-tools">',
          `<div><h2 id="resultTitle" style="font-size:1.4rem;margin:0">${esc(title)}</h2><p id="resultCount" style="margin:.3rem 0 0;color:var(--muted2)">Loading…</p></div>`,
          '<div class="view-toggle">',
            '<button class="ghost-btn active" data-view="grid" aria-label="Grid view">⊞ Grid</button>',
            '<button class="ghost-btn" data-view="list" aria-label="List view">≡ List</button>',
          '</div>',
        '</div>',
        '<div id="localActiveFilters" class="chip-cloud" role="group" aria-label="Active local filters"></div>',
        '<div id="resultGrid" class="products-row"></div>',
        '<div class="load-more-wrap"><button class="ghost-btn" id="loadMore">Load more products ↓</button></div>',
      '</div>',
    '</section>'
  ].join(''));

  buildFilterControls(base);
  bindListingControls();

  /* Pre-set query and sort from the URL (header search, "Budget finds", "New arrivals") */
  const filterQ = $('#filterQ');
  if (filterQ && qFromUrl) filterQ.value = qFromUrl;
  const sortEl = $('#sortBy'), sortQ = params.get('sort');
  if (sortEl && sortQ && [...sortEl.options].some(o => o.value === sortQ)) sortEl.value = sortQ;
  drawResults();
}

function buildFilterControls(base) {
  const localTags = {};
  base.forEach(p => (p.tags || []).slice(0, 10).forEach(t => { localTags[t] = (localTags[t] || 0) + 1; }));
  const filterTags = $('#filterTags');
  if (filterTags) {
    filterTags.innerHTML = Object.entries(localTags).sort((a, b) => b[1] - a[1]).slice(0, 45)
      .map(([t, c]) => `<button class="tag-chip small" data-filter-tag="${esc(t)}">#${esc(t)} <small>${c}</small></button>`)
      .join('');
  }
  const storeFilter = $('#storeFilter');
  if (storeFilter) {
    const localStores = [...new Set(base.map(p => p.store).filter(Boolean))].sort().slice(0, 200);
    storeFilter.innerHTML += localStores.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
  }
}

function bindListingControls() {
  const apply  = $('#applyFilters');
  const clear  = $('#clearFilters');
  const more   = $('#loadMore');

  if (apply)  apply.onclick = () => { state.limit = 60; drawResults(); };
  if (more)   more.onclick  = () => { state.limit += 60; drawResults(); };
  if (clear)  clear.onclick = () => {
    ['filterQ','minP','maxP'].forEach(id => { const el = $('#' + id); if (el) el.value = ''; });
    ['sortBy','storeFilter'].forEach(id => { const el = $('#' + id); if (el) el.value = el.options[0].value; });
    ['stockOnly','videoOnly'].forEach(id => { const el = $('#' + id); if (el) el.checked = false; });
    $$('[data-filter-tag].active').forEach(b => { b.classList.remove('active'); b.style.background = ''; b.style.borderColor = ''; });
    state.limit = 60;
    drawResults();
  };

  $$('.view-toggle button').forEach(b => {
    b.onclick = () => {
      state.view = b.dataset.view;
      $$('.view-toggle button').forEach(x => x.classList.toggle('active', x === b));
      drawResults();
    };
  });

  $$('#filterTags [data-filter-tag]').forEach(b => {
    b.onclick = () => {
      b.classList.toggle('active');
      b.style.background   = b.classList.contains('active') ? 'rgba(200,169,110,.22)' : '';
      b.style.borderColor  = b.classList.contains('active') ? 'rgba(200,169,110,.5)'  : '';
      state.limit = 60;
      drawResults();
    };
  });

  ['filterQ', 'minP', 'maxP', 'sortBy', 'storeFilter', 'stockOnly', 'videoOnly'].forEach(id => {
    const el = $('#' + id);
    if (el) el.addEventListener('input', () => { state.limit = 60; drawResults(); });
  });
}

function filteredResults() {
  let arr = [...(state.base || products)];
  const q            = (($('#filterQ') || {}).value || '').toLowerCase().trim();
  const min          = num(($('#minP') || {}).value);
  const max          = num(($('#maxP') || {}).value);
  const store        = (($('#storeFilter') || {}).value) || '';
  const stockOnly    = !!(($('#stockOnly') || {}).checked);
  const videoOnly    = !!(($('#videoOnly') || {}).checked);
  const selectedTags = $$('[data-filter-tag].active').map(b => b.dataset.filterTag);
  const sort         = (($('#sortBy') || {}).value) || 'relevant';

  if (q) {
    const words = q.split(/\s+/).filter(Boolean);
    const hit = (p, w) => p._search.includes(w) || (w.length > 4 && w.endsWith('s') && p._search.includes(w.slice(0, -1)));
    arr = arr.filter(p => words.every(w => hit(p, w)));
  }
  if (($('#minP')||{}).value !== '' && ($('#minP')||{}).value != null) arr=arr.filter(p=>price(p)>0&&price(p)>=min);
  if (($('#maxP')||{}).value !== '' && ($('#maxP')||{}).value != null) arr=arr.filter(p=>price(p)>0&&price(p)<=max);
  if (store)       arr = arr.filter(p => p.store === store);
  if (stockOnly)   arr = arr.filter(p => p.in || num(p.stock) > 0);
  if (videoOnly)   arr = arr.filter(p => (p.vids || []).length > 0);
  if (selectedTags.length) arr = arr.filter(p => selectedTags.every(t => (p.tags || []).includes(t)));

  arr.sort((a, b) => {
    if (sort === 'low')      return (price(a) || Infinity) - (price(b) || Infinity);
    if (sort === 'high')     return price(b) - price(a);
    if (sort === 'discount') return discount(b) - discount(a);
    if (sort === 'new')      return String(b.updated || '').localeCompare(String(a.updated || ''));
    if (sort === 'media')    return ((b.imgs || []).length + (b.vids || []).length) - ((a.imgs || []).length + (a.vids || []).length);
    if (state.searchMode && q) {
      const score = p => { const n = String(p.n || '').toLowerCase(); let sc = 0;
        if (n.startsWith(q)) sc += 120; else if (n.includes(q)) sc += 60;
        q.split(/\s+/).filter(Boolean).forEach(w => { if (n.split(/\s+/).some(t => t.startsWith(w))) sc += 25; });
        return sc; };
      const d = score(b) - score(a); if (d) return d;
    }
    return discount(b) - discount(a);
  });
  return arr;
}

function drawLocalFilterChips(){
  const host=$('#localActiveFilters');if(!host)return;host.replaceChildren();
  const defs=[['filterQ','Search'],['minP','Min PKR'],['maxP','Max PKR'],['sortBy','Sort'],['storeFilter','Store'],['stockOnly','Recorded stock'],['videoOnly','Video']];
  function chip(label,reset){const b=document.createElement('button');b.type='button';b.className='ghost-btn';b.textContent=label+' ×';b.setAttribute('aria-label','Remove '+label);b.onclick=()=>{reset();state.limit=60;drawResults();};host.appendChild(b);}
  for(const [id,label] of defs){const x=$('#'+id);if(!x)continue;const value=x.type==='checkbox'?x.checked:x.value;if(!value||value==='relevant')continue;chip(label+(value===true?'':': '+value),()=>{if(x.type==='checkbox')x.checked=false;else if(x.tagName==='SELECT')x.selectedIndex=0;else x.value='';});}
  for(const b of $$('[data-filter-tag].active'))chip('Tag: '+b.dataset.filterTag,()=>{b.classList.remove('active');b.style.background='';b.style.borderColor='';});
}
function drawResults() {
  drawLocalFilterChips();
  const minField=($('#minP')||{}).value||'',maxField=($('#maxP')||{}).value||'';
  const invalid=(minField!==''&&(!Number.isFinite(Number(minField))||Number(minField)<0))||(maxField!==''&&(!Number.isFinite(Number(maxField))||Number(maxField)<0))||(minField!==''&&maxField!==''&&Number(minField)>Number(maxField));
  const arr         = invalid?[]:filteredResults();
  const countEl     = $('#resultCount');
  const gridEl      = $('#resultGrid');
  const loadMoreEl  = $('#loadMore');
  if (countEl) countEl.textContent = invalid?'Enter a valid price range.':`${arr.length.toLocaleString()} matching products`;
  const shown = arr.slice(0, state.limit);
  if (gridEl) {
    gridEl.className = state.view === 'list' ? 'product-list' : 'products-row';
    gridEl.innerHTML = shown.length
      ? shown.map(productCard).join('')
      : '<div class="empty-state"><h2>No products found</h2><p>Try fewer filters or ask Sasta AI for help.</p></div>';
  }
  if (loadMoreEl) loadMoreEl.style.display = arr.length > state.limit ? 'inline-flex' : 'none';
}

/* ============================================================
   PRODUCT DETAIL PAGE (PDP)
   ============================================================ */
function renderPDP(handle) {
  const p = byHandle.get(slug(handle)) || products[0];
  if (!p) { renderApp('<div class="empty-state"><h2>Product not found</h2><a class="primary-btn" href="#/home">Go Home</a></div>'); return; }

  const related = products.filter(x =>
    x.id !== p.id && (x.m === p.m || (x.tags || []).some(t => (p.tags || []).includes(t)))
  ).slice(0, 8);

  const media    = [...(p.imgs || []).map(u => ({ u, type: 'img' })), ...(p.vids || []).map(u => ({ u, type: 'video' }))];
  const first    = media[0] || { u: fallbackImg, type: 'img' };
  const seoTitle = p.seoT || p.n;
  const seoDesc  = p.seoD || p.sd || p.d || `Buy ${p.n} at the best price in Pakistan. Available at Deals Trend.`;
  const seoImg   = img(p) !== fallbackImg ? img(p) : `${SITE_URL}/assets/brand/og-default-1200x630.jpg`;

  setSEO({
    title      : seoTitle,
    description: seoDesc,
    image      : seoImg,
    url        : pageUrl(p),
    ldJson     : productLdJson(p)
  });

  const breadcrumbHtml = `<div class="breadcrumbs" aria-label="Breadcrumb">
    <a href="#/home">Home</a> ›
    ${p.m ? `<a href="#/category/${p._catSlug}">${esc(p.m)}</a> ›` : ''}
    ${p.leaf ? `<a href="#/category/${p._catSlug}?leaf=${slug(p.leaf)}">${esc(p.leaf)}</a> ›` : ''}
    <span>${esc(p.n)}</span>
  </div>`;

  const thumbsHtml = media.map((m, i) =>
    `<button data-gallery="${esc(m.u)}" data-type="${m.type}" aria-label="View media ${i + 1}" class="${i === 0 ? 'active' : ''}">
      ${mediaElement(m.u, m.type, p.n)}
    </button>`
  ).join('');

  const C0 = window.SM_CONFIG || {}, freeFrom = C0.freeDeliveryFrom || 5000, fee = C0.deliveryFee || 250, unit = price(p);
  const ic = (d, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const TRUCK = '<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7z"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>';
  const trust = [['<rect x="2.5" y="6.5" width="19" height="11" rx="2"/><circle cx="12" cy="12" r="2.6"/>', 'Cash on delivery'], ['<path d="M12 3 4.5 6v5.5c0 4.4 3.1 8.2 7.5 9.5 4.4-1.3 7.5-5.1 7.5-9.5V6z"/><path d="m9 12 2 2 4-4"/>', '7-day return requests'], [TRUCK, 'Delivery across Pakistan'], ['<path d="M20.5 11.6a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.6-4.3a8.5 8.5 0 1 1 15.4-4.6Z"/>', 'WhatsApp support']];
  renderApp([
    breadcrumbHtml,
    `<section class="pdp pdp3" aria-label="Product detail" data-local-videos="${esc(encodeURIComponent(JSON.stringify(p.vids || [])))}">`,
      '<div class="gallery-panel">',
        `<div class="gallery-main" id="galleryMain">${mediaElement(first.u, first.type, p.n)}</div>`,
        `<div class="gallery-thumbs" role="list" aria-label="Product images">${thumbsHtml}</div>`,
      '</div>',

      '<aside class="buy-panel" aria-label="Purchase options">',
        `<span class="eyebrow">${esc(p.m)}${p.leaf ? ' › ' + esc(p.leaf) : ''}</span>`,
        `<h1>${esc(p.n)}</h1>`,
        `<p class="product-meta">Sold by: <a href="#/store/${p._storeSlug}" style="color:var(--gold2)">${esc(p.store || SITE_NAME)}</a>${p.sku ? ` · SKU: ${esc(p.sku)}` : ''}</p>`,
        '<div style="margin:12px 0">',
          `<span class="big-price">${unit ? PKR.format(unit) : 'Price on request'}</span>`,
          oldPrice(p) > unit ? ` <span class="old-price">${PKR.format(oldPrice(p))}</span>` : '',
          discount(p) ? ` <span class="discount" style="position:static;display:inline-block;margin-left:8px">-${discount(p)}%</span>` : '',
        '</div>',
        `<div class="tags-wrap" style="margin:10px 0">`,
          `<span class="tag-chip">${(p.in || num(p.stock) > 0) ? 'In stock' : 'Check availability'}</span>`,
          (p.vids || []).length ? '<span class="tag-chip">Video available</span>' : '',
        '</div>',
        '<div class="qty" aria-label="Quantity selector">',
          '<button onclick="changeQty(-1)" aria-label="Decrease quantity">−</button>',
          '<b id="qty" aria-live="polite">1</b>',
          '<button onclick="changeQty(1)" aria-label="Increase quantity">+</button>',
        '</div>',
        unit ? `<div class="sm-total" id="pdpTotal" data-unit="${unit}" data-free="${freeFrom}" data-fee="${fee}" role="status" aria-live="polite"></div>` : '',
        '<div class="buy-actions">',
          `<button class="primary-btn" data-add-cart="${esc(p.id)}" aria-label="Add to cart">${ic('<circle cx="9" cy="20" r="1.6"/><circle cx="18" cy="20" r="1.6"/><path d="M3 4h2.5l2.2 11h10.6L20.5 8H6.2"/>', 20)}&nbsp;Add to cart</button>`,
          `<a class="ghost-btn" href="#/checkout" onclick="addToCart('${esc(p.id)}',Number((document.getElementById('qty')||{}).textContent||1))" aria-label="Buy now">${ic('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>', 20)}&nbsp;Buy now</a>`,
        '</div>',
        `<a class="sm-wa-btn" data-wa-order="${esc(p.id)}" href="${esc(waLink(orderText(p, 1)))}" target="_blank" rel="noopener">Order on WhatsApp</a>`,
        `<button class="ghost-btn" style="width:100%;margin-top:8px" data-wish="${esc(p.id)}" aria-label="Save to wishlist">Save to wishlist</button>`,
        `<ul class="sm-trust" role="list">${trust.map(([d, l]) => `<li>${ic(d, 24)}<span>${l}</span></li>`).join('')}</ul>`,
      '</aside>',

      '<div class="pdp-side">',
        `<section class="sm-del" aria-labelledby="del-h"><h2 id="del-h">${ic(TRUCK, 22)} Delivery information</h2>`,
          `<div class="sm-del__row">${ic(TRUCK, 24)}<b>Standard delivery</b><small>Across Pakistan. Free on orders over ${PKR.format(freeFrom)}, otherwise ${PKR.format(fee)}. Delivery time is confirmed on WhatsApp.</small></div>`,
          `<div class="sm-del__row">${ic('<rect x="2.5" y="6.5" width="19" height="11" rx="2"/><circle cx="12" cy="12" r="2.6"/>', 24)}<b>Pay on delivery</b><small>Cash on delivery across Pakistan, or bank transfer and PayPal at checkout.</small></div>`,
          `<div class="sm-del__row">${ic('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>', 24)}<b>Outside Pakistan?</b><small>Browse the <a href="#/global">Global shop</a> for worldwide delivery with the carrier price for your country.</small></div>`,
        '</section>',
        `<section class="pdp-share"><h2>Share this product</h2>${buildShareBar(p)}</section>`,
        `<a class="pdp-promo" href="${APP_BASE}travel/"><b>Book your next adventure</b><small>Flights · Hotels · Umrah packages</small><span>Book now ›</span></a>`,
      '</div>',
    '</section>',

    '<section class="sm-tabs" aria-label="Product information">',
      '<div role="tablist" aria-label="Product information tabs"><button type="button" role="tab" aria-selected="true" data-tab="tab-d">Description</button><button type="button" role="tab" aria-selected="false" data-tab="tab-s">Details</button><button type="button" role="tab" aria-selected="false" data-tab="tab-r">Delivery &amp; returns</button></div>',
      `<div role="tabpanel" id="tab-d"><p style="margin:0">${esc(p.d || p.sd || p.seoD || 'Full product details at Deals Trend.')}</p></div>`,
      `<div role="tabpanel" id="tab-s" hidden><p style="margin:0 0 .6rem">${p.sku ? `SKU: <code>${esc(p.sku)}</code> &nbsp;|&nbsp; ` : ''}ID: <code>${esc(p.id)}</code></p>${(p.tags || []).length ? `<div class="tags-wrap">${(p.tags || []).map(tagLink).join('')}</div>` : ''}</div>`,
      `<div role="tabpanel" id="tab-r" hidden><p style="margin:0">Cash on delivery across Pakistan. Delivery is free on orders over ${PKR.format(freeFrom)}, otherwise ${PKR.format(fee)}. If an item arrives damaged or wrong, send us a return request within 7 days on WhatsApp.</p></div>`,
    '</section>',

    '<section class="section">',
      `<div class="section-head"><div><h2>${esc(crossTitle(p))}</h2><p>More products from the same category and tags.</p></div></div>`,
      `<div class="products-row">${related.map(productCard).join('')}</div>`,
    '</section>'
  ].join(''));
  updatePdpTotal();
}

/* "Total" box on the product page: price x quantity + delivery (same rule as the checkout). */
function updatePdpTotal() {
  const el = document.getElementById('pdpTotal'); if (!el) return;
  const unit = Number(el.dataset.unit) || 0, free = Number(el.dataset.free), fee = Number(el.dataset.fee), q = Math.max(1, Number((document.getElementById('qty') || {}).textContent || 1) || 1);
  const sub = unit * q, del = sub > free ? 0 : fee;
  el.innerHTML = `<dl><div><dt>Price × ${q}</dt><dd>${PKR.format(sub)}</dd></div><div><dt>Delivery in Pakistan</dt><dd>${del ? PKR.format(del) : 'Free'}</dd></div><div class="sm-total__sum"><dt>Total</dt><dd>${PKR.format(sub + del)}</dd></div></dl><small>Cash on delivery. ${sub > free ? 'Your order qualifies for free delivery.' : `Add ${PKR.format(free - sub + 1)} more for free delivery.`}</small>`;
}
window.updatePdpTotal = updatePdpTotal;
/* Add to cart and Save buttons: handled at window-capture, before the domain's site-wide click script (which swallows button clicks at document level) */
window.addEventListener('click', e => {
  const t = e.target; if (!t || !t.closest) return;
  const add = t.closest('[data-add-cart]'), wish = !add && t.closest('[data-wish]');
  if (!add && !wish) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (add) addToCart(add.dataset.addCart, Number(add.dataset.qty || 1)); else toggleWish(wish.dataset.wish);
}, true);
/* Tabs (product pages): window-capture so the domain's site-wide click script cannot swallow them */
window.addEventListener('click', e => {
  const tab = e.target && e.target.closest && e.target.closest('.sm-tabs [role=tab]'); if (!tab) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const box = tab.closest('.sm-tabs'); box.querySelectorAll('[role=tab]').forEach(x => x.setAttribute('aria-selected', x === tab ? 'true' : 'false'));
  box.querySelectorAll('[role=tabpanel]').forEach(x => { x.hidden = x.id !== tab.dataset.tab; });
}, true);

function crossTitle(p) {
  const m = (p.m || '').toLowerCase();
  if (m.includes('fashion'))     return 'Complete the Look';
  if (m.includes('home'))        return 'Style Your Space';
  if (m.includes('beauty'))      return 'Build Your Beauty Routine';
  if (m.includes('automotive'))  return 'Car Care Bundle';
  if (m.includes('electronic'))  return 'You May Also Like';
  return 'Frequently Bought Together';
}

function changeQty(n) {
  const q = $('#qty');
  if (q) q.textContent = Math.max(1, Number(q.textContent || 1) + n);
  updatePdpTotal();
}
window.changeQty = changeQty;

function setGallery(url, type) {
  const main = $('#galleryMain');
  if (main) main.innerHTML = mediaElement(url, type, ($('h1') || {}).textContent || 'Product');
  $$('.gallery-thumbs button').forEach(b => b.classList.toggle('active', b.dataset.gallery === url));
}

function mediaElement(url, type, alt) {
  if (type === 'video') return `<video src="${esc(url)}" controls muted playsinline></video>`;
  return `<img src="${esc(url || fallbackImg)}" alt="${esc(alt)}" loading="lazy" onerror="this.src=window.fallbackImg">`;
}

/* ============================================================
   PRODUCT CARD
   ============================================================ */
/* Listing and homepage cards are navigation/merchandising, not Product rich-result targets.
 * Google supports Product rich results on dedicated /p/ pages; declaring these
 * 24 cards as standalone Product microdata caused 24 invalid homepage items.
 * Preserve all visible prices, images, links, interactions and CSS classes. */
function productCard(p) {
  if (!price(p)) {
    return `<article class="sm-card" data-local-videos="${esc(encodeURIComponent(JSON.stringify(p.vids || [])))}"><a class="sm-card__media" href="#/product/${p._slug}" tabindex="-1" aria-hidden="true"><img src="${esc(img(p))}" alt="${esc(p.n)}" width="480" height="480" loading="lazy" decoding="async" onerror="this.src=window.fallbackImg"></a>
      <div class="sm-card__body"><h3 class="sm-card__title"><a href="#/product/${p._slug}">${esc(p.n)}</a></h3><p class="sm-card__price">Price on request</p>
      <div class="smqb-actions"><a class="smqb-opt sm-btn--ghost" href="${esc(waLink(`Assalam o Alaikum! What is the price of ${p.n} (SKU ${p.sku || p.id})?`))}" target="_blank" rel="noopener"><span>Ask price on WhatsApp</span></a></div></div></article>`;
  }
  const out = !(p.in || num(p.stock) > 0);
  return `<article class="sm-card${out ? ' is-out' : ''}" data-local-videos="${esc(encodeURIComponent(JSON.stringify(p.vids || [])))}">
    <a class="sm-card__media" href="#/product/${p._slug}" tabindex="-1" aria-hidden="true">
      <img src="${esc(img(p))}" alt="${esc((Array.isArray(p.alt) ? p.alt[0] : p.alt) || p.n)}" width="480" height="480" loading="lazy" decoding="async" onerror="this.src=window.fallbackImg">
      ${(p.vids || []).length ? '<span class="sm-card__badge">Video</span>' : ''}
    </a>
    <div class="sm-card__body">
      <h3 class="sm-card__title"><a href="#/product/${p._slug}">${esc(p.n)}</a></h3>
      <p class="sm-card__price">${PKR.format(price(p))}</p>
      <div class="smqb-actions">
        ${out ? `<a class="smqb-opt sm-btn--ghost" href="#/product/${p._slug}"><span>Check availability</span></a>`
              : `<button type="button" class="smqb-add" data-add-cart="${esc(p.id)}" aria-label="Add ${esc(p.n)} to cart"><span>Add to cart</span></button>`}
        <button type="button" class="smqb-quick" data-quick="${esc(p.id)}" aria-label="Quick view: ${esc(p.n)}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button>
      </div>
    </div>
  </article>`;
}

function masonryCard(p) {
  const ratio = 0.75 + ((p._i % 5) * 0.12);
  return `<div style="--ratio:1/${ratio.toFixed(2)}">${productCard(p)}</div>`;
}

function tagLink(t)      { return `<a class="tag-chip" href="#/tag/${slug(t)}" aria-label="Browse ${esc(t)} products">#${esc(t)}</a>`; }
function tagLinkSmall(t) { return `<a class="tag-chip small" href="#/tag/${slug(t)}">#${esc(t)}</a>`; }

/* ============================================================
   DEALS
   ============================================================ */
function getDeals() {
  return products.filter(p => price(p) > 0 && img(p)).sort((a, b) => discount(b) - discount(a) || price(a) - price(b));
}

function shuffle(arr) {
  return [...arr].sort((a, b) => ((a._i * 9301 + 49297) % 233280) - ((b._i * 9301 + 49297) % 233280));
}

function startCountdown() {
  const el  = $('#countdown');
  if (!el) return;
  const end = Date.now() + 1000 * 60 * 60 * 6;
  clearInterval(window.__saleTimer);
  window.__saleTimer = setInterval(() => {
    const elNow = $('#countdown');
    if (!elNow) { clearInterval(window.__saleTimer); return; }
    const left  = Math.max(0, end - Date.now());
    const h = String(Math.floor(left / 3600000)).padStart(2, '0');
    const m = String(Math.floor(left % 3600000 / 60000)).padStart(2, '0');
    const s = String(Math.floor(left % 60000 / 1000)).padStart(2, '0');
    elNow.textContent = `⏱ Flash sale: ${h}:${m}:${s}`;
  }, 1000);
}

/* ============================================================
   QUICK VIEW MODAL
   ============================================================ */
function openQuick(id) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  const body = $('#quickModalBody');
  if (body) {
    body.innerHTML = `<div class="quick-view">
      <img src="${esc(img(p))}" alt="${esc(p.n)}" onerror="this.src=window.fallbackImg" loading="lazy">
      <div>
        <span class="eyebrow">${esc(p.m)}</span>
        <h2>${esc(p.n)}</h2>
        <p style="color:var(--muted2);line-height:1.6">${esc(p.sd || p.seoD || '')}</p>
        <div class="big-price">${PKR.format(price(p))}</div>
        <div class="tags-wrap">${(p.tags || []).slice(0, 10).map(tagLink).join('')}</div>
        <div class="buy-actions">
          <button class="primary-btn" data-add-cart="${esc(p.id)}">Add to cart</button>
          <a class="ghost-btn" href="#/product/${p._slug}">Full Details →</a>
        </div>
        ${buildShareBar(p)}
      </div>
    </div>`;
  }
  const modal = $('#quickModal');
  if (modal) { modal.classList.add('open'); modal.removeAttribute('aria-hidden'); }
  document.body.classList.add('lock');
}

function closeModal() {
  const modal = $('#quickModal');
  if (modal) { modal.classList.remove('open'); modal.setAttribute('aria-hidden', 'true'); }
  document.body.classList.remove('lock');
}

/* ============================================================
   CART / WISHLIST / CHECKOUT
   ============================================================ */
function getCart() { try { return JSON.parse(localStorage.getItem('sm_cart') || '[]').map(r => { const p = byHandle.get(slug(r.id)); return p && p.id !== r.id ? { ...r, id: p.id } : r; }); } catch(e){ return []; } }   /* ids are matched case-insensitively (static pages write the lower-case SKU) */
function setCart(c){ try { localStorage.setItem('sm_cart', JSON.stringify(c)); } catch(e){} updateCounts(); }
function getWish() { try { return JSON.parse(localStorage.getItem('sm_wish') || '[]'); } catch(e){ return []; } }
function setWish(w){ try { localStorage.setItem('sm_wish', JSON.stringify(w)); } catch(e){} updateCounts(); }

function addToCart(id, qty) {
  qty = Number(qty) || 1;
  const item = products.find(x => x.id === id);
  /* The site's own cart feeds the site's checkout (order record + PayPal), so every product with a price can be added and bought.
     (On the live domain the WooCommerce cart accepted none of 15 sampled products: 8 are not mapped to a WooCommerce product and 7 are "not available for purchase".) */
  if (item && !price(item)) { toast('This product has no listed price yet. Ask for the price on WhatsApp.'); return false; }
  const cart = getCart();
  const row  = cart.find(x => x.id === id);
  if (row) row.qty += qty; else cart.push({ id, qty });
  setCart(cart);
  toast('Added to cart');
  return true;
}

function toggleWish(id) {
  let w = getWish();
  const had = w.includes(id);
  w = had ? w.filter(x => x !== id) : [...w, id];
  setWish(w);
  toast(had ? 'Removed from saved items' : 'Saved for later');
}

function updateCounts() {
  const cc = $('#cartCount');
  const wc = $('#wishCount');
  const n = getCart().reduce((a, x) => a + (x.qty || 0), 0) + (window.SMGCart ? window.SMGCart.count() : 0);
  const total = getCart().reduce((a, x) => { const p = products.find(y => y.id === x.id); return a + (p ? price(p) * x.qty : 0); }, 0);
  if (cc) cc.textContent = n;
  if (wc) wc.textContent = getWish().length;
  $$('.smh-cart__count, .sm-appbar__count, [data-cart-count]').forEach(el => { el.textContent = n; el.dataset.n = n; });
  if (products.length) $$('.smh-cart__total').forEach(el => { el.textContent = PKR.format(total); });   // no product data on content pages: leave the header total as is
}

function renderCart() {
  setSEO({ title: 'Your Shopping Cart', description: 'Review your items and proceed to checkout at Deals Trend Pakistan.', url: `${SITE_URL}/#/cart` });
  const cart = getCart();
  const rows = cart.map(x => ({ item: products.find(p => p.id === x.id), qty: x.qty })).filter(x => x.item);
  const sub  = rows.reduce((a, x) => a + price(x.item) * x.qty, 0);
  renderApp(`<section class="section">
    <div class="section-head"><div><h1>Your cart</h1><p>Review items and proceed to checkout.</p></div></div>
    ${rows.length
      ? `<div class="cart-layout"><div>${rows.map(({ item, qty }) => cartLine(item, qty)).join('')}</div>${summaryBox(sub)}</div>`
      : (window.SMGCart && window.SMGCart.count() ? '' : empty('Your cart is empty', 'Shop Flash Deals', '#/deals'))}
  </section>${window.SMGCart ? window.SMGCart.html() : ''}`);
  if (window.SMGCart) window.SMGCart.bind();
}

function cartLine(p, qty) {
  return `<div class="cart-line">
    <img src="${esc(img(p))}" alt="${esc(p.n)}" onerror="this.src=window.fallbackImg">
    <div>
      <b>${esc(p.n)}</b>
      <p style="color:var(--muted);margin:4px 0">${esc(p.m)} · ${esc(p.leaf || '')}</p>
      <div class="price">${PKR.format(price(p))}</div>
    </div>
    <div>
      <div class="qty">
        <button onclick="cartQty('${esc(p.id)}',-1)" aria-label="Decrease">−</button>
        <b>${qty}</b>
        <button onclick="cartQty('${esc(p.id)}',1)" aria-label="Increase">+</button>
      </div>
      <button class="ghost-btn" onclick="removeCart('${esc(p.id)}')" style="margin-top:8px">Remove</button>
    </div>
  </div>`;
}

function cartQty(id, n) {
  setCart(getCart().map(x => x.id === id ? { ...x, qty: Math.max(1, x.qty + n) } : x));
  renderCart();
}
function removeCart(id) { setCart(getCart().filter(x => x.id !== id)); renderCart(); }
window.cartQty    = cartQty;
window.removeCart = removeCart;

const gLines = () => (window.SMGCart ? window.SMGCart.get() : []);
const gFmt = n => (window.SMGCart ? window.SMGCart.fmt(n) : '$' + Number(n).toFixed(2));
const gSub = () => gLines().reduce((s, x) => s + x.unit * x.qty, 0);
function globalBlock(G) {
  if (!G.length) return '';
  return `<section class="sm-gco" style="grid-column:1/-1" aria-label="Global items"><h3 style="margin:0 0 4px">Global items (prepaid)</h3><p class="product-meta" style="margin:0 0 10px">Shipped from our supplier. Checkout refreshes available carrier quotes for the selected destination before online payment.</p><label style="display:block;margin-bottom:10px"><span>Delivery country (two-letter code, e.g. PK, SA, GB, US)</span><input name="delivery_country" aria-label="Delivery country code" autocomplete="country" maxlength="2" pattern="[A-Za-z]{2}" required value="${esc(checkoutInitialCountry(G))}"></label><label style="display:block;margin-bottom:10px"><span>Delivery postcode (if applicable)</span><input name="delivery_postcode" aria-label="Delivery postcode" autocomplete="postal-code" maxlength="12" value="${esc(checkoutInitialPostcode(G))}"></label>${G.map(x => `<div class="cart-line"><img src="${esc(x.img)}" alt="${esc(x.name)}" width="64" height="64" onerror="this.src=window.fallbackImg"><div><b>${esc(x.name)}</b><p style="color:var(--muted);margin:4px 0">${x.vname ? esc(x.vname) + ' · ' : ''}Qty ${x.qty} · ${gFmt(x.unit * x.qty)}${x.ship ? '<br>Shipping: ' + esc(x.ship) : '<br>Shipping: confirmed on WhatsApp'}</p></div></div>`).join('')}</section>`;
}
function summaryBox(sub, onCheckout, G = []) {
  if (G.length) {
    const C = window.SM_CONFIG || {}, hasLocal = sub > 0, delivery = !hasLocal ? 0 : (sub > (C.freeDeliveryFrom || 5000) ? 0 : (C.deliveryFee || 250));
    // Convert supplier carrier quotes only when a live, verified FX rate is already available.
    const fx = window.SMMarket && window.SMMarket.fx;
    const rates = G.map(x => {
      if (!x.ship || !Number.isFinite(Number(x.shipAmt)) || Number(x.shipAmt) < 0) return null;
      const currency = String(x.shipCur || 'USD').toUpperCase();
      if (currency === 'USD') return Number(x.shipAmt);
      const converted = fx && typeof fx.convert === 'function' ? fx.convert(Number(x.shipAmt), currency, 'USD') : null;
      return converted === null || !Number.isFinite(Number(converted)) ? null : Number(converted);
    });
    const haveShipping = rates.every(x => x !== null);
    const deliveryUsd = haveShipping ? rates.reduce((a, b) => a + b, 0) : null;
    return `<aside class="summary-box"><h2 style="margin:0 0 14px">Order Summary</h2>
      ${hasLocal ? `<div class="summary-row"><span>Local items</span><b>${PKR.format(sub)}</b></div><div class="summary-row"><span>Local delivery</span><b>${delivery ? PKR.format(delivery) : 'Free'}</b></div>` : ''}
      <div class="summary-row"><span>Global items (estimated)</span><b>${gFmt(gSub())}</b></div>
      <div class="summary-row"><span>Selected global shipping</span><b>${haveShipping ? gFmt(deliveryUsd) : 'Rate to be confirmed'}</b></div>
      <div class="summary-row" style="border-top:2px solid #ccd4e6;margin-top:10px;padding-top:12px"><span><strong>Estimated global total</strong></span><b style="color:#1b2f5b;font-size:1.2rem">${haveShipping ? gFmt(gSub() + deliveryUsd) : 'Awaiting carrier quote'}</b></div>
      <p class="product-meta">Global supplier prices are estimates in USD. ${hasLocal ? 'Local items are separately priced in PKR. ' : ''}Taxes and import duties may apply. Review the converted payable amount before payment.</p></aside>`;
  }
  const C = window.SM_CONFIG || {};
  const delivery = sub > (C.freeDeliveryFrom || 5000) ? 0 : (C.deliveryFee || 250);
  const total    = sub + delivery;
  return `<aside class="summary-box">
    <h2 style="margin:0 0 14px">Order Summary</h2>
    <div class="summary-row"><span>Subtotal</span><b>${PKR.format(sub)}</b></div>
    <div class="summary-row"><span>Delivery</span><b>${delivery ? PKR.format(delivery) : 'Free'}</b></div>
    <div class="summary-row" style="border:0;font-size:1.2rem"><span>Total</span><b style="color:var(--gold2)">${PKR.format(total)}</b></div>
    ${onCheckout ? '' : '<a class="primary-btn" style="width:100%;justify-content:center;display:flex;margin-top:14px" href="#/checkout">Proceed to checkout</a>'}
  </aside>`;
}

function renderWishlist() {
  setSEO({ title: 'My Wishlist', description: 'Your saved products at Deals Trend Pakistan.', url: `${SITE_URL}/#/wishlist` });
  const ids  = getWish();
  const list = products.filter(p => ids.includes(p.id));
  renderApp(`<section class="section">
    <div class="section-head"><div><h1>Saved items</h1><p>Saved products for later.</p></div></div>
    ${list.length ? `<div class="products-row">${list.map(productCard).join('')}</div>` : empty('Wishlist is empty', 'Explore Categories', '#/home')}
  </section>`);
}

function renderCheckout() {
  setSEO({ title: 'Checkout – Deals Trend Pakistan', description: 'Complete your order. Fast, secure checkout with Cash on Delivery.', url: `${SITE_URL}/#/checkout` });
  const rows = getCart().map(x => ({ item: products.find(p => p.id === x.id), qty: x.qty })).filter(x => x.item);
  const sub  = rows.reduce((a, x) => a + price(x.item) * x.qty, 0);
  const G = gLines(), onlyGlobal = G.length && !rows.length;

  // Generate Product Summary for Hidden Field and Meta Pixel data
  const productSummary = rows.map(({item, qty}) => `${item.n} (x${qty})`).join(', ');
  const productIds = rows.map(({item}) => item.id);
  const totalAmount = sub;

  const C0 = window.SM_CONFIG || {}, freeFrom = C0.freeDeliveryFrom || 5000, fee = C0.deliveryFee || 250, hasPP = !!C0.paypalEmail;
  const ico = d => `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const tiles = [
    !G.length && { v: 'Cash on Delivery (COD)', t: 'Cash on Delivery', i: ico('<rect x="2.5" y="6.5" width="19" height="11" rx="2"/><circle cx="12" cy="12" r="2.6"/>') },
    !G.length && { v: 'EasyPaisa / JazzCash', t: 'EasyPaisa / JazzCash', i: ico('<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18h3"/>') },
    { v: 'Bank Transfer', t: 'Bank Transfer', i: ico('<path d="M3 9.5 12 4l9 5.5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>') },
    hasPP && { v: 'PayPal / Card', t: 'PayPal or card', i: ico('<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/>') }
  ].filter(Boolean);
  const itemLines = [
    ...rows.map(({ item, qty }) => ({ img: img(item), name: item.n, qty, amt: PKR.format(price(item) * qty) })),
    ...G.map(x => ({ img: x.img, name: x.name + (x.vname ? ' · ' + x.vname : ''), qty: x.qty, amt: gFmt(x.unit * x.qty) + ' est.' }))
  ];
  const HERO = '<svg class="sm-co-hero__art" viewBox="0 0 560 190" fill="none" aria-hidden="true"><path d="M0 150c120-30 260-40 560-6V190H0z" fill="#14213D" opacity=".92"/><path d="M0 162c160-34 330-30 560-4" stroke="#FF6B35" stroke-width="6" stroke-linecap="round"/><g fill="#0B1428" opacity=".78"><rect x="300" y="64" width="14" height="86"/><path d="M307 30l7 34h-14z"/><rect x="332" y="92" width="38" height="58"/><path d="M332 92q19-34 38 0z"/><rect x="392" y="78" width="10" height="72"/><path d="M397 40l5 38h-10z"/><rect x="420" y="104" width="30" height="46"/><rect x="462" y="86" width="22" height="64"/><path d="M473 52l11 34h-22z"/><rect x="500" y="110" width="40" height="40"/></g><g transform="translate(120 22) rotate(-9)"><path d="M0 40 118 26l44-30c6-4 14-3 14 3 0 3-3 7-8 10l-30 22 26 46-12 4-42-34-52 8-16 14-10-2 6-20-18-6z" fill="#fff" stroke="#14213D" stroke-width="3" stroke-linejoin="round"/></g></svg>';
  renderApp(`<div class="sm-co">
    <header class="sm-co-hero"><div class="sm-co-hero__txt"><p class="sm-co-hero__k">Secure checkout</p><h1>Complete your order</h1><p class="sm-co-hero__sub">Fast · Secure · Hassle-free</p>
      <ul class="sm-co-badges" role="list"><li>${ico('<path d="M12 3 4.5 6v5.5c0 4.4 3.1 8.2 7.5 9.5 4.4-1.3 7.5-5.1 7.5-9.5V6z"/><path d="m9 12 2 2 4-4"/>')}<span><b>Secure payment options</b>PayPal, bank transfer, COD</span></li><li>${ico('<path d="M5 12.5 10 17.5 19 7"/>')}<span><b>Order saved first</b>Nothing is lost</span></li><li>${ico('<path d="M20.5 11.6a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.6-4.3a8.5 8.5 0 1 1 15.4-4.6Z"/>')}<span><b>WhatsApp support</b>Regional teams</span></li></ul></div>${HERO}</header>
    <div class="checkout-layout sm-co-layout">
      <form id="checkoutForm" class="sm-co-form" onsubmit="placeOrder(event)">
        <input type="hidden" name="subject" value="New Order from Deals Trend">
        <input type="hidden" name="products" value="${esc(productSummary)}">
        <input type="hidden" name="total_amount" value="${totalAmount}">
        <input type="hidden" id="metaProductIds" value="${esc(JSON.stringify(productIds))}">
        <input type="hidden" id="metaOrderTotal" value="${totalAmount}">
        <section class="sm-co-step" aria-labelledby="co-s1"><header><span class="sm-co-n">1</span><div><h2 id="co-s1">Delivery details</h2><p>Enter your shipping information</p></div><span class="sm-co-lock">${ico('<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>').replace('26', '16').replace('26', '16')} Your information is secure</span></header>
          <div class="sm-co-grid">
            <label><span class="screen-reader-text">Full name</span><input name="full_name" required placeholder="Full name" aria-label="Full name" autocomplete="name"></label>
            <label><span class="screen-reader-text">Phone number</span><input name="phone" required placeholder="Phone number *" type="tel" aria-label="Phone number" autocomplete="tel"></label>
            <label class="sm-co-wide"><span class="screen-reader-text">Email</span><input name="email" placeholder="Email address (optional)" type="email" aria-label="Email" autocomplete="email"></label>
            <label class="sm-co-wide"><span class="screen-reader-text">Delivery address</span><textarea name="address" required placeholder="Complete delivery address" aria-label="Delivery address" autocomplete="street-address"></textarea></label>
            <label><span class="screen-reader-text">City (optional)</span><input name="city" placeholder="City (optional)" aria-label="City (optional)" autocomplete="address-level2"></label>
            <label><span class="screen-reader-text">Near place / landmark (optional)</span><input name="near_place" placeholder="Near place / landmark (optional)" aria-label="Near place / landmark (optional)"></label>
            <label class="sm-co-wide"><span class="screen-reader-text">Order notes</span><textarea name="notes" placeholder="Order notes (optional)" aria-label="Order notes"></textarea></label>
          </div>
          ${globalBlock(G)}
        </section>
        <section class="sm-co-step" aria-labelledby="co-s2"><header><span class="sm-co-n">2</span><div><h2 id="co-s2">Delivery</h2><p>How your order reaches you</p></div></header>
          <div class="sm-co-ship">${ico('<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7z"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>')}<div><b>${G.length && !rows.length ? 'Global items ship from our supplier' : 'Standard delivery in Pakistan'}</b><small>${G.length && !rows.length ? 'Your current carrier and full payable amount are shown in the payment panel. Delivery time is an estimate.' : `Free over ${PKR.format(freeFrom)}, otherwise ${PKR.format(fee)}. Delivery time is confirmed on WhatsApp.`}</small></div><b class="sm-co-ship__p">${G.length && !rows.length ? 'Carrier price' : (sub > freeFrom ? 'Free' : PKR.format(fee))}</b></div>
        </section>
        <section class="sm-co-step" aria-labelledby="co-s3"><header><span class="sm-co-n">3</span><div><h2 id="co-s3">Payment method</h2><p>Select a payment method</p></div></header>
          <div class="sm-co-tiles" role="radiogroup" aria-label="Payment method">${tiles.map((x, i) => `<button type="button" class="sm-co-tile" role="radio" aria-checked="${i ? 'false' : 'true'}" data-pm="${esc(x.v)}">${x.i}<span>${esc(x.t)}</span></button>`).join('')}</div>
          <select name="payment_method" class="sm-co-select" aria-label="Payment method" tabindex="-1">
            ${G.length ? '' : '<option>Cash on Delivery (COD)</option>'}
            <option>Bank Transfer</option>
            ${G.length ? '' : '<option>EasyPaisa / JazzCash</option>'}
            ${hasPP ? `<option value="PayPal / Card">PayPal or debit/credit card (pay now in ${paypalCurrency()})</option>` : ''}
          </select>
          <section id="smPay" class="sm-pay" hidden aria-labelledby="smPayTitle">
            <h3 id="smPayTitle">Pay now with PayPal</h3>
            <p class="sm-pay__amt" id="smPayAmt" role="status" aria-live="polite">Getting today's exchange rate…</p>
            <div class="sm-pay__btns">
              <button type="button" class="sm-pay__btn sm-pay__btn--pp" data-pay="Login"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="10.5" width="16" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg><span>Pay with PayPal</span></button>
              <button type="button" class="sm-pay__btn sm-pay__btn--card" data-pay="Billing"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/></svg><span>Pay by debit or credit card</span></button>
            </div>
            <div id="smDigitalWallets" hidden></div>
            <ul class="sm-pay__facts" role="list">
              <li>Your order is saved first, so nothing is lost if you close the page.</li>
              <li>PayPal opens in the next step. Card details are typed on PayPal's secure page; we never see or store them.</li>
              <li>No PayPal account is needed for card payment where PayPal offers guest checkout in your country.</li>
            </ul>
          </section>
          <button type="submit" id="smPlaceOrder" class="sm-co-place">${ico('<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>').replace('26', '20').replace('26', '20')}<span>Place order now</span></button>
          <p class="sm-co-safe">Your order details are sent securely and saved before any payment step.</p>
        </section>
      </form>
      <div class="sm-co-side">
        ${summaryBox(sub, true, G)}
        ${itemLines.length ? `<section class="sm-co-items" aria-label="Items in your order"><h2>In your order</h2><ul role="list">${itemLines.map(l => `<li><img src="${esc(l.img)}" alt="" width="56" height="56" loading="lazy" onerror="this.src=window.fallbackImg"><span><b>${esc(l.name)}</b><small>Qty ${l.qty}</small></span><em>${esc(l.amt)}</em></li>`).join('')}</ul></section>` : ''}
        <section class="sm-co-conf" aria-labelledby="co-conf"><h2 id="co-conf">${ico('<path d="M12 3 4.5 6v5.5c0 4.4 3.1 8.2 7.5 9.5 4.4-1.3 7.5-5.1 7.5-9.5V6z"/><path d="m9 12 2 2 4-4"/>').replace('26', '30').replace('26', '30')} Shop with confidence</h2><ul role="list"><li>Secure payment options</li><li>7-day returns for damaged or wrong items (Pakistan)</li><li>WhatsApp support from regional teams</li></ul></section>
        <a class="sm-co-promo" href="${APP_BASE}travel/"><b>Book your next adventure</b><small>Flights · Hotels · Umrah packages</small><span>Book now ›</span></a>
      </div>
    </div>
    <ul class="sm-co-strip" role="list"><li><b>Worldwide shipping</b><small>On global items</small></li><li><b>Cash on delivery</b><small>In Pakistan</small></li><li><b>7-day returns</b><small>Damaged or wrong items</small></li><li><b>WhatsApp support</b><small>Regional teams</small></li></ul>
  </div>`);
}

function renderThankYou() {
  setSEO({
    title: 'Thank You for Your Order – Deals Trend',
    description: 'Your order is confirmed. We will contact you soon with delivery details.',
    url: `${SITE_URL}/#/thank-you`
  });

  // ── Fire all purchase conversions (GTM, Google Ads, Meta Pixel) ──────────
  // Must be called BEFORE renderApp so GTM can fire immediately when the
  // thank-you route is reached.
  firePurchaseConversions();

  renderApp(`
    <section class="section">
      <div class="section-head" style="text-align:center">
        <div>
          <span class="eyebrow">Order Confirmed</span>
          <h2>🎉 Thank You for Your Order!</h2>
          <p>Your order has been received and is being processed.</p>
        </div>
      </div>
      <div class="thank-you-card" style="max-width:600px;margin:40px auto;padding:40px;background:var(--bg2);border-radius:16px;text-align:center;border:1px solid var(--border)">
        <div style="font-size:4rem;margin-bottom:20px">✅</div>
        <h3 style="color:var(--primary);margin-bottom:16px">Order Placed Successfully!</h3>
        <p style="color:var(--muted2);line-height:1.7;margin-bottom:24px">
          We appreciate your purchase. Our team will contact you shortly via <strong>phone or WhatsApp</strong> 
          to confirm payment and delivery details.
        </p>
        <div style="background:var(--bg3);border-radius:12px;padding:20px;margin-bottom:24px">
          <p style="color:var(--muted2);font-size:0.9em;margin:0">Need help? Contact us on WhatsApp:</p>
          <a href="https://wa.me/966510451995" target="_blank" rel="noopener" 
             style="color:var(--primary);font-weight:700;font-size:1.1rem;text-decoration:none">
            +966510451995
          </a>
        </div>
        <a class="primary-btn" href="#/home" style="display:inline-flex;margin:0 auto">Continue Shopping →</a>
      </div>
    </section>`);
}

/* PayPal panel: shown when "PayPal or debit/credit card" is selected; its two buttons save the order, then open PayPal
   (Login = PayPal account, Billing = guest debit/credit card form). */
function checkoutTotals() {
  const C = window.SM_CONFIG || {};
  const lines = getCart().map(x => ({ p: products.find(p => p.id === x.id), qty: x.qty })).filter(x => x.p);
  const sub = lines.reduce((a, x) => a + price(x.p) * x.qty, 0);
  const delivery = sub > (C.freeDeliveryFrom || 5000) ? 0 : (C.deliveryFee || 250);
  const gl = gLines(), dl = lines.length ? delivery : 0;
  return { lines, sub, delivery: dl, totalPkr: sub + dl, count: lines.length + gl.length };
}
/* Cart total in the payment currency: local items are priced in PKR, global items in US dollars, and each global item's chosen carrier in the currency it was quoted in. rates = units of each currency per 1 PKR. */
function cartInCur(rates, cur, G = gLines(), totalPkr = checkoutTotals().totalPkr) {
  let v = totalPkr * rates[cur];
  if (G.length) {
    if (!rates.USD) throw new Error('rate');
    v += G.reduce((sum, x) => sum + Number(x.unit) * Number(x.qty), 0) * rates[cur] / rates.USD;
    G.forEach(x => { const sc = x.shipCur || 'USD'; if (x.shipAmt) { if (!rates[sc]) throw new Error('rate'); v += x.shipAmt * rates[cur] / rates[sc]; } });
  }
  return v;
}
function checkoutMarketCountry() {
  try { const c = String(window.SMMarket?.state()?.country || JSON.parse(localStorage.getItem('sm_market') || '{}').country || 'PK').toUpperCase(); return /^[A-Z]{2}$/.test(c) ? c : ''; } catch (_) { return ''; }
}
function checkoutInitialCountry(rows) { const codes=[...new Set(rows.map(x=>x.shipCountry).filter(Boolean))];return codes.length===1?codes[0]:checkoutMarketCountry(); }
function checkoutInitialPostcode(rows) { const z=[...new Set(rows.map(x=>x.shipZip||''))];return z.length===1?z[0]:''; }
function checkoutPostcode() { return String(document.getElementById('checkoutForm')?.elements.delivery_postcode?.value||'').trim(); }
function checkoutCountry() {
  const field = document.getElementById('checkoutForm')?.elements.delivery_country;
  return String(field ? field.value : checkoutMarketCountry()).trim().toUpperCase();
}
function paymentFingerprint() {
  return JSON.stringify({local: checkoutTotals().lines.map(x => [x.p.id, x.qty, price(x.p)]), global: gLines(), country: checkoutCountry(), postcode:checkoutPostcode(), currency: paypalCurrency()});
}
function shippingFailure(detail) {
  const e = new Error('shipping'); e.detail = detail; return e;
}
async function checkoutJSON(url, options) {
  const r = await fetch(url, {...options, signal: AbortSignal.timeout(20000)});
  if (!r.ok) throw Error('quote_http_' + r.status);
  return r.json();
}
// Resolve a real variant before requesting freight. Never let the freight API fall back to its first variant.
async function recoverCheckoutFreight(rows, country, postcode='') {
  if (!rows.length) return [];
  if (!/^[A-Z]{2}$/.test(country)||!/^[A-Za-z0-9 -]{0,12}$/.test(postcode)) throw shippingFailure('Check delivery country and postcode first.');
  if (rows.length > 20) throw shippingFailure('For more than 20 global item lines, please request a combined delivery quotation.');
  const worker = 'https://dealstrend.com';
  const result = [];
  const variantsByProduct = new Map();
  for (const row of rows) {
    const id = String(row.id || ''), selected = String(row.vkey || '').trim(), quantity = Number(row.qty);
    if (!/^[A-Za-z0-9-]{8,64}$/.test(id) || !selected || !Number.isInteger(quantity) || quantity < 1 || quantity > 20 || !Number.isFinite(Number(row.unit)) || Number(row.unit) <= 0)
      throw shippingFailure('Select the exact available variation and quantity for ' + String(row.name || 'this item') + ' on its product page, then update the cart.');
    try {
      if (!variantsByProduct.has(id)) {
        const product = await checkoutJSON(worker + '/api/cj/variants?pid=' + encodeURIComponent(id));
        if (String(product.pid || '').toUpperCase() !== id.toUpperCase() || product.stale!==false || !Array.isArray(product.variants)) throw Error('product_identity');
        variantsByProduct.set(id, product.variants);
      }
      const variants = variantsByProduct.get(id);
      const exact = variants.filter(v => String(v.vid || '') === selected);
      const matches = exact.length ? exact : variants.filter(v => String(v.sku || '') === selected);
      if (matches.length !== 1 || !/^[A-Za-z0-9-]{8,64}$/.test(String(matches[0].vid || ''))) throw shippingFailure('The saved variation for ' + String(row.name || 'this item') + ' is no longer recognized. Select its exact option again.');
      const variant = matches[0];
      const qs=new URLSearchParams({pid:id,vid:String(variant.vid),country,quantity:String(quantity),zip:postcode});
      const quote=await checkoutJSON(worker+'/api/cj/shipping?'+qs.toString(),{method:'GET',cache:'no-store',credentials:'omit'});
      const checked=typeof quote.checkedAt==='number'?quote.checkedAt*1000:NaN;
      if (String(quote.pid).toUpperCase()!==id.toUpperCase()||quote.vid!==String(variant.vid)||quote.country!==country||quote.quantity!==quantity||String(quote.zip||'')!==postcode||quote.currency!=='USD'||quote.liveQuoteWithinTTL!==true||!['cache','cj_api'].includes(quote.source)||!Number.isSafeInteger(checked)||checked>Date.now()||checked+7200000<=Date.now()||!Array.isArray(quote.rates))throw Error('scope_mismatch');
      const methods=quote.rates.filter(m=>m&&typeof m.carrier==='string'&&m.carrier.trim()&&typeof m.shippingUsd==='number'&&Number.isFinite(m.shippingUsd)&&m.shippingUsd>=0).map(m=>({name:m.carrier,price:m.shippingUsd})).sort((a,b)=>a.price-b.price);
      if (!methods.length) throw Error('no_rates');
      const old = String(row.ship || '');
      const preferred = methods.find(m => old === m.name || old.startsWith(m.name + ' · ') || old.startsWith(m.name + ' — '));
      const choice = preferred || methods[0];
      const shipAmt = Math.round(choice.price * 100) / 100;
      result.push({...row, vkey:String(variant.vid), sku:String(variant.sku || row.sku || ''), qty:quantity, ship:choice.name + ' · USD ' + shipAmt.toFixed(2), shipAmt, shipCur:'USD', shipCountry:country, shipZip:postcode, shipQty:quantity, shipExpiresAt:checked+7200000, shipCarrier:choice.name, shipSelection:preferred?'retained':'lowest_available'});
    } catch (e) {
      if (e.message === 'shipping') throw e;
      throw shippingFailure('No delivery quote could be verified for ' + String(row.name || 'this item') + ' to ' + country + '. Check the destination or request a quotation.');
    }
  }
  return result;
}
async function payAmount() {
  const fingerprint = paymentFingerprint(), country = checkoutCountry(), cur = paypalCurrency(), { totalPkr } = checkoutTotals();
  const globalRows = gLines();
  if (globalRows.length && totalPkr > 0 && country !== 'PK') throw shippingFailure('Local Pakistan items cannot be included in an international online payment. Request a combined quotation.');
  const G = await recoverCheckoutFreight(globalRows, country, checkoutPostcode());
  if (G.some(x => !x.ship || !Number.isFinite(x.shipAmt) || x.shipAmt < 0)) throw new Error('shipping');
  const r = await checkoutJSON('https://open.er-api.com/v6/latest/PKR');
  const rate = r?.rates?.[cur];
  const rateAt = Number(r?.time_last_update_unix) * 1000;
  if (r?.result !== 'success' || !Number.isFinite(rate) || rate <= 0 || !Number.isFinite(rateAt) || Date.now()-rateAt > 72*3600000 || rateAt > Date.now()+3600000) throw Error('rate');
  const total = cartInCur(r.rates, cur, G, totalPkr), dec = PAYPAL_NO_DECIMALS.includes(cur) ? 0 : 2;
  if (!Number.isFinite(total) || total <= 0) throw Error('rate');
  if (fingerprint !== paymentFingerprint()) throw Error('cart_changed');
  return {cur, rate, amount:Math.max(dec ? 0.01 : 1, Math.round(total * 10 ** dec) / 10 ** dec).toFixed(dec), totalPkr, globalRows:G, country, fingerprint, checkedAt:Date.now()};
}
let preparedPayment = null, orderSubmitting = false;
function paymentReady() {
  return preparedPayment && Date.now() - preparedPayment.checkedAt < 15*60000 && preparedPayment.fingerprint === paymentFingerprint() && (preparedPayment.globalRows||[]).every(x=>Number(x.shipExpiresAt)>Date.now());
}
const WALLET_PENDING_KEY = 'sm_wallet_pending_v1';
let walletModulePromise = null;
function walletPending() { try { return sessionStorage.getItem(WALLET_PENDING_KEY) || ''; } catch { return ''; } }
function clearWalletPending() { try { sessionStorage.removeItem(WALLET_PENDING_KEY); } catch {} }
function walletHoldMessage(panel,amt) {
  if(!panel||!amt)return;
  panel.hidden=false;
  panel.querySelectorAll('[data-pay]').forEach(b=>{b.disabled=true;});
  const form=document.getElementById('checkoutForm');
  const place=form?.querySelector('#smPlaceOrder');if(place)place.disabled=true;
  amt.textContent='A wallet payment attempt requires verification. Do not submit another payment. Contact support with reference '+walletPending()+'.';
}
function loadDigitalWallets() {
  if(window.SMDigitalWallets)return Promise.resolve(window.SMDigitalWallets);
  if(!walletModulePromise){walletModulePromise=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=APP_BASE+'assets/js/digital-wallets.js?v=20261125-wallet-v6';script.async=true;script.onload=()=>window.SMDigitalWallets?resolve(window.SMDigitalWallets):reject(Error('Wallet adapter unavailable'));script.onerror=()=>{script.remove();reject(Error('Wallet adapter unavailable'));};document.head.appendChild(script);});walletModulePromise.catch(()=>{walletModulePromise=null;});}
  return walletModulePromise;
}
async function mountDigitalWallets(form,review,my){
  const cfg=window.SM_CONFIG||{},root=document.getElementById('smDigitalWallets');
  if(cfg.walletCheckoutEnabled!==true||!cfg.walletClientId||!root)return;
  const valid=()=>my===_payReq&&document.getElementById('checkoutForm')===form&&form.elements.payment_method.value==='PayPal / Card'&&preparedPayment===review&&paymentReady();
  const cart={local:checkoutTotals().lines.map(x=>({id:x.p.id,qty:x.qty})),global:review.globalRows.map(x=>({pid:x.id,vid:x.vkey,qty:x.qty,carrier:x.shipCarrier}))};
  let controls=[],before=[],customerSnapshot=null;
  try{
    const api=await loadDigitalWallets();
    if(!valid())return;
    await api.mount({root,review,cart,valid,config:cfg,
      customer:()=>customerSnapshot,
      begin:(attemptId)=>{
        if(!valid()||orderSubmitting||walletPending()||!form.reportValidity())return false;
        customerSnapshot=Object.fromEntries(['full_name','phone','email','address','city','near_place','notes'].map(k=>[k,String(form.elements[k]?.value||'')]));
        try{sessionStorage.setItem(WALLET_PENDING_KEY,attemptId);}catch{return false;}
        orderSubmitting=true;
        controls=[...form.querySelectorAll('input,textarea,select,button')];before=controls.map(b=>b.disabled);controls.forEach(b=>{b.disabled=true;});
        return true;
      },
      finish:(paid,reference)=>{
        if(paid){
          // The service confirms exact capture and durable merchant order storage before this callback.
          // Do not route through the old thank-you page (which fires legacy purchase analytics).
          if(paymentReady()){setCart([]);if(window.SMGCart)window.SMGCart.clear();}
          clearWalletPending();
          form.dataset.walletCompleted='1';orderSubmitting=false;
          root.replaceChildren();root.hidden=false;
          const msg=document.createElement('p');msg.setAttribute('role','status');msg.textContent='Payment verified. Order reference: '+reference;root.appendChild(msg);
          const amt=document.getElementById('smPayAmt');if(amt)amt.textContent='Payment completed. Do not submit another payment.';
          form.querySelectorAll('[data-pay],#smPlaceOrder,.sm-co-tile').forEach(b=>{b.disabled=true;});
          return;
        }
        clearWalletPending();orderSubmitting=false;controls.forEach((b,i)=>{b.disabled=before[i];});syncPay();
      },
      uncertain:(reference)=>{
        try{sessionStorage.setItem(WALLET_PENDING_KEY,String(reference||walletPending()));}catch{}
        root.hidden=true;
        walletHoldMessage(document.getElementById('smPay'),document.getElementById('smPayAmt'));
      }
    });
  }catch{/* Optional integration must never disable the existing hosted PayPal path. */}
}
let _payReq = 0;
function syncPay() {
  const form = document.getElementById('checkoutForm'); if (!form || orderSubmitting || form.dataset.walletCompleted) return;
  const on = form.elements.payment_method.value === 'PayPal / Card';
  const panel = document.getElementById('smPay'), place = document.getElementById('smPlaceOrder'), amt = document.getElementById('smPayAmt');
  panel.hidden = !on;
  const wallets=document.getElementById('smDigitalWallets');if(wallets){wallets.hidden=true;wallets.replaceChildren();}
  if(walletPending()){walletHoldMessage(panel,amt);return;}
  // "PayPal" (Worker checkout in assets/js/checkout.js, when configured) manages the submit button itself.
  if (on || form.elements.payment_method.value !== 'PayPal') place.hidden = on;
  const my = ++_payReq;
  preparedPayment = null;
  if (!on || orderSubmitting) return;
  if (!checkoutTotals().count) { amt.textContent = 'Your cart is empty. Add products before paying.'; panel.querySelectorAll('[data-pay]').forEach(b => { b.disabled = true; }); return; }
  panel.querySelectorAll('[data-pay]').forEach(b => { b.disabled = true; });
  amt.textContent = gLines().length ? 'Checking delivery options and the payable total…' : 'Getting today\'s exchange rate…';
  payAmount().then(a => {
    if (my !== _payReq || document.getElementById('checkoutForm') !== form) return;
    preparedPayment = a;
    amt.replaceChildren();
    const total = document.createElement('strong'); total.textContent = 'You pay ' + a.cur + ' ' + a.amount; amt.appendChild(total);
    if (a.globalRows.length) {
      const detail = document.createElement('span'); detail.style.display = 'block'; detail.textContent = 'Delivery to ' + a.country + ' · product and shipping included'; amt.appendChild(detail);
      a.globalRows.forEach(x => { const line = document.createElement('small'); line.style.display = 'block'; line.textContent = x.name + ' × ' + x.qty + ': ' + x.ship + (x.shipSelection === 'lowest_available' ? ' (lowest available carrier)' : ' (selected carrier)'); amt.appendChild(line); });
      const review = document.createElement('small'); review.style.display='block'; review.textContent='Review the destination, carrier and amount before continuing. Taxes or import duties may apply.'; amt.appendChild(review);
    }
    panel.querySelectorAll('[data-pay]').forEach(b => { b.disabled = false; });
    void mountDigitalWallets(form,a,my);
  }).catch(err => {
    if (my !== _payReq || document.getElementById('checkoutForm') !== form) return;
    amt.textContent = err?.message === 'shipping' ? (err.detail || 'Delivery could not be verified.') : err?.message === 'cart_changed' ? 'Your cart or destination changed. Refresh the payment total.' : 'Could not verify the exchange rate or payment total.';
    const retry=document.createElement('button'); retry.type='button'; retry.className='ghost-btn'; retry.textContent='Refresh delivery & total'; retry.addEventListener('click',syncPay); amt.append(' ',retry);
  });
}
document.addEventListener('change', e => { if (e.target.matches && e.target.matches('#checkoutForm select[name="payment_method"], #checkoutForm input[name="delivery_country"], #checkoutForm input[name="delivery_postcode"]')) syncPay(); });
window.addEventListener('sm:market', () => { const field = document.getElementById('checkoutForm')?.elements.delivery_country; if(field) field.value = checkoutMarketCountry(); syncPay(); });
document.addEventListener('sm:cart-changed', () => { if (document.getElementById('checkoutForm') && !orderSubmitting) syncPay(); });
document.addEventListener('sasta:rendered',()=>{if(walletPending()&&document.getElementById('checkoutForm'))walletHoldMessage(document.getElementById('smPay'),document.getElementById('smPayAmt'));});
/* Window-capture handlers for the checkout buttons: on the store's own domain a site-wide script swallows these clicks at document level
   ("static cart has not been synchronized"), so the order buttons are handled first (window comes before document in the event path). */
window.addEventListener('click', e => {
  const t = e.target, b = t && t.closest && t.closest('[data-pay], #smPlaceOrder'); if (!b || !document.getElementById('checkoutForm')) return;
  e.preventDefault(); e.stopImmediatePropagation(); if (b.disabled) return;
  const form = document.getElementById('checkoutForm'); if (!form.reportValidity()) return;
  if (b.id === 'smPlaceOrder') window.placeOrder({ preventDefault() { } }); else window.placeOrder({ preventDefault() { } }, b.dataset.pay, b);
}, true);
window.addEventListener('click', e => {
  const tile = e.target && e.target.closest && e.target.closest('.sm-co-tile'), form = document.getElementById('checkoutForm'); if (!tile || !form) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const sel = form.elements.payment_method; sel.value = tile.dataset.pm; sel.dispatchEvent(new Event('change', { bubbles: true }));
  form.querySelectorAll('.sm-co-tile').forEach(x => x.setAttribute('aria-checked', x === tile ? 'true' : 'false'));
}, true);
window.addEventListener('submit', e => { if (e.target && e.target.id === 'checkoutForm') { e.preventDefault(); e.stopImmediatePropagation(); if (e.target.reportValidity()) window.placeOrder({ preventDefault() { } }); } }, true);
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-pay]'); if (!b || b.disabled) return;
  const form = document.getElementById('checkoutForm'); if (!form.reportValidity()) return;
  window.placeOrder({ preventDefault() { } }, b.dataset.pay, b);
});

window.placeOrder = function (e, landing, trigger) {
  e.preventDefault();
  const form = document.getElementById('checkoutForm');
  if (!form || orderSubmitting || form.dataset.walletCompleted || walletPending() || !form.reportValidity()) return;
  const wantsPayPal = form.elements.payment_method.value === 'PayPal / Card' || !!landing;
  if (wantsPayPal && !paymentReady()) { toast('Review the refreshed delivery and payment total before continuing.'); syncPay(); return; }
  const payment = wantsPayPal ? preparedPayment : null;
  if (!checkoutTotals().count) { toast('Your cart is empty. Add products first.'); return; }
  const data = new FormData(form);
  
  // Capture Meta Pixel data BEFORE form submission
  const metaProductIdsEl = document.getElementById('metaProductIds');
  const metaOrderTotalEl = document.getElementById('metaOrderTotal');
  const productIds = metaProductIdsEl ? JSON.parse(metaProductIdsEl.value) : [];
  const orderTotal = metaOrderTotalEl ? parseFloat(metaOrderTotalEl.value) : 0;
  
  const btn = trigger || form.querySelector('button[type="submit"]');
  const originalText = btn.innerText;
  const controls = [...form.querySelectorAll('[data-pay], #smPlaceOrder')];
  const oldDisabled = controls.map(b => b.disabled);
  orderSubmitting = true;
  controls.forEach(b => { b.disabled = true; });
  btn.disabled = true;
  btn.innerText = trigger ? 'Saving your order…' : 'Processing...';

  // Order contents: the order email must list what was bought.
  const C = window.SM_CONFIG || {};
  const orderId = 'SM-' + Date.now().toString(36).toUpperCase();
  const lines = getCart().map(x => ({ p: products.find(p => p.id === x.id), qty: x.qty })).filter(x => x.p);
  const sub = lines.reduce((a, x) => a + price(x.p) * x.qty, 0);
  const delivery = !lines.length ? 0 : (sub > (C.freeDeliveryFrom || 5000) ? 0 : (C.deliveryFee || 250));
  const totalPkr = sub + delivery, GL = payment ? payment.globalRows : gLines();
  data.set('order_id', orderId);
  data.set('order_items', lines.map(x => `${x.qty} x ${x.p.n} (SKU ${x.p.sku || x.p.id}) @ ${PKR.format(price(x.p))} = ${PKR.format(price(x.p) * x.qty)}\n${pageUrl(x.p)}`).join('\n\n'));
  if (GL.length) { data.set('global_items', GL.map(x => `${x.qty} x ${x.name}${x.vname ? ' [' + x.vname + ']' : ''} (SKU ${x.sku}) est. USD ${(x.unit * x.qty).toFixed(2)}; shipping: ${x.ship || 'to be confirmed'}\n${x.url || ''}`).join('\n\n')); data.set('global_estimate_usd', gSub().toFixed(2)); }
  data.set('order_subtotal', PKR.format(sub));
  data.set('order_delivery', delivery ? PKR.format(delivery) : 'Free');
  data.set('order_total', PKR.format(totalPkr));
  const payPal = (data.get('payment_method') === 'PayPal / Card' || !!landing) && C.paypalEmail;   /* the "Pay with PayPal / Pay by card" buttons always mean PayPal */
  if (payPal) data.set('payment_method', 'PayPal / Card');

  // PayPal / card: charge in the visitor's chosen currency when PayPal supports it, otherwise USD.
  const payCur = payment ? payment.cur : paypalCurrency();
  Promise.resolve().then(() => {
    let usd = null, rate = payment?.rate;
    if (payPal) {
      if (!payment || !paymentReady() || !rate) throw new Error('shipping');
      usd = payment.amount;
      if (GL.length) data.set('delivery_country', payment.country);
      data.set('payment_amount', usd);
      data.set('payment_status', `Awaiting PayPal payment of ${payCur} ${usd} (1 PKR = ${rate} ${payCur}). Confirm receipt in PayPal before dispatch.`);
      data.set('payment_currency', payCur);
    }
    // Google Sheets order log (apps-script/Code.gs), in parallel; never blocks the order. no-cors: Apps Script redirects.
    if (C.sheetEndpoint) {
      const sd = new FormData(); data.forEach((v, k) => sd.append(k, v));
      sd.set('sheet_token', C.sheetToken || ''); sd.set('page', location.href.slice(0, 300));
      fetch(C.sheetEndpoint, { method: 'POST', body: sd, mode: 'no-cors' }).catch(() => {});
    }
    return fetch(C.orderEndpoint || 'https://formspree.io/f/xwvzzjdl', { method: 'POST', body: data, headers: { 'Accept': 'application/json' } })
      .then(response => { response.usd = usd; return response; });
  })
  .then(response => {
    if (response.ok && response.usd) {
      try { localStorage.setItem('latestOrder', JSON.stringify({ total: orderTotal, currency: 'PKR', itemIds: productIds, transactionId: orderId, timestamp: Date.now(), paypal: response.usd })); } catch (e) { }
      setCart([]); if (window.SMGCart) window.SMGCart.clear();
      location.href = paypalLink({ email: C.paypalEmail, usd: response.usd, currency: payCur, orderId, items: lines.length + GL.length, landing: landing || 'Login' });   /* local + global lines */
      return;
    }
    if (response.ok) {
      // ═══ SAVE ORDER DATA TO LOCALSTORAGE FOR META PIXEL TRACKING ═══
      const orderData = {
        total: orderTotal,
        currency: 'PKR',
        itemIds: productIds,
        transactionId: 'SM-' + Date.now(),
        timestamp: Date.now()
      };
      try {
        localStorage.setItem('latestOrder', JSON.stringify(orderData));
      } catch(e) {
        console.error('Failed to save order data:', e);
      }
      
      toast('✅ Order placed! Our team will contact you shortly.');
      setCart([]); if (window.SMGCart) window.SMGCart.clear(); // Clear cart
      location.hash = '#/thank-you'; // Redirect to thank-you page
    } else {
      response.json().then(data => {
        if (Object.hasOwn(data, 'errors')) {
          toast('❌ ' + data['errors'].map(error => error['message']).join(', '));
        } else {
          toast('❌ Oops! There was a problem submitting your form');
        }
      })
    }
  })
  .catch(error => {
    toast(error && error.message === 'shipping' ? 'Shipping must be selected for every global product before online payment. Return to the product page, choose a carrier, and update the cart.' : error && error.message === 'rate' ? 'Could not get today\'s exchange rate for PayPal. Try again.' : 'Your order could not be sent. Check your connection and try again.');
  })
  .finally(() => {
    orderSubmitting = false;
    controls.forEach((b, i) => { b.disabled = oldDisabled[i]; });
    btn.innerText = originalText;
    if (wantsPayPal && !paymentReady()) syncPay();
  });
};

/* PayPal payment link (PayPal Payments Standard, the same format as paypal-link-generator). It needs only the
   receiving PayPal email, which is public by design. On PayPal's page the buyer pays with a PayPal account or a
   debit/credit card (guest checkout, where PayPal offers it in the buyer's country). The link sets the amount, so the
   team checks the received amount in PayPal against the order email before dispatch. */
/* Currencies PayPal accepts for payments (developer.paypal.com/reference/currency-codes). PKR, SAR, AED are not among them. */
const PAYPAL_CURRENCIES = ['AUD', 'BRL', 'CAD', 'CNY', 'CZK', 'DKK', 'EUR', 'HKD', 'HUF', 'ILS', 'JPY', 'MYR', 'MXN', 'TWD', 'NZD', 'NOK', 'PHP', 'PLN', 'GBP', 'SGD', 'SEK', 'CHF', 'THB', 'USD'];
const PAYPAL_NO_DECIMALS = ['HUF', 'JPY', 'TWD'];
function paypalCurrency() {
  let c = 'USD'; try { c = (JSON.parse(localStorage.getItem('sm_market') || '{}').currency || 'USD').toUpperCase(); } catch (e) { }
  return PAYPAL_CURRENCIES.includes(c) ? c : 'USD';
}
function paypalLink({ email, usd, currency = 'USD', orderId, items, landing = 'Login' }) {
  const q = new URLSearchParams({
    cmd: '_xclick', business: email, item_name: `Deals Trend order ${orderId} (${items} item${items > 1 ? 's' : ''})`,
    item_number: orderId, invoice: orderId, amount: usd, currency_code: currency, quantity: '1', no_shipping: '1', no_note: '1',
    charset: 'utf-8', return: `${SITE_URL}/thank-you/`, cancel_return: `${SITE_URL}/#/cart`, rm: '1', landing_page: landing
  });
  /* "Pay by debit or credit card": PayPal's guest card form first, no PayPal account needed (the same parameters as
     kosama685.github.io/paypal-link-generator-debit-card). */
  if (landing === 'Billing') q.set('solution_type', 'Sole');
  return 'https://www.paypal.com/cgi-bin/webscr?' + q.toString();
}
window.SMApp && (window.SMApp.paypalLink = paypalLink);

function empty(title, cta, href) {
  return `<div class="empty-state"><h2>${esc(title)}</h2><p>Everything is searchable and image-led at Deals Trend.</p><a class="primary-btn" href="${esc(href)}">${esc(cta)}</a></div>`;
}

function toast(msg) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ============================================================
   AI CHATBOT
   ============================================================ */
const CHAT_CHIPS = [
  { label: '📱 Mobiles Under 5k',  query: 'mobile under 5000'  },
  { label: '💄 Beauty & Cosmetics', query: 'cosmetics'          },
  { label: '👗 Fashion Deals',      query: 'fashion sale'       },
  { label: '🚗 Car Accessories',    query: 'car accessories'    },
  { label: '🇵🇰 Delivery Info',     query: 'delivery info'      },
  { label: '💳 Payment Methods',   query: 'payment methods'    },
  { label: '🔄 Return Policy',      query: 'return policy'      },
  { label: '❓ How to Order',       query: 'how to order'       }
];

function drawChatChips() {
  const container = $('#chatChips');
  if (!container) return;
  container.innerHTML = CHAT_CHIPS.map(chip =>
    `<button class="chat-chip" onclick="handleChipClick('${esc(chip.query)}')">${esc(chip.label)}</button>`
  ).join('');
}

window.handleChipClick = function (query) {
  addBotMessage(esc(query), true);
  answerBot(query);
};

function addBotMessage(html, user) {
  user = !!user;
  const div = document.createElement('div');
  div.className = 'chat-msg' + (user ? ' user' : '');
  div.innerHTML  = user ? esc(html) : html;
  const chatLog  = $('#chatLog');
  if (chatLog) { chatLog.appendChild(div); chatLog.scrollTop = chatLog.scrollHeight; }
}

function answerBot(q) {
  const l = q.toLowerCase().trim();

  /* FAQ / Customer support answers */
  if (l.includes('delivery') || l.includes('shipping') || l.includes('cities') || l.includes('delivery fee')) {
    addBotMessage(`📦 <b>Delivery Info:</b><br>• Flat fee: <b>PKR 250</b> across Pakistan.<br>• <b>Free shipping</b> on orders above PKR 5,000.<br>• Major cities: 2–4 working days. Other areas: 3–6 days.`);
    return;
  }
  if (l.includes('payment') || l.includes('pay') || l.includes('easypaisa') || l.includes('jazzcash') || l.includes('cod')) {
    addBotMessage(`💳 <b>Payment Methods:</b><br>• <b>Cash on Delivery (COD)</b> – pay at your door.<br>• <b>EasyPaisa / JazzCash</b> – mobile wallets.<br>• <b>Bank Transfer</b> – direct online.<br>• <b>Credit / Debit Card</b>`);
    return;
  }
  if (l.includes('return') || l.includes('refund') || l.includes('exchange')) {
    addBotMessage(`🔄 <b>7-Day Easy Returns:</b><br>• Request within 7 days of delivery.<br>• Damaged / wrong items: <b>free return</b>.<br>• Other returns: PKR 250 return fee.<br>• Contact us on WhatsApp to start the process.`);
    return;
  }
  if (l.includes('order') || l.includes('how to buy') || l.includes('purchase')) {
    addBotMessage(`🛒 <b>How to Order:</b><br>1. Open a product page.<br>2. Choose quantity → <b>Add to Cart</b>.<br>3. Open cart → <b>Proceed to Checkout</b>.<br>4. Fill in your details and <b>Place Order</b>.`);
    return;
  }
  if (l.includes('contact') || l.includes('whatsapp') || l.includes('support') || l.includes('helpline')) {
    addBotMessage(`📞 <b>Customer Support:</b><br>• WhatsApp: <a href="https://wa.me/966510451995" target="_blank" style="color:var(--gold2)">+966510451995</a><br>• Hours: 9 AM – 9 PM (Mon–Sat)`);
    return;
  }

  /* Synonym expansion */
  let queryTerms = l;
  if (l.includes('phone') || l.includes('smartphone'))           queryTerms += ' mobile';
  if (l.includes('makeup') || l.includes('lip') || l.includes('cream')) queryTerms += ' beauty cosmetics';
  if (l.includes('clothes') || l.includes('dress') || l.includes('shirt')) queryTerms += ' fashion';
  if (l.includes('home') || l.includes('decor') || l.includes('kitchen')) queryTerms += ' home-decor';

  /* Price extraction */
  const maxMatch = l.match(/under\s*(?:rs\.?|pkr)?\s*(\d+)/i);
  const minMatch = l.match(/over\s*(?:rs\.?|pkr)?\s*(\d+)/i);
  const maxP = maxMatch ? Number(maxMatch[1]) : 0;
  const minP = minMatch ? Number(minMatch[1]) : 0;

  /* Catalog search */
  let arr = products.filter(p =>
    p._search.includes(queryTerms) || queryTerms.split(/\s+/).some(w => w.length > 2 && p._search.includes(w))
  );

  const catMatch = categories.find(c => queryTerms.includes(c.name.toLowerCase()) || queryTerms.includes(c.slug.replace(/-/g, ' ')));
  if (catMatch) arr = productsForCategory(catMatch.slug);

  const tagMatch = topTags.find(t => queryTerms.includes(t.name.toLowerCase()) || queryTerms.includes(t.slug.replace(/-/g, ' ')));
  if (tagMatch) arr = productsForTag(tagMatch.slug);

  if (maxP) arr = arr.filter(p => price(p) <= maxP);
  if (minP) arr = arr.filter(p => price(p) >= minP);
  if (queryTerms.includes('video'))                     arr = arr.filter(p => (p.vids || []).length > 0);
  if (queryTerms.includes('stock') || queryTerms.includes('available')) arr = arr.filter(p => p.in || num(p.stock) > 0);

  arr = arr.sort((a, b) =>
    (queryTerms.includes('deal') || queryTerms.includes('discount') || queryTerms.includes('sale'))
      ? discount(b) - discount(a)
      : price(a) - price(b)
  ).slice(0, 5);

  if (!arr.length) {
    addBotMessage(`I couldn't find an exact match for "<b>${esc(q)}</b>". Try: <b>cosmetics</b>, <b>mobile</b>, <b>home decor</b>, <b>fashion</b>, or ask about delivery &amp; returns.`);
    return;
  }

  addBotMessage(
    `<div>Found <b>${arr.length}</b> match${arr.length > 1 ? 'es' : ''}. Tap to view:</div>` +
    `<div class="chat-products">${arr.map(p =>
      `<a class="chat-product" href="#/product/${p._slug}">` +
        `<img src="${esc(img(p))}" onerror="this.src=window.fallbackImg" alt="${esc(p.n)}" loading="lazy">` +
        `<span><b>${esc(p.n)}</b><br><small style="color:var(--gold2)">${PKR.format(price(p))} · ${esc(p.m)}</small></span>` +
      '</a>'
    ).join('')}</div>`
  );
}

/* ============================================================
   FAQ PAGE — FIXED (renderApp called correctly)
   ============================================================ */
function renderFAQ() {
  setSEO({
    title      : 'Frequently Asked Questions (FAQ) – Customer Support',
    description: 'Answers to common questions about Deals Trend: delivery times, shipping fees, Cash on Delivery, return policy, and how to order in Pakistan.',
    url        : `${SITE_URL}/#/faq`,
    ldJson     : {
      '@context' : 'https://schema.org',
      '@type'    : 'FAQPage',
      'mainEntity': [
        { '@type': 'Question', 'name': 'What is the shipping cost?', 'acceptedAnswer': { '@type': 'Answer', 'text': 'Flat PKR 250 for all orders. Free shipping on orders above PKR 5,000.' } },
        { '@type': 'Question', 'name': 'How long does delivery take?', 'acceptedAnswer': { '@type': 'Answer', 'text': '2–4 working days for major cities; 3–6 days for other areas.' } },
        { '@type': 'Question', 'name': 'What payment methods are accepted?', 'acceptedAnswer': { '@type': 'Answer', 'text': 'Cash on Delivery, EasyPaisa, JazzCash, Bank Transfer, and Credit/Debit Cards.' } },
        { '@type': 'Question', 'name': 'What is your return policy?', 'acceptedAnswer': { '@type': 'Answer', 'text': '7-day easy return policy. Damaged items are returned free; other returns carry PKR 250 fee.' } }
      ]
    }
  });

  renderApp(
    '<section class="section">' +
      '<div class="section-head" style="text-align:center;margin-bottom:30px">' +
        '<div>' +
          '<span class="eyebrow">Help Center</span>' +
          '<h2>Frequently Asked Questions</h2>' +
          '<p>Everything you need to know about shopping, shipping, and payments in Pakistan.</p>' +
        '</div>' +
      '</div>' +

      '<div class="faq-accordion">' +

        '<div class="faq-item">' +
          '<button class="faq-title" onclick="toggleFaq(this)">' +
            'What is the shipping cost and delivery area? <span>+</span>' +
          '</button>' +
          '<div class="faq-content">' +
            'We deliver to all major cities and small towns across Pakistan. ' +
            'Flat shipping fee of <b>PKR 250</b> for all orders. ' +
            '<b>Free shipping</b> on orders above <b>PKR 5,000</b>.' +
          '</div>' +
        '</div>' +

        '<div class="faq-item">' +
          '<button class="faq-title" onclick="toggleFaq(this)">' +
            'How long does delivery take? <span>+</span>' +
          '</button>' +
          '<div class="faq-content">' +
            '<ul>' +
              '<li><b>2–4 working days</b> for major cities: Karachi, Lahore, Islamabad, Rawalpindi, Peshawar, Faisalabad, Multan.</li>' +
              '<li><b>3–6 working days</b> for other towns and rural areas.</li>' +
            '</ul>' +
          '</div>' +
        '</div>' +

        '<div class="faq-item">' +
          '<button class="faq-title" onclick="toggleFaq(this)">' +
            'What payment methods do you accept? <span>+</span>' +
          '</button>' +
          '<div class="faq-content">' +
            '<ul>' +
              '<li><b>Cash on Delivery (COD)</b> – Pay at your doorstep.</li>' +
              '<li><b>EasyPaisa / JazzCash</b> – Mobile wallet.</li>' +
              '<li><b>Bank Transfer</b> – Direct online transfer.</li>' +
              '<li><b>Credit / Debit Card</b> – Secure online payment.</li>' +
            '</ul>' +
          '</div>' +
        '</div>' +

        '<div class="faq-item">' +
          '<button class="faq-title" onclick="toggleFaq(this)">' +
            'What is your return and refund policy? <span>+</span>' +
          '</button>' +
          '<div class="faq-content">' +
            '<b>7-day return and exchange policy</b> across Pakistan. ' +
            'Damaged, defective, or incorrect items returned free of charge. ' +
            'Other returns: PKR 250 return shipping fee. ' +
            'Contact us on WhatsApp (+966510451995) to start a return.' +
          '</div>' +
        '</div>' +

        '<div class="faq-item">' +
          '<button class="faq-title" onclick="toggleFaq(this)">' +
            'How do I track my order? <span>+</span>' +
          '</button>' +
          '<div class="faq-content">' +
            'You will receive a tracking link via SMS once your order is shipped. ' +
            'You can also contact WhatsApp support at any time with your order number for live updates.' +
          '</div>' +
        '</div>' +

        '<div class="faq-item">' +
          '<button class="faq-title" onclick="toggleFaq(this)">' +
            'Is Cash on Delivery (COD) available everywhere? <span>+</span>' +
          '</button>' +
          '<div class="faq-content">' +
            'Yes! COD is available across all of Pakistan, including small towns and rural areas. ' +
            'Pay the courier when your parcel arrives – no advance payment needed.' +
          '</div>' +
        '</div>' +

      '</div>' +
    '</section>'
  );
}

window.toggleFaq = function (btn) {
  const item   = btn.parentElement;
  const isOpen = item.classList.toggle('open');
  btn.querySelector('span').textContent = isOpen ? '−' : '+';
};

/* ============================================================
   ABOUT PAGE — FIXED (renderApp called correctly)
   ============================================================ */
function renderAbout() {
  setSEO({
    title      : "About Us – Pakistan's Best Price Marketplace",
    description: 'Learn about Deals Trend, our mission to provide affordable online shopping, delivery coverage across Punjab, Sindh, KPK, Balochistan, and our customer support.',
    url        : `${SITE_URL}/#/about`,
    ldJson     : {
      '@context'   : 'https://schema.org',
      '@type'      : 'Organization',
      'name'       : SITE_NAME,
      'url'        : SITE_URL,
      'description': "Pakistan's affordable marketplace with 13,000+ products and nationwide delivery.",
      'address'    : { '@type': 'PostalAddress', 'addressCountry': 'PK' }
    }
  });

  renderApp(
    '<section class="section">' +

      '<div class="about-hero">' +
        '<span class="eyebrow">About Deals Trend</span>' +
        '<h1>Pakistan\'s Affordable Online Hub</h1>' +
        '<p style="max-width:700px;margin:12px auto;color:var(--muted2);line-height:1.7">' +
          'Deals Trend is built with a singular vision: to make high-quality everyday products affordable and accessible ' +
          'to every household in Pakistan. With over 13,000 products, we link buyers to the best deals directly.' +
        '</p>' +
      '</div>' +

      '<div class="about-metrics">' +
        '<div class="metric-box"><span class="metric-number">13,000+</span><span class="metric-label">Products in Stock</span></div>' +
        '<div class="metric-box"><span class="metric-number">100%</span><span class="metric-label">COD Supported</span></div>' +
        '<div class="metric-box"><span class="metric-number">7 Days</span><span class="metric-label">Easy Returns</span></div>' +
        '<div class="metric-box"><span class="metric-number">24/7</span><span class="metric-label">WhatsApp Helpline</span></div>' +
      '</div>' +

      '<div class="about-grid">' +
        '<div class="about-card">' +
          '<h3>🇵🇰 Nationwide Delivery</h3>' +
          '<p style="line-height:1.6;color:var(--muted)">We deliver to every corner of Pakistan, covering major cities, districts, and rural towns with reliable shipping networks.</p>' +
        '</div>' +
        '<div class="about-card">' +
          '<h3>💰 Best Price Guarantee</h3>' +
          '<p style="line-height:1.6;color:var(--muted)">"Deals Trend" means "You will get it cheaper". We match or beat local store prices on every product.</p>' +
        '</div>' +
        '<div class="about-card">' +
          '<h3>⭐ Premium Customer Care</h3>' +
          '<p style="line-height:1.6;color:var(--muted)">Instant WhatsApp helpline assistance for orders, returns, tracking, and custom requests.</p>' +
        '</div>' +
      '</div>' +

      '<div class="about-card" style="margin-top:24px">' +
        '<h3>📍 Cities We Service</h3>' +
        '<p style="color:var(--muted2)">Primary cities with fast Cash on Delivery:</p>' +
        '<div class="cities-grid">' +
          ['Lahore','Karachi','Islamabad','Rawalpindi','Faisalabad','Multan','Peshawar','Quetta','Gujranwala','Sialkot','Hyderabad','Sargodha']
          .map(c => `<div class="city-tag">${esc(c)}</div>`).join('') +
        '</div>' +
      '</div>' +

    '</section>'
  );
}

/* ============================================================
   BLOG PAGE
   ============================================================ */
/* ============================================================
   UPDATED BLOG PAGE (WITH BLOGGER API & PAGINATION)
   ============================================================ */
let blogStartIndex = 1;
const BLOG_LIMIT = 9;

function renderBlog() {
  setSEO({
    title: 'Blog – Tips, Trends & Shopping Guides',
    description: 'Read our latest blog posts on fashion trends, tech reviews, beauty tips, and smart shopping hacks for Pakistan.',
    url: `${SITE_URL}/#/blog`
  });

  // 1. Initial Render with a loading state
  renderApp(`
    <section class="section">
      <div class="section-head" style="text-align:center">
        <span class="eyebrow">Learn & Explore</span>
        <h1>Deals Trend Blog</h1>
        <p>Tips, trends, and shopping guides for smart shoppers.</p>
      </div>

      <!-- Dynamic Blog Grid Container -->
      <div id="blogGrid" class="card-grid" style="margin: 24px 0;">
        <div style="grid-column:1/-1; text-align:center; padding:40px; color:var(--muted2);">
          Fetching latest articles...
        </div>
      </div>

      <!-- Pagination / Load More Button -->
      <div class="load-more-wrap" style="text-align:center; margin-top:32px;">
        <button class="ghost-btn" id="loadMoreBlog" style="display:none;" onclick="loadBloggerPosts()">Load More Articles ↓</button>
      </div>
    </section>
  `);

  blogStartIndex = 1; // Reset index on fresh navigation
  loadBloggerPosts();
}

window.loadBloggerPosts = function() {
  const loadBtn = document.getElementById('loadMoreBlog');
  const grid = document.getElementById('blogGrid');
  if (loadBtn) loadBtn.textContent = 'Loading...';

  // 2. Fetch posts from your site's native Blogger Feed API
  fetch('/feeds/posts/default?alt=json&max-results=' + BLOG_LIMIT + '&start-index=' + blogStartIndex)
    .then(res => res.json())
    .then(data => {
      if (blogStartIndex === 1) grid.innerHTML = ''; // Clear loading text

      const entries = data.feed.entry || [];

      // Handle Empty State
      if (entries.length === 0 && blogStartIndex === 1) {
        grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><h2>No Articles Yet</h2><p>Blog content is currently being updated. Check back soon!</p></div>';
        if (loadBtn) loadBtn.style.display = 'none';
        return;
      }

      // 3. Build HTML for Posts using corporate card design
      const postsHtml = entries.map(entry => {
        const title = entry.title.$t;
        
        // Find the correct URL for the post
        const linkObj = entry.link.find(l => l.rel === 'alternate');
        const link = linkObj ? linkObj.href : '#';

        // Extract high-quality image or use your existing fallbackImg
        let imgUrl = window.fallbackImg;
        if (entry.media$thumbnail) {
          imgUrl = entry.media$thumbnail.url.replace(/\/s\d+-c/, '/w600-h400-c'); // Scale up resolution
        } else if (entry.content && entry.content.$t.includes('<img')) {
          const match = entry.content.$t.match(/src="([^"]+)"/);
          if (match) imgUrl = match[1];
        }

        // Extract a clean text snippet safely
        let snippet = '';
        if (entry.summary) {
          snippet = entry.summary.$t;
        } else if (entry.content) {
          snippet = entry.content.$t.replace(/<[^>]+>/g, '').substring(0, 110) + '...';
        }

        // Output utilizing your pre-existing CSS classes for a premium look
        return `
          <a class="product-card" href="${link}" style="display:flex; flex-direction:column; text-decoration:none;">
            <div class="product-media" style="height:220px; overflow:hidden; border-bottom: 1px solid rgba(0,0,0,0.05);">
              <img src="${imgUrl}" alt="${title}" loading="lazy" style="width:100%; height:100%; object-fit:cover;" onerror="this.src=window.fallbackImg">
            </div>
            <div class="product-body" style="flex:1; display:flex; flex-direction:column; justify-content:space-between; padding:20px;">
              <div>
                <b style="font-size:1.15rem; color:var(--text); line-height:1.4; display:block; margin-bottom:10px;">${title}</b>
                <p style="color:var(--muted2); font-size:0.9rem; line-height:1.6; margin:0;">${snippet}</p>
              </div>
              <span style="color:var(--gold2); font-size:0.85rem; font-weight:700; margin-top:20px; display:inline-block; text-transform:uppercase; letter-spacing:0.5px;">Read Article →</span>
            </div>
          </a>
        `;
      }).join('');

      grid.insertAdjacentHTML('beforeend', postsHtml);

      // 4. Pagination Logic
      const totalPosts = parseInt(data.feed.openSearch$totalResults.$t, 10);
      blogStartIndex += entries.length;

      // Toggle "Load More" visibility based on remaining posts
      if (loadBtn) {
        if (blogStartIndex <= totalPosts) {
          loadBtn.style.display = 'inline-flex';
          loadBtn.textContent = 'Load More Articles ↓';
        } else {
          loadBtn.style.display = 'none';
        }
      }
    })
    .catch(err => {
      console.error('Failed to load blog posts:', err);
      if (loadBtn) loadBtn.textContent = 'Error Loading Articles';
    });
};

/* ============================================================
   CAREERS PAGE
   ============================================================ */
function renderCareers() {
  setSEO({
    title: 'Careers – Join Our Team',
    description: 'Explore exciting career opportunities at Deals Trend. Join Pakistan\'s fastest-growing e-commerce platform.',
    url: `${SITE_URL}/#/careers`
  });
  renderApp(`
    <section class="section">
      <div class="section-head" style="text-align:center">
        <span class="eyebrow">We're Hiring</span>
        <h1>Join Deals Trend</h1>
        <p>Be part of Pakistan's most affordable marketplace.</p>
      </div>
      <div class="about-grid" style="margin: 24px 0">
        <div class="about-card">
          <h3 style="color:var(--gold2)">🚀 Growth</h3>
          <p style="color:var(--muted2);margin-top:8px">Work with a fast-growing team revolutionizing e-commerce in Pakistan.</p>
        </div>
        <div class="about-card">
          <h3 style="color:var(--gold2)">💡 Innovation</h3>
          <p style="color:var(--muted2);margin-top:8px">Contribute to innovative solutions and cutting-edge technology.</p>
        </div>
        <div class="about-card">
          <h3 style="color:var(--gold2)">🎯 Impact</h3>
          <p style="color:var(--muted2);margin-top:8px">Make a real impact on millions of customers across Pakistan.</p>
        </div>
      </div>
      <div style="text-align:center;padding:40px 20px">
        <p style="color:var(--muted2);margin-bottom:20px">For current job openings and to submit your CV, contact us at <b>${ADMIN_EMAIL}</b></p>
      </div>
    </section>
  `);
}

/* ============================================================
   PRESS PAGE
   ============================================================ */
function renderPress() {
  setSEO({
    title: 'Press – Media & News',
    description: 'Media kit, press releases, and news about Deals Trend.',
    url: `${SITE_URL}/#/press`
  });
  renderApp(`
    <section class="section">
      <div class="section-head" style="text-align:center">
        <span class="eyebrow">Media</span>
        <h1>Press Center</h1>
        <p>News, press releases, and media information about Deals Trend.</p>
      </div>
      <div class="about-grid" style="margin: 24px 0">
        <div class="about-card">
          <h3 style="color:var(--gold2)">📰 Press Releases</h3>
          <p style="color:var(--muted2);margin-top:8px">Latest announcements and company updates from Deals Trend.</p>
        </div>
        <div class="about-card">
          <h3 style="color:var(--gold2)">📸 Media Kit</h3>
          <p style="color:var(--muted2);margin-top:8px">Download logos, brand assets, and company information for media use.</p>
        </div>
        <div class="about-card">
          <h3 style="color:var(--gold2)">📧 Contact</h3>
          <p style="color:var(--muted2);margin-top:8px">For press inquiries, reach out to our media team.</p>
        </div>
      </div>
      <div style="text-align:center;padding:40px 20px">
        <p style="color:var(--muted2)">For press inquiries: <b>${ADMIN_EMAIL}</b></p>
      </div>
    </section>
  `);
}

/* ============================================================
   CONTACT PAGE
   ============================================================ */
function renderContact() {
  setSEO({
    title: 'Contact Us – Get in Touch',
    description: 'Contact Deals Trend customer support via WhatsApp, email, or our contact form.',
    url: `${SITE_URL}/#/contact`
  });
  renderApp(`
    <section class="section">
      <div class="section-head" style="text-align:center">
        <span class="eyebrow">Get In Touch</span>
        <h1>Contact Us</h1>
        <p>We're here to help. Reach out anytime.</p>
      </div>
      <div class="about-grid" style="margin: 40px 0">
        <a href="https://wa.me/966510451995" target="_blank" rel="noopener" class="about-card" style="cursor:pointer;text-decoration:none">
          <h3 style="color:var(--gold2)">💬 WhatsApp</h3>
          <p style="color:var(--muted2);margin-top:8px"><b>+966510451995</b></p>
          <p style="color:var(--muted2);font-size:0.9em">Available: 9 AM – 9 PM (Mon–Sat)</p>
        </a>
        <a href="mailto:${ADMIN_EMAIL}" class="about-card" style="cursor:pointer;text-decoration:none">
          <h3 style="color:var(--gold2)">📧 Email</h3>
          <p style="color:var(--muted2);margin-top:8px"><b>${ADMIN_EMAIL}</b></p>
          <p style="color:var(--muted2);font-size:0.9em">Response within 24 hours</p>
        </a>
        <div class="about-card">
          <h3 style="color:var(--gold2)">📍 Address</h3>
          <p style="color:var(--muted2);margin-top:8px">Lahore, Pakistan</p>
          <p style="color:var(--muted2);font-size:0.9em">Serving all of Pakistan</p>
        </div>
      </div>
    </section>
  `);
}

/* ============================================================
   RETURNS / REFUNDS PAGE
   ============================================================ */
function renderReturns() {
  setSEO({
    title: 'Returns & Refunds – Hassle-Free Policy',
    description: 'Easy returns and refunds within 7 days. Free returns for defective items.',
    url: `${SITE_URL}/#/returns`
  });
  renderApp(`
    <section class="section">
      <div class="section-head" style="text-align:center">
        <span class="eyebrow">Easy Returns</span>
        <h1>Returns & Refunds</h1>
        <p>7-day hassle-free returns on all orders.</p>
      </div>
      <div class="about-grid" style="margin: 24px 0">
        <div class="about-card">
          <h3 style="color:var(--gold2)">⏰ 7-Day Window</h3>
          <p style="color:var(--muted2);margin-top:8px">Return any item within 7 days of delivery.</p>
        </div>
        <div class="about-card">
          <h3 style="color:var(--gold2)">📦 Free Returns</h3>
          <p style="color:var(--muted2);margin-top:8px">Defective or damaged items returned for free.</p>
        </div>
        <div class="about-card">
          <h3 style="color:var(--gold2)">💰 Full Refund</h3>
          <p style="color:var(--muted2);margin-top:8px">Get your money back within 7-10 business days.</p>
        </div>
      </div>
      <div style="text-align:center;padding:40px 20px">
        <p style="color:var(--muted2);margin-bottom:20px">To initiate a return, contact us on WhatsApp: <b>+966510451995</b></p>
      </div>
    </section>
  `);
}

/* ============================================================
   SHIPPING POLICY PAGE
   ============================================================ */
function renderShipping() {
  setSEO({
    title: 'Shipping Policy – Fast Delivery Across Pakistan',
    description: 'Free shipping on orders above PKR 5,000. Delivery to all cities in Pakistan within 2-6 working days.',
    url: `${SITE_URL}/#/shipping`
  });
  renderApp(`
    <section class="section">
      <div class="section-head" style="text-align:center">
        <span class="eyebrow">Delivery Info</span>
        <h1>Shipping & Delivery</h1>
        <p>Fast, reliable delivery across all of Pakistan.</p>
      </div>
      <div class="about-grid" style="margin: 24px 0">
        <div class="about-card">
          <h3 style="color:var(--gold2)">🚚 Shipping Fee</h3>
          <p style="color:var(--muted2);margin-top:8px">Flat PKR 250 on all orders. <b>FREE</b> on orders above PKR 5,000.</p>
        </div>
        <div class="about-card">
          <h3 style="color:var(--gold2)">⏱️ Delivery Time</h3>
          <p style="color:var(--muted2);margin-top:8px">Major cities: 2-4 days. Other areas: 3-6 days.</p>
        </div>
        <div class="about-card">
          <h3 style="color:var(--gold2)">📍 Coverage</h3>
          <p style="color:var(--muted2);margin-top:8px">Deliver to all cities and towns across Pakistan.</p>
        </div>
      </div>
      <div class="faq-accordion" style="margin-top:40px">
        <div class="faq-item">
          <button class="faq-title" onclick="toggleFaq(this)">Which cities do you deliver to? <span>+</span></button>
          <div class="faq-content">
            We deliver to all major cities: Karachi, Lahore, Islamabad, Rawalpindi, Faisalabad, Multan, Peshawar, and all other towns and rural areas across Pakistan.
          </div>
        </div>
        <div class="faq-item">
          <button class="faq-title" onclick="toggleFaq(this)">How can I track my order? <span>+</span></button>
          <div class="faq-content">
            You'll receive a tracking link via SMS once your order is shipped. You can also contact our WhatsApp support for live order updates.
          </div>
        </div>
      </div>
    </section>
  `);
}

/* ============================================================
   TRACK ORDER PAGE
   ============================================================ */
function renderTrackOrder() {
  setSEO({
    title: 'Track Your Order',
    description: 'Track your Deals Trend order status and delivery information.',
    url: `${SITE_URL}/#/track`
  });
  renderApp(`
    <section class="section">
      <div class="section-head" style="text-align:center">
        <span class="eyebrow">Order Tracking</span>
        <h1>Track Your Order</h1>
        <p>Check the status and location of your delivery.</p>
      </div>
      <div style="max-width:600px;margin:40px auto;padding:0 20px">
        <form style="display:flex;gap:10px;margin-bottom:30px">
          <input type="text" placeholder="Enter your Order ID or Phone Number" style="flex:1;padding:12px;border:1px solid var(--border);border-radius:8px;font-size:16px" required>
          <button type="submit" style="padding:12px 24px;background:var(--gold2);border:none;border-radius:8px;color:var(--ink);font-weight:bold;cursor:pointer">Track</button>
        </form>
        <div style="background:var(--bg2);padding:24px;border-radius:12px;text-align:center">
          <p style="color:var(--muted2);margin-bottom:16px">Don't have your Order ID? Contact us on WhatsApp:</p>
          <a href="https://wa.me/966510451995" target="_blank" rel="noopener" style="display:inline-block;background:var(--accent);color:white;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold">📱 WhatsApp Support</a>
        </div>
      </div>
    </section>
  `);
}

/* ============================================================
   SELL ON SASTA PAGE
   ============================================================ */
function renderSeller() {
  setSEO({
    title: 'Sell on Deals Trend – Become a Seller',
    description: 'Join thousands of sellers on Deals Trend. Start selling your products today.',
    url: `${SITE_URL}/#/seller`
  });
  renderApp(`
    <section class="section">
      <div class="section-head" style="text-align:center">
        <span class="eyebrow">Seller Program</span>
        <h1>Sell on Deals Trend</h1>
        <p>Reach millions of customers and grow your business.</p>
      </div>
      <div class="about-grid" style="margin: 24px 0">
        <div class="about-card">
          <h3 style="color:var(--gold2)">📈 Grow Sales</h3>
          <p style="color:var(--muted2);margin-top:8px">Access millions of customers across Pakistan.</p>
        </div>
        <div class="about-card">
          <h3 style="color:var(--gold2)">🛠️ Easy Setup</h3>
          <p style="color:var(--muted2);margin-top:8px">Simple process to list your products and start selling.</p>
        </div>
        <div class="about-card">
          <h3 style="color:var(--gold2)">💳 Fast Payouts</h3>
          <p style="color:var(--muted2);margin-top:8px">Regular payments and transparent commission structure.</p>
        </div>
      </div>
      <div style="text-align:center;padding:40px 20px">
        <p style="color:var(--muted2);margin-bottom:20px">Interested in becoming a seller?</p>
        <a href="mailto:${ADMIN_EMAIL}" class="primary-btn">Contact Us to Get Started</a>
      </div>
    </section>
  `);
}

/* ============================================================
   PRIVACY POLICY PAGE
   ============================================================ */
function renderPrivacy() {
  setSEO({
    title: 'Privacy Policy – Your Data is Safe',
    description: 'Deals Trend privacy policy. Learn how we protect your personal information.',
    url: `${SITE_URL}/#/privacy`
  });
  renderApp(`
    <section class="section">
      <div class="section-head" style="text-align:center">
        <span class="eyebrow">Legal</span>
        <h1>Privacy Policy</h1>
        <p>How we protect your data and personal information.</p>
      </div>
      <div style="max-width:900px;margin:40px auto;padding:0 20px;color:var(--muted2);line-height:1.8">
        <h3 style="color:var(--ink);margin-top:24px">Information We Collect</h3>
        <p>We collect information you provide directly to us (name, email, phone number, address) and information about your browsing and purchase activity on our website.</p>
        
        <h3 style="color:var(--ink);margin-top:24px">How We Use Your Information</h3>
        <p>We use your information to process orders, provide customer support, improve our website and services, and send promotional updates (with your consent).</p>
        
        <h3 style="color:var(--ink);margin-top:24px">Data Protection</h3>
        <p>We implement security measures to protect your personal information. However, no transmission over the internet is 100% secure.</p>
        
        <h3 style="color:var(--ink);margin-top:24px">Third-Party Sharing</h3>
        <p>We do not sell your personal information. We may share data with payment processors and shipping partners necessary to fulfill your orders.</p>
        
        <h3 style="color:var(--ink);margin-top:24px">Contact Us</h3>
        <p>For privacy inquiries, contact us at <b>${ADMIN_EMAIL}</b></p>
      </div>
    </section>
  `);
}

/* ============================================================
   TERMS OF USE PAGE
   ============================================================ */
function renderTerms() {
  setSEO({
    title: 'Terms of Use – User Agreement',
    description: 'Deals Trend terms of use and conditions of service.',
    url: `${SITE_URL}/#/terms`
  });
  renderApp(`
    <section class="section">
      <div class="section-head" style="text-align:center">
        <span class="eyebrow">Legal</span>
        <h1>Terms of Use</h1>
        <p>Please read these terms carefully before using our website.</p>
      </div>
      <div style="max-width:900px;margin:40px auto;padding:0 20px;color:var(--muted2);line-height:1.8">
        <h3 style="color:var(--ink);margin-top:24px">Acceptance of Terms</h3>
        <p>By accessing and using the Deals Trend website, you accept and agree to be bound by these terms and our privacy policy.</p>
        
        <h3 style="color:var(--ink);margin-top:24px">User Responsibilities</h3>
        <p>You agree not to use the website for illegal purposes, to not violate any laws, and to respect intellectual property rights.</p>
        
        <h3 style="color:var(--ink);margin-top:24px">Product Information</h3>
        <p>We strive to provide accurate product descriptions and pricing. However, we do not guarantee the accuracy of all product information.</p>
        
        <h3 style="color:var(--ink);margin-top:24px">Limitation of Liability</h3>
        <p>Deals Trend shall not be liable for any indirect, incidental, special, or consequential damages arising from your use of the website.</p>
        
        <h3 style="color:var(--ink);margin-top:24px">Changes to Terms</h3>
        <p>We reserve the right to modify these terms at any time. Continued use of the website implies acceptance of updated terms.</p>
        
        <h3 style="color:var(--ink);margin-top:24px">Contact Us</h3>
        <p>For questions about these terms, contact us at <b>${ADMIN_EMAIL}</b></p>
      </div>
    </section>
  `);
}

/* ============================================================
   COOKIE POLICY PAGE
   ============================================================ */
function renderCookies() {
  setSEO({
    title: 'Cookie Policy – How We Use Cookies',
    description: 'Deals Trend cookie policy. Learn about cookies and tracking technologies used on our website.',
    url: `${SITE_URL}/#/cookies`
  });
  renderApp(`
    <section class="section">
      <div class="section-head" style="text-align:center">
        <span class="eyebrow">Legal</span>
        <h1>Cookie Policy</h1>
        <p>Information about cookies and similar technologies we use.</p>
      </div>
      <div style="max-width:900px;margin:40px auto;padding:0 20px;color:var(--muted2);line-height:1.8">
        <h3 style="color:var(--ink);margin-top:24px">What Are Cookies?</h3>
        <p>Cookies are small files stored on your device that help us remember your preferences and improve your browsing experience.</p>
        
        <h3 style="color:var(--ink);margin-top:24px">Types of Cookies We Use</h3>
        <ul style="margin:12px 0 12px 20px">
          <li><b>Essential Cookies:</b> Necessary for website functionality (login, cart, checkout)</li>
          <li><b>Performance Cookies:</b> Help us understand how visitors use our website</li>
          <li><b>Marketing Cookies:</b> Used to display relevant advertisements</li>
          <li><b>Analytics Cookies:</b> Measure website traffic and user behavior</li>
        </ul>
        
        <h3 style="color:var(--ink);margin-top:24px">Managing Cookies</h3>
        <p>You can control cookies through your browser settings. Note that disabling some cookies may affect website functionality.</p>
        
        <h3 style="color:var(--ink);margin-top:24px">Third-Party Cookies</h3>
        <p>We may use third-party services (analytics, payment processors) that set their own cookies.</p>
        
        <h3 style="color:var(--ink);margin-top:24px">Contact Us</h3>
        <p>Questions about cookies? Contact us at <b>${ADMIN_EMAIL}</b></p>
      </div>
    </section>
  `);
}

/* ============================================================
   SITEMAP PAGE
   ============================================================ */
function renderSitemap() {
  setSEO({
    title: 'Sitemap – Site Navigation',
    description: 'Complete sitemap of Deals Trend. Browse all pages and categories.',
    url: `${SITE_URL}/#/sitemap`
  });
  renderApp(`
    <section class="section">
      <div class="section-head" style="text-align:center">
        <span class="eyebrow">Navigation</span>
        <h1>Site Map</h1>
        <p>Complete guide to all pages and categories on Deals Trend.</p>
      </div>
      <div style="max-width:900px;margin:40px auto;padding:0 20px">
        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:30px;margin:30px 0">
          <div>
            <h3 style="color:var(--gold2);margin-bottom:12px">🛍️ Shop</h3>
            <ul style="list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:8px">
              <li><a href="#/category/fashion" style="color:var(--muted2)">Fashion</a></li>
              <li><a href="#/category/beauty" style="color:var(--muted2)">Beauty</a></li>
              <li><a href="#/category/electronics" style="color:var(--muted2)">Electronics</a></li>
              <li><a href="#/category/home" style="color:var(--muted2)">Home & Living</a></li>
              <li><a href="#/category/groceries" style="color:var(--muted2)">Groceries</a></li>
              <li><a href="#/category/automotive" style="color:var(--muted2)">Automotive</a></li>
              <li><a href="#/deals" style="color:var(--muted2)">Today's Deals</a></li>
            </ul>
          </div>
          <div>
            <h3 style="color:var(--gold2);margin-bottom:12px">ℹ️ Info</h3>
            <ul style="list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:8px">
              <li><a href="#/about" style="color:var(--muted2)">About Us</a></li>
              <li><a href="#/blog" style="color:var(--muted2)">Blog</a></li>
              <li><a href="#/faq" style="color:var(--muted2)">FAQ</a></li>
              <li><a href="#/careers" style="color:var(--muted2)">Careers</a></li>
              <li><a href="#/press" style="color:var(--muted2)">Press</a></li>
              <li><a href="#/home" style="color:var(--muted2)">Home</a></li>
            </ul>
          </div>
          <div>
            <h3 style="color:var(--gold2);margin-bottom:12px">💬 Support</h3>
            <ul style="list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:8px">
              <li><a href="#/contact" style="color:var(--muted2)">Contact Us</a></li>
              <li><a href="#/returns" style="color:var(--muted2)">Returns</a></li>
              <li><a href="#/return-policy" style="color:var(--muted2)">Return Policy</a></li>
              <li><a href="#/shipping" style="color:var(--muted2)">Shipping Policy</a></li>
              <li><a href="#/track" style="color:var(--muted2)">Track Order</a></li>
              <li><a href="#/seller" style="color:var(--muted2)">Sell on Sasta</a></li>
            </ul>
          </div>
          <div>
            <h3 style="color:var(--gold2);margin-bottom:12px">⚖️ Legal</h3>
            <ul style="list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:8px">
              <li><a href="#/privacy" style="color:var(--muted2)">Privacy Policy</a></li>
              <li><a href="#/terms" style="color:var(--muted2)">Terms of Use</a></li>
              <li><a href="#/cookies" style="color:var(--muted2)">Cookie Policy</a></li>
              <li><a href="#/checkout" style="color:var(--muted2)">Checkout</a></li>
              <li><a href="#/cart" style="color:var(--muted2)">Cart</a></li>
              <li><a href="#/wishlist" style="color:var(--muted2)">Wishlist</a></li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  `);
}

/* ============================================================
   UNIFIED PURCHASE CONVERSION TRACKING
   Fires GTM dataLayer purchase event + Google Ads gtag conversion
   + Meta Pixel Purchase — all from one place, ONLY on the
   thank-you page, ONLY when a fresh order exists in localStorage.
   ============================================================ */
function firePurchaseConversions() {
  try {
    const orderDataJson = localStorage.getItem('latestOrder');
    if (!orderDataJson) return; // Nothing to fire

    const orderData = JSON.parse(orderDataJson);

    // Validate required fields
    if (!orderData.total || !Array.isArray(orderData.itemIds)) {
      localStorage.removeItem('latestOrder');
      return;
    }

    // Safety window: only fire if order was placed within the last 10 minutes
    const timeDiff = Date.now() - (orderData.timestamp || 0);
    if (timeDiff > 10 * 60 * 1000) {
      localStorage.removeItem('latestOrder');
      return;
    }

    const orderTotal     = parseFloat(orderData.total);
    const currency       = orderData.currency || 'PKR';
    const transactionId  = orderData.transactionId || ('SM-' + Date.now());
    const itemIds        = orderData.itemIds;

    // ── 1. GTM dataLayer — fires GTM purchase trigger ──────────────────────
    // This is what GTM's guided setup detects. The GTM container fires its
    // own Google Ads conversion tag when it sees this event.
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ ecommerce: null }); // clear previous ecommerce data
    window.dataLayer.push({
      event: 'purchase',
      ecommerce: {
        transaction_id : transactionId,
        value          : orderTotal,
        currency       : currency,
        items          : itemIds.map((id, i) => ({ item_id: id, index: i }))
      }
    });
    console.log('✅ GTM dataLayer purchase pushed:', { transactionId, value: orderTotal, currency });

    // ── 2. Google Ads direct gtag conversion (fallback / belt-and-suspenders) ──
    if (typeof gtag === 'function') {
      gtag('event', 'conversion', {
        send_to        : 'AW-18208860867/p8r5CO2RhLgcEMPV1OpD',
        value          : orderTotal,
        currency       : currency,
        transaction_id : transactionId
      });
      console.log('✅ Google Ads conversion fired:', { transactionId, value: orderTotal });
    }

    // ── 3. Meta Pixel Purchase ─────────────────────────────────────────────
    if (typeof fbq === 'function') {
      fbq('track', 'Purchase', {
        value        : orderTotal,
        currency     : currency,
        content_ids  : itemIds,
        content_type : 'product'
      });
      console.log('✅ Meta Pixel Purchase fired:', { value: orderTotal });
    }

    // ── 4. Clear localStorage immediately — prevents duplicate fires on refresh ──
    localStorage.removeItem('latestOrder');

  } catch (e) {
    console.error('❌ Error firing purchase conversions:', e);
    try { localStorage.removeItem('latestOrder'); } catch (e2) { /* ignore */ }
  }
}

/* ============================================================
   EXPOSE TO GLOBAL SCOPE (for Blogger / inline HTML handlers)
   ============================================================ */
window.fallbackImg = fallbackImg;

/* Start the app */
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

/* responsive guard: the "Your team" badge on regional cards must never overlap the country name.
   Mirrors the rule in styles.css so the fix also reaches browsers holding a cached stylesheet. */
(function(){try{
  var id='smwa-narrow-badge';
  if(document.getElementById(id))return;
  var s=document.createElement('style');s.id=id;
  s.textContent='@media (max-width:760px){.smwa__card.is-mine::after{position:static;grid-column:1/-1;justify-self:start;margin:.35rem 0 0;padding:.12rem .55rem;border-radius:999px;line-height:1.5}footer.smf .smwa__card.is-mine::after{position:static;top:auto;right:auto;grid-column:1/-1;justify-self:start}}@media (max-width:420px){footer.smf .smwa__grid{grid-template-columns:1fr}footer.smf .smwa__card,footer.smf .smwa__card:nth-child(-n+6){grid-column:auto;border-inline-start:0}.smwa .smwa__num span{white-space:nowrap}}';
  (document.head||document.documentElement).appendChild(s);
}catch(e){}})();
