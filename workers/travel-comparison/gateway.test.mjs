import test from 'node:test';import assert from 'node:assert/strict';import worker from './worker.mjs';
const date=n=>new Date(Date.now()+864e5*n).toISOString().slice(0,10);
const env={SEARCH_ENABLED:'true',KTEMIA_API_KEY:'test-not-a-real-key',DUFFEL_LIVE_TOKEN:'test-not-a-real-key',TRAVEL_RATE_LIMIT:{limit:async()=>({success:true})},TRAVEL_BUDGET:{idFromName:()=>1,get:()=>({fetch:async r=>{assert.ok(r instanceof Request);return new Response(null,{status:204});}})}};
const request=(op,body)=>new Request('https://travel-api.sastamilaga.com/api/travel-comparison/'+op,{method:'POST',headers:{Origin:'https://dealstrend.com','Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify(body)});
const body={type:'flights',from:'KHI',to:'DMM',dep:date(21),ret:date(28),pax:1,rooms:1,cabin:'economy',currency:'USD'};
test('complete gateway Ktemia search and page contract',async()=>{const original=globalThis.fetch;const called=[];try{globalThis.fetch=async (url,opts)=>{called.push(url);if(url.endsWith('/search')){assert.equal(JSON.parse(opts.body).returnDate,body.ret);return Response.json({searchToken:'abc'});}return Response.json({flights:[{id:'flight-1'}]});};const r=await worker.fetch(request('search',body),env);assert.equal(r.status,200);assert.equal((await r.json()).flights.length,1);assert.equal(called.length,2);}finally{globalThis.fetch=original;}});
test('gateway independently serves live Duffel offer data',async()=>{const original=globalThis.fetch;try{globalThis.fetch=async()=>Response.json({data:{live_mode:true,offers:[{live_mode:true,id:'offer-1',total_amount:'300',total_currency:'USD',slices:[]}]}});const r=await worker.fetch(request('duffel',body),env);assert.equal(r.status,200);assert.equal((await r.json()).results.length,1);}finally{globalThis.fetch=original;}});
test('binding errors fail closed with safe diagnostics',async()=>{const r=await worker.fetch(request('search',body),{...env,TRAVEL_BUDGET:{idFromName:()=>1,get:()=>({fetch:async()=>{throw new TypeError('private error');}})}});assert.equal(r.status,502);const b=await r.json();assert.equal(b.stage,'budget');assert.equal(b.failureType,'TypeError');assert.ok(!JSON.stringify(b).includes('private error'));});

test('both supplier fetches use Workers-compatible manual mode and refuse redirects',async()=>{
 const original=globalThis.fetch;
 try{
  for(const op of ['search','duffel']){
   let calls=0;
   globalThis.fetch=async(url,opts)=>{
    calls++;
    assert.equal(opts.redirect,'manual');
    assert.ok(url.startsWith(op==='search'?'https://api.ktemia.com/':'https://api.duffel.com/'));
    return new Response(null,{status:307,headers:{Location:'https://unexpected.example/'}});
   };
   const r=await worker.fetch(request(op,body),env);
   assert.equal(r.status,502);
   const b=await r.json();
   assert.equal(b.code,'UPSTREAM_REDIRECT_REJECTED');
   assert.equal(b.upstreamStatus,307);
   assert.equal(calls,1,'no credential-bearing follow-up request');
  }
 }finally{globalThis.fetch=original;}
});
