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

Pages are byte-for-byte identical to the static site (`php/smoke-test.sh` checks a random sample).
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

It does not add a database, admin panel, server-side orders or logins: those still run on the shared
Sasta Milaga backends (WordPress REST, Workers, WhatsApp, Formspree), exactly as on the static site.
Rebuild and re-upload after the catalogue changes; the package is a snapshot of the repository at build time.
