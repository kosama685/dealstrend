import test from 'node:test';import assert from 'node:assert/strict';import {parseQuery,normalizeMarket,normalizeDuffel,normalizeKtemia,formatMoney} from '../assets/js/provider-model.mjs';
const future=new Date(Date.now()+86400000*30).toISOString().slice(0,10);
test('valid exact one way and invalid round trip',()=>{const p=new URLSearchParams({type:'flights',from:'DMM',to:'KHI',dep:future,trip:'one'});assert.equal(parseQuery(p).valid,true);p.set('trip','round');assert.equal(parseQuery(p).valid,false);});
test('unknown or unsafe links are not bookable',()=>{const r=normalizeMarket([{price:147,currency:'USD',url:'javascript:alert(1)',departureAt:future}],{dep:future});assert.equal(r[0].url,null);assert.equal(r[0].basis,'Recent price per adult');});
test('missing price never becomes zero',()=>{assert.equal(normalizeDuffel([{name:'Hotel',price:null,currency:'USD'}],'stays')[0].price,null);assert.equal(formatMoney(null,'USD'),'Price unavailable');});
test('Ktemia flight seller options retain exact currency and total',()=>{const rows=normalizeKtemia('flights',{flights:[{legs:[],bookingOptions:[{providerCode:'X',price:100,totalPrice:200,currency:'USD'}]}]});assert.equal(rows[0].price,200);assert.equal(rows[0].options[0].price,200);});

test('Ktemia chooses lowest same-currency seller total, not the first seller',()=>{const rows=normalizeKtemia('flights',{flights:[{legs:[],bookingOptions:[{providerCode:'A',totalPrice:200,currency:'USD'},{providerCode:'B',totalPrice:120,currency:'USD'}]}]});assert.equal(rows[0].price,120);});
