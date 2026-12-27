/* Read-only production verification. Does not create accounts, cart items, orders, or payments. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
const base='https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/';
async function get(path){
 const r=await fetch(base+path,{signal:AbortSignal.timeout(15000),redirect:'error'});
 const body=await r.json();return {status:r.status,body};
}
test('Commerce health: connected production database',async()=>{const r=await get('dashboard/health');assert.equal(r.status,200);assert.equal(r.body.ok,true);assert.equal(r.body.service,'popitry-commerce-api');assert.equal(r.body.databaseConnected,true);});
for(const path of ['settings/public','products/public?limit=100&page=1','categories/home','banners/active','stores/public','products/trending?limit=3','products/recommendations?limit=6','pages/home']){
 test('Public API: '+path,async()=>{const r=await get(path);assert.equal(r.status,200);assert.ok(r.body.success!==false);});
}
for(const path of ['auth/me','cart','orders/my-orders','addresses','wishlist','notifications','wallet','price-alerts','store-follows']){
 test('Private endpoint denies unauthenticated GET: '+path,async()=>{const r=await get(path);assert.ok([401,403].includes(r.status));});
}
test('AI failure never contains fabricated recommendations',async()=>{
 const {body}=await get('products/recommendations?limit=6');
 if(body.available===false||body.source==='unavailable')assert.deepEqual(body.data,[]);
});
