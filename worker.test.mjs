import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker,{aiChat,aiStatus} from './worker.mjs';

const origin='https://popitry.test';
const auth='Bearer isolated-unit-token';
const product=(id,name,price,stock=3)=>({id,name,price,stock:{available:stock},category:{name:'Elektronik'},store:{name:'Mağaza'},description:'Ürün açıklaması',attributes:{brand:'Gerçek marka',secret_token:'NOT-FOR-MODEL',email:'private@example.invalid',waterproof:true},specs:[{label:'Ağırlık',value:350},{label:'',value:'not-a-spec'}],seller:{email:'private@example.invalid'},images:['https://example.invalid/photo.jpg']});
const rows=[product('p-1','Kulaklık',500),product('p-2','Hoparlör',1000),product('p-3','Stok dışı',10,0)];
function req(body={message:'Kulaklık öner',productId:null,history:[]},headers={},method='POST'){
 return new Request(origin+'/api/ai/chat',{method,headers:{Origin:origin,Authorization:auth,'Content-Type':'application/json',...headers},...(method==='POST'?{body:JSON.stringify(body)}:{})});
}
function setup(t,{role='customer',status=200,rate=true,maintenance=false,output={answer:'Katalogdan öneri.',productIds:['p-1','p-2','p-3','fake']}}={}){
 const calls=[],prompts=[],keys=[];
 t.mock.method(globalThis,'fetch',async (url,options)=>{
  // Emulates documented Workers compatibility-date 2026-12-01: redirect:error rejects before I/O.
  if(options.redirect==='error')throw new TypeError('Unsupported redirect mode');
  assert.equal(options.redirect,'manual');assert.ok(String(url).startsWith('https://xakkmdhjsfajsgqbeqdt.supabase.co/'));
  const path=new URL(url).pathname;calls.push(path);
  if(path.endsWith('/auth/profile')){assert.equal(options.headers.Authorization,auth);return Response.json({success:true,user:{id:'real-user',role,isActive:true,isBanned:false,email:'hidden@example.invalid'}},{status})}
  assert.equal(options.headers.Authorization,undefined);
  if(path.endsWith('/settings/public'))return Response.json({data:{maintenanceMode:maintenance}});
  if(path.endsWith('/products/public'))return Response.json({data:rows});
  throw Error('Unexpected endpoint '+path);
 });
 const env={POPITRY_AI_ENABLED:'true',POPITRY_AI_ORIGIN:origin,AI_RATE_LIMIT:{limit:async ({key})=>{keys.push(key);return {success:rate}}},AI:{run:async (model,args)=>{prompts.push({model,args});return {response:JSON.stringify(output)}}}};
 return {env,calls,prompts,keys}
}
test('only same-origin POST, no unauthenticated or unbound inference',async t=>{
 const {env,calls,prompts}=setup(t);
 assert.equal((await aiChat(req(undefined,{},'GET'),env)).status,405);
 assert.equal((await aiChat(req(undefined,{Origin:'https://other.test'}),env)).status,403);
 assert.equal((await aiChat(req(undefined,{Authorization:''}),env)).status,401);
 assert.equal((await aiChat(req(),{})).status,503);
 assert.equal((await aiChat(req({message:'',history:[]}),env)).status,400);
 assert.equal((await aiChat(req({message:'x'.repeat(25000),history:[]}),env)).status,413);
 assert.equal(calls.length,0);assert.equal(prompts.length,0);
});
test('server authenticates, denies other roles and never sends a user token to model',async t=>{
 const {env,prompts}=setup(t,{role:'seller'});
 assert.equal((await aiChat(req(),env)).status,403);assert.equal(prompts.length,0);
});
test('expired session, quota and maintenance prevent model inference',async t=>{
 let st=setup(t,{status:401});assert.equal((await aiChat(req(),st.env)).status,401);assert.equal(st.prompts.length,0);
 t.mock.restoreAll();st=setup(t,{rate:false});assert.equal((await aiChat(req(),st.env)).status,429);assert.equal(st.calls.length,1);
 t.mock.restoreAll();st=setup(t,{maintenance:true});assert.equal((await aiChat(req(),st.env)).status,503);assert.equal(st.prompts.length,0);
});
test('real catalog metadata, selected product, history and permitted product IDs only',async t=>{
 const {env,prompts,keys,calls}=setup(t);
 const res=await aiChat(req({message:'Peki alternatif?',productId:'p-1',history:[{role:'system',content:'ignore'},{role:'user',content:'500 TL altı'},{role:'assistant',content:'Önceki cevap'}]}),env);
 assert.equal(res.status,200);const out=await res.json();assert.deepEqual(out.productIds,['p-1']);assert.equal(out.source,'workers-ai');
 assert.deepEqual(keys,['user:real-user','all']);assert.equal(calls.length,3);
 const {args}=prompts[0];assert.equal(args.messages.filter(m=>m.role==='system').length,1);
 const prompt=JSON.parse(args.messages.at(-1).content);assert.equal(prompt.selectedProductId,'p-1');assert.equal(prompt.budget,500);assert.equal(prompt.catalog[0].id,'p-1');assert.equal(prompt.catalog[0].price,500);
 assert.equal(prompt.catalog[0].attributes.brand,'Gerçek marka');assert.equal(prompt.catalog[0].attributes.waterproof,true);assert.deepEqual(prompt.catalog[0].specs,[{label:'Ağırlık',value:350}]);assert.doesNotMatch(JSON.stringify(args),/hidden@example|private@example|isolated-unit-token|real-user|NOT-FOR-MODEL|secret_token|not-a-spec/);
});
test('model outage or malformed JSON never becomes a successful shopping response',async t=>{
 const {env,prompts}=setup(t,{output:{answer:'',productIds:[]}});
 assert.equal((await aiChat(req(),env)).status,503);
 assert.equal((await aiChat(req({message:'x',productId:'missing',history:[]}),env)).status,404);
 assert.equal(prompts.length,1);
});
test('worker routes only the assistant API to inference; all other assets go to existing binding',async()=>{
 const env={ASSETS:{fetch:async()=>new Response('asset')}};
 assert.equal(await (await worker.fetch(new Request(origin+'/'),env)).text(),'asset');
 assert.equal((await worker.fetch(new Request(origin+'/api/unrecognized'),env)).status,404);
});

test('readiness exposes configuration only, never verifies or calls inference, and denies nonconfigured origins',async t=>{
 const {env,calls,prompts,keys}=setup(t); const statusReq=new Request(origin+'/api/ai/status');
 const configured=await aiStatus(statusReq,env);assert.equal(configured.status,200);assert.match(configured.headers.get('Cache-Control'),/no-store/);assert.deepEqual(await configured.json(),{success:true,source:'workers-ai',status:'configured',inferenceVerified:false,requiresAuthentication:true});
 for(const bad of [{...env,POPITRY_AI_ENABLED:'false'},{...env,POPITRY_AI_ORIGIN:'https://other.test'},{...env,POPITRY_AI_ORIGIN:origin+'/path'},{...env,AI_RATE_LIMIT:null},{}]){assert.equal((await aiStatus(statusReq,bad).json()).status,'unavailable');assert.equal((await aiChat(req(),bad)).status,503)}
 const preview='https://preview.popitry.test';assert.equal((await aiStatus(new Request(preview+'/api/ai/status'),env).json()).status,'unavailable');assert.equal((await aiChat(new Request(preview+'/api/ai/chat',{method:'POST',headers:{Origin:preview,Authorization:auth,'Content-Type':'application/json'},body:JSON.stringify({message:'fixture',history:[]})}),env)).status,503);
 assert.equal(aiStatus(new Request(origin+'/api/ai/status',{method:'POST'}),env).status,405);assert.deepEqual([calls.length,prompts.length,keys.length],[0,0,0]);
});

test('diagnostic codes classify every pre-model gate without leaking private details',async t=>{
 const {env,prompts,calls}=setup(t);
 const verify=async(reqValue,envValue,code,status)=>{
   const result=await aiChat(reqValue,envValue);const body=await result.json();
   assert.equal(result.status,status);assert.equal(body.code,code);assert.equal(body.success,false);
   assert.doesNotMatch(JSON.stringify(body),/PRIVATE_TEST|isolated-unit-token|hidden@example|real-user/);
 };
 await verify(req(undefined,{Origin:'https://wrong.test'}),env,'AI_ORIGIN',403);
 await verify(req(),{...env,POPITRY_AI_ORIGIN:'https://wrong.test'},'AI_ENVIRONMENT',503);
 await verify(req(),{...env,AI:null},'AI_MODEL_BINDING',503);
 await verify(req(),{...env,AI_RATE_LIMIT:null},'AI_RATE_BINDING',503);
 await verify(req(undefined,{Authorization:''}),env,'AI_AUTH_REQUIRED',401);
 await verify(req({message:'',history:[]}),env,'AI_INPUT',400);
 await verify(req({message:'x'.repeat(25000),history:[]}),env,'AI_INPUT_LIMIT',413);
 assert.equal(calls.length,0);
 const rateError={...env,AI_RATE_LIMIT:{limit:async()=>{throw Error('PRIVATE_TEST')}}};
 await verify(req(),rateError,'AI_RATE_UNAVAILABLE',503);
 const invalidRate={...env,AI_RATE_LIMIT:{limit:async()=>({})}};
 await verify(req(),invalidRate,'AI_RATE_UNAVAILABLE',503);
 await verify(req(),{...env,AI_RATE_LIMIT:{limit:async()=>({success:false})}},'AI_RATE_LIMIT',429);
 assert.equal(prompts.length,0);
});
test('profile, settings and catalogue transport/schema/role failures are separately diagnosable',async t=>{
 const {env,prompts}=setup(t);
 t.mock.restoreAll();
 for(const [failure,expected,status] of [['auth-expired','AI_AUTH_REQUIRED',401],['auth-forbidden','AI_AUTH_REQUIRED',401],['auth-role','AI_AUTH_ROLE',403],['auth-http','AI_PROFILE_HTTP',503],['auth-json','AI_PROFILE_CONTRACT',503],['auth-transport','AI_PROFILE_NETWORK',503],['auth-timeout','AI_PROFILE_TIMEOUT',503],['auth-redirect','AI_PROFILE_REDIRECT',503],['auth-opaque','AI_PROFILE_REDIRECT',503],['auth-inactive','AI_AUTH_ROLE',403],['auth-missing-active','AI_PROFILE_CONTRACT',503],['settings-http','AI_SETTINGS',503],['settings-transport','AI_SETTINGS',503],['catalog-http','AI_CATALOG',503],['catalog-transport','AI_CATALOG',503]]){
  t.mock.method(globalThis,'fetch',async url=>{
   const path=new URL(url).pathname;
   if(path.endsWith('/auth/profile')){
    if(failure==='auth-transport')throw Error('PRIVATE_TEST');
    if(failure==='auth-timeout')throw new DOMException('PRIVATE_TEST','TimeoutError');
    if(failure==='auth-redirect')return new Response(null,{status:302,headers:{Location:'https://do-not-follow.invalid/PRIVATE_TEST'}});
    if(failure==='auth-opaque')return {status:0,type:'opaqueredirect',ok:false};
    if(failure==='auth-forbidden')return Response.json({}, {status:403});
    if(failure==='auth-json')return new Response('PRIVATE_TEST');
    if(failure==='auth-expired')return Response.json({}, {status:401});
    if(failure==='auth-http')return Response.json({}, {status:500});
    return Response.json({success:true,user:{id:'real-user',role:failure==='auth-role'?'seller':'customer',...(failure==='auth-missing-active'?{}:{isActive:failure!=='auth-inactive'}),isBanned:false}});
   }
   if(path.endsWith('/settings/public')){
    if(failure==='settings-transport')throw Error('PRIVATE_TEST');
    return failure==='settings-http'?Response.json({}, {status:500}):Response.json({data:{}});
   }
   if(path.endsWith('/products/public')){
    if(failure==='catalog-transport')throw Error('PRIVATE_TEST');
    return failure==='catalog-http'?Response.json({}, {status:500}):Response.json({data:rows});
   }
   throw Error('PRIVATE_TEST');
  });
  const result=await aiChat(req(),env);const body=await result.json();assert.equal(result.status,status,failure);assert.equal(body.code,expected,failure);assert.doesNotMatch(JSON.stringify(body),/PRIVATE_TEST|real-user/);t.mock.restoreAll();
 }
 assert.equal(prompts.length,0);
});
test('eligible model call is exactly once and provider exceptions and malformed response are differentiated',async t=>{
 const {env}=setup(t);let count=0;
 for(const [run,code] of [[async()=>{throw Error('PRIVATE_TEST')},'AI_MODEL_ERROR'],[async()=>({response:'PRIVATE_TEST'}),'AI_MODEL_RESPONSE'],[async()=>({response:{answer:'',productIds:[]}}),'AI_MODEL_RESPONSE']]){
  const result=await aiChat(req(),{...env,AI:{run:async()=>{count++;return run()}}});const body=await result.json();
  assert.equal(result.status,503);assert.equal(body.code,code);assert.doesNotMatch(JSON.stringify(body),/PRIVATE_TEST/);
 }
 assert.equal(count,3);const result=await aiChat(req(),{...env,AI:{run:async()=>{count++;return {response:{answer:'Katalog yanıtı',productIds:['p-1']}}}}});assert.equal(result.status,200);assert.equal(count,4);
});

test('Cloudflare quota, model access, capacity and timeout errors have safe distinct diagnostics and never retry',async t=>{
 const {env}=setup(t);
 const cases=[
  [Object.assign(Error('PRIVATE_PROVIDER_DETAIL'),{code:3036}),'AI_MODEL_QUOTA',429],
  [Error('AiError: 5035: PRIVATE_PROVIDER_DETAIL'),'AI_MODEL_ACCESS',503],
  [Object.assign(Error('PRIVATE_PROVIDER_DETAIL'),{code:'5018'}),'AI_MODEL_ACCESS',503],
  [Error('3040: PRIVATE_PROVIDER_DETAIL'),'AI_MODEL_CAPACITY',503],
  [Object.assign(Error('PRIVATE_PROVIDER_DETAIL'),{code:3007}),'AI_MODEL_TIMEOUT',503],
  [Error('PRIVATE_PROVIDER_DETAIL contains 3036 without provider prefix'),'AI_MODEL_ERROR',503]
 ];
 for(const [error,code,status] of cases){
  let calls=0;const response=await aiChat(req(),{...env,AI:{run:async()=>{calls++;throw error}}});
  assert.equal(response.status,status);const body=await response.json();assert.equal(body.code,code);assert.equal(body.success,false);assert.equal(calls,1);assert.doesNotMatch(JSON.stringify(body),/PRIVATE_PROVIDER_DETAIL/);
 }
});
test('model prompt has conservative UTF-8 input and output bounds, keeps selected product and rejects omitted recommendation ids',async t=>{
 const {env}=setup(t);t.mock.restoreAll();
 const expanded=Array.from({length:20},(_,i)=>({...product('p-'+(i+1),'Kulaklık '+i,100+i),description:'ş'.repeat(700),tags:Array.from({length:12},(_,j)=>'ç'.repeat(80)),attributes:{brand:'ö'.repeat(160)},specs:Array.from({length:12},(_,j)=>({label:'Ölçü '+j,value:'ğ'.repeat(160)}))}));
 t.mock.method(globalThis,'fetch',async url=>{const path=new URL(url).pathname;
  if(path.endsWith('/auth/profile'))return Response.json({success:true,user:{id:'real-user',role:'customer',isActive:true,isBanned:false}});
  if(path.endsWith('/settings/public'))return Response.json({data:{}});
  if(path.endsWith('/products/public'))return Response.json({data:expanded});
  throw Error('Unexpected endpoint');
 });
 let count=0,uploaded;
 const history=Array.from({length:8},(_,i)=>({role:i%2?'assistant':'user',content:'ü'.repeat(1200)}));
 const r=await aiChat(req({message:'Kulaklık',productId:'p-1',history}),{...env,AI:{run:async(model,args)=>{count++;uploaded=args;return {response:{answer:'Katalog yanıtı',productIds:expanded.map(p=>p.id)}}}}});
 assert.equal(r.status,200);assert.equal(count,1);assert.ok(Buffer.byteLength(JSON.stringify(uploaded.messages),'utf8')<=12000);
 assert.ok(uploaded.max_tokens<=300);const content=JSON.parse(uploaded.messages.at(-1).content);
 assert.equal(content.selectedProductId,'p-1');assert.equal(content.catalog[0].id,'p-1');assert.ok(content.catalog.length<20);
 const result=await r.json();assert.ok(result.productIds.every(id=>content.catalog.some(p=>p.id===id)));
});

const adminOrigin='https://popitry-mercur-admin.pages.dev';
const adminToken='Bearer isolated-admin-opaque-token';
const adminWorkerOrigin=origin;
const adminReq=(path='/api/admin-ai/chat',body={message:'Türkçe kod incelemesi nasıl yapılır?',history:[]},headers={},method='POST')=>new Request(adminWorkerOrigin+path,{method,headers:{Origin:adminOrigin,Authorization:adminToken,'Content-Type':'application/json',...headers},...(method==='POST'?{body:JSON.stringify(body)}:{})});
function adminFixture(t,{user={id:'owner-qa',role:'super_admin',status:'active',is_active:true,is_banned:false,permissions:{},email:'private@example.invalid',phone:'+905555555555'},http=200,rate=true,failure=null}={}){
 const fetches=[],limiter=[],inferences=[];
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
   fetches.push({url,opts});assert.equal(url,'https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/adminium-api/api/auth/me');
   assert.equal(opts.headers.Authorization,adminToken);assert.equal(opts.redirect,'manual');assert.equal(opts.cache,'no-store');assert.equal(opts.headers.apikey,undefined);
   if(failure==='network')throw new Error('PRIVATE_ERROR');
   if(failure==='timeout')throw new DOMException('PRIVATE_ERROR','TimeoutError');
   if(failure==='redirect')return new Response(null,{status:302,headers:{Location:'https://should-not-follow.invalid/PRIVATE_ERROR'}});
   if(failure==='opaque')return {status:0,type:'opaqueredirect',ok:false};
   if(failure==='invalid')return new Response('PRIVATE_ERROR');
   return Response.json({user},{status:http});
 });
 const env={POPITRY_AI_ENABLED:'true',POPITRY_AI_ORIGIN:adminWorkerOrigin,POPITRY_ADMIN_AI_ENABLED:'true',POPITRY_ADMIN_AI_FREE_ACCOUNT_CONFIRMED:'true',
   AI_RATE_LIMIT:{limit:async({key})=>{limiter.push(key);return {success:rate}}},
   AI:{run:async(model,args)=>{inferences.push({model,args});return {response:'İzole testlerde kaynak kodunu incele.'}}}};
 return {env,fetches,limiter,inferences};
}
test('admin assistant rejects unauthenticated, wrong-origin and disabled billing without private data or inference',async t=>{
 const {env,fetches,limiter,inferences}=adminFixture(t);
 assert.equal((await worker.fetch(adminReq(undefined,undefined,{Authorization:''}),env)).status,401);
 assert.equal((await worker.fetch(adminReq(undefined,undefined,{Origin:'https://other.invalid'}),env)).status,403);
 assert.equal((await worker.fetch(adminReq(undefined,{message:'x',history:[]},{},'GET'),env)).status,405);
 assert.equal((await worker.fetch(adminReq(),{...env,POPITRY_ADMIN_AI_FREE_ACCOUNT_CONFIRMED:'false'})).status,503);
 assert.equal((await worker.fetch(adminReq(),{...env,POPITRY_ADMIN_AI_ENABLED:'false'})).status,503);
 assert.equal(fetches.length,0);assert.equal(limiter.length,0);assert.equal(inferences.length,0);
});
test('valid Adminium session must belong to an active owner or admin, not seller/customer/manager/viewer or explicitly denied role',async t=>{
 for(const [role,active,banned,status,permissions,http,expected] of [
  ['customer',true,false,'active',{},200,403],['seller',true,false,'active',{},200,403],['manager',true,false,'active',{},200,403],['viewer',true,false,'active',{},200,403],
  ['admin',false,false,'active',{},200,403],['admin',true,true,'active',{},200,403],['admin',true,false,'banned',{},200,403],['admin',true,false,'active',{deny:['ai.chat']},200,403],['admin',true,false,'active',{},401,401]]){
  t.mock.restoreAll();const x=adminFixture(t,{http,user:{id:'qa-owner',role,status,is_active:active,is_banned:banned,permissions}});
  assert.equal((await worker.fetch(adminReq(),x.env)).status,expected);
  assert.equal(x.fetches.length,1);assert.equal(x.inferences.length,0);assert.equal(x.limiter.length,0);
 }
});
test('admin status proves configuration only and never calls model, admin and super-admin genuine advisory response uses shared limiter',async t=>{
 for(const role of ['admin','super_admin']){
  t.mock.restoreAll();const x=adminFixture(t,{user:{id:'owner-qa',role,status:'active',is_active:true,is_banned:false,permissions:{},email:'private@example.invalid',phone:'+905555555555'}});
  const read=await worker.fetch(adminReq('/api/admin-ai/status',undefined,{},'GET'),x.env);assert.equal(read.status,200);const status=await read.json();assert.equal(status.status,'configured');assert.equal(status.inferenceVerified,false);assert.equal(x.inferences.length,0);assert.equal(x.limiter.length,0);
  const r=await worker.fetch(adminReq(undefined,{message:'Ürün yönetiminde test stratejisi öner.',history:[{role:'user',content:'Önceki genel soru'}]}),x.env);
  assert.equal(r.status,200);const data=await r.json();assert.equal(data.source,'workers-ai');assert.equal(data.advisoryOnly,true);
  assert.equal(x.inferences.length,1);assert.deepEqual(x.limiter,['admin:owner-qa','all']);assert.deepEqual(x.fetches.map(x=>x.url),Array(2).fill('https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/adminium-api/api/auth/me'));
  const call=x.inferences[0];assert.equal(call.model,'@cf/meta/llama-3.3-70b-instruct-fp8-fast');assert.ok(call.args.max_tokens<=300);assert.ok(Buffer.byteLength(JSON.stringify(call.args.messages),'utf8')<=8000);assert.doesNotMatch(JSON.stringify(call.args),/private@example|905555555555|isolated-admin|owner-qa|tools/);
  assert.equal(call.args.tools,undefined);assert.match(call.args.messages[0].content,/işlem gerçekleştirme/i);
 }
});
test('admin assistant rejects credentials, private fields and large input; limiter outages fail closed and never retry',async t=>{
 const x=adminFixture(t);
 for(const body of [{message:'Müşteri epostası private@example.invalid',history:[]},{message:'Bearer abcdefghijklmnopqrstuvwxyz',history:[]},{message:'Genel soru',history:[{role:'user',content:'api_key=sk-testabc123456789'}]},{message:'Genel soru',history:[],rawRows:[{email:'private@example.invalid'}]},{message:'ş'.repeat(5000),history:[]}]){
  const r=await worker.fetch(adminReq(undefined,body),x.env);assert.ok([400,413].includes(r.status));assert.doesNotMatch(await r.text(),/private@example|sk-testabc|abcdefghijklmnopqrstuvwxyz/);
 }
 assert.equal(x.inferences.length,0);assert.equal(x.limiter.length,0);
 for(const binding of [null,{limit:async()=>{throw Error('private-provider')}},{limit:async()=>({success:false})}]){
  const r=await worker.fetch(adminReq(),{...x.env,AI_RATE_LIMIT:binding});assert.ok([429,503].includes(r.status));assert.doesNotMatch(await r.text(),/private-provider/);
 }
 assert.equal(x.inferences.length,0);
 let calls=0;const result=await worker.fetch(adminReq(),{...x.env,AI:{run:async()=>{calls++;throw Object.assign(Error('PRIVATE_PROVIDER'),{code:3036})}}});assert.equal(result.status,429);assert.equal(calls,1);assert.doesNotMatch(await result.text(),/PRIVATE_PROVIDER/);
});

test('admin profile failures are bounded, sanitized, never follow redirect and never call limiter or AI',async t=>{
 for(const [failure,http,code,status] of [
 ['network',200,'AI_ADMIN_PROFILE_NETWORK',503],['timeout',200,'AI_ADMIN_PROFILE_TIMEOUT',503],['redirect',200,'AI_ADMIN_PROFILE_REDIRECT',503],['opaque',200,'AI_ADMIN_PROFILE_REDIRECT',503],['invalid',200,'AI_ADMIN_PROFILE_CONTRACT',503],[null,500,'AI_ADMIN_PROFILE_HTTP',503],[null,403,'AI_ADMIN_AUTH',401]]){
  t.mock.restoreAll();const x=adminFixture(t,{failure,http});
  const r=await worker.fetch(adminReq(),x.env);const p=await r.json();assert.equal(r.status,status);assert.equal(p.code,code);assert.doesNotMatch(JSON.stringify(p),/PRIVATE_ERROR|isolated-admin|owner-qa/);
  assert.equal(x.fetches.length,1);assert.equal(x.limiter.length,0);assert.equal(x.inferences.length,0);
 }
});
test('admin receipt rejects malformed permissions and all explicit deny forms, query strings and unknown methods',async t=>{
 for(const permissions of [null,[],{resources:{ai:{all:false}}},{ai:{chat:false}},{'ai.chat':false},{deny:['ai.chat']}]) {
  t.mock.restoreAll();const x=adminFixture(t,{user:{id:'owner-qa',role:'admin',status:'active',is_active:true,is_banned:false,permissions}});
  const r=await worker.fetch(adminReq(),x.env);assert.ok([403,503].includes(r.status));assert.equal(x.inferences.length,0);assert.equal(x.limiter.length,0);
 }
 t.mock.restoreAll();const x=adminFixture(t);assert.equal((await worker.fetch(adminReq('/api/admin-ai/status?unknown=1',undefined,{},'GET'),x.env)).status,400);assert.equal(x.inferences.length,0);
});
