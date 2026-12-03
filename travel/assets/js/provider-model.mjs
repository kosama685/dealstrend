const day = x => /^\d{4}-\d{2}-\d{2}$/.test(x||'') && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10)===x;
const code = x => /^[A-Z]{3}$/.test(x||'');
const num = x => x!==null && x!=='' && x!==undefined && Number.isFinite(Number(x)) && Number(x)>=0 ? Number(x):null;
const currency = x => /^[A-Z]{3}$/.test(x||'') ? x:'';
const safeLink = x => {try{const u=new URL(x);return u.protocol==='https:'&&!u.username&&!u.password ? u.href:null;}catch{return null;}};
export function parseQuery(p){
 const type=p.get('type')||'flights',from=(p.get('from')||'').toUpperCase(),to=(p.get('to')||'').toUpperCase(),city=(p.get('city')||p.get('to')||'').trim().slice(0,80),dep=p.get('dep')||'',ret=type==='flights'&&p.get('trip')==='one'?'':p.get('ret')||'',pax=Number(p.get('pax')||1),rooms=Number(p.get('rooms')||1),cabin=p.get('cabin')||'economy',cur=currency(p.get('cur')||'USD');
 const valid=['flights','stays','cars','tours','esim'].includes(type)&&day(dep)&&dep>=new Date().toISOString().slice(0,10)&&Number.isInteger(pax)&&pax>=1&&pax<=9&&Number.isInteger(rooms)&&rooms>=1&&rooms<=8&&!!cur&&['economy','premium','premium_economy','business','first'].includes(cabin)&&(type==='flights'?code(from)&&code(to)&&from!==to&&(!ret||day(ret)&&ret>=dep)&&(p.get('trip')!=='round'||!!ret):!!city&&(!['stays','cars'].includes(type)||day(ret)&&ret>dep));
 return {type,from,to,city,dep,ret,pax,rooms,cabin,currency:cur,valid};
}
export function formatMoney(n,c){if(num(n)===null||!currency(c))return 'Price unavailable';try{return new Intl.NumberFormat('en-US',{numberingSystem:'latn',currencyDisplay:'symbol',style:'currency',currency:c}).format(n);}catch{return c+' '+n;}}
const row=(title,subtitle,price,cur,basis,url,options)=>({title,subtitle,price:currency(cur)?num(price):null,currency:currency(cur),basis,url:safeLink(url),options});
export function normalizeDuffel(rows,type){return (Array.isArray(rows)?rows:[]).map(r=>type==='flights'?row((r.carriers||[]).join(' · ')||'Airline offer',(r.journeys||[]).map(j=>{const a=j[0]||{},z=j[j.length-1]||{};return [a.origin,a.departingAt,'→',z.destination,z.arrivingAt,j.length-1+' stop(s)'].filter(Boolean).join(' ');}).join(' / '),r.price,r.currency,'Total for all travellers'):row(r.name||'Accommodation',[r.city,r.rating?r.rating+' stars':'',r.reviewScore?'Guest score '+r.reviewScore:'',r.paymentAt].filter(Boolean).join(' · '),r.price,r.currency,'Total for stay'));}
export function normalizeMarket(rows,q){return (Array.isArray(rows)?rows:[]).map(r=>row(r.airlineName||r.airline||'Aviasales fare',[r.from+' → '+r.to,r.departureAt,r.returnAt,r.departureAt?.slice(0,10)!==q.dep?'Nearby date':'Selected departure date'].filter(Boolean).join(' · '),r.price,r.currency,'Recent price per adult',r.url));}
export function normalizeKtemia(type,data){
 const source=type==='flights'?data.flights:type==='stays'?data.hotels:data.cars;
 return (Array.isArray(source)?source:[]).map(r=>{
  if(type==='flights'){
   const options=(r.bookingOptions||[]).filter(x=>num(x.totalPrice)!==null&&currency(x.currency)).map(x=>({name:data.providers?.[x.providerCode]?.name||x.providerCode,price:num(x.totalPrice),currency:x.currency,url:safeLink(x.providerUrl)}));
   const best=options.length?options.reduce((a,b)=>a.currency===b.currency&&b.price<a.price?b:a):{};
   const legs=(r.legs||[]).map(l=>{const s=l.segments||[];return [s[0]?.origin,l.departure,'→',s.at(-1)?.destination,l.arrival,l.stops+' stop(s)',s.map(x=>x.airline+' '+x.flightNumber).join(', ')].filter(Boolean).join(' ');});
   return {...row(legs[0]||'Flight itinerary',legs.slice(1).join(' / '),best.price,best.currency,'Seller total for travellers',best.url,options),id:r.id,token:data.searchToken};
  }
  const best=r.bestOption||{},p=best.totalPrice||best.price||r.price||{}; const options=normalizeSellerDetails(type,r);
  return {...row(type==='stays'?r.name||'Accommodation':r.car?.name||'Rental car',type==='stays'?[r.location?.city,r.stars?r.stars+' stars':'',r.rating?.score?'Guest score '+r.rating.score:'',best.provider].filter(Boolean).join(' · '):[r.agency?.name,r.car?.transmission,r.pickup?.address,best.provider].filter(Boolean).join(' · '),p.amount,p.currency,type==='stays'?(best.totalPrice?'Stay total; check estimated taxes':'Before-tax stay price'):'Supplier rental price; check fees',best.providerUrl,options),id:r.id,token:data.searchToken};
 });
}

export function normalizeSellerDetails(type,data){
 return (Array.isArray(data.bookingOptions)?data.bookingOptions:[]).map(x=>{
  const p=type==='flights'?{amount:x.totalPrice,currency:x.currency}:x.totalPrice||x.price||{};
  const name=x.providerName||x.provider?.name||(typeof x.provider==='string'?x.provider:'')||x.providerCode||'Seller';
  return {name,price:currency(p.currency)?num(p.amount):null,currency:currency(p.currency),url:safeLink(x.providerUrl),basis:type==='stays'?(x.totalPrice?'Stay total; check taxes':'Before-tax stay price'):type==='flights'?'Total for travellers':'Rental price; check fees'};
 }).filter(x=>x.price!==null);
}
