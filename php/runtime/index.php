<?php
/**
 * Deals Trend PHP front controller.
 * Serves every page of the static site from compressed pack files in _pack/ (built by php/build.php),
 * so a shared host holds a few hundred files instead of ~27,000. URLs are unchanged:
 *   /p/x.html, /travel/ (-> travel/index.html), /about (-> about.html or 301 to /about/), unknown -> 404.html.
 */
declare(strict_types=1);

const PACK_DIR = __DIR__ . '/_pack';

function dt_meta(): array {
    static $m = null;
    return $m ??= require PACK_DIR . '/meta.php';
}

/** Index entry for one packed path: [pack file, offset, length, mime, etag] or null. */
function dt_lookup(string $key): ?array {
    static $cache = [];
    $b = (int) sprintf('%u', crc32($key)) % dt_meta()['buckets'];
    $idx = $cache[$b] ??= require PACK_DIR . sprintf('/b%03d.php', $b);
    return $idx[$key] ?? null;
}

function dt_send(array $hit, int $status = 200): never {
    [$file, $off, $len, $mime, $etag] = $hit;
    $isHtml = str_starts_with($mime, 'text/html');
    header('Content-Type: ' . $mime);
    header('Cache-Control: ' . ($isHtml || $status !== 200 ? 'public, max-age=600' : 'public, max-age=86400'));
    header('ETag: "' . $etag . '"');
    header('Vary: Accept-Encoding');
    header('X-Content-Type-Options: nosniff');
    if ($status === 200 && trim($_SERVER['HTTP_IF_NONE_MATCH'] ?? '', ' "W/') === $etag) {
        http_response_code(304);
        exit;
    }
    http_response_code($status);
    $fh = fopen(PACK_DIR . '/' . $file . '.bin', 'rb');
    fseek($fh, $off);
    $gz = fread($fh, $len);
    fclose($fh);
    $gzipOk = str_contains($_SERVER['HTTP_ACCEPT_ENCODING'] ?? '', 'gzip') && !ini_get('zlib.output_compression');
    $body = $gzipOk ? $gz : gzdecode($gz);
    if ($gzipOk) header('Content-Encoding: gzip');
    header('Content-Length: ' . strlen($body));
    if ($_SERVER['REQUEST_METHOD'] !== 'HEAD') echo $body;
    exit;
}


/** Decoded content of one packed file, or null. */
function dt_read(string $key): ?string {
    if (!$hit = dt_lookup($key)) return null;
    [$file, $off, $len] = $hit;
    $fh = fopen(PACK_DIR . '/' . $file . '.bin', 'rb');
    fseek($fh, $off);
    $gz = fread($fh, $len);
    fclose($fh);
    $s = gzdecode($gz);
    return $s === false ? null : $s;
}

function dt_esc(?string $s): string { return htmlspecialchars((string) $s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
function dt_json($o): string { return json_encode($o, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP); }
function dt_slug(string $s): string {
    // Same rule as productSlug() in tools/enhance-global-category-seo.mjs, which writes the category-page links.
    $s = preg_replace('/&(?:[a-z]+|#\d+|#x[0-9a-f]+);/i', ' ', preg_replace('/<[^>]+>/', ' ', $s));
    if (class_exists('Normalizer')) $s = preg_replace('/\p{Mn}+/u', '', Normalizer::normalize($s, Normalizer::FORM_KD));
    $s = trim(preg_replace('/[^a-z0-9]+/', '-', mb_strtolower($s, 'UTF-8')), '-');
    return rtrim(substr($s, 0, 125), '-') ?: 'product';
}
/** Same bucket function as tools/build-cj-static-lookup.mjs (FNV-1a, 1,024 buckets). */
function dt_bucket(string $id): string {
    $h = 2166136261;
    for ($i = 0, $n = strlen($id); $i < $n; $i++) $h = (($h ^ ord($id[$i])) * 16777619) & 0xFFFFFFFF;
    return sprintf('%03x', $h & 1023);
}

/**
 * Global supplier product page (/global-shop/p/<id>/<slug>/): PHP port of workers/global-pdp/worker.js.
 * Name, SKU, category and photo come from the static lookup buckets; assets/js/global-pdp.js loads the live
 * description, options, destination price and cart in the browser. Pages stay "noindex, follow" like the original,
 * because the content is a supplier snapshot whose price and stock are confirmed per destination.
 */
function dt_gpdp(string $rawId, string $slugPart, string $base): never {
    $site = 'https://dealstrend.com';
    $tpl = @file_get_contents(__DIR__ . '/assets/templates/global-pdp.html');
    if (!$tpl || !str_contains($tpl, '<!--GPDP:MAIN-->')) $tpl = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><!--GPDP:HEAD--><link rel="stylesheet" href="/assets/theme/static-bundle.css"><link rel="stylesheet" href="/assets/css/global-pdp.css"></head><body class="sm-static sm-page-static sm-gpdp-page"><div id="sm-chrome-header" data-prefix="/"></div><main id="main" class="sm-main"><div id="app" class="sm-app"><!--GPDP:MAIN--></div></main><div id="sm-chrome-footer"></div><script src="/assets/js/chrome.js" defer></script><script src="/assets/js/global-pdp.js" defer></script></body></html>';
    $id = strtoupper($rawId);
    $bucket = json_decode(dt_read('data/cj/lookup/' . dt_bucket($id) . '.json') ?? 'null', true);
    $row = $bucket['items'][$id] ?? null;
    if (!$row || preg_match('/adult|sex\s*toy|erotic|condom|lubricant/i', (string) ($row[2] ?? ''))) {
        $head = '<title>Product not available | Deals Trend</title><meta name="robots" content="noindex, follow">';
        $main = '<section class="sm-page sm-page--wide"><div class="sm-prose"><h1>This product is not available</h1><p>It may have been removed by the supplier. Browse the <a href="/c/global/index.html">global collection</a> or <a href="/search/">search products</a>.</p></div></section>';
        http_response_code(404);
        header('Content-Type: text/html; charset=utf-8');
        header('Cache-Control: public, max-age=60');
        echo str_replace(['<!--GPDP:HEAD-->', '<!--GPDP:MAIN-->'], [$head, $main], $tpl);
        exit;
    }
    [$sku, $name, $category, $catSlug, $image] = $row + [null, '', '', '', ''];
    $canonical = $site . '/global-shop/p/' . $id . '/' . dt_slug($name) . '/';
    if ($slugPart === '') {
        $q = $_SERVER['QUERY_STRING'] ?? '';
        header('Location: ' . $base . '/global-shop/p/' . $id . '/' . dt_slug($name) . '/' . ($q !== '' ? '?' . $q : ''), true, 301);
        exit;
    }

    // Interlinking: real category and group pages, and more products from the same category.
    $catUrl = $catSlug && dt_lookup("c/global/$catSlug.html") ? "/c/global/$catSlug.html" : '/search/?q=' . rawurlencode($category);
    $rel = json_decode(dt_read("_gpdp/related/$catSlug.json") ?? 'null', true) ?: [];
    $group = $rel['group'] ?? null;
    $groupUrl = $group && dt_lookup('c/global/' . $group['s'] . '.html') ? '/c/global/' . $group['s'] . '.html' : null;

    $crumbs = [['Home', '/'], ['Global Shop', '/c/global/index.html']];
    if ($groupUrl) $crumbs[] = [$group['n'], $groupUrl];
    if ($category) $crumbs[] = [$category, $catUrl];
    $title = "$name | Deals Trend Global Shop";
    $desc = mb_substr("$name. Global supplier item in $category: choose an option, check delivery to your country and pay securely. Shipping and the full total are confirmed before payment.", 0, 300);
    $items = [];
    foreach ($crumbs as $i => [$n, $u]) $items[] = ['@type' => 'ListItem', 'position' => $i + 1, 'name' => $n, 'item' => $site . $u];
    $items[] = ['@type' => 'ListItem', 'position' => count($items) + 1, 'name' => $name, 'item' => $canonical];
    $ld = ['@context' => 'https://schema.org', '@graph' => [
        ['@type' => 'BreadcrumbList', 'itemListElement' => $items],
        array_filter(['@type' => 'Product', '@id' => "$canonical#product", 'name' => $name, 'sku' => $sku ?: null,
            'category' => $category ?: null, 'image' => $image ? [$image] : null, 'url' => $canonical]),
    ]];
    $head = '<title>' . dt_esc($title) . '</title>
<meta name="description" content="' . dt_esc($desc) . '">
<meta name="robots" content="noindex, follow">
<link rel="canonical" href="' . dt_esc($canonical) . '">
<meta property="og:type" content="product"><meta property="og:site_name" content="Deals Trend">
<meta property="og:title" content="' . dt_esc($title) . '"><meta property="og:description" content="' . dt_esc($desc) . '">
<meta property="og:url" content="' . dt_esc($canonical) . '">' . ($image ? '<meta property="og:image" content="' . dt_esc($image) . '">' : '') . '
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">' . dt_json($ld) . '</script>';

    $wa = 'https://wa.me/923343582295?text=' . rawurlencode("Assalam o Alaikum! I want to order:\n$name\nProduct reference: $id\nQuantity: 1\n$canonical");
    $data = ['pid' => $id, 'sku' => $sku, 'name' => $name, 'category' => $category, 'image' => $image, 'url' => $canonical, 'wa' => '923343582295'];
    $crumbHtml = '';
    foreach ($crumbs as [$n, $u]) $crumbHtml .= '<a href="' . dt_esc($u) . '">' . dt_esc($n) . '</a> <span aria-hidden="true">/</span> ';
    $short = mb_strlen($name) > 70 ? mb_substr($name, 0, 69) . '…' : $name;
    $related = '';
    $cards = array_slice(array_values(array_filter($rel['items'] ?? [], fn($r) => strtoupper((string) $r[0]) !== $id)), 0, 8);
    if ($cards) {
        $related = '<section class="sm-page sm-page--wide gpdp-related" aria-labelledby="gpdp-rel-h"><h2 id="gpdp-rel-h">More ' . dt_esc($category) . '</h2><ul class="gpdp-related__list" role="list" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:16px;list-style:none;padding:0">';
        foreach ($cards as [$rid, $rname, $rimg]) {
            $related .= '<li><a href="/global-shop/p/' . dt_esc((string) $rid) . '/' . dt_slug($rname) . '/" style="display:block;color:inherit;text-decoration:none">'
                . ($rimg ? '<img src="' . dt_esc($rimg) . '" alt="' . dt_esc($rname) . '" width="240" height="240" loading="lazy" decoding="async" style="width:100%;height:auto;aspect-ratio:1;object-fit:cover;border-radius:12px;background:#f1f3f7">' : '')
                . '<span style="display:block;margin-top:8px;font-size:.92rem;line-height:1.35">' . dt_esc(mb_strimwidth($rname, 0, 80, '…')) . '</span></a></li>';
        }
        $related .= '</ul><p><a href="' . dt_esc($catUrl) . '">See all ' . dt_esc($category) . ' products</a>' . ($groupUrl ? ' · <a href="' . dt_esc($groupUrl) . '">More in ' . dt_esc($group['n']) . '</a>' : '') . '</p></section>';
    }
    $main = '<nav class="sm-crumbs" aria-label="Breadcrumb">' . $crumbHtml . '<span aria-current="page">' . dt_esc($short) . '</span></nav>
<section class="pdp gpdp" aria-label="Product detail" data-gpdp>
 <div>
  <div class="gallery-panel"><div class="gallery-main" data-gpdp-main>' . ($image ? '<img src="' . dt_esc($image) . '" alt="' . dt_esc($name) . '" width="800" height="800" fetchpriority="high" decoding="async">' : '') . '</div><div class="gallery-thumbs sm-static-thumbs" data-gpdp-thumbs></div></div>
  <div class="detail-panel"><h2>Product details</h2><div data-gpdp-desc><p class="gpdp-muted">Loading the supplier\'s product details…</p></div><p class="product-meta">SKU: <code>' . dt_esc($sku ?: $id) . '</code> · Product reference: <code>' . dt_esc($id) . '</code></p></div>
 </div>
 <aside class="buy-panel" aria-label="Purchase options">
  <span class="eyebrow">' . dt_esc($category ?: 'Global collection') . '</span>
  <h1>' . dt_esc($name) . '</h1>
  <p class="product-meta" data-gpdp-dest>Global supplier item · prepaid · shipping confirmed before you pay</p>
  <div class="gpdp-price-row"><span class="big-price" data-gpdp-price>Price for your destination…</span></div>
  <div class="gpdp-options" data-gpdp-options hidden></div>
  <div class="gpdp-qty" data-gpdp-qty-wrap hidden><span id="gpdp-qty-l">Quantity</span><div class="gpdp-qty__ctl" role="group" aria-labelledby="gpdp-qty-l"><button type="button" data-step="-1" aria-label="Decrease quantity">−</button><input data-gpdp-qty type="number" inputmode="numeric" min="1" max="10" value="1" aria-labelledby="gpdp-qty-l"><button type="button" data-step="1" aria-label="Increase quantity">+</button></div></div>
  <div class="gpdp-delivery" data-gpdp-delivery role="status" aria-live="polite" hidden></div>
  <div class="buy-actions"><button type="button" class="primary-btn" data-gpdp-add disabled>Add to cart</button><button type="button" class="ghost-btn" data-gpdp-buy disabled>Buy now</button></div>
  <p class="gpdp-status" data-gpdp-status role="status" aria-live="polite"></p>
  <a class="sm-wa-btn" data-gpdp-wa href="' . dt_esc($wa) . '" target="_blank" rel="noopener">Order on WhatsApp</a>
  <ul class="sm-buy-facts" role="list"><li>Prepaid secure checkout; the item, shipping and total are confirmed before you pay</li><li>Delivery options depend on your country and the option you choose</li><li>Taxes and import duties are set by your country and may be due on delivery</li><li><a href="/returns/">Returns</a> follow the published returns policy</li></ul>
 </aside>
</section>
<section class="sm-page sm-page--wide sm-faq"><div class="sm-prose"><h2>Questions about this product</h2>
<h3>How do I know the final price?</h3><p>The price shown is for your selected destination. Shipping is added at checkout, and you see the full total before you pay.</p>
<h3>Can you deliver to my country?</h3><p>Choose an option and the page checks the supplier\'s delivery methods to your destination. If none is available, you are told before anything is added to your cart. See <a href="/shipping-to/">shipping by country</a>.</p>
<h3>Can I pay cash on delivery?</h3><p>No. Global supplier items are prepaid. Cash on delivery applies only to local products in Pakistan.</p>
<h3>Can I return it?</h3><p>Yes, under the published <a href="/returns/">returns policy</a>. Damaged, defective or wrong items are replaced or refunded after review.</p>
</div></section>' . $related . '
<script type="application/json" id="gpdp-data">' . dt_json($data) . '</script>';
    $html = str_replace(['<!--GPDP:HEAD-->', '<!--GPDP:MAIN-->'], [$head, $main], $tpl);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: public, max-age=600');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    if ($_SERVER['REQUEST_METHOD'] !== 'HEAD') echo $html;
    exit;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$path = rawurldecode((string) parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH));
$base = rtrim(dt_meta()['base'], '/');                      // '' when installed at the domain root
if ($base !== '' && str_starts_with($path, $base)) $path = substr($path, strlen($base));
$key = ltrim($path, '/');
if (str_contains($key, '..') || str_contains($key, "\0")) { http_response_code(400); exit; }

// Live CJ variations and shipping quotes (cj-api.php; the CJ key stays in dt-config.php on the server).
if (preg_match('#^api/cj/(health|variants|product|shipping)/?$#', $key, $am)) {
    require __DIR__ . '/cj-api.php';
    dtcj_route($am[1], $method);
}

if ($method !== 'GET' && $method !== 'HEAD') {
    http_response_code(405);
    header('Allow: GET, HEAD');
    exit;
}

if (preg_match('#^global-shop/p/([A-Za-z0-9-]{1,100})(?:/([^/]*))?/?$#', $key, $gm)) dt_gpdp($gm[1], $gm[2] ?? '', $base);

if ($key === '' || str_ends_with($key, '/')) {
    if ($hit = dt_lookup($key . 'index.html')) dt_send($hit);
} else {
    if ($hit = dt_lookup($key)) dt_send($hit);
    if ($hit = dt_lookup($key . '.html')) dt_send($hit);
    if (dt_lookup($key . '/index.html')) {                   // same as GitHub Pages: /dir -> /dir/
        $q = $_SERVER['QUERY_STRING'] ?? '';
        header('Location: ' . $base . '/' . $key . '/' . ($q !== '' ? '?' . $q : ''), true, 301);
        exit;
    }
}
if ($hit = dt_lookup('404.html')) dt_send($hit, 404);
http_response_code(404);
echo 'Not found';
