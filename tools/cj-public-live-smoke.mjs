// Read-only public CJ endpoint acceptance. Never create orders, submit forms or initiate payment.
import fs from 'node:fs';
const base='https://dealstrend.com',pid='1830116277370114048',vid='1830116277420445696',country='SA',zip='31952',quantity=1;
const report={at:new Date().toISOString(),checks:[]};
async function check(name,path,validate){
 try{
  const response=await fetch(base+path,{headers:{Accept:'application/json','X-Sasta-Healthcheck':'1'},cache:'no-store',signal:AbortSignal.timeout(20000)});
  const d=await response.json().catch(()=>null);
  const ok=response.ok&&validate(d);
  report.checks.push({name,status:response.status,pass:!!ok,reason:ok?undefined:(d?.error||'unexpected response')});
  console.log((ok?'PASS ':'FAIL ')+name+' HTTP '+response.status);
  return !!ok;
 }catch(e){report.checks.push({name,pass:false,reason:e.name});console.log('FAIL '+name+' '+e.name);return false;}
}
const health=await check('Public CJ health','/api/cj/health',d=>d?.status==='ok'&&d.internalProviderConfigured===true);
const variant=await check('Fresh exact supplier option','/api/cj/variants?pid='+pid,d=>d?.pid===pid&&d.stale===false&&['cache','cj_api'].includes(d.source)&&Number.isFinite(Number(d.verifiedAt))&&Date.now()-Number(d.verifiedAt)*1000>=0&&Date.now()-Number(d.verifiedAt)*1000<86400000&&d.variants?.some(v=>v.vid===vid&&Number.isFinite(v.indicativeRetailUsd)&&v.indicativeRetailUsd>0));
if(variant){
 const query=new URLSearchParams({pid,vid,country,zip,quantity:String(quantity)});
 await check('Scoped Saudi carrier quote','/api/cj/shipping?'+query,d=>d?.pid===pid&&d.vid===vid&&d.country===country&&String(d.zip)===zip&&Number(d.quantity)===quantity&&d.currency==='USD'&&d.liveQuoteWithinTTL===true&&d.rates?.some(v=>typeof v.carrier==='string'&&Number.isFinite(v.shippingUsd)&&v.shippingUsd>=0));
}else report.checks.push({name:'Scoped Saudi carrier quote',pass:false,reason:'exact variant prerequisite failed'});
fs.mkdirSync('artifacts',{recursive:true});fs.writeFileSync('artifacts/cj-public-live-smoke.json',JSON.stringify(report,null,2));
if(report.checks.some(x=>!x.pass))process.exitCode=1;
