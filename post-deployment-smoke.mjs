/* Read-only check: verify canonical production responses, never deploy or mutate. */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const storefront='https://popitry-plus.popitrycompny.workers.dev/';
const paths=[['index.html','/'],['integration.css','/integration.css'],['storefront-runtime.js','/storefront-runtime.js']];
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

export async function assetExpectations(dir=new URL('.',import.meta.url)){
 return Promise.all(paths.map(async ([file,path])=>({
  file,path,sha256:digest(await readFile(new URL(file,dir)))
 })));
}
export async function compareLiveAssets(expected,{fetchImpl=fetch,timeoutMs=10_000}={}){
 return Promise.all(expected.map(async ({file,path,sha256})=>{
  try{
   const r=await fetchImpl(new URL(path,storefront),{method:'GET',redirect:'error',cache:'no-store',headers:{'cache-control':'no-cache'},signal:AbortSignal.timeout(timeoutMs)});
   if(r.status!==200)return {file,path,expected:sha256,status:r.status,match:false};
   const live=digest(Buffer.from(await r.arrayBuffer()));
   return {file,path,expected:sha256,live,status:r.status,match:live===sha256};
  }catch(error){
   return {file,path,expected:sha256,error:error instanceof Error?error.message:'request failed',match:false};
  }
 }));
}
export async function waitForRollout(expected,{attempts=12,delayMs=15_000,timeoutMs=10_000,fetchImpl=fetch,wait=sleep,log=console.log}={}){
 if(!expected.length||!Number.isInteger(attempts)||attempts<1||attempts>12)throw Error('Invalid bounded smoke configuration');
 let result=[];
 for(let attempt=1;attempt<=attempts;attempt++){
  result=await compareLiveAssets(expected,{fetchImpl,timeoutMs});
  const matched=result.every(r=>r.match);
  log(JSON.stringify({operation:'storefront rollout verification',attempt,attempts,matched,assets:result}));
  if(matched)return result;
  if(attempt<attempts)await wait(delayMs);
 }
 const bad=result.filter(r=>!r.match).map(r=>r.file+' ('+(r.error||'HTTP '+r.status+(r.live?' SHA mismatch':''))+')').join(', ');
 throw Error('Production rollout did not match checked-out assets after '+attempts+' attempts: '+bad);
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  await waitForRollout(await assetExpectations());
  console.log('PASS: all three live storefront assets match this checkout.');
 }catch(error){
  console.error('FAIL: '+error.message);
  process.exitCode=1;
 }
}
