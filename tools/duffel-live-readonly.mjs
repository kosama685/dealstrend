import assert from 'node:assert/strict';
import {duffelSearch} from '../workers/travel-comparison/duffel.mjs';
const key=process.env.DUFFEL_LIVE_TOKEN;
assert.ok(key,'Missing live Duffel secret');
const date=n=>new Date(Date.now()+864e5*n).toISOString().slice(0,10);
const common={currency:'USD',pax:1,rooms:1,dep:date(21),ret:date(28),cabin:'economy'};
const flight=await duffelSearch(key,{...common,type:'flights',from:'KHI',to:'DMM'});
assert.ok(!flight.status,'Duffel live flight HTTP '+flight.status);
assert.ok(Array.isArray(flight.results),'Invalid result shape');
console.log('Duffel live KHI-DMM round trip: '+flight.results.length+' offers');
if(!flight.results.length){const alt=await duffelSearch(key,{...common,type:'flights',from:'DMM',to:'KHI',ret:''});assert.ok(!alt.status,'Duffel alternative HTTP '+alt.status);console.log('Duffel live DMM-KHI one-way: '+alt.results.length+' offers');}
const stay=await duffelSearch(key,{...common,type:'stays',city:'Dubai'});
if(stay.status){console.log('Duffel stays entitlement or provider unavailable: HTTP '+stay.status+'; Ktemia remains separate.');}
else{assert.ok(Array.isArray(stay.results));console.log('Duffel Dubai stays: '+stay.results.length+' results');}
