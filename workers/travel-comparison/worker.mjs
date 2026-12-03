import {duffelSearch,duffelBody} from './duffel.mjs';
// Isolated read-only Ktemia gateway. No booking, payment, credential disclosure or arbitrary proxy.
const PREFIX='/api/travel-comparison/';
const kinds={flights:'flights',stays:'hotels',cars:'cars'};
const markets={USD:'US',SAR:'SA',AED:'AE',GBP:'GB',EUR:'DE',CAD:'CA',AUD:'AU',INR:'IN',TRY:'TR',JPY:'JP',CHF:'CH',SGD:'SG',PLN:'PL',ZAR:'ZA',UAH:'UA',MYR:'MY',THB:'TH',IDR:'ID',PHP:'PH',KRW:'KR',TWD:'TW',HKD:'HK',NZD:'NZ',SEK:'SE',NOK:'NO',DKK:'DK',CZK:'CZ',RON:'RO',HUF:'HU',BGN:'BG',ILS:'IL',EGP:'EG',QAR:'QA',KWD:'KW',OMR:'OM',BHD:'BH',JOD:'JO',LKR:'LK',BDT:'BD',NPR:'NP',CNY:'CN',BRL:'BR',MXN:'MX'};
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const code=x=>typeof x==='string'&&/^[A-Z]{3,4}$/.test(x);
const token=x=>typeof x==='string'&&x.length<=4096&&/^[A-Za-z0-9_.~=-]+$/.test(x);
const id=x=>typeof x==='string'&&x.length<=200&&/^[A-Za-z0-9_.:-]+$/.test(x);
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
const origins=new Set(['https://dealstrend.com','https://www.dealstrend.com']);
function cors(req,res){const origin=req.headers.get('Origin');if(!origins.has(origin))return res;const h=new Headers(res.headers);h.set('Access-Control-Allow-Origin',origin);h.set('Access-Control-Allow-Methods','GET, POST, OPTIONS');h.set('Access-Control-Allow-Headers','Content-Type');h.set('Access-Control-Max-Age','600');h.set('Vary','Origin');return new Response(res.body,{status:res.status,headers:h});}
class Problem extends Error{constructor(status,code){super('Supplier request unavailable');this.status=status;this.code=code;}}
const check=(ok,status=400)=>{if(!ok)throw new Problem(status);};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// One supplier call, reported instead of thrown: a flight search is asynchronous, so /results can answer
// 202 or an empty page while the supplier is still collecting offers.
async function request(env,path,body){
 const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),45000);
 try{
  const r=await fetch('https://api.ktemia.com'+path,{method:body?'POST':'GET',headers:{'X-API-Key':env.KTEMIA_API_KEY,Accept:'application/json','User-Agent':'DealsTrend-Travel/1.0',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:ctl.signal,redirect:'manual'});
  if(r.status>=300&&r.status<400)return {status:r.status,ok:false,redirect:true,data:null,payload:null};
  let payload=null;try{payload=await r.json();}catch{}
  const ok=r.ok&&payload&&payload.success!==false;
  return {status:r.status,ok,redirect:false,data:ok?(payload.data??payload):null,payload};
 }finally{clearTimeout(timer);}
}
async function upstream(env,path,body){
 const r=await request(env,path,body);
 // Manual mode keeps the credentials on the fixed provider origin; never follow redirects.
 if(r.redirect){const e=new Problem(502,'UPSTREAM_REDIRECT_REJECTED');e.upstreamStatus=r.status;throw e;}
 if(!r.ok){
  const e=new Problem([400,403,404,410,429].includes(r.status)?r.status:502,'UPSTREAM_HTTP');e.upstreamStatus=r.status;
  const d=r.payload||{};
  if(/^[A-Z_]{1,60}$/.test(d.error?.code||''))e.code=d.error.code;
  if(/^[A-Za-z0-9_.\[\]]{1,60}$/.test(d.error?.param||''))e.param=d.error.param;
  throw e;
 }
 if(!r.data)throw new Problem(502,'UPSTREAM_ENVELOPE');
 return r.data;
}
export function searchBody(b){
 const kind=kinds[b.type],country=markets[b.currency]||(b.currency==='PKR'?'US':null);
 check(kind&&country&&day(b.dep)&&b.dep>=new Date().toISOString().slice(0,10));
 check(Number.isInteger(b.pax)&&b.pax>=1&&b.pax<=9);
 if(kind==='flights'){
  const cabin={economy:'economy',premium:'premiumEconomy',premium_economy:'premiumEconomy',business:'business',first:'first'}[b.cabin];
  check(code(b.from)&&code(b.to)&&b.from!==b.to&&cabin&&(!b.ret||day(b.ret)&&b.ret>=b.dep));
  const body={origin:b.from,destination:b.to,departureDate:b.dep,cabin,passengers:{adults:b.pax,children:0,infantsOnLap:0},country};
  if(b.ret)body.returnDate=b.ret;
  if(Number.isInteger(b.maxStops)&&b.maxStops>=0&&b.maxStops<=2)body.maxStops=b.maxStops;
  if(Array.isArray(b.airlines)&&b.airlines.length&&b.airlines.length<=20&&b.airlines.every(a=>typeof a==='string'&&/^[A-Z0-9]{2}$/.test(a)))body.airlines=b.airlines;
  return {kind,country,body};
 }
 check(day(b.ret)&&b.ret>b.dep&&typeof b.city==='string'&&b.city.trim().length>=1&&b.city.length<=80);
 if(kind==='hotels')check(Number.isInteger(b.rooms)&&b.rooms>=1&&b.rooms<=8&&(Date.parse(b.ret)-Date.parse(b.dep))/86400000<=30);
 if(!b.locationId)return {kind,country,lookup:b.city.trim()};
 check(id(b.locationId));
 return {kind,country,body:kind==='hotels'?{location:b.locationId,checkin:b.dep,checkout:b.ret,adults:b.pax,rooms:b.rooms,country}:{pickupLocation:b.locationId,pickupDate:b.dep,dropoffDate:b.ret,pickupTime:'12:00',dropoffTime:'12:00',driverAge:35,priceMode:'total',country}};
}
// Ktemia answers a search with a token, not offers. Poll /results until offers arrive, the supplier reports
// no results (404 NO_RESULTS), or the wait budget is spent. `wait` is injectable so tests run instantly.
export async function collectResults(env,kind,tokenValue,opts={}){
 const tries=opts.tries||8, wait=opts.wait||sleep;
 let data=null;
 for(let i=0;i<tries;i++){
  const r=await request(env,'/'+kind+'/results?'+new URLSearchParams({token:tokenValue}));
  if(r.redirect)throw new Problem(502,'UPSTREAM_REDIRECT_REJECTED');
  if(r.status===404)return {noResults:true};
  if(r.ok){
   data=r.data||{};
   const list=data.flights||data.hotels||data.cars;
   if(Array.isArray(list)&&list.length)return data;
   if(data.nextToken)return data;
   if(Array.isArray(list)&&!data.pending&&i>0)return data;
  }else if(![202,425,500,502,503,504].includes(r.status)){
   const e=new Problem([400,410,429].includes(r.status)?r.status:502,'UPSTREAM_HTTP');e.upstreamStatus=r.status;throw e;
  }
  if(i<tries-1)await wait(Math.min(700*Math.pow(1.5,i),2500));
 }
 return Object.assign({pending:true},data||{});
}
async function handle(req,env){
 const path=new URL(req.url).pathname;
 if(!path.startsWith(PREFIX))return json({error:'Not found'},404);
 if(req.method==='OPTIONS')return origins.has(req.headers.get('Origin'))?new Response(null,{status:204}):json({error:'Origin not allowed'},403);
 if(path===PREFIX+'health'&&req.method==='GET'){const ready=env.SEARCH_ENABLED==='true'&&!!env.TRAVEL_RATE_LIMIT&&!!env.TRAVEL_BUDGET;return json({enabled:ready&&!!env.KTEMIA_API_KEY,duffel:ready&&!!env.DUFFEL_LIVE_TOKEN,polling:true,version:'20261201-5'});}
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 // Binding must be installed and explicitly enabled. Never run without limits.
 if(env.SEARCH_ENABLED!=='true'||!env.TRAVEL_RATE_LIMIT||!env.TRAVEL_BUDGET)return json({error:'Supplier gateway not enabled'},503);
 if(!origins.has(req.headers.get('Origin')))return json({error:'Origin not allowed'},403);
 if(!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type')||''))return json({error:'Expected JSON'},415);
 let stage='rate_limit';
 try{
  const ip=req.headers.get('CF-Connecting-IP');check(ip,403);
  const rate=await env.TRAVEL_RATE_LIMIT.limit({key:ip});check(rate.success,429);
  stage='request';
  const reader=req.body?.getReader();check(reader);let bytes=0,parts=[];while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4096){await reader.cancel();throw new Problem(413);}parts.push(value);}const merged=new Uint8Array(bytes);let offset=0;for(const part of parts){merged.set(part,offset);offset+=part.byteLength;}const raw=new TextDecoder().decode(merged);
  let b;try{b=JSON.parse(raw);}catch{throw new Problem(400);}
  check(b&&typeof b==='object'&&!Array.isArray(b)&&kinds[b.type]);
  const kind=kinds[b.type],op=path.slice(PREFIX.length);
  check(['search','results','details','duffel'].includes(op),404);
  if(op==='duffel'){check(env.DUFFEL_LIVE_TOKEN,503);searchBody(b);check(b.type==='flights'||b.type==='stays');if(!duffelBody(b))return json({results:[],unsupportedLocation:true});}
  else check(env.KTEMIA_API_KEY,503);
  let prepared;
  if(op==='search')prepared=searchBody(b);
  else if(op!=='duffel'){check(token(b.token));if(op==='details')check(id(b.resultId));}
  // Durable Object reserves a conservative daily allowance before any paid upstream call.
  stage='budget';
  const budget=env.TRAVEL_BUDGET.get(env.TRAVEL_BUDGET.idFromName('global'));
  const reservation=await budget.fetch(new Request('https://budget.internal/reserve',{method:'POST',body:String(op==='search'&&!prepared.lookup?2:1)}));
  if(!reservation.ok)throw new Problem(reservation.status===429?429:503,'BUDGET_UNAVAILABLE');
  if(op==='duffel'){stage='duffel';const result=await duffelSearch(env.DUFFEL_LIVE_TOKEN,b);if(result.status)return json({error:'Duffel search unavailable',stage,code:result.code,upstreamStatus:result.upstreamStatus||result.status},[400,403,429].includes(result.status)?result.status:502);return json(result);}
  if(op==='search'){
   if(prepared.lookup){
    const p=new URLSearchParams({query:prepared.lookup,country:prepared.country,...(kind==='cars'?{type:'all'}:{})});
    stage='ktemia_locations';const data=await upstream(env,'/'+kind+'/locations?'+p);
    return json({locations:(data.locations||[]).map(x=>({locationId:String(x.locationId??''),name:x.name})).filter(x=>id(x.locationId)&&typeof x.name==='string')});
   }
   stage='ktemia_search';const started=await upstream(env,'/'+kind+'/search',prepared.body);
   if(!token(started.searchToken))throw new Problem(502,'INVALID_SEARCH_TOKEN');
   stage='ktemia_results';const data=await collectResults(env,kind,started.searchToken);
   if(data.noResults)return json({flights:[],hotels:[],cars:[],noResults:true,searchToken:started.searchToken,expiresIn:started.expiresIn||3600});
   return json({...data,searchToken:started.searchToken,expiresIn:started.expiresIn||3600});
  }
  if(op==='results'){
   stage='ktemia_results';const data=await collectResults(env,kind,b.token);
   if(data.noResults)return json({flights:[],hotels:[],cars:[],noResults:true,searchToken:b.token});
   return json({...data,searchToken:b.token});
  }
  const params=new URLSearchParams({token:b.token,resultId:b.resultId});
  stage='ktemia_details';const data=await upstream(env,'/'+kind+'/details?'+params);
  return json({...data,searchToken:b.token});
 }catch(e){const name=['TypeError','RangeError','AbortError','TimeoutError','SyntaxError'].includes(e.name)?e.name:undefined;return json({error:'Supplier request unavailable',stage,code:e.code||undefined,param:e.param||undefined,upstreamStatus:e.upstreamStatus||undefined,failureType:name},e instanceof Problem?e.status:502);}
}
export default {async fetch(req,env){try{return cors(req,await handle(req,env));}catch{return cors(req,json({error:'Supplier request unavailable'},502));}};
export class TravelBudget{
 constructor(state,env){this.state=state;this.env=env;}
 async fetch(req){
  if(req.method!=='POST'||new URL(req.url).pathname!=='/reserve')return new Response(null,{status:404});
  const count=Number(await req.text()),limit=Number(this.env.DAILY_REQUEST_CAP);
  if(![1,2].includes(count)||!Number.isSafeInteger(limit)||limit<1)return new Response(null,{status:503});
  const today=new Date().toISOString().slice(0,10);
  const allowed=await this.state.storage.transaction(async tx=>{
   const existing=await tx.get('counter'),used=existing?.day===today?existing.used:0;
   if(used+count>limit)return false;
   await tx.put('counter',{day:today,used:used+count});return true;
  });
  return new Response(null,{status:allowed?204:429});
 }
}
