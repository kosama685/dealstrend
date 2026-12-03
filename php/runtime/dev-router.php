<?php // Local preview only: php -S localhost:8000 dev-router.php  (mimics .htaccess; Apache/LiteSpeed use .htaccess)
$p = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (str_starts_with($p, '/_pack/') || str_starts_with($p, '/_cache/') || preg_match('#^/(dt-config(\.sample)?|cj-api)\.php$#', $p)) { http_response_code(403); return true; }
if ($p !== '/' && is_file($_SERVER['DOCUMENT_ROOT'] . $p)) return false;
require $_SERVER['DOCUMENT_ROOT'] . '/index.php';
