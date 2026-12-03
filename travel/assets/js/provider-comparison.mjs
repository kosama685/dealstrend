import { parseQuery, normalizeDuffel, normalizeMarket, normalizeKtemia, normalizeSellerDetails, formatMoney } from './provider-model.mjs';
const root = document.getElementById('sm-provider-results');
const q = parseQuery(new URLSearchParams(location.search));
const api = '/wp-json/sm-travel/v1/';
const gateway = location.hostname==='dealstrend.com'||location.hostname==='www.dealstrend.com'?'https://travel-api.sastamilaga.com/api/travel-comparison/':'/api/travel-comparison/';
const wa = 'https://wa.me/966510451995?text=';
const h = (tag, text, cls) => { const n = document.createElement(tag); if(text != null)n.textContent=text; if(cls)n.className=cls; return n; };
const anchor = (text,url) => { const a=h('a',text,'pc-action'); a.href=url; a.target='_blank'; a.rel='noopener noreferrer'; return a; };
async function request(url, body, ms=100000) {
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),ms);
  try {
    const res=await fetch(url,{method:body?'POST':'GET',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:ctl.signal,credentials:'omit'});
    if(!res.ok){let detail={};try{detail=await res.json()}catch{}const e=Error('HTTP '+res.status);e.status=res.status;e.code=detail.code;throw e;}
    return await res.json();
  } finally { clearTimeout(timer); }
}
function quote(extra='') {
  return wa+encodeURIComponent(['Travel quote request',q.type,q.from&&q.to?q.from+' → '+q.to:q.city,q.dep,q.ret,q.pax+' adult(s)',q.currency,extra,'Please confirm the final price and terms.'].filter(Boolean).join('\n'));
}
function group(title, subtitle) {
  const section=h('section',null,'pc-group'), heading=h('h3',title), note=h('p',subtitle,'pc-note'), status=h('p','Checking availability…','pc-status'), list=h('div',null,'pc-list'), controls=h('div',null,'pc-controls');
  status.setAttribute('role','status'); section.append(heading,note,status,controls,list); root.append(section);
  return {section,status,list,controls};
}
function render(group, rows, note='') {
  group.list.replaceChildren(); group.controls.replaceChildren();
  const valid=rows.filter(r=>r && r.title);
  const units=[...new Set(valid.filter(r=>r.price!=null).map(r=>r.currency+' · '+r.basis))];
  const select=h('select'); select.setAttribute('aria-label','Filter by currency and price basis');
  for(const value of ['All results',...units]){const o=h('option',value);o.value=value;select.append(o);}
  const sort=h('select');sort.setAttribute('aria-label','Sort results');
  for(const value of ['Supplier order','Lowest price within selected basis'])sort.append(h('option',value));
  if(units.length){group.controls.append(select,sort);}
  function redraw(){
    let data=valid.filter(r=>select.value==='All results'||r.currency+' · '+r.basis===select.value);
    if(sort.selectedIndex===1 && (select.value!=='All results'||units.length===1))data=[...data].sort((a,b)=>(a.price??Infinity)-(b.price??Infinity));
    group.list.replaceChildren();
    for(const r of data){
      const card=h('article',null,'pc-card'), body=h('div'), heading=h('h4',r.title), meta=h('p',r.subtitle||'','pc-note'), side=h('div',null,'pc-price');
      body.append(heading,meta);
      side.append(h('strong',r.price==null?'Price not supplied':formatMoney(r.price,r.currency)),h('small',r.basis||'Check with supplier'));
      if(r.url)side.append(anchor('View provider',r.url));
      else side.append(anchor('Request a quote',quote(r.title)));
      if(r.options?.length||r.id){
        const details=h('details'), summary=h('summary','Compare sellers and booking terms'), sellerList=h('div');
        details.append(summary,sellerList);body.append(details);
        function showOptions(options){
          sellerList.replaceChildren();
          for(const option of options){const line=h('div',null,'pc-option');line.append(h('span',option.name),h('strong',formatMoney(option.price,option.currency)),h('small',option.basis||r.basis));if(option.url)line.append(anchor('View seller',option.url));sellerList.append(line);}
        }
        showOptions(r.options||[]);
        if(r.id&&r.token){const btn=h('button','Check current seller links','pc-action');btn.type='button';details.append(btn);btn.addEventListener('click',async()=>{btn.disabled=true;try{const fresh=await request(gateway+'details',{type:q.type,token:r.token,resultId:r.id});showOptions(normalizeSellerDetails(q.type,fresh));btn.textContent='Refresh seller links';}catch{sellerList.append(h('p','Seller details unavailable or search expired. Start a new search.'));}finally{btn.disabled=false;}});}
      }
      card.append(body,side);group.list.append(card);
    }
    group.status.textContent=data.length?data.length+' result(s). '+note:note||'No matching supplier results.';
  }
  select.addEventListener('change',redraw);sort.addEventListener('change',redraw);redraw();
}
function failed(g,e){g.status.textContent=e?.status===404?'No published offers for this search. Try other dates.':e?.status===429?'Supplier search limit reached. Try again later.':e?.status===410?'Search expired. Start a new search.':'Supplier could not return results for this request'+(e?.status?' (HTTP '+e.status+')':'')+'. Try other dates or use the partner links.';g.controls.replaceChildren(anchor('Ask our travel team',quote()));}
async function ktemia(g){
  try {
    let body={type:q.type,from:q.from,to:q.to,city:q.city,dep:q.dep,ret:q.ret,pax:q.pax,rooms:q.rooms,cabin:q.cabin,currency:q.currency};
    if(q.currency==='PKR')g.section.querySelector('.pc-note').append(' Ktemia uses the USD market for PKR requests; actual currency is displayed.');
    let response=await request(gateway+'search',body);
    if(Array.isArray(response.locations)&&!response.locations.length){render(g,[],'No matching locations found. Try a different destination.');return;}
    if(response.locations?.length){
      g.status.textContent='Choose your exact destination or pickup location.';
      const pick=h('select');pick.setAttribute('aria-label','Supplier location');
      for(const loc of response.locations){const opt=h('option',loc.name);opt.value=loc.locationId;pick.append(opt);}
      const go=h('button','Search this location','pc-action');go.type='button';g.controls.append(pick,go);
      go.addEventListener('click',async()=>{go.disabled=true;g.status.textContent='Checking selected location…';try{show(await request(gateway+'search',{...body,locationId:pick.value}));}catch(e){failed(g,e);}finally{go.disabled=false;}});
      return;
    }
    show(response);
    function show(r){
      g.controls.replaceChildren();
      let rows=normalizeKtemia(q.type,r);
      function paint(){
        render(g,rows,'Prices and availability are supplied by external sellers; confirm on their site.');
        if(r.nextToken){const more=h('button','Load more supplier results','pc-action');more.type='button';g.controls.append(more);more.addEventListener('click',async()=>{more.disabled=true;try{r=await request(gateway+'results',{type:q.type,token:r.nextToken});const added=normalizeKtemia(q.type,r);const seen=new Set(rows.map(x=>x.id).filter(Boolean));rows.push(...added.filter(x=>!x.id||!seen.has(x.id)));paint();}catch{g.status.textContent='Could not load the next page. Start a fresh search if the token expired.';more.disabled=false;}});}
      }
      paint();
    }
  }catch(e){failed(g,e);}
}
if(root && q.valid){
  root.replaceChildren(h('h2','Compare your trip'),h('p',[q.type==='flights'?q.from+' → '+q.to:q.city,q.dep,q.ret,q.pax+' adult(s)',q.currency].filter(Boolean).join(' · '),'pc-trip'));
  const links=h('div',null,'pc-controls');links.append(anchor('Request a written quote',quote()),anchor('Change search','/travel/'+q.type+'/'));root.append(links);
  if(q.type==='flights'){
    const live=group('Duffel · airline offers','Exact trip; total for all travellers. Airline price must be rechecked before payment.');
    const market=group('Travelpayouts · Aviasales','Recent market observations, per adult; not live bookable quotes.');
    const direct={type:'flights',from:q.from,to:q.to,dep:q.dep,ret:q.ret,pax:q.pax,rooms:1,cabin:q.cabin,currency:q.currency};
    const directFlight=()=>request(gateway+'duffel',direct).then(r=>render(live,normalizeDuffel(r.results,'flights'),'Raw supplier total; any agency service fee and final fare confirmed separately.')).catch(e=>failed(live,e));
    const payload={kind:'flight',origin:q.from,destination:q.to,departure:q.dep,return:q.ret,oneway:!q.ret,cabin:q.cabin==='premium'?'premium_economy':q.cabin,adults:q.pax,children:0,ages:[],currency:q.currency,rooms:1};
    request(api+'booking/config',null,8000).then(cfg=>{
      if(cfg.search)request(api+'duffel/flights',payload).then(r=>render(live,normalizeDuffel(r.results,'flights'))).catch(directFlight);else directFlight();
      if(cfg.market&&q.cabin==='economy')request(api+'market-prices',payload,25000).then(r=>render(market,normalizeMarket(r.results,q),r.exact===false?'Nearby dates; not the selected departure date.':'Recent observations; prices can change.')).catch(()=>failed(market));else failed(market);
    }).catch(()=>{directFlight();failed(market);});
    ktemia(group('Ktemia · external sellers','Compare seller prices. Select a provider to complete booking externally when a link is available.'));
  }else if(q.type==='stays'){
    const live=group('Duffel · accommodation','Supplier total for the stay, subject to availability.');
    const payload={kind:'hotel',city:q.city,city_label:q.city,departure:q.dep,return:q.ret,adults:q.pax,children:0,ages:[],rooms:q.rooms,currency:q.currency};
    const directStay=()=>request(gateway+'duffel',{type:'stays',city:q.city,dep:q.dep,ret:q.ret,pax:q.pax,rooms:q.rooms,cabin:q.cabin,currency:q.currency}).then(r=>render(live,normalizeDuffel(r.results,'stays'),r.unsupportedLocation?'Direct Duffel location not supported; use Ktemia or partner links.':'Supplier stay total; confirm agency fees and terms.')).catch(e=>failed(live,e));
    request(api+'duffel/stays',payload).then(r=>Array.isArray(r.results)&&r.results.length?render(live,normalizeDuffel(r.results,'stays')):directStay()).catch(directStay);
    ktemia(group('Ktemia · hotel sellers','Compare available accommodation and seller prices; check taxes and room terms.'));
  }else if(q.type==='cars') ktemia(group('Ktemia · rental car sellers','Compare full rental prices; check insurance, deposits and pickup conditions.'));
  else root.append(h('p','Live price feeds are not connected for this service. Use the external partner search or request a quote.'));
}else if(root && location.search)root.append(h('p','Enter valid dates and travel details using the service search form.','pc-status'));
