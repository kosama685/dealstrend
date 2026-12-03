#!/usr/bin/env node
// No network writes. Guard SEO, canonical identity, source provenance and performance optimization.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const text=p=>fs.readFileSync(p,'utf8');
const home=text('index.html'),faq=text('faq/index.html'),llms=text('llms.txt');
const market=text('assets/js/market.js'),supplier=JSON.parse(text('data/cj/lookup/manifest.json'));
assert.match(home, /rel="canonical" href="https:\/\/dealstrend\.com\/"/);
assert.match(home, /name="robots" content="index, follow/);
assert.match(faq, /rel="canonical" href="https:\/\/dealstrend\.com\/faq\/"/);
assert.match(faq, /Shopping FAQs: Payments/);
assert.match(llms, /^# Deals Trend/m);
assert.match(llms,/actual publication or revision date/);
assert.match(home,/id="sm-catalogue-snapshot"/);
assert.equal(supplier.allow_indexing,false,'Unverified CJ snapshot must not become indexable');
assert.equal(supplier.unique_ids,451812);
assert.ok(market.includes('if (state.country === \'PK\' && state.currency === \'PKR\') return;'), 'PKR observer must skip irrelevant reflows');
assert.equal(home.split('<h1').length-1,1,'Homepage must have one semantic H1');
assert.ok(home.includes('id="sm-shopping-answer"'),'Missing answer-first shopping content');
assert.ok(home.includes('How does online shopping at Deals Trend work?'),'Missing answer heading');
assert.ok(market.includes('mutationTimer = setTimeout'),'Background mutation throttle missing');
assert.ok(text('assets/theme/live-tv-hub.css').includes('.sltv-hero :is(h1,h2)'),'Live TV heading style lost');
assert.ok(market.includes("countryInput.addEventListener('focus', fillCountryOptions"),'Country options must hydrate only upon form use');
const worker=text('workers/faq-static/worker.js');
assert.ok(worker.includes("p!=='/faq/'"),'FAQ worker must reject unrelated URLs');
assert.ok(worker.includes('expectedTitle'),'FAQ must not return a false 200');
console.log(JSON.stringify({ok:true,homepage_canonical:'/',faq_canonical:'/faq/',llms_txt:true,cj_source_records:supplier.unique_ids,cj_snapshot_indexable:false,country_dropdown_deferred:true,default_currency_mutation_reflow_skipped:true}));
