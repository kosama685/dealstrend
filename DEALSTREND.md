# Deals Trend — clone notes and go-live checklist

This repository is a full copy of the Sasta Milaga static platform (`kosama685/sastamilaga`), rebranded for
**https://dealstrend.com**. Every page, section, tool, data file and CI check was copied; this file lists
what changed and what you must do before the domain serves it.

## What changed from Sasta Milaga

| Area | Deals Trend |
|---|---|
| Domain | `sastamilaga.com` → `dealstrend.com` in pages, canonicals, hreflang, Open Graph, JSON-LD, sitemaps, feeds, `robots.txt`, `llms.txt`, tools and tests. `CNAME` = `dealstrend.com`. |
| Brand | "Sasta Milaga" → "Deals Trend" (also `SastaMilaga`, `SASTA MILAGA`, Urdu "سستا ملے گا" → "ڈیلز ٹرینڈ"). |
| Logos | `assets/brand/*`, `sasta-milaga-logo-final.{png,jpg}`, `final-final.jpg`, `fav.png`, `favicon.ico`, PWA icons, `og-default-1200x630.jpg`: new navy/orange DealsTrend lockup (trend-arrow mark + wordmark). File names are unchanged so no reference breaks. |
| Brand colours | Midnight Navy `#14213D` (primary, headings, nav, primary buttons), dark navy `#0B1428`, Vibrant Orange `#FF6B35` (accents, badges), Gold `#F5B942` (highlights), page background `#F7F8FA`, text `#0F172A`, muted `#64748B`, lines `#E2E8F0`. Every leftover green-hue colour was moved to the navy hue; WhatsApp green is kept. |
| Typography | Headings: Plus Jakarta Sans; body: Inter. Both self-hosted in `assets/fonts/` (no Google Fonts request). |
| Tagline | "Discover More. Save More." (hero eyebrow, header sub-line, OG image). The Urdu/other-language translation of the old header line no longer matches, so that line shows in English until `data/i18n` is updated. |

**Contrast note:** white text on `#FF6B35` is 2.8:1, below WCAG AA (4.5:1). Primary buttons therefore stay navy; use orange for badges, icons and large text, or darken it to `#C2410C` for text-bearing buttons.
| SEO copy | `tools/dealstrend-meta-variant.mjs` rewrites product and category titles/descriptions so they differ from the Sasta Milaga copy (about 93% of 20,440 pages). It runs in the Pages deploy before the SEO gate. |
| Mirror | `kosama685.github.io/sastamilaga` → `kosama685.github.io/dealstrend`. |

## Shared with Sasta Milaga (on purpose)

Orders and back-office stay on the Sasta Milaga systems:

- WhatsApp `923343582295` / `966510451995`, PayPal `osamakhancv@gmail.com`, Formspree form `xwvzzjdl`, email `info@sastamilaga.com`.
- WordPress origin and REST APIs (`https://sastamilaga.com/wp-json/...`), `wp-content` assets, `/my-account/`.
- Cloudflare Workers (`*.workers.dev`), `travel-api.sastamilaga.com`, `/api/cj/*`, `/api/catalog-facets/*`, `/api/paypal/*`.

Client scripts (`app.js`, `assets/js/*.js`) call these with absolute `https://sastamilaga.com/...` URLs. The
WordPress APIs answer `Access-Control-Allow-Origin: https://dealstrend.com` with credentials (checked 2026-12-03).

**Limits of a cross-domain backend:** features that rely on the WordPress session cookie (live Woo cart
handoff, account login, CSRF-protected `gdcs` context) send third-party cookies, which Safari and many browsers
block. The static cart, WhatsApp ordering and Formspree cash-on-delivery checkout do not depend on them and work.
To make the live cart work fully, the WordPress site must also serve `dealstrend.com` (or a `api.dealstrend.com`
subdomain on the same registrable domain).

`/api/*` paths served by Cloudflare route rules on the `sastamilaga.com` zone only respond on that zone; they are
called there directly.

## Disabled workflows

`.github/workflows-disabled/` holds the 26 workflows that need Cloudflare, WordPress, Merchant SFTP, PayPal, CJ or
travel secrets. GitHub does not run files there. They were moved so this repository can never redeploy the
Sasta Milaga Workers, routes or WordPress. The Worker sources in `workers/` now carry `dealstrend.com` routes but
keep the Sasta Milaga Worker **names**: rename `name =` in each `wrangler.toml` before deploying any of them on a
Deals Trend Cloudflare account, or you will overwrite the Sasta Milaga Workers.

## Go-live checklist

1. **Back up the current dealstrend.com.** It is a different PHP app on a LiteSpeed host with customer accounts
   (`/my-account/`) and sessions. Export its database and files before DNS moves; this repository does not
   contain it.
2. **GitHub Pages.** Settings → Pages → Source: *GitHub Actions*; custom domain `dealstrend.com`; enforce HTTPS.
   Pages on a **private** repository needs GitHub Pro/Team; on a free plan make the repository public or upgrade.
3. **DNS for dealstrend.com** (at the registrar or Cloudflare):
   - `A` `@` → `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - `CNAME` `www` → `kosama685.github.io`
4. Run **Deploy static content to Pages** from the Actions tab (or push to `main`).
5. **Search Console / Merchant Center / Analytics.** Verify `dealstrend.com`, submit `https://dealstrend.com/sitemap.xml`.
   Pages still carry the Sasta Milaga Google tag, Clarity and Meta domain-verification IDs; replace them with
   Deals Trend properties if you want separate reporting (`tools/verify-google-tag.mjs` and
   `tools/verify-meta-domain-tag.mjs` check the IDs).
6. Scheduled live probes (sitemap health, crawl, catalogue coverage) test `https://dealstrend.com`; they fail until
   step 3 is done.

## Re-syncing from Sasta Milaga later

Copy the source tree, then run the same steps used for this clone: domain/brand replacement with the protected
backend hosts above, the escaped-host fix in JS regexes, the API base rewrite in client JS, and
`node tools/dealstrend-meta-variant.mjs`.
