import test from 'node:test';
import assert from 'node:assert/strict';
import {isSafePublicRoute, publicFailClosed} from './repair-cloudflare-public-routes.mjs';
const route=(pattern,flag=false)=>({id:'a'.repeat(32),script:'sasta-redirects',pattern,request_limit_fail_open:flag});
test('public shop/catalog/media routes are fail-open candidates',()=>{
 for(const p of ['dealstrend.com/shop/*','dealstrend.com/p/*','dealstrend.com/product/*','dealstrend.com/global-shop/p/*','dealstrend.com/blog/*','dealstrend.com/robots.txt','dealstrend.com/feeds/global/*'])
  assert.equal(isSafePublicRoute(route(p)),true,p);
 assert.equal(publicFailClosed([route('dealstrend.com/shop/*'),route('dealstrend.com/blog/*',true)]).length,1);
});
test('account, checkout, OAuth, API and operational routes are always excluded',()=>{
 for(const p of ['sastamilaga.com/api/cj/*','dealstrend.com/.well-known/oauth-protected-resource*','dealstrend.com/smcs-oauth/*','dealstrend.com/account/*','dealstrend.com/__ops-health.json','dealstrend.com/__cj-preview/*','dealstrend.com/cart/','dealstrend.com/checkout/','dealstrend.com/wc-auth/*','sastamilaga.com/wp-login.php','dealstrend.com/payment/*','dealstrend.com/webhook/*'])
  assert.equal(isSafePublicRoute(route(p)),false,p);
 assert.equal(isSafePublicRoute(route('other-site.com/shop/*')),false);
 assert.equal(isSafePublicRoute({...route('dealstrend.com/shop/*'),id:'bad'}),false);
});
