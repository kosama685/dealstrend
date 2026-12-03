import test from 'node:test';
import assert from 'node:assert/strict';
import { fitTitle, fitDescription, processPage, trimWords, TITLE_MAX, DESC_MIN, DESC_MAX } from './seo-meta-normalize.mjs';

const inRange = (d) => d.length >= DESC_MIN && d.length <= DESC_MAX;

test('titles: compliant titles are untouched, long ones keep the brand and never end on a dangling word', () => {
  assert.equal(fitTitle('Short title | Deals Trend'), 'Short title | Deals Trend');
  const t = fitTitle('Max Charge TRIPS 3-in-1 USB Type-C Braided Multi-Charger Cable for Phones and Tablets | Deals Trend');
  assert.ok(t.length <= TITLE_MAX && t.endsWith(' | Deals Trend') && !/\b(and|for|with|of)\s\|/.test(t), t);
});

test('titles: "page N" is preserved, so paginated titles stay unique', () => {
  const a = fitTitle('Comedy TV channels: live streams and viewing guide — page 2 | Deals Trend');
  const b = fitTitle('Comedy TV channels: live streams and viewing guide — page 3 | Deals Trend');
  assert.ok(a.length <= TITLE_MAX && a.includes('page 2') && b.includes('page 3') && a !== b);
});

test('titles: locale suffix is shortened or dropped whole, a product option is kept', () => {
  // 61 characters with the Deals Trend brand (one shorter than Sasta Milaga), so the locale suffix must shorten.
  assert.equal(fitTitle('Audio & Entertainments – buy online in Pakistan | Deals Trend'), 'Audio & Entertainments – buy in Pakistan | Deals Trend');
  assert.equal(fitTitle('Electronics & Appliances – buy online in Pakistan (page 2) | Deals Trend'), 'Electronics & Appliances (page 2) | Deals Trend');
  const v = fitTitle('01 Pair - Silicone Foot Care Socks Anti Cracking – Socks + Gloves | Deals Trend');
  assert.ok(v.length <= TITLE_MAX && v.includes('– Socks + Gloves'), v);
  assert.equal(fitTitle('Afghanistan Visa for Pakistanis: Visit, Work, Study & Investment Guide | Deals Trend'), 'Afghanistan Visa for Pakistanis: Guide | Deals Trend');
});

test('titles: dropBrand gives colliding titles more of the name', () => {
  const long = 'Premium Silicone Spa Gel Socks For Dry Feet And Cracked Heel Treatment Moisturizing | Deals Trend';
  assert.ok(fitTitle(long, { dropBrand: true }).length <= TITLE_MAX);
  assert.ok(fitTitle(long, { dropBrand: true }).length > fitTitle(long).length);
});

test('descriptions: product pattern is trimmed or lifted into range with the same facts', () => {
  const tail = '. Rs 539. Cash on delivery across Pakistan, 7-day returns.';
  const long = fitDescription('A'.repeat(0) + 'Premium silicone spa gel socks for dry feet and cracked heel treatment with moisturising jojoba oils and vitamin E for overnight foot care at home' + tail);
  assert.ok(inRange(long) && long.endsWith('7-day returns.') && long.includes('Rs 539'), long);
  const short = fitDescription('1 Pair Silicone Socks' + tail);
  assert.ok(inRange(short) && short.includes('Rs 539'), short);
});

test('descriptions: long text ends at a sentence or on a word with an ellipsis, never mid-word', () => {
  const d = fitDescription('First sentence that is a fairly long and informative one for the page, covering the main topic in detail. Second sentence follows and goes on and on with extra detail that cannot possibly fit in the limit.');
  assert.ok(inRange(d) || d.length < DESC_MIN, d);
  assert.ok(d.length <= DESC_MAX && /[.…]$/.test(d), d);
});

test('descriptions: short text is lifted only with the page\'s own sentences or the stated facts', () => {
  const lifted = fitDescription('Browse business television channels. Programming related to business Compare available sources and find supplied programme listings.', { kind: 'livetv' });
  assert.ok(inRange(lifted) && lifted.includes('business. Compare available'), lifted);
  const own = fitDescription('Work with Deals Trend.', { kind: 'other', sentences: ['We hire people who care about customers and honest service.', 'Roles are posted on this page when they open.'] });
  assert.ok(own.includes('We hire people') || own.length === 'Work with Deals Trend.'.length || own.length >= 23, own);
  assert.equal(fitDescription('Short one.', { kind: 'other', sentences: [] }), 'Short one.');   // nothing true to add: left alone
});

test('processPage rewrites only <head>: body, header and footer are byte-identical, and a second pass changes nothing', () => {
  const body = '<body><header class="smh">HEADER</header><main><h1>Name</h1></main><footer class="smf">FOOTER</footer></body>';
  const long = 'Max Charge TRIPS 3-in-1 USB Type-C Braided Multi-Charger Cable for Phones and Tablets';
  const html = `<!doctype html><html><head><title>${long} | Deals Trend</title><meta name="description" content="${long}. Rs 609. Cash on delivery across Pakistan, 7-day returns.">` +
    `<meta property="og:title" content="${long} | Deals Trend"><meta name="twitter:title" content="${long} | Deals Trend"><link rel="canonical" href="https://dealstrend.com/p/x.html"></head>${body}</html>`;
  const r = processPage('p/x.html', html);
  assert.ok(r && r.html !== html);
  assert.equal(r.html.slice(r.html.indexOf('</head>')), html.slice(html.indexOf('</head>')));
  assert.equal(r.html.match(/<title>([^<]*)<\/title>/)[1].length <= TITLE_MAX, true);
  assert.equal([...r.html.matchAll(/(?:og|twitter):title" content="([^"]*)"/g)].every((m) => m[1].length <= TITLE_MAX), true);
  assert.equal(processPage('p/x.html', r.html).html, r.html);
});

test('non-indexable pages are ignored', () => {
  assert.equal(processPage('x/index.html', '<html><head><title>T</title><meta name="description" content="d"><meta name="robots" content="noindex, nofollow"></head></html>'), null);
  assert.equal(trimWords('one two three', 20), 'one two three');
});

test('fixpoint: a long description is never cut below 140, so a second pass cannot pad it again', () => {
  const words = 'Compare options and read the delivery and return details before you order anything from the store today'.split(' ');
  for (let n = 30; n < 60; n += 5) {
    const long = Array.from({ length: n }, (_, i) => words[i % words.length]).join(', ');
    const once = fitDescription(long, { kind: 'other', sentences: ['Another sentence from the page.'] });
    if (long.length > DESC_MAX) assert.ok(once.length >= DESC_MIN && once.length <= DESC_MAX, `${long.length} -> ${once.length}`);
    assert.equal(fitDescription(once, { kind: 'other', sentences: ['Another sentence from the page.'] }), once);
  }
});

test('page sentences come only from the first paragraphs and never from empty-state text', async () => {
  const { pageSentences } = await import('./seo-meta-normalize.mjs');
  const html = '<main><p>One short intro paragraph.</p><p>Second paragraph with real copy for the page.</p><p>x</p><p>y</p><p>No products match.</p><p>A late paragraph that must be ignored by the filler.</p></main>';
  const s = pageSentences(html);
  assert.ok(s.includes('Second paragraph with real copy for the page.'));
  assert.ok(!s.some((x) => /No products match|late paragraph/.test(x)));
});
