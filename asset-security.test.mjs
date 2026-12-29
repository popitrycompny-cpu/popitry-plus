import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import worker from './worker.mjs';

const root=new URL('./',import.meta.url);
const allow=['index.html','integration.css','seller-workspace.css','seller-workspace.js','storefront-runtime.js'];
const denied=['.env','.env.production','.dev.vars','.dev.vars.local','.git/config','.github/workflows/original-source-verification.yml','wrangler.jsonc','worker.mjs','worker.test.mjs','seller-handoff-smoke.cjs','seller-handoff.test.cjs','seller-workspace.test.cjs','responsive-smoke.cjs','public-smoke.mjs','README.md','design-source.sha256','uploads/example.key','node_modules/package/index.js','future-private.json'];
function exclusions(candidates){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'popitry-assetsignore-'));
 try{
  execFileSync('git',['init','-q',temp],{stdio:'ignore'});
  fs.writeFileSync(path.join(temp,'.gitignore'),fs.readFileSync(new URL('.assetsignore',root)));
  const result=execFileSync('git',['-C',temp,'check-ignore','--no-index','--stdin','-z'],{input:candidates.join('\0')+'\0'});
  return new Set(result.toString().split('\0').filter(Boolean));
 }finally{fs.rmSync(temp,{recursive:true,force:true})}
}
test('Cloudflare assetignore denies all files except the five exact browser assets',()=>{
 const ignore=fs.readFileSync(new URL('.assetsignore',root),'utf8').split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('#'));
 assert.deepEqual(ignore,['*',...allow.map(file=>'!/'+file)]);
 const excluded=exclusions([...allow,...denied]);
 for(const file of allow)assert.equal(excluded.has(file),false,file);
 for(const file of denied)assert.equal(excluded.has(file),true,file);
 // Any future local script/stylesheet/media reference must be included intentionally.
 const html=fs.readFileSync(new URL('index.html',root),'utf8');
 const refs=[...html.matchAll(/\b(?:src|href|poster)=["']([^"']+)["']/gi)].map(m=>m[1])
   .filter(v=>!v.startsWith('#')&&!/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(v))
   .map(v=>new URL(v,'https://fixture.invalid/').pathname.slice(1));
 for(const ref of refs)assert.ok(allow.includes(ref),'unreviewed local reference');
 for(const file of ['integration.css','seller-workspace.css'])for(const m of fs.readFileSync(new URL(file,root),'utf8').matchAll(/url\(\s*["']?([^\s)"']+)["']?\s*\)/gi)){const v=m[1];if(!v.startsWith('#')&&!/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(v))assert.ok(allow.includes(new URL(v,'https://fixture.invalid/').pathname.slice(1)),'unreviewed stylesheet asset')}
 for(const file of allow)assert.ok(fs.statSync(new URL(file,root)).isFile(),file);
});
test('the exact five browser assets contain no common server-only credential patterns (values never output)',()=>{
 const forbidden=[/\bsb_secret_[A-Za-z0-9_-]{20,}/,/\bsk_(?:live|test)_[A-Za-z0-9]{16,}/,/\bgithub_pat_[A-Za-z0-9_]{25,}/,/\bgh[pousr]_[A-Za-z0-9]{25,}/,/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/,/\bSUPABASE_SERVICE_ROLE_KEY\b/];
 for(const file of allow){
   const content=fs.readFileSync(new URL(file,root),'utf8');
   // An assertion message names only the file and class, not matched source or a credential.
   for(let i=0;i<forbidden.length;i++)assert.equal(forbidden[i].test(content),false,'server credential marker class '+i+' in '+file);
   for(const m of content.matchAll(/\beyJ[A-Za-z0-9_-]{10,}\.([A-Za-z0-9_-]{20,})\.[A-Za-z0-9_-]{20,}/g)){
     let payload;try{payload=JSON.parse(Buffer.from(m[1],'base64url').toString())}catch{continue}
     assert.equal(payload?.role==='service_role',false,'server-role JWT in '+file);
   }
 }
});
test('Worker routing keeps API requests outside the static asset binding; fixture sees only allowlisted paths',async()=>{
 const excluding=exclusions([...allow,...denied]);
 const hits=[];
 const env={ASSETS:{async fetch(request){const name=new URL(request.url).pathname.slice(1)||'index.html';hits.push(name);return new Response('',{status:allow.includes(name)&&!excluding.has(name)?200:404})}}};
 const origin='https://popitry-plus.popitrycompny.workers.dev';
 for(const file of allow){const res=await worker.fetch(new Request(origin+'/'+file),env);assert.equal(res.status,200,file)}
 for(const file of denied){const res=await worker.fetch(new Request(origin+'/'+file),env);assert.equal(res.status,404,file)}
 const before=hits.length;
 for(const route of ['/api/private/fixture','/api/ai/chat']){
   const res=await worker.fetch(new Request(origin+route),env);assert.notEqual(res.status,200,route);
 }
 const readiness=await worker.fetch(new Request(origin+'/api/ai/status'),env);assert.equal(readiness.status,200);const status=await readiness.json();assert.equal(status.inferenceVerified,false);assert.equal(status.status,'unavailable');assert.equal(status.requiresAuthentication,true);
 assert.equal(hits.length,before,'API paths never route to static binding');
});
