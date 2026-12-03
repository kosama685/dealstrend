import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { countArticleWords } from './blog-quality.mjs';

const origin = 'https://dealstrend.com';
const tags = new Set('h1 h2 h3 p ul li strong blockquote a table caption thead tbody tr th td div span'.split(' '));
const colors = new Set('#14213D #0B1428 #FF6B35 #0F172A #64748B #E2E8F0 #EEF1F6 #F7F8FA #FFEDE5 #C0392B #FFFFFF'.split(' '));
const wordCount = text => (String(text).match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []).length;
const plain = html => String(html).replace(/<[^>]*>/g, ' ').replace(/&[a-zA-Z0-9#]+;/g, ' ').replace(/\s+/g, ' ').trim();

export function loadMasterPosts(root) {
  const feedPath = join(root, 'editorial', 'feed.json');
  const feed = JSON.parse(readFileSync(feedPath, 'utf8'));
  if (!Array.isArray(feed.posts) || feed.posts.length === 0 || feed.count !== feed.posts.length) {
    throw Error('Master blog feed is empty or its post count is wrong');
  }
  const dates = new Map(feed.posts.map(post => [post.slug, Date.parse(post.date)]));
  const seen = new Set();
  return feed.posts.map(post => {
    const fail = message => { throw Error(`Master blog ${post.slug || '(missing slug)'}: ${message}`); };
    const { slug, content_html: html, primary_keyword: primary } = post;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug || '') || seen.has(slug)) fail('invalid or duplicate slug');
    seen.add(slug);
    if (post.canonical !== `${origin}/b/${slug}.html`) fail('canonical mismatch');
    if (!Number.isFinite(Date.parse(post.date)) || !/T\d\d:\d\d:\d\d[+-]\d\d:\d\d$/.test(post.date)) fail('invalid scheduled timestamp');
    if (!html || countArticleWords(html) < 2000 || countArticleWords(html) > 3000) fail('body must contain 2,000–3,000 visible words');
    const h1 = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
    if (h1.length !== 1 || !primary || !plain(h1[0][1]).toLowerCase().includes(primary.toLowerCase())) fail('exactly one H1 with the primary keyword is required');
    const quick = html.match(/>Quick answer<\/span>[\s\S]*?<strong\b[^>]*>([\s\S]*?)<\/strong>/i);
    if (!quick || wordCount(plain(quick[1])) < 40 || wordCount(plain(quick[1])) > 60 || !plain(quick[1]).toLowerCase().includes(primary.toLowerCase())) fail('invalid 40–60 word Quick Answer');
    const faq = post.schema?.faq?.mainEntity || [];
    if (faq.length < 5 || faq.length > 8 || faq.some(item => wordCount(item.acceptedAnswer?.text) < 40 || wordCount(item.acceptedAnswer?.text) > 80)) fail('invalid FAQ answers');
    if (!faq.some(item => `${item.name} ${item.acceptedAnswer?.text}`.toLowerCase().includes(primary.toLowerCase()))) fail('primary keyword missing from FAQs');
    if (!Array.isArray(post.tags) || post.tags.length < 15 || post.tags.length > 25) fail('invalid tag count');
    if (!Array.isArray(post.secondary_keywords) || post.secondary_keywords.length < 5 || post.secondary_keywords.length > 10) fail('invalid secondary keywords');
    if (!Array.isArray(post.long_tail_keywords) || post.long_tail_keywords.length !== 5) fail('five long-tail keywords are required');
    const usedTags = [...html.matchAll(/<\/?([a-z][a-z0-9]*)\b/gi)].map(match => match[1].toLowerCase());
    if (usedTags.some(tag => !tags.has(tag))) fail('disallowed HTML tag');
    const usedColors = [...html.matchAll(/#[0-9a-fA-F]{6}\b/g)].map(match => match[0].toUpperCase());
    if (usedColors.some(color => !colors.has(color))) fail('disallowed article color');
    const links = [...new Set([...html.matchAll(/href="([^"]+)"/g)].map(match => match[1]))];
    const internal = links.filter(link => link.startsWith('/') || link.startsWith(`${origin}/`));
    const external = links.filter(link => /^https?:\/\//.test(link) && !link.startsWith(`${origin}/`));
    if (internal.length < 6 || internal.length > 12 || external.length < 3 || external.length > 6) fail('invalid internal or external link count');
    for (const link of internal) {
      const path = link.startsWith(origin) ? new URL(link).pathname : link.split('?')[0];
      const related = path.match(/^\/b\/([a-z0-9-]+)\.html$/);
      if (related && (!dates.has(related[1]) || dates.get(related[1]) > Date.parse(post.date))) fail(`link to unavailable guide: ${path}`);
    }
    if ((html.match(/role="img"/g) || []).length < 2) fail('category and channel photographs are required');
    for (const image of [post.images?.category, post.images?.featured]) {
      if (!image?.alt || !image?.url?.startsWith(`${origin}/assets/img/blog/`)) fail('invalid category or channel photograph');
      const local = join(root, new URL(image.url).pathname.slice(1));
      if (!existsSync(local) || !html.includes(image.url)) fail(`photograph missing from article or checkout: ${image.url}`);
    }
    const body = html.replace(/<h1\b[^>]*>[\s\S]*?<\/h1>\s*/i, '');
    return {
      slug,
      title: post.title,
      description: post.meta_description,
      publish: post.date.slice(0, 10),
      publishAt: post.date,
      updated: (post.updated_at || post.date).slice(0, 10),
      author: 'Deals Trend team',
      category: post.categories?.[1] || 'Shopping guides',
      tags: post.tags,
      image: post.images.category.url,
      imageAlt: post.images.category.alt,
      body,
      master: true,
    };
  });
}
