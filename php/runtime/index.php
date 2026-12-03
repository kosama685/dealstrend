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

/** Index entry for one packed path: [offset, length, mime, etag] or null. */
function dt_lookup(string $key): ?array {
    static $cache = [];
    $b = (int) sprintf('%u', crc32($key)) % dt_meta()['buckets'];
    $idx = $cache[$b] ??= require PACK_DIR . sprintf('/b%03d.php', $b);
    return isset($idx[$key]) ? [$b, ...$idx[$key]] : null;
}

function dt_send(array $hit, int $status = 200): never {
    [$b, $off, $len, $mime, $etag] = $hit;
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
    $fh = fopen(PACK_DIR . sprintf('/b%03d.bin', $b), 'rb');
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

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method !== 'GET' && $method !== 'HEAD') {
    http_response_code(405);
    header('Allow: GET, HEAD');
    exit;
}

$path = rawurldecode((string) parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH));
$base = rtrim(dt_meta()['base'], '/');                      // '' when installed at the domain root
if ($base !== '' && str_starts_with($path, $base)) $path = substr($path, strlen($base));
$key = ltrim($path, '/');
if (str_contains($key, '..') || str_contains($key, "\0")) { http_response_code(400); exit; }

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
