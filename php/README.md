# Deals Trend — PHP package (low file count)

Shared hosts (especially free ones) limit how many files an account may hold and how large one file may be.
The static site has about 26,000 files. This package serves the **same pages at the same URLs** from about
850 files:

| In the package | What it is |
|---|---|
| `index.php` | Router: finds the requested page in `_pack/` and sends it (gzip when the browser accepts it, ETag/304, 404 page). |
| `.htaccess` | Sends every request that is not a real file to `index.php`; blocks direct access to `_pack/`. |
| `_pack/b000.bin …` | All pages and data files, gzip-compressed, split so no file is over 9 MB; files over 1 MB compressed get a pack file of their own (`s000.bin` …). |
| `_pack/b000.php …` | Index for each pack file (path → offset, length, type). |
| `assets/`, `*.js`, `*.css`, images | Served directly by the web server, unchanged. |
| `dev-router.php` | Only for a local preview with `php -S`; Apache/LiteSpeed ignore it. |

**Global supplier products (451,812)** at `/global-shop/p/<id>/<slug>/` are rendered by `index.php` itself (a PHP port of
`workers/global-pdp`): name, SKU, category and photo from the packed lookup, breadcrumbs to the real category page,
8 more products from the same category, and the live price, options and cart loaded in the browser by
`assets/js/global-pdp.js`. The 573 global category pages link to 115,196 of these URLs; without the PHP route
they are 404s on any host other than the original Cloudflare setup. They stay `noindex, follow`, as on the original
site, because each is a supplier snapshot whose price and stock are only confirmed per destination.

Static pages are byte-for-byte identical to the static site (`php/smoke-test.sh` checks a random sample).
Requires PHP 8.1+ with zlib (enabled on practically every host). No database.

## Build

```bash
php -d memory_limit=4G php/build.php . ../dealstrend-php
```

Options: `--base=/subfolder` when the site is not at the domain root; `--max-bucket-mb=9` per-file limit.

Or run **Actions → Build PHP package → Run workflow** and download the `dealstrend-php` zip from the run.

## Install on a host

1. Upload the **contents** of the built folder (including `.htaccess`) to `public_html`.
2. Open the site. `/`, `/p/…html`, `/travel/`, `/live-tv/` and `/sitemap.xml` should load; a wrong URL shows the 404 page.

Local preview: `cd ../dealstrend-php && php -S localhost:8000 dev-router.php`, then open http://localhost:8000.

## What this is not

Apart from the global product route, it does not add a database, admin panel, server-side orders or logins (it does add the live CJ endpoints below): those still run on the shared
Sasta Milaga backends (WordPress REST, Workers, WhatsApp, Formspree), exactly as on the static site.
Rebuild and re-upload after the catalogue changes; the package is a snapshot of the repository at build time.

## Live CJ variations and shipping

Global product pages, the cart and checkout ask `/api/cj/*` for a product's real variations (colour, size, price,
photo) and for carrier quotes to the visitor's country. In this package `cj-api.php` answers those calls itself,
straight from the CJ Dropshipping API; the build points the site's scripts at it (`sastamilaga.com/api/cj` only
answers its own domain, so on dealstrend.com those calls were refused).

Setup (once, on the server):

1. Copy `dt-config.sample.php` to `dt-config.php` next to `index.php`.
2. Put your CJ API key in `cj_api_key` (CJ: My CJ → Authorization → API). Never commit `dt-config.php`.
3. Open `https://dealstrend.com/api/cj/health`: it must show `"key":true,"curl":true,"cacheWritable":true`.
   PHP needs the curl extension and a writable `_cache/` folder (or set `cache_dir` outside the web root).

| Endpoint | Returns |
|---|---|
| `GET /api/cj/variants?pid=` (also `/api/cj/product`) | variations with CJ price and `indicativeRetailUsd` (CJ price × `cj_markup`), cached 6 h |
| `GET /api/cj/shipping?pid=&vid=&country=&quantity=[&zip=]` | carrier rates for that exact variation, cached 1 h 55 min |
| `POST /api/cj/shipping` `{country, zip, items:[{pid, vid, sku, qty}]}` | combined cart freight, used at checkout |

CJ allows one request per second per account: calls are queued through a lock file, the access token is reused
until shortly before it expires, and a failed key is not retried for 5 minutes. Each visitor IP gets
`cj_ip_limit` live CJ calls per 10 minutes (cached answers do not count). Without a key the endpoints answer
`503 cj_not_configured` and the pages fall back to "request a quote".
