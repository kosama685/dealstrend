// Read-only Duffel inventory. Never create orders, holds, quotes or payments.
const coords={'makkah':[21.4225,39.8262],'mecca':[21.4225,39.8262],'madinah':[24.4672,39.6111],'medina':[24.4672,39.6111],'jeddah':[21.5433,39.1728],'riyadh':[24.7136,46.6753],'dammam':[26.4207,50.0888],'karachi':[24.8607,67.0011],'lahore':[31.5204,74.3587],'islamabad':[33.6844,73.0479],'dubai':[25.2048,55.2708],'abu dhabi':[24.4539,54.3773],'doha':[25.2854,51.5310],'istanbul':[41.0082,28.9784],'antalya':[36.8969,30.7133],'baku':[40.4093,49.8671],'bangkok':[13.7563,100.5018],'cairo':[30.0444,31.2357],'colombo':[6.9271,79.8612],'kuala lumpur':[3.139,101.6869],'london':[51.5072,-0.1276],'male':[4.1755,73.5093],'malé':[4.1755,73.5093],'manchester':[53.4808,-2.2426],'muscat':[23.5880,58.3829],'new york':[40.7128,-74.0060],'paris':[48.8566,2.3522],'singapore':[1.3521,103.8198],'sydney':[-33.8688,151.2093],'tashkent':[41.2995,69.2401],'toronto':[43.6532,-79.3832]};
export function duffelBody(b){
 const guests=Array.from({length:b.pax},()=>({type:'adult'}));
 if(b.type==='flights'){
  const slices=[{origin:b.from,destination:b.to,departure_date:b.dep}];if(b.ret)slices.push({origin:b.to,destination:b.from,departure_date:b.ret});
  return {path:'/air/offer_requests?return_offers=true&supplier_timeout=30000',data:{slices,passengers:guests,cabin_class:b.cabin==='premium'?'premium_economy':b.cabin}};
 }
 if(b.type==='stays'){
  const city=String(b.city||'').trim().toLowerCase(),pt=coords[city];
  if(!pt)return null;
  return {path:'/stays/search',data:{check_in_date:b.dep,check_out_date:b.ret,guests,rooms:b.rooms,location:{geographic_coordinates:{latitude:pt[0],longitude:pt[1]},radius:10}}};
 }
 return null;
}
export function normalizeDuffelRaw(type,data){
 if(type==='flights')return (data?.offers||[]).filter(o=>o.live_mode===true&&o.id&&o.total_amount!=null).map(o=>({id:o.id,price:o.total_amount,currency:o.total_currency,expiresAt:o.expires_at,carriers:[...new Set((o.slices||[]).flatMap(s=>(s.segments||[]).map(x=>x.operating_carrier?.name).filter(Boolean)))],journeys:(o.slices||[]).map(s=>(s.segments||[]).map(x=>({origin:x.origin?.iata_code,destination:x.destination?.iata_code,departingAt:x.departing_at,arrivingAt:x.arriving_at,carrier:x.operating_carrier?.name,flightNumber:(x.marketing_carrier?.iata_code||'')+(x.marketing_carrier_flight_number||'')})))}));
 return (data?.results||[]).filter(r=>r.id&&r.cheapest_rate_total_amount!=null&&r.accommodation?.name).map(r=>({id:r.id,name:r.accommodation.name,city:r.accommodation.location?.address?.city_name,rating:r.accommodation.rating,reviewScore:r.accommodation.review_score,price:r.cheapest_rate_total_amount,currency:r.cheapest_rate_currency,expiresAt:r.expires_at,paymentAt:r.cheapest_rate_due_at_accommodation_amount&&Number(r.cheapest_rate_due_at_accommodation_amount)>0?'Amount due at accommodation: '+r.cheapest_rate_due_at_accommodation_currency+' '+r.cheapest_rate_due_at_accommodation_amount:''}));
}
export async function duffelSearch(key,b){
 const request=duffelBody(b);if(!request)return {unsupportedLocation:true,results:[]};
 const response=await fetch('https://api.duffel.com'+request.path,{method:'POST',headers:{Authorization:'Bearer '+key,'Duffel-Version':'v2',Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({data:request.data}),signal:AbortSignal.timeout(60000),redirect:'manual'});
 // Do not forward the bearer token to a redirect destination.
 if(response.status>=300&&response.status<400)return {status:502,upstreamStatus:response.status,code:'UPSTREAM_REDIRECT_REJECTED'};
 if(!response.ok)return {status:response.status};
 const json=await response.json();
 if(!json.data||b.type==='flights'&&json.data.live_mode!==true)return {status:502};
 return {results:normalizeDuffelRaw(b.type,json.data)};
}
