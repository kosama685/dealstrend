import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {pathToFileURL} from 'node:url';
const pkg=process.env.TRAVEL_PUPPETEER;
const {default:puppeteer}=await import(pathToFileURL(pkg).href);
const root=process.cwd(),date=n=>new Date(Date.now()+864e5*n).toISOString().slice(0,10);
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://localhost');
 const reply=d=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(d));};
 if(u.pathname==='/wp-json/sm-travel/v1/booking/config')return reply({search:false,market:false});
 if(u.pathname==='/wp-json/sm-travel/v1/duffel/stays')return reply({results:[]});
 if(u.pathname==='/api/travel-comparison/search'){
  let raw='';for await(const c of req)raw+=c;const q=JSON.parse(raw);
  if(q.type==='stays'&&!q.locationId)return reply({locations:[{locationId:'123',name:'Makkah, Saudi Arabia'}]});
  if(q.type==='stays')return reply({hotels:[{id:'hotel-1',name:'Test hotel',bestOption:{price:{amount:300,currency:'USD'}}}],searchToken:'abc'});
  return reply({flights:[{id:'flight-1',legs:[],bookingOptions:[{providerCode:'TEST',totalPrice:100,currency:'USD'}]}],searchToken:'abc'});
 }
 const file=path.join(root,u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname);
 if(!file.startsWith(root+'/')){res.writeHead(403);return res.end();}
 try{const data=await fs.readFile(file);const ext=path.extname(file);res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'})[ext]||'application/octet-stream');res.end(data);}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await puppeteer.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.setViewport({width:1280,height:900});
 await page.goto(base+'/travel/destination/makkah/',{waitUntil:'domcontentloaded'});
 await page.waitForSelector('[name="rooms"]');
 assert.equal(await page.$eval('[name="to"]',el=>el.value),'JED');
 await page.click('[data-triptype="one"]');
 await page.$eval('[name="from"]',el=>el.value='dmm');
 await page.$eval('[name="dep"]',(el,d)=>{el.value=d;el.dispatchEvent(new Event('change'));},date(22));
 await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.click('.search-go')]);
 let u=new URL(page.url());
 assert.equal(u.pathname,'/travel/compare/');assert.equal(u.searchParams.get('from'),'DMM');assert.equal(u.searchParams.get('to'),'JED');assert.equal(u.searchParams.get('trip'),'one');assert.equal(u.searchParams.has('ret'),false);
 await page.waitForFunction(()=>document.querySelector('#sm-provider-results').textContent.includes('Seller total for travellers'));
 assert.equal(await page.$eval('[name="from"]',e=>e.value),'DMM');
 assert.equal(await page.$eval('[name="ret"]',e=>e.disabled),true);
 await page.goto(base+'/travel/destination/makkah/',{waitUntil:'domcontentloaded'});
 await page.waitForSelector('[name="rooms"]');await page.click('[data-tab="stays"]');
 assert.equal(await page.$eval('[name="to"]',e=>e.value),'Makkah');
 assert.equal(await page.$eval('[name="from"]',e=>e.disabled),true);
 await page.select('[name="rooms"]','2');
 await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.click('.search-go')]);
 u=new URL(page.url());assert.equal(u.searchParams.get('type'),'stays');assert.equal(u.searchParams.get('city'),'Makkah');assert.equal(u.searchParams.get('rooms'),'2');
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('#sm-provider-results button')).some(e=>e.textContent==='Search this location'));
 await page.evaluate(()=>Array.from(document.querySelectorAll('#sm-provider-results button')).find(e=>e.textContent==='Search this location').click());
 await page.waitForFunction(()=>document.querySelector('#sm-provider-results').textContent.includes('Test hotel'));
 await page.setViewport({width:390,height:844});
 assert.ok(await page.$eval('.searchcard',e=>e.getBoundingClientRect().width<=390));
 assert.ok(!errors.some(x=>/forEach is not a function|find is not a function|Cannot read properties of null/.test(x)),errors.join('; '));
 console.log('PASS: Makkah default, one-way flight, editable results, hotel destination, room count, supplier location, mobile width.');
}finally{if(browser)await browser.close();server.close();}
