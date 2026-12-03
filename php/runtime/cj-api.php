<?php
/**
 * Live CJ Dropshipping data for the PHP package: product variations and carrier shipping quotes.
 * Same contracts the site's scripts already use (they called sastamilaga.com, which only answers its own domain):
 *
 *   GET  /api/cj/health
 *   GET  /api/cj/variants?pid=          (also /api/cj/product?pid=)
 *   GET  /api/cj/shipping?pid=&vid=&country=&quantity=[&zip=]
 *   POST /api/cj/shipping  {"country":"PK","zip":"","items":[{"pid":"…","vid":"…","sku":"…","qty":1}]}
 *
 * The CJ API key lives in dt-config.php (or the CJ_API_KEY environment variable) on the server only.
 * CJ allows one request per second per account and rate-limits token requests, so every CJ call is
 * serialised through a lock file, the access token is cached until shortly before it expires, variations
 * are cached 6 hours and quotes just under 2 hours (the pages reject quotes older than 2 hours).
 */
declare(strict_types=1);

const DTCJ_VARIANT_TTL = 6 * 3600;
const DTCJ_QUOTE_TTL = 7200 - 300;
const DTCJ_ID = '/^[A-Za-z0-9-]{8,64}$/';

function dtcj_config(): array {
    static $c = null;
    if ($c !== null) return $c;
    $file = is_file(__DIR__ . '/dt-config.php') ? require __DIR__ . '/dt-config.php' : [];
    $c = (is_array($file) ? $file : []) + [
        'cj_api_key' => (string) (getenv('CJ_API_KEY') ?: ''),
        'cj_start_country' => 'CN',
        'cj_markup' => 1.2,                       // same 20% margin the pages show on supplier prices
        'cj_base' => 'https://developers.cjdropshipping.com/api2.0/v1',
        'cj_ip_limit' => 40,                      // live CJ calls per visitor IP per 10 minutes (cache hits are free)
        'cache_dir' => __DIR__ . '/_cache',
    ];
    return $c;
}

function dtcj_out(array $d, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($d, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function dtcj_dir(): string {
    $d = dtcj_config()['cache_dir'];
    if (!is_dir($d)) @mkdir($d, 0750, true);
    if (!is_dir($d) || !is_writable($d)) {
        $d = sys_get_temp_dir() . '/dealstrend-cj-' . substr(md5(__DIR__), 0, 8);
        if (!is_dir($d)) @mkdir($d, 0700, true);
    }
    if (!is_file("$d/.htaccess")) @file_put_contents("$d/.htaccess", "Require all denied\n");
    return $d;
}

function dtcj_cache_get(string $key): ?array {
    $f = dtcj_dir() . '/' . md5($key) . '.json';
    $d = @json_decode((string) @file_get_contents($f), true);
    return is_array($d) && ($d['exp'] ?? 0) > time() ? $d['v'] : null;
}

function dtcj_cache_put(string $key, array $value, int $ttl): void {
    $f = dtcj_dir() . '/' . md5($key) . '.json';
    $tmp = $f . '.' . bin2hex(random_bytes(4));
    if (@file_put_contents($tmp, json_encode(['exp' => time() + $ttl, 'v' => $value])) !== false) @rename($tmp, $f);
}

/** Per-visitor budget for live CJ calls, so one client cannot spend the account's CJ quota. */
function dtcj_ip_budget(): void {
    $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
    $key = 'ip:' . $ip . ':' . intdiv(time(), 600);
    $f = dtcj_dir() . '/ip-' . md5($key) . '.n';
    $h = @fopen($f, 'c+');
    if (!$h) return;
    flock($h, LOCK_EX);
    $n = (int) stream_get_contents($h) + 1;
    ftruncate($h, 0); rewind($h); fwrite($h, (string) $n);
    flock($h, LOCK_UN); fclose($h);
    if ($n > (int) dtcj_config()['cj_ip_limit']) dtcj_out(['error' => 'rate_limited'], 429);
}

/** One CJ API call: serialised account-wide (1 request/second), retried on CJ's QPS answer. */
function dtcj_call(string $path, ?array $body = null, ?string $token = null): array {
    if (!function_exists('curl_init')) throw new RuntimeException('php_curl_missing');
    $lock = fopen(dtcj_dir() . '/cj.lock', 'c+');
    flock($lock, LOCK_EX);
    try {
        for ($attempt = 0; ; $attempt++) {
            $last = (float) stream_get_contents($lock, -1, 0);
            $wait = $last + 1.1 - microtime(true);
            if ($wait > 0) usleep((int) ($wait * 1e6));
            $ch = curl_init(rtrim(dtcj_config()['cj_base'], '/') . $path);
            $headers = ['Accept: application/json'];
            if ($token !== null) $headers[] = 'CJ-Access-Token: ' . $token;
            if ($body !== null) {
                $headers[] = 'Content-Type: application/json';
                curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body, JSON_UNESCAPED_SLASHES));
            }
            curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $headers,
                CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_TIMEOUT => 20]);
            $raw = curl_exec($ch);
            $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
            curl_close($ch);
            ftruncate($lock, 0); rewind($lock); fwrite($lock, sprintf('%.3F', microtime(true)));
            $d = is_string($raw) ? json_decode($raw, true) : null;
            if (!is_array($d)) throw new RuntimeException('supplier_unavailable');
            $limited = $status === 429 || preg_match('/QPS limit|Too Many Requests/i', (string) ($d['message'] ?? ''));
            if (!$limited) return $d;
            if ($attempt >= 2) throw new RuntimeException('qps_wait');
            usleep(1100000 * ($attempt + 1));
        }
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

function dtcj_token(): string {
    if ($t = dtcj_cache_get('token')) return $t['token'];
    if (dtcj_cache_get('token-failed')) throw new RuntimeException('supplier_auth_failed');
    $key = (string) dtcj_config()['cj_api_key'];
    if ($key === '') throw new RuntimeException('cj_not_configured');
    $d = dtcj_call('/authentication/getAccessToken', ['apiKey' => $key]);
    $tok = $d['data']['accessToken'] ?? '';
    if (empty($d['result']) || $tok === '') {
        dtcj_cache_put('token-failed', [1], 300);   // CJ allows one token request per 5 minutes
        throw new RuntimeException('supplier_auth_failed');
    }
    $exp = strtotime((string) ($d['data']['accessTokenExpiryDate'] ?? '')) ?: time() + 14 * 86400;
    dtcj_cache_put('token', ['token' => $tok], max(3600, $exp - time() - 3600));
    return $tok;
}

/** Variations of one product: cached list plus the time CJ was asked. */
function dtcj_variants(string $pid, bool $live = true): array {
    $ck = 'variants:' . strtoupper($pid);
    if ($c = dtcj_cache_get($ck)) return $c + ['source' => 'cache'];
    if (!$live) return [];
    dtcj_ip_budget();
    $d = dtcj_call('/product/variant/query?pid=' . rawurlencode($pid), null, dtcj_token());
    $markup = (float) dtcj_config()['cj_markup'];
    $list = [];
    foreach ((array) ($d['data'] ?? []) as $v) {
        if (!is_array($v) || !preg_match(DTCJ_ID, (string) ($v['vid'] ?? ''))) continue;
        $price = round((float) ($v['variantSellPrice'] ?? 0), 2);
        $weight = (float) ($v['variantWeight'] ?? 0);
        $img = (string) ($v['variantImage'] ?? '');
        $list[] = [
            'vid' => (string) $v['vid'], 'sku' => (string) ($v['variantSku'] ?? ''),
            'key' => (string) ($v['variantKey'] ?? ''), 'name' => (string) ($v['variantNameEn'] ?? $v['variantName'] ?? ''),
            'price' => $price, 'indicativeRetailUsd' => $price > 0 ? round($price * $markup, 2) : 0,
            'image' => preg_match('#^https://#i', $img) ? $img : '', 'weight' => $weight, 'weightG' => $weight,
            'inventory' => 'unverified',
        ];
    }
    $out = ['variants' => $list, 'verifiedAt' => time()];
    if ($list) dtcj_cache_put($ck, $out, DTCJ_VARIANT_TTL);
    return $out + ['source' => 'cj_api'];
}

function dtcj_freight(string $country, string $zip, array $products): array {
    $ck = 'freight:' . $country . ':' . $zip . ':' . implode(',', array_map(fn($p) => $p['vid'] . 'x' . $p['quantity'], $products));
    if ($c = dtcj_cache_get($ck)) return $c + ['source' => 'cache'];
    dtcj_ip_budget();
    $d = dtcj_call('/logistic/freightCalculate', array_filter([
        'startCountryCode' => (string) dtcj_config()['cj_start_country'], 'endCountryCode' => $country,
        'zip' => $zip !== '' ? $zip : null, 'products' => $products,
    ], fn($v) => $v !== null), dtcj_token());
    $methods = [];
    foreach ((array) ($d['data'] ?? []) as $m) {
        $name = trim((string) ($m['logisticName'] ?? ''));
        $price = $m['logisticPrice'] ?? null;
        if ($name === '' || !is_numeric($price) || $price < 0) continue;
        $methods[] = ['name' => $name, 'price' => round((float) $price, 2), 'days' => (string) ($m['logisticAging'] ?? '')];
    }
    usort($methods, fn($a, $b) => $a['price'] <=> $b['price']);
    $out = ['methods' => $methods, 'checkedAt' => time(), 'message' => (string) ($d['message'] ?? '')];
    if ($methods) dtcj_cache_put($ck, $out, DTCJ_QUOTE_TTL);
    return $out + ['source' => 'cj_api'];
}

function dtcj_qty($v, int $max): ?int {
    $n = filter_var($v, FILTER_VALIDATE_INT);
    return $n !== false && $n >= 1 && $n <= $max ? $n : null;
}

function dtcj_route(string $route, string $method): never {
    try {
        if ($route === 'health') {
            $c = dtcj_config();
            dtcj_out(['key' => $c['cj_api_key'] !== '', 'curl' => function_exists('curl_init'), 'cacheWritable' => is_writable(dtcj_dir())]);
        }

        if (($route === 'variants' || $route === 'product') && $method === 'GET') {
            $pid = (string) ($_GET['pid'] ?? '');
            if (!preg_match(DTCJ_ID, $pid)) dtcj_out(['error' => 'invalid_product_id'], 400);
            $v = dtcj_variants($pid);
            if (!$v['variants']) dtcj_out(['pid' => $pid, 'error' => 'product_not_found', 'variants' => []], 404);
            dtcj_out(['pid' => $pid, 'currency' => 'USD', 'source' => $v['source'], 'stale' => false,
                'verifiedAt' => $v['verifiedAt'], 'checkedAt' => $v['verifiedAt'],
                'variantCount' => count($v['variants']), 'variants' => $v['variants']]);
        }

        if ($route === 'shipping' && $method === 'GET') {
            $pid = (string) ($_GET['pid'] ?? ''); $vid = (string) ($_GET['vid'] ?? '');
            $country = strtoupper((string) ($_GET['country'] ?? '')); $zip = trim((string) ($_GET['zip'] ?? ''));
            $qty = dtcj_qty($_GET['quantity'] ?? '', 20);
            if (!preg_match(DTCJ_ID, $pid) || !preg_match(DTCJ_ID, $vid) || !preg_match('/^[A-Z]{2}$/', $country)
                || $qty === null || !preg_match('/^[A-Za-z0-9 -]{0,12}$/', $zip)) dtcj_out(['error' => 'invalid_shipping_request'], 400);
            $variant = null;
            foreach (dtcj_variants($pid)['variants'] ?? [] as $v) if ($v['vid'] === $vid) $variant = $v;
            if (!$variant) dtcj_out(['error' => 'variant_not_found_for_product'], 404);
            $f = dtcj_freight($country, $zip, [['vid' => $vid, 'quantity' => $qty]]);
            $rates = array_map(fn($m) => ['carrier' => $m['name'], 'shippingUsd' => $m['price'], 'eta' => $m['days'],
                'indicativeTotalUsd' => round($variant['indicativeRetailUsd'] * $qty + $m['price'], 2)], $f['methods']);
            dtcj_out(['pid' => $pid, 'vid' => $vid, 'country' => $country, 'quantity' => $qty, 'zip' => $zip,
                'currency' => 'USD', 'liveQuoteWithinTTL' => true, 'source' => $f['source'], 'checkedAt' => $f['checkedAt'],
                'rates' => $rates] + ($rates ? [] : ['error' => 'no_cj_method']));
        }

        if ($route === 'shipping' && $method === 'POST') {
            $body = json_decode((string) file_get_contents('php://input', false, null, 0, 65536), true);
            $country = strtoupper((string) ($body['country'] ?? '')); $zip = trim((string) ($body['zip'] ?? ''));
            if (!preg_match('/^[A-Z]{2}$/', $country) || !preg_match('/^[A-Za-z0-9 -]{0,12}$/', $zip))
                dtcj_out(['error' => 'Choose a destination country'], 400);
            $items = array_slice(is_array($body['items'] ?? null) ? $body['items'] : [], 0, 20);
            if (!$items) dtcj_out(['error' => 'No items'], 400);
            $products = []; $unavailable = [];
            foreach ($items as $it) {
                $pid = (string) ($it['pid'] ?? ''); $vid = (string) ($it['vid'] ?? ''); $sku = (string) ($it['sku'] ?? '');
                $qty = dtcj_qty($it['qty'] ?? 1, 99) ?? 1;
                if (!preg_match(DTCJ_ID, $pid)) { $unavailable[] = $pid; continue; }
                $list = dtcj_variants($pid)['variants'] ?? [];
                $match = null;
                foreach ($list as $v) if ($vid !== '' && $v['vid'] === $vid) $match = $v;
                if (!$match && $vid === '') foreach ($list as $v) if ($sku !== '' && $v['sku'] === $sku) $match = $v;
                if (!$match && $vid === '' && $list) $match = $list[0];
                if (!$match) { $unavailable[] = $pid; continue; }
                $products[] = ['vid' => $match['vid'], 'quantity' => $qty];
            }
            if ($unavailable) dtcj_out(['country' => $country, 'currency' => 'USD', 'methods' => [], 'unavailable' => $unavailable,
                'error' => 'No CJ variant found for ' . implode(', ', $unavailable)]);
            $f = dtcj_freight($country, $zip, $products);
            dtcj_out(['country' => $country, 'currency' => 'USD', 'methods' => $f['methods'], 'checkedAt' => $f['checkedAt']]
                + ($f['source'] === 'cache' ? ['cached' => true] : [])
                + ($f['methods'] ? [] : ['error' => $f['message'] !== '' ? 'No shipping method: ' . $f['message'] : 'No shipping method to this country']));
        }

        dtcj_out(['error' => 'not_found'], 404);
    } catch (RuntimeException $e) {
        $code = $e->getMessage();
        $status = ['cj_not_configured' => 503, 'php_curl_missing' => 503, 'qps_wait' => 429][$code] ?? 502;
        dtcj_out(['error' => in_array($code, ['cj_not_configured', 'php_curl_missing', 'qps_wait', 'supplier_auth_failed'], true) ? $code : 'supplier_unavailable'], $status);
    }
}
