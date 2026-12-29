const {test}=require('node:test'),assert=require('node:assert/strict');
const {createParentSellerHandoff,handoffEnabled}=require('./seller-workspace.js');
const PARENT='https://popitry-plus.popitrycompny.workers.dev',CHILD='https://popitry-seller-web.pages.dev',rid='R'.repeat(43),challenge='a'.repeat(64),code='C'.repeat(43);
const ready={v:1,type:'popitry:seller:ready',requestId:rid,challenge};
const state=s=>({v:1,type:'popitry:seller:state',requestId:rid,state:s});
const rsp=(status,data)=>({status,json:async()=>data});
function fixture({enabled=true,origin=PARENT,framed=false,search='',status={success:true,enabled:true,protocol:1,registrationEnabled:true},issue=null}={}){
 const calls=[],states=[],messages=[],listeners=new Set(),timers=new Map();let i=0,aborts=0;
 const win={addEventListener(type,fn){listeners.add(fn)},removeEventListener(type,fn){listeners.delete(fn)}};win.parent=framed?{}:win;
 const source={postMessage(data,target){messages.push({data:JSON.parse(JSON.stringify(data)),target})}};
 const frame={contentWindow:source,src:''},loc={origin,search};
 const client=createParentSellerHandoff({win,location:loc,frame,enabled,transport:async(url,options)=>{calls.push({url,options});if(url.endsWith('/status'))return rsp(200,status);return issue?issue(url,options):rsp(url.endsWith('register')?201:200,{success:true,requestId:rid,code,expiresIn:60})},onPhase:s=>states.push(s),timer:fn=>{timers.set(++i,fn);return i},clearTimer:id=>timers.delete(id),makeAbort:()=>({signal:{},abort(){aborts++}})});
 const emit=(data,{origin=CHILD,which=source}={})=>{for(const fn of listeners)fn({origin,source:which,data})};const expire=()=>{for(const fn of [...timers.values()])fn()};
 return {client,frame,calls,states,messages,emit,expire,source,loc,listeners,aborts:()=>aborts};
}
async function readyFixture(opt){const x=fixture(opt);await x.client.start();x.emit(ready);return x}
const credentials=()=>({email:'fixture@example.invalid',password:'fixture-only'});
test('shipping activation on, explicit disabled fixture and no nested/preview/foreign session',async()=>{
 assert.equal(handoffEnabled(),true);
 for(const opt of [{enabled:false},{framed:true},{origin:'https://other.invalid'},{search:'?preview=mercury'}]){const x=fixture(opt);assert.equal(await x.client.start(),false);assert.equal(x.calls.length,0);assert.equal(x.frame.src,'');}
});
test('ready requires matching source/origin/shape and server capability',async()=>{
 const x=fixture(),boot=x.client.start();x.emit(ready,{origin:'https://evil.invalid'});x.emit(ready,{which:{}});x.emit({...ready,password:'counterfeit'});await boot;assert.equal(x.client.phase(),'waiting');x.emit(ready);assert.equal(x.client.phase(),'ready');assert.equal(x.client.registrationEnabled(),true);
 const disabled=await readyFixture({status:{success:true,enabled:false,protocol:1,registrationEnabled:false}});assert.equal(disabled.client.phase(),'failed');assert.equal(await disabled.client.submit('login',credentials()),false);assert.equal(disabled.calls.length,1);
});
test('one direct issuer POST, only opaque code to correct origin, child status gate',async()=>{
 const x=await readyFixture(),raw=credentials(),p=x.client.submit('login',raw);assert.equal(raw.password,'');assert.equal(x.client.phase(),'issuing');assert.equal(await x.client.submit('login',credentials()),false);assert.equal(await p,true);assert.equal(x.calls.length,2);assert.equal(x.calls[1].options.credentials,'omit');assert.equal(x.calls[1].options.headers.Authorization,undefined);assert.deepEqual(JSON.parse(x.calls[1].options.body),{requestId:rid,challenge,email:'fixture@example.invalid',password:'fixture-only'});assert.deepEqual(x.messages,[{data:{v:1,type:'popitry:seller:ticket',requestId:rid,code},target:CHILD}]);
 x.emit(state('authenticated'),{which:{}});x.emit({...state('authenticated'),token:'counterfeit'});assert.equal(x.client.phase(),'ticket');x.emit(state('authenticated'));assert.equal(x.client.phase(),'authenticated');x.emit(state('signed-out'));assert.equal(x.client.phase(),'signed-out');x.client.close();assert.equal(x.listeners.size,0);
});
test('registration requires both real policy flags and exact seller fields; pending is distinct',async()=>{
 const x=await readyFixture(),raw={...credentials(),confirmPassword:'fixture-only',name:'Fixture seller',storeName:'Fixture store',phone:''};
 assert.equal(await x.client.submit('register',{...raw},false),false);assert.equal(x.calls.length,1);assert.equal(await x.client.submit('register',raw,true),true);assert.deepEqual(Object.keys(JSON.parse(x.calls[1].options.body)).sort(),['requestId','challenge','email','password','name','storeName','phone'].sort());x.emit(state('pending'));assert.equal(x.client.phase(),'pending');
});
test('readiness timeout, expiry, malformed extra bearer and late cancellation fail closed',async()=>{
 let x=fixture();await x.client.start();x.expire();assert.equal(x.client.phase(),'failed');
 x=await readyFixture();await x.client.submit('login',credentials());x.expire();assert.equal(x.client.phase(),'failed');x.emit(state('authenticated'));assert.equal(x.client.phase(),'failed');
 x=await readyFixture({issue:()=>rsp(200,{success:true,requestId:rid,code,expiresIn:60,token:'counterfeit'})});assert.equal(await x.client.submit('login',credentials()),false);assert.equal(x.messages.length,0);
 let resolve;x=await readyFixture({issue:()=>new Promise(r=>resolve=r)});const p=x.client.submit('login',credentials());x.client.close();resolve(rsp(200,{success:true,requestId:rid,code,expiresIn:60}));assert.equal(await p,false);assert.equal(x.messages.length,0);assert.equal(x.aborts(),1);
});
