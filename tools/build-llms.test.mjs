import test from 'node:test';
import assert from 'node:assert/strict';
import { htmlToMarkdown, resolveLink, addAlternate, decode } from './build-llms.mjs';

const exists = (rel) => ['about/index.html', 'c/home-and-living.html'].includes(rel);
const PAGE = 'https://dealstrend.com/faq/';

test('headings, lists, emphasis and tables convert; scripts, forms and nav are dropped', () => {
  const md = htmlToMarkdown('<nav>Home</nav><h1>Title</h1><p>Hi <strong>there</strong>, friend.</p><ul><li>One</li><li>Two</li></ul><script>x()</script><form><input></form><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>', PAGE, exists);
  assert.equal(md, '# Title\n\nHi **there**, friend.\n\n- One\n- Two\n\n| A | B |\n| --- | --- |\n| 1 | 2 |');
});

test('links are kept only when they resolve to a file in the repository', () => {
  assert.equal(resolveLink('../about/', PAGE, exists), 'https://dealstrend.com/about/');
  assert.equal(resolveLink('/c/home-and-living.html?x=1#y', PAGE, exists), 'https://dealstrend.com/c/home-and-living.html');
  assert.equal(resolveLink('/missing/', PAGE, exists), '');
  assert.equal(resolveLink('/shop/', PAGE, () => true), '');
  assert.equal(resolveLink('/#/global/p/1', PAGE, () => true), '');
  assert.equal(resolveLink('https://example.com/a', PAGE, exists), 'https://example.com/a');
  assert.equal(htmlToMarkdown('<p><a href="/missing/">gone</a> and <a href="/about/">about</a></p>', PAGE, exists), 'gone and [about](https://dealstrend.com/about/)');
});

test('the markdown alternate link is inserted once, after the canonical, and updated in place', () => {
  const html = '<head><link rel="canonical" href="https://dealstrend.com/faq/"></head><body><header>H</header><footer>F</footer></body>';
  const once = addAlternate(html, 'https://dealstrend.com/faq.md');
  assert.equal(addAlternate(once, 'https://dealstrend.com/faq.md'), once);
  assert.equal(once.match(/type="text\/markdown"/g).length, 1);
  assert.equal(once.replace(/\n<link rel="alternate" type="text\/markdown"[^>]*>/, ''), html); // header and footer untouched
});

test('entities decode', () => assert.equal(decode('Rs&nbsp;5,000 &amp; &#x41;&#66;'), 'Rs 5,000 & AB'));
