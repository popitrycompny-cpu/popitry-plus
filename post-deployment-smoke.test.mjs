import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assetExpectations,compareLiveAssets,digest,waitForRollout,versionedAssetPath} from './post-deployment-smoke.mjs';

const good='published bytes',old='previous release';
const expected=[{file:'index.html',path:'/',sha256:digest(good)},{file:'integration.css',path:'/integration.css',sha256:digest(good)},{file:'storefront-runtime.js',path:'/storefront-runtime.js',sha256:digest(good)}];
test('Asset expectations bind the five checked-out canonical assets',async()=>{
 const assets=await assetExpectations();
 assert.deepEqual(assets.map(x=>x.file),[...expected.map(x=>x.file),'seller-workspace.js','seller-workspace.css']);
 assert.equal(assets[0].path,'/');for(const a of assets.slice(1))assert.equal(a.path,'/'+a.file+'?v='+a.sha256.slice(0,12));
 assert.ok(assets.every(x=>/^[a-f0-9]{64}$/.test(x.sha256)));
});
test('Hash check detects mismatch, failed request and wrong HTTP status',async()=>{
 const result=await compareLiveAssets(expected,{fetchImpl:async (url,options)=>{
  assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.ok(!('authorization' in options.headers));
  if(url.pathname==='/')return new Response(old);
  if(url.pathname==='/integration.css')return new Response('not ready',{status:503});
  throw Error('network unavailable');
 }});
 assert.deepEqual(result.map(r=>r.match),[false,false,false]);
 assert.equal(result[0].live,digest(old));
 assert.equal(result[1].status,503);
 assert.equal(result[2].error,'network unavailable');
});
test('A late deployment succeeds only when all three hashes match on the same attempt',async()=>{
 let requests=0,waits=0;const logs=[];
 const result=await waitForRollout(expected,{attempts:3,delayMs:1,wait:async()=>{waits++},log:line=>logs.push(JSON.parse(line)),fetchImpl:async url=>{
  const attempt=Math.floor(requests/3)+1;requests++;
  return new Response(attempt===1||attempt===2&&url.pathname==='/integration.css'?old:good);
 }});
 assert.equal(requests,9);assert.equal(waits,2);assert.ok(result.every(r=>r.match));
 assert.deepEqual(logs.map(x=>x.matched),[false,false,true]);
});
test('A permanently stale deployment stops at the bounded limit with clear asset name',async()=>{
 let requests=0,waits=0;
 await assert.rejects(()=>waitForRollout(expected,{attempts:2,wait:async()=>{waits++},log:()=>{},fetchImpl:async url=>{requests++;return new Response(url.pathname==='/storefront-runtime.js'?old:good)}}),/after 2 attempts: storefront-runtime\.js.*SHA mismatch/);
 assert.equal(requests,6);assert.equal(waits,1);
});
test('Successful first check requires no retry',async()=>{
 const result=await waitForRollout(expected,{wait:async()=>assert.fail('must not wait'),log:()=>{},fetchImpl:async()=>new Response(good)});
 assert.ok(result.every(r=>r.match));
});

test('HTML asset version must equal the exact bytes digest and cannot be missing, duplicated, or stale',()=>{const sha=digest('actual bytes'),v=sha.slice(0,12),file='integration.css';assert.equal(versionedAssetPath(`<link href="./integration.css?v=${v}">`,file,sha),'/integration.css?v='+v);for(const html of ['<link href="integration.css">','<link href="integration.css?v=deadbeef0000">',`<link href="integration.css?v=${v}"><link href="integration.css">`])assert.throws(()=>versionedAssetPath(html,file,sha),/Invalid asset version/)});
