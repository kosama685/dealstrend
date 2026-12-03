import test from 'node:test';
import assert from 'node:assert/strict';
import {countArticleWords,classifyArticle} from './blog-quality.mjs';
const today='2026-12-01',legacy=new Set(['old']),previous=new Set(['old','new-live']);
const decide=(slug,words,publish=today)=>classifyArticle({slug,words,publish,today,legacy,previous});
test('counts substantive words and ignores template, script, hidden elements and attributes',()=>{
 assert.equal(countArticleWords('<h1>Title not counted</h1><h2>Useful guide</h2><p>One two three</p><script>fake extra words</script><nav>nav words</nav><div hidden>hidden words</div><p title="fake fake">Four &amp; five</p>'),7);
});
test('exact minimum and maximum pass',()=>{for(const n of [2000,2500,3000])assert.equal(decide('new',n).publishable,true)});
test('short and oversized due drafts do not publish',()=>{for(const n of [0,52,1999,3001])assert.equal(decide('new',n).status,'due-needs-expansion')});
test('future short drafts remain visible to editorial QA but are not published',()=>assert.equal(decide('new',67,'2026-12-07').status,'scheduled-needs-expansion'));
test('future valid drafts never publish early',()=>assert.deepEqual(decide('new',2400,'2026-12-07'),{status:'scheduled-ready',publishable:false}));
test('already-published legacy short articles keep their existing URLs',()=>assert.equal(decide('old',69).publishable,true));
test('a non-legacy published article cannot regress to a short body',()=>assert.equal(decide('new-live',100).status,'published-regression'));
test('legacy allowlist cannot exempt an unpublished slug',()=>assert.equal(classifyArticle({slug:'old',words:100,publish:today,today,legacy,previous:new Set()}).publishable,false));
