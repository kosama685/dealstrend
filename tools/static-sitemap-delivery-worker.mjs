// Read-only sitemap delivery from the public GitHub source. No commerce requests.
const HOST='dealstrend.com';
const RAW='https://raw.githubusercontent.com/kosama685/dealstrend/main';
const EXACT=new Set(['/sitemap_index.xml','/sitemap-blog.xml','/sitemap-cj-global-categories.xml','/sitemap-landing.xml','/sitemap-campaigns.xml','/sitemap-visa.xml','/travel/sitemap.xml']);
const STATIC=/^\/sitemaps\/sitemap-static-[0-9]{5}\.xml$/;
const LIMIT=50*1024*1024;
// Populated by the validated snapshot builder; public XML only, never secrets.
const SNAPSHOT = /*__SITEMAP_SNAPSHOT__*/ {};
function xmlResponse(body,method,source,etag){return new Response(method==='HEAD'?null:body,{status:200,headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=120, s-maxage=120','X-Content-Type-Options':'nosniff','X-Sasta-Sitemap-Source':source,...(etag?{ETag:etag}:{})}})}
function err(status,method,reason='unavailable'){return new Response(method==='HEAD'?null:'Sitemap temporarily unavailable: '+reason,{status,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(status===503?{'Retry-After':'300'}:{})}})}
export default {async fetch(req){
 const u=new URL(req.url),m=req.method;
 if(u.hostname!==HOST||u.search)return err(404,m);
 if(m!=='GET'&&m!=='HEAD')return new Response(null,{status:405,headers:{Allow:'GET, HEAD','Cache-Control':'no-store'}});
 if(u.pathname==='/sitemap.xml')return new Response(null,{status:301,headers:{Location:'https://'+HOST+'/sitemap_index.xml','Cache-Control':'public, max-age=300'}});
 if(!EXACT.has(u.pathname)&&!STATIC.test(u.pathname))return err(404,m);
 if(Object.prototype.hasOwnProperty.call(SNAPSHOT,u.pathname))return xmlResponse(SNAPSHOT[u.pathname],m,'validated-github-snapshot-v2');
 try{
 const upstream=await fetch(RAW+u.pathname,{redirect:'follow',headers:{Accept:'text/plain, */*','User-Agent':'DealsTrend-Sitemap-Delivery/1.1'}});
 if(upstream.status===404)return err(404,m);
 if(upstream.status!==200)return err(503,m,'upstream-status-'+upstream.status);
 if(Number(upstream.headers.get('content-length')||0)>LIMIT)return err(503,m,'size-limit');
 const bytes=await upstream.arrayBuffer(); if(bytes.byteLength>LIMIT)return err(503,m,'size-limit');
 const xml=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 const expected=u.pathname==='/sitemap_index.xml'?'sitemapindex':'urlset';
 const clean=xml.replace(/^\uFEFF/,'').trim().replace(/^<\?xml[^?]*\?>\s*/,'');
 if(!clean.startsWith('<'+expected+' ')||!clean.includes('http://www.sitemaps.org/schemas/sitemap/0.9')||!clean.endsWith('</'+expected+'>')||/<!DOCTYPE/i.test(clean))return err(503,m,'invalid-xml-envelope');
 return xmlResponse(bytes,m,'github-main-static-v1',upstream.headers.get('etag'));
 }catch(e){console.error('sitemap upstream fetch failed',String(e));return err(503,m,'upstream-fetch-failed')}
}};
