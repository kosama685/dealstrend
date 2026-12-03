#!/usr/bin/env node
/**
 * Read-only D1 catalogue readiness audit for Deals Trend.
 * No product publication, price edits, sitemap writes, or Merchant API submissions.
 *
 * Requires CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.
 * Override SASTA_D1_DATABASE_ID if the catalogue moves.
 * Output: artifacts/catalog-readiness.json and artifacts/catalog-readiness.md.
 */
import fs from 'node:fs/promises';

const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID || '';
const TOKEN = process.env.CLOUDFLARE_API_TOKEN || '';
const DATABASE = process.env.SASTA_D1_DATABASE_ID || 'ac28088f-6a54-4d29-8c64-821661efe88f';
if (!/^[a-f0-9]{32}$/i.test(ACCOUNT) || !TOKEN || !/^[a-f0-9-]{36}$/i.test(DATABASE)) {
  console.error('Missing Cloudflare account/token or invalid D1 database ID. No changes made.');
  process.exit(2);
}

const URL = 'https://api.cloudflare.com/client/v4/accounts/' + ACCOUNT +
  '/d1/database/' + DATABASE + '/query';

async function readOnlyQuery(sql) {
  if (!/^\s*SELECT\b/i.test(sql) || /;\s*\S/.test(sql)) {
    throw new Error('Only a single read-only SELECT statement is permitted');
  }
  const res = await fetch(URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sql }),
    signal: AbortSignal.timeout(30000)
  });
  const body = await res.json();
  if (!res.ok || !body.success || !Array.isArray(body.result) || !body.result[0]) {
    throw new Error('Cloudflare D1 read failed (HTTP ' + res.status + '); no product data changed');
  }
  return body.result[0].results || [];
}

const countsSql = [
  "SELECT 'cj' AS source, COUNT(*) AS records FROM catalog_products_cj",
  "SELECT 'woo_export' AS source, COUNT(*) AS records FROM catalog_products_woo_export",
  "SELECT 'shopify_export' AS source, COUNT(*) AS records FROM catalog_products_shopify_export",
  "SELECT 'pilot' AS source, COUNT(*) AS records FROM catalog_products_pilot"
];
const detailsSql =
  "SELECT COUNT(*) AS records, " +
  "SUM(CASE WHEN LENGTH(TRIM(COALESCE(name,'')))>0 THEN 1 ELSE 0 END) AS named, " +
  "SUM(CASE WHEN LENGTH(TRIM(COALESCE(images,'')))>0 AND TRIM(images) NOT IN ('[]','null') THEN 1 ELSE 0 END) AS has_image_field, " +
  "SUM(CASE WHEN CAST(regular_price AS REAL)>0 THEN 1 ELSE 0 END) AS positive_price, " +
  "SUM(CASE WHEN LENGTH(TRIM(COALESCE(description,'')))>=100 THEN 1 ELSE 0 END) AS description_100_plus, " +
  "SUM(CASE WHEN LENGTH(TRIM(COALESCE(short_description,'')))>0 THEN 1 ELSE 0 END) AS short_description, " +
  "SUM(CASE WHEN LENGTH(TRIM(COALESCE(seo_description_en,'')))>0 THEN 1 ELSE 0 END) AS seo_description, " +
  "SUM(CASE WHEN LENGTH(TRIM(COALESCE(in_stock,'')))>0 THEN 1 ELSE 0 END) AS stock_recorded, " +
  "SUM(CASE WHEN LOWER(TRIM(COALESCE(published,''))) IN ('1','true','publish','published') THEN 1 ELSE 0 END) AS explicitly_published, " +
  "SUM(CASE WHEN LENGTH(TRIM(COALESCE(categories,'')))>0 AND TRIM(categories) NOT IN ('[]','null') THEN 1 ELSE 0 END) AS categories_recorded " +
  "FROM catalog_products_cj";

const counts = [];
for (const sql of countsSql) {
  const rows = await readOnlyQuery(sql);
  counts.push({ source: rows[0].source, records: Number(rows[0].records) });
}
const rows = await readOnlyQuery(detailsSql);
if (rows.length !== 1) throw new Error('Unexpected D1 summary result');
const enrichmentRows = await readOnlyQuery("SELECT COUNT(*) AS reviewed_rows, SUM(CASE WHEN seo_approved=1 AND LENGTH(COALESCE(description_text,''))>=100 THEN 1 ELSE 0 END) AS sitemap_eligible FROM cj_product_enrichment");
if (enrichmentRows.length !== 1) throw new Error('Unexpected enrichment summary result');
const enrichment = {reviewed_rows: Number(enrichmentRows[0].reviewed_rows)||0, sitemap_eligible: Number(enrichmentRows[0].sitemap_eligible)||0};
const fields = Object.fromEntries(Object.entries(rows[0]).map(([k,v]) => [k, Number(v) || 0]));
const cjCount = counts.find(x => x.source === 'cj').records;
if (cjCount !== fields.records || cjCount === 0) throw new Error('Counts inconsistent: audit stopped');

// Conservative ceiling for any FUTURE approved publication pipeline. This audit
// never publishes products or submits sitemaps; a separate verified publisher is required.
const DAILY_PUBLICATION_CEILING = 100;
const editorialCandidates = enrichment.sitemap_eligible;
const publicationPlan = {
  max_new_qualified_products_per_day: DAILY_PUBLICATION_CEILING,
  editorial_candidates_not_yet_verified_indexable: editorialCandidates,
  supplier_records_pending_editorial_review: Math.max(0, cjCount - enrichment.reviewed_rows),
  live_indexable_cj_pages_created_by_this_workflow: 0,
  publication_enabled: false,
  blocked_by: [
    'The public CJ PDP renderer currently returns noindex; verify self-canonicals and indexability before enabling sitemaps.',
    'Verify product-specific price, stock, country shipping, images, variants, and working checkout independently.',
    'The static supplier snapshot sets allow_indexing=false; counts do not establish publishable offers.'
  ],
  github_api_strategy: 'No per-product GitHub writes. Use one batched commit/deployment only after a separate qualifying publisher is approved.'
};
const readyForMerchant = false; // Explicit human review: shipping, currency, live variants, checkout, policy and quota.
const audit = {
  audit_time_utc: new Date().toISOString(),
  source: 'Cloudflare D1, read-only SQL; catalog_products_cj',
  counts,
  fields,
  enrichment,
  publicationPlan,
  merchant_automatic_publish_enabled: readyForMerchant,
  sitemap_automatic_publish_enabled: false,
  readiness: 'BLOCKED_PENDING_VERIFICATION',
  reasons: [
    'The D1 source is not a verified set of active, orderable product offers.',
    'Published, stock, price currency, shipping and checkout eligibility need verification.',
    'Description and supplier-specific data are incomplete.',
    'Google Merchant Center product quota and Search Console authorization must be resolved.',
    'Do not generate public product sitemaps from raw catalogue rows.'
  ],
  notes: [
    'has_image_field means an image URL/text exists; image validity was not tested.',
    'positive_price means a numeric value greater than zero; currency and landed pricing were not verified.',
    'The counts do not establish live availability or Google indexation.'
  ]
};

const md = [
  '# Deals Trend — D1 catalogue SEO / Merchant readiness',
  '',
  'Checked: ' + audit.audit_time_utc,
  '',
  '**Status: BLOCKED_PENDING_VERIFICATION.** This audit is read-only.',
  '',
  '| Source table | Records |',
  '|---|---:|',
  ...counts.map(x => '| ' + x.source + ' | ' + x.records.toLocaleString('en-US') + ' |'),
  '',
  '## Field completeness (CJ supplier table)',
  '',
  '| Field | Rows with content / basic check passed |',
  '|---|---:|',
  ...Object.entries(fields).filter(([k]) => k !== 'records').map(([k,v]) => '| ' + k + ' | ' + v.toLocaleString('en-US') + ' |'),
  '',
  '## SEO-reviewed D1 supplier pages',
  '',
  '- Reviewed enrichment rows: ' + enrichment.reviewed_rows.toLocaleString('en-US'),
  '- Editorial enrichment candidates (not live-indexable): ' + enrichment.sitemap_eligible.toLocaleString('en-US'),
  '- Supplier records without editorial enrichment: ' + (fields.records-enrichment.reviewed_rows).toLocaleString('en-US'),
  '- Editorial screening only: seo_approved=1 and description_text length >= 100 does NOT certify checkout, public indexability, Merchant Center approval, or Google indexing.',
  '',
  '## Daily publication control (not automatic publication)',
  '',
  '- Planned maximum once fully qualified: ' + DAILY_PUBLICATION_CEILING.toLocaleString('en-US') + ' products/day.',
  '- New public CJ pages created by this audit: 0.',
  '- Current live SEO publishing status: BLOCKED — noindex renderer and missing offer/checkout verification.',
  '- GitHub API protection: do not call the Contents API for each SKU; a future publisher must batch writes and deploy once.',
  '',
  '## Blocking verification requirements',
  '',
  ...audit.reasons.map(s => '- ' + s),
  '',
  '## Important caveats',
  '',
  ...audit.notes.map(s => '- ' + s),
  '',
  'No products, feeds, sitemap URLs, Cloudflare routes or WooCommerce records were modified.',
  ''
].join('\n');

await fs.mkdir('artifacts', { recursive: true });
await fs.writeFile('artifacts/catalog-readiness.json', JSON.stringify(audit, null, 2) + '\n');
await fs.writeFile('artifacts/catalog-readiness.md', md);
if (process.env.GITHUB_STEP_SUMMARY) {
  await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, md);
}
console.log('Read-only D1 audit complete; ' + cjCount.toLocaleString('en-US') +
  ' CJ records. Status: ' + audit.readiness + '. No publication performed.');
