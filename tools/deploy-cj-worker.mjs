// Additive, reversible deployment. Does not rewrite checkout or payment services.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const token=process.env.CLOUDFLARE_API_TOKEN,account=process.env.CLOUDFLARE_ACCOUNT_ID,stage=process.env.CJ_STAGE||'preview';
if(!token||!account)throw Error('Existing Cloudflare deployment credentials are required');
const worker=stage==='preview'?'sasta-cj-storefront-preview-v1':'sasta-cj-storefront-v1';
async function api(path,init={}){const r=await fetch('https://api.cloudflare.com/client/v4'+path,{...init,headers:{Authorization:'Bearer '+token,...init.headers},signal:AbortSignal.timeout(45000)});if(!r.ok)throw Error('Cloudflare HTTP '+r.status+' '+path+' '+(await r.text()).slice(0,250));return r.json();}
const zone=(await api('/zones?name=dealstrend.com')).result[0];if(!zone)throw Error('Exact zone is unavailable');
const routes=(await api('/zones/'+zone.id+'/workers/routes')).result;
fs.mkdirSync('artifacts',{recursive:true});fs.writeFileSync('artifacts/cj-route-backup.json',JSON.stringify({at:new Date().toISOString(),routes},null,2));
if(stage==='rollback'){
 const installed=routes.filter(r=>r.script===worker&&!r.pattern.includes('/__cj-preview/')&&!r.pattern.includes('/assets/js/'));
 const originals={'dealstrend.com/*':'sasta-canonical-sync-v11','dealstrend.com/product/*':'sastamilaga-redirects','dealstrend.com/global/p/*':'sasta-global-legacy-resilient-v2','dealstrend.com/global-shop/p/*':'sasta-global-product-design-v6','dealstrend.com/c/global/*':'sasta-global-category-seo-edge-v1','dealstrend.com/sitemap-global-qualified.xml':'sasta-qualified-sitemaps-quota-v2','dealstrend.com/sitemaps/global-qualified/*':'sasta-qualified-sitemaps-quota-v2'};
 for(const r of installed){if(originals[r.pattern])await api(`/zones/${zone.id}/workers/routes/${r.id}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:r.id,pattern:r.pattern,script:originals[r.pattern]})});else await api(`/zones/${zone.id}/workers/routes/${r.id}`,{method:'DELETE'});}
 fs.writeFileSync('artifacts/cj-rollback.json',JSON.stringify({at:new Date().toISOString(),routes:installed.map(r=>r.pattern)},null,2));console.log('Previous storefront routing restored; checkout routes were not changed.');process.exit(0);
}
const modules=[['worker.js','edge/cj-storefront.mjs'],['cj-render.mjs','edge/cj-render.mjs'],['cj-assets.mjs','edge/cj-assets.mjs']];
const form=new FormData();form.append('metadata',JSON.stringify({main_module:'worker.js',compatibility_date:'2026-11-15',bindings:[{type:'service',name:'ORIGIN',service:'sasta-wp-cron-autopilot'},{type:'service',name:'FALLBACK',service:'sasta-canonical-sync-v11'},{type:'service',name:'LEGACY_PRODUCTS',service:'sastamilaga-redirects'}],observability:{enabled:true,logs:{enabled:true,invocation_logs:true},traces:{enabled:true}}}));
const hashes={};for(const[name,file]of modules){const source=fs.readFileSync(file,'utf8');hashes[name]=createHash('sha256').update(source).digest('hex');form.append(name,new Blob([source],{type:'application/javascript+module'}),name);}
const deployment=await api(`/accounts/${account}/workers/scripts/${worker}`,{method:'PUT',body:form});
const patterns=stage==='production'?['dealstrend.com/*','dealstrend.com/shop/*','dealstrend.com/shop','dealstrend.com/search*','dealstrend.com/category/*','dealstrend.com/product/*','dealstrend.com/global/p/*','dealstrend.com/global-shop/p/*','dealstrend.com/c/global/*','dealstrend.com/ships-from/*','dealstrend.com/brand/*','dealstrend.com/guides/*','dealstrend.com/faq/*','dealstrend.com/account/*','dealstrend.com/shipping-policy/','dealstrend.com/assets/js/cj-storefront.js*','dealstrend.com/sitemap-cj.xml','dealstrend.com/sitemap-cj-products.xml','dealstrend.com/sitemap-cj-categories.xml','dealstrend.com/sitemap-cj-guides.xml','dealstrend.com/sitemap-cj-images.xml','dealstrend.com/sitemap-global-qualified.xml','dealstrend.com/sitemaps/global-qualified/*','dealstrend.com/feed-cj.*','dealstrend.com/llms.txt','dealstrend.com/llms-full.txt']:['dealstrend.com/__cj-preview/*'];
const changed=[];for(const pattern of patterns){if(/cart|checkout|wp-json|paypal|api\/cj/.test(pattern))throw Error('Transactional route is excluded');const existing=routes.find(r=>r.pattern===pattern);if(existing?.script===worker)continue;
 const payload=JSON.stringify({...(existing?{id:existing.id}:{}),pattern,script:worker,request_limit_fail_open:pattern==='dealstrend.com/*'});
 const r=await api(`/zones/${zone.id}/workers/routes${existing?'/'+existing.id:''}`,{method:existing?'PUT':'POST',headers:{'Content-Type':'application/json'},body:payload});changed.push({pattern,before:existing?.script||null,route_id:r.result.id});
}
const receipt={at:new Date().toISOString(),stage,worker,deployment_id:deployment.result.deployment_id,hashes,changed_routes:changed};fs.writeFileSync('artifacts/cj-deployment.json',JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
