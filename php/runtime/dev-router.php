<?php // Local preview only: php -S localhost:8000 dev-router.php  (mimics .htaccess; Apache/LiteSpeed use .htaccess)
$p = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (str_starts_with($p, '/_pack/')) { http_response_code(403); return true; }
if ($p !== '/' && is_file($_SERVER['DOCUMENT_ROOT'] . $p)) return false;
require $_SERVER['DOCUMENT_ROOT'] . '/index.php';
