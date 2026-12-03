<?php
/**
 * Build the Deals Trend PHP package from a checkout of this repository.
 *
 *   php php/build.php <site-dir> <out-dir> [--base=/subfolder] [--max-bucket-mb=9]
 *
 * Output (upload the contents of <out-dir> to public_html):
 *   index.php, .htaccess          router (php/runtime)
 *   cj-api.php, dt-config.sample.php  live CJ variations and shipping (/api/cj/*); key goes in dt-config.php
 *   assets/ + root static files   served directly by the web server
 *   _pack/b000.bin ... + .php     every page and data file, gzip-compressed, with per-bucket indexes
 *   _pack/meta.php                bucket count and install base path
 *
 * Every bucket stays under --max-bucket-mb (default 9) because many free hosts refuse files over 10 MB.
 */
declare(strict_types=1);

[$self, $src, $out] = array_pad($argv, 3, null);
if (!$src || !$out || !is_dir($src)) {
    fwrite(STDERR, "usage: php php/build.php <site-dir> <out-dir> [--base=/subfolder] [--max-bucket-mb=9]\n");
    exit(2);
}
$opt = [];
foreach (array_slice($argv, 3) as $a) if (preg_match('/^--([a-z-]+)=(.*)$/', $a, $m)) $opt[$m[1]] = $m[2];
$base = '/' . trim($opt['base'] ?? '', '/');
$urlBase = $base === '/' ? '' : $base;
$maxBucket = (int) (($opt['max-bucket-mb'] ?? 9) * 1024 * 1024);
$src = rtrim(realpath($src), '/\\');

// Never published: build tooling, CI, reports, backups, raw exports, server-side code for other platforms.
const SKIP_DIRS = ['.git', '.github', 'node_modules', 'tools', 'tests', 'docs', 'reports', 'backup', 'staging',
    'scripts', 'workers', 'wordpress', 'products-csv', 'server', 'integrations', 'edge', 'apps-script', 'php',
    'workflows-disabled', '.claude'];
const SKIP_ROOT_FILES = ['README.md', 'DEALSTREND.md', 'SETUP-GUIDE.md', 'Code.gs', 'app.txt', 'CNAME',
    'package.json', 'package-lock.json', '.gitignore', '.nojekyll'];
// Kept as real files so the web server sends them without PHP.
const DIRECT_EXT = ['css', 'js', 'mjs', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'ico', 'avif', 'woff2', 'woff',
    'ttf', 'mp4', 'webm', 'pdf', 'webmanifest'];
const DIRECT_MAX = 2 * 1024 * 1024;   // larger files are packed (gzip) so no uploaded file exceeds the host limit
const SOLO_MIN = 1024 * 1024;         // packed entries this large get a pack file of their own
const MIME = ['html' => 'text/html; charset=utf-8', 'htm' => 'text/html; charset=utf-8', 'json' => 'application/json',
    'xml' => 'application/xml; charset=utf-8', 'txt' => 'text/plain; charset=utf-8', 'md' => 'text/markdown; charset=utf-8',
    'csv' => 'text/csv; charset=utf-8', 'm3u' => 'audio/x-mpegurl', 'm3u8' => 'application/vnd.apple.mpegurl',
    'xsl' => 'text/xsl', 'rss' => 'application/rss+xml', 'atom' => 'application/atom+xml', 'js' => 'text/javascript',
    'css' => 'text/css', 'svg' => 'image/svg+xml', 'webmanifest' => 'application/manifest+json', 'mjs' => 'text/javascript',
    'png' => 'image/png', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'webp' => 'image/webp', 'gif' => 'image/gif',
    'ico' => 'image/x-icon', 'avif' => 'image/avif', 'woff2' => 'font/woff2', 'mp4' => 'video/mp4', 'pdf' => 'application/pdf'];

require __DIR__ . '/cj-rewrite.php';

function rrmdir(string $d): void {
    if (!is_dir($d)) return;
    foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($d, FilesystemIterator::SKIP_DOTS),
        RecursiveIteratorIterator::CHILD_FIRST) as $f) $f->isDir() ? rmdir($f->getPathname()) : unlink($f->getPathname());
    rmdir($d);
}

$files = [];
$it = new RecursiveIteratorIterator(new RecursiveCallbackFilterIterator(
    new RecursiveDirectoryIterator($src, FilesystemIterator::SKIP_DOTS),
    function (SplFileInfo $f) use ($src) {
        if (!$f->isDir()) return true;
        $rel = substr($f->getPathname(), strlen($src) + 1);
        return !in_array($f->getFilename(), SKIP_DIRS, true) && !str_starts_with($rel, '.');
    }));
foreach ($it as $f) {
    $rel = str_replace('\\', '/', substr($f->getPathname(), strlen($src) + 1));
    if (!str_contains($rel, '/') && (in_array($rel, SKIP_ROOT_FILES, true) || str_starts_with($rel, '.'))) continue;
    if (str_ends_with($rel, '.php')) continue;                 // no server code from the static tree
    $files[] = $rel;
}
sort($files, SORT_STRING);

if (is_dir($out)) rrmdir($out);
mkdir("$out/_pack", 0755, true);

// Pack everything that is not served directly.
$packed = [];
$direct = 0;
$raw = 0;
foreach ($files as $rel) {
    $ext = strtolower(pathinfo($rel, PATHINFO_EXTENSION));
    $bytes = filesize("$src/$rel");
    if ((in_array($ext, DIRECT_EXT, true) || str_starts_with($rel, 'assets/')) && $bytes <= DIRECT_MAX) {
        @mkdir(dirname("$out/$rel"), 0755, true);
        if (in_array($ext, ['js', 'mjs', 'html', 'json'], true)) file_put_contents("$out/$rel", cj_local(file_get_contents("$src/$rel"), $urlBase));
        else copy("$src/$rel", "$out/$rel");
        $direct++;
        continue;
    }
    $data = file_get_contents("$src/$rel");
    if (in_array($ext, ['js', 'mjs', 'html', 'htm', 'json'], true)) $data = cj_local($data, $urlBase);
    $raw += strlen($data);
    $mime = MIME[$ext] ?? ((preg_match('//u', $data) && !str_contains($data, "\0")) ? 'text/plain; charset=utf-8' : 'application/octet-stream');
    $packed[$rel] = [gzencode($data, 9), $mime, substr(hash('xxh128', $data), 0, 20)];
}

// Related-product lists for the global product pages (index.php dt_gpdp): first 12 items of each supplier category.
$manifestJs = @file_get_contents("$src/data/cj/manifest.js");
if ($manifestJs) {
    $m = json_decode(substr($manifestJs, strpos($manifestJs, '{'), strrpos($manifestJs, '}') - strpos($manifestJs, '{') + 1), true);
    $groups = [];
    foreach ($m['groups'] ?? [] as $g) $groups[$g['n']] = ['n' => $g['n'], 's' => $g['s']];
    foreach ($m['cats'] ?? [] as $cat) {
        $js = @file_get_contents("$src/data/cj/c/{$cat['s']}.js");
        if (!$js || !preg_match('/^SM_CJ_SHARD\("[^"]+",(\[[\s\S]*\])\);\s*$/', $js, $mm)) continue;
        $rows = array_slice(json_decode($mm[1], true) ?: [], 0, 12);
        $items = array_map(fn($r) => [strtoupper((string) $r[0]), (string) $r[2], (string) ($r[5] ?? '')], $rows);
        $json = json_encode(['group' => $groups[$cat['g'] ?? ''] ?? null, 'items' => $items], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        $packed["_gpdp/related/{$cat['s']}.json"] = [gzencode($json, 9), 'application/json', substr(hash('xxh128', $json), 0, 20)];
    }
}

// Large entries get their own pack file; the rest are hashed into buckets.
$solo = array_filter($packed, fn($p) => strlen($p[0]) >= SOLO_MIN);
foreach ($solo as $rel => $p) if (strlen($p[0]) > $maxBucket) {
    fwrite(STDERR, sprintf("%s is %.1f MB compressed, over the %.1f MB per-file limit\n", $rel, strlen($p[0]) / 1048576, $maxBucket / 1048576));
    exit(1);
}
$small = array_diff_key($packed, $solo);
$total = array_sum(array_map(fn($p) => strlen($p[0]), $packed));
$smallTotal = array_sum(array_map(fn($p) => strlen($p[0]), $small));
$buckets = max(16, (int) ceil($smallTotal / ($maxBucket * 0.7)));
for (;; $buckets = (int) ceil($buckets * 1.25)) {
    $size = array_fill(0, $buckets, 0);
    foreach ($small as $rel => $p) $size[(int) sprintf('%u', crc32($rel)) % $buckets] += strlen($p[0]);
    if (max($size) <= $maxBucket) break;
}

$bin = [];
$idx = array_fill(0, $buckets, []);
for ($b = 0; $b < $buckets; $b++) $bin[$b] = fopen(sprintf('%s/_pack/b%03d.bin', $out, $b), 'wb');
$n = 0;
foreach ($packed as $rel => [$gz, $mime, $etag]) {
    $b = (int) sprintf('%u', crc32($rel)) % $buckets;
    if (isset($solo[$rel])) {
        $file = sprintf('s%03d', $n++);
        file_put_contents("$out/_pack/$file.bin", $gz);
        $idx[$b][$rel] = [$file, 0, strlen($gz), $mime, $etag];
    } else {
        $idx[$b][$rel] = [sprintf('b%03d', $b), ftell($bin[$b]), strlen($gz), $mime, $etag];
        fwrite($bin[$b], $gz);
    }
}
for ($b = 0; $b < $buckets; $b++) {
    fclose($bin[$b]);
    file_put_contents(sprintf('%s/_pack/b%03d.php', $out, $b), "<?php\nreturn " . var_export($idx[$b], true) . ";\n");
}
file_put_contents("$out/_pack/meta.php", "<?php\nreturn " . var_export([
    'buckets' => $buckets, 'base' => $base === '/' ? '' : $base, 'pages' => count($packed), 'built' => gmdate('c'),
], true) . ";\n");
copy(__DIR__ . '/runtime/index.php', "$out/index.php");
copy(__DIR__ . '/runtime/.htaccess', "$out/.htaccess");
copy(__DIR__ . '/runtime/dev-router.php', "$out/dev-router.php");
copy(__DIR__ . '/runtime/cj-api.php', "$out/cj-api.php");
copy(__DIR__ . '/runtime/dt-config.sample.php', "$out/dt-config.sample.php");
file_put_contents("$out/_pack/.htaccess", "Require all denied\nDeny from all\n");

$largest = 0;
foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($out, FilesystemIterator::SKIP_DOTS)) as $f) $largest = max($largest, $f->getSize());
$count = iterator_count(new RecursiveIteratorIterator(new RecursiveDirectoryIterator($out, FilesystemIterator::SKIP_DOTS)));
printf("{\"source_files\":%d,\"packed\":%d,\"direct\":%d,\"buckets\":%d,\"raw_mb\":%.1f,\"packed_mb\":%.1f,\"largest_bucket_mb\":%.2f,\"solo\":%d,\"largest_file_mb\":%.2f,\"output_files\":%d}\n",
    count($files), count($packed), $direct, $buckets, $raw / 1048576, $total / 1048576, max($size) / 1048576, count($solo), $largest / 1048576, $count);
