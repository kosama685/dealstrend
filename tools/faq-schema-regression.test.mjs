import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const script=fileURLToPath(new URL('./enhance-faq-schema.mjs',import.meta.url));
test('regenerate factual FAQ from latest catalogue and TV counts, without duplicate schema or false local fees',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'sasta-faq-'));
 try{
  const write=(rel,body)=>{const f=path.join(root,rel);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,body);return f;};
  const page=(name,body)=>'<html><head></head><body><main><h1>'+name+'</h1>'+body+'</main></body></html>';
  const global=write('c/global/3d-pens.html',page('3D Pens','<p>31 products with estimated prices from US$ 0.20 to US$ 76.20.</p>'));
  const tv=write('live-tv/category/animation/index.html',page('Animation TV channels','<h2>461 channel records</h2><p>No public stream supplied</p>'));
  const unknown=write('c/unknown.html',page('Unknown category','<p>Browse catalogue</p>'));
  write('assets/theme/static-bundle.css','body{}');
  const run=(...args)=>execFileSync(process.execPath,[script,...args],{cwd:root,encoding:'utf8'});
  run();
  const g=fs.readFileSync(global,'utf8'),t=fs.readFileSync(tv,'utf8');
  assert.match(g,/US\$ 0\.20/);assert.doesNotMatch(g,/Rs 250|Rs 5,000|every order is cash/);
  assert.match(t,/461 channel records/);assert.doesNotMatch(t,/460 channel records/);
  for(const f of [g,t]){assert.equal((f.match(/"@type":"FAQPage"/g)||[]).length,1);assert.equal((f.match(/class="sm-faq"/g)||[]).length,1);const ld=JSON.parse(f.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);assert.ok(ld.mainEntity.length>=3);}
  assert.doesNotMatch(fs.readFileSync(unknown,'utf8'),/FAQPage/);
  run('--check');run();assert.equal(fs.readFileSync(global,'utf8'),g);assert.equal(fs.readFileSync(tv,'utf8'),t);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
