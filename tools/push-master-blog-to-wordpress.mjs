import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';

const body = readFileSync(new URL('../editorial/feed.json', import.meta.url), 'utf8');
const feed = JSON.parse(body);
if (!Array.isArray(feed.posts) || feed.posts.length !== feed.count) throw Error('Invalid master blog feed');
console.log(`Validated blog feed: ${feed.posts.length} scheduled posts`);
if (process.argv.includes('--dry')) {
  console.log('Dry run: no WordPress request sent');
  process.exit(0);
}

const secret = process.env.SM_BLOG_SECRET;
if (!secret) throw Error('SM_BLOG_SECRET is required to sync WordPress');
const base = (process.env.WP_SITE_URL || 'https://dealstrend.com').replace(/\/+$/, '');
const timestamp = String(Math.floor(Date.now() / 1000));
const signature = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
const response = await fetch(`${base}/wp-json/sm-blog/v1/sync`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    'x-sm-timestamp': timestamp,
    'x-sm-signature': signature,
  },
  body,
  signal: AbortSignal.timeout(30000),
});
const result = await response.text();
if (!response.ok) throw Error(`WordPress blog sync failed: HTTP ${response.status} ${result.slice(0, 300)}`);
console.log(`WordPress blog sync: HTTP ${response.status} ${result.slice(0, 500)}`);
