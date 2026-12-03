import assert from 'node:assert/strict';
import {searchBody} from '../workers/travel-comparison/worker.mjs';
import {normalizeKtemia} from '../travel/assets/js/provider-model.mjs';
const key=process.env.KTEMIA_API_KEY;
assert.ok(key,'Missing Ktemia secret');
const date=n=>new Date(Date.now()+864e5*n).toISOString().slice(0,10);
async function request(path,body){
 const r=await fetch('https://api.ktemia.com'+path,{method:body?'POST':'GET',headers:{'X-API-Key':key,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(90000),redirect:'error'});
 const j=await r.json();
 if(!r.ok||j.success===false){const code=String(j.error?.code||'').replace(/[^A-Z_]/g,'');const param=String(j.error?.param||'').replace(/[^A-Za-z0-9_.]/g,'');throw Error(path.split('?')[0]+' HTTP '+r.status+' '+code+' '+param);}
 console.log(path.split('?')[0]+' HTTP '+r.status);return j.data??j;
}
async function check(type,input){
 const p=searchBody(input), kind=p.kind;
 let body=p.body;
 if(p.lookup){const locations=await request('/'+kind+'/locations?'+new URLSearchParams({query:p.lookup,country:p.country}));const loc=locations.locations.find(x=>x.locationType==='city'&&/Dubai/i.test(x.name));assert.ok(loc,'Expected Dubai city lookup');body=searchBody({...input,locationId:String(loc.locationId)}).body;}
 const started=await request('/'+kind+'/search',body);assert.ok(started.searchToken,'Missing search token');
 const page=await request('/'+kind+'/results?'+new URLSearchParams({token:started.searchToken}));
 assert.ok(Array.isArray(page[kind])&&page[kind].length,'No '+kind+' results');
 const normalized=normalizeKtemia(type,{...page,searchToken:started.searchToken});assert.ok(normalized.some(x=>x.price!==null),'No normalized price');
 const item=page[kind][0];assert.ok(item.id,'Missing result identifier');
 const details=await request('/'+kind+'/details?'+new URLSearchParams({token:started.searchToken,resultId:item.id}));
 assert.ok(details&&typeof details==='object','Missing detail response');
 console.log(type+': '+page[kind].length+' priced result page, seller details returned, next page '+Boolean(page.nextToken));
}
const common={currency:'USD',pax:1,rooms:1,dep:date(21),ret:date(28),cabin:'economy'};
await check('flights',{...common,type:'flights',from:'DMM',to:'KHI',ret:''});
await check('stays',{...common,type:'stays',city:'Dubai'});
await check('cars',{...common,type:'cars',city:'Dubai'});
