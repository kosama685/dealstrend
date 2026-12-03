<?php
declare(strict_types=1);

/** Point the site's CJ calls at this package's own /api/cj/ (cj-api.php): sastamilaga.com only answers its own domain. */
function cj_local(string $data, string $base): string {
    if (!str_contains($data, 'sastamilaga.com/api/cj/') && !str_contains($data, 'sastamilaga-cj-shipping.')) return $data;
    $data = str_replace(["new URL('https://sastamilaga.com/api/cj/", 'new URL("https://sastamilaga.com/api/cj/'],
        ["new URL(location.origin+'" . $base . "/api/cj/", 'new URL(location.origin+"' . $base . '/api/cj/'], $data);
    $data = str_replace('https://sastamilaga.com/api/cj/', $base . '/api/cj/', $data);
    return preg_replace("#(cj(?:Shipping|Image)Worker:\s*)'https://sastamilaga-cj-shipping\.[a-z0-9-]+\.workers\.dev'#",
        '$1location.origin+' . var_export($base, true), $data);
}
