import test from 'node:test';import assert from 'node:assert/strict';import worker,{searchBody} from './worker.mjs';
const dep=new Date(Date.now()+86400000*30).toISOString().slice(0,10),ret=new Date(Date.now()+86400000*34).toISOString().slice(0,10);
test('flight payload maps currency to market, never sends currency',()=>{const p=searchBody({type:'flights',from:'DMM',to:'KHI',dep,ret:'',pax:1,cabin:'premium',currency:'SAR'});assert.equal(p.body.country,'SA');assert.equal(p.body.cabin,'premiumEconomy');assert.equal(p.body.currency,undefined);assert.equal(p.body.returnDate,undefined);});
test('hotel lookup requires explicit selected location',()=>{const b={type:'stays',city:'Dubai',dep,ret,pax:2,rooms:1,currency:'USD'};assert.equal(searchBody(b).lookup,'Dubai');assert.equal(searchBody({...b,locationId:'123'}).body.location,'123');});
test('invalid dates and unsupported market fail closed',()=>{assert.throws(()=>searchBody({type:'flights',from:'DMM',to:'KHI',dep:'2027-02-30',pax:1,cabin:'economy',currency:'PKR'}));});
test('gateway disabled by default and non-POST rejected',async()=>{const url='https://sastamilaga.com/api/travel-comparison/search';assert.equal((await worker.fetch(new Request(url,{method:'POST'}),{})).status,503);assert.equal((await worker.fetch(new Request(url),{})).status,405);});

test('PKR uses the labelled USD market without an unsupported currency field',()=>{const r=searchBody({type:'flights',from:'DMM',to:'KHI',dep,pax:1,cabin:'economy',currency:'PKR'});assert.equal(r.body.country,'US');assert.equal(r.body.currency,undefined);});
