/* Isolated two-origin parent handoff fixture. All request routes are fulfilled
 * locally; no production account, password, order, write, or external request. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{chromium}=require('playwright');
const root=__dirname,PARENT='https://popitry-plus.popitrycompny.workers.dev',SELLER='https://popitry-seller-web.pages.dev',CHILD=SELLER+'/?mode=seller&embed=popitry-handoff-v1',LEGACY=SELLER+'/?mode=seller',API='https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/';
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const html=read('index.html'),runtime=read('storefront-runtime.js'),seller=read('seller-workspace.js'),css=read('integration.css'),sellerCss=read('seller-workspace.css');
assert.ok(seller.includes('const HANDOFF_V1_ENABLED=true;'),'shipping activation candidate is enabled; server status remains required');
const fixtureProduct={id:'fixture-product',name:'Isolated product',price:10,stock:{available:1},category:{id:'fixture-category',name:'Fixture category'},store:{id:'fixture-store',name:'Fixture store'},images:[]};
const publicData={'settings/public':{success:true,data:{commerce:{sellerRegistrationEnabled:true},splashScreen:{enabled:false}}},'products/public?limit=100&page=1':{success:true,data:[fixtureProduct]},'categories/home':{success:true,data:[{id:'fixture-category',name:'Fixture category',slug:'fixture'}]},'stores/public':{success:true,data:[{id:'fixture-store',name:'Fixture store',slug:'fixture-store'}]},'banners/active':{success:true,data:[]},'products/trending?limit=30':{success:true,data:[],source:'recent_paid_deliveries'},'products/recommendations?limit=6':{success:true,data:[]},'payments/methods':{methods:[]}};
function childDoc({rid,challenge,verifier,mode}){
 const script=`const rid=${JSON.stringify(rid)},challenge=${JSON.stringify(challenge)},verifier=${JSON.stringify(verifier)},mode=${JSON.stringify(mode)};window.fixtureTickets=0;
 const msg={v:1,type:'popitry:seller:ready',requestId:rid,challenge};
 window.addEventListener('message',async e=>{if(e.origin!==${JSON.stringify(PARENT)}||e.source!==window.parent||e.data?.v!==1||e.data?.type!=='popitry:seller:ticket'||e.data?.requestId!==rid||Object.keys(e.data).sort().join(',')!=='code,requestId,type,v')return;
 window.fixtureTickets++;if(mode==='expiry')return;const r=await fetch(${JSON.stringify(API+'auth/seller/embed/redeem')},{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',body:JSON.stringify({requestId:rid,code:e.data.code,verifier})});if(r.status!==200)return;
 document.getElementById('nativeFixture').textContent=mode==='pending'?'Fixture pending view':'Fixture seller app';window.parent.postMessage({v:1,type:'popitry:seller:state',requestId:rid,state:mode==='pending'?'pending':'authenticated'},${JSON.stringify(PARENT)});});
 window.fixtureReady=()=>window.parent.postMessage(msg,${JSON.stringify(PARENT)});window.fixtureSignOut=()=>window.parent.postMessage({v:1,type:'popitry:seller:state',requestId:rid,state:'signed-out'},${JSON.stringify(PARENT)});`;
 return '<main id="nativeFixture">Isolated native bridge fixture</main><script>'+script+'<\/script>';
}
async function install(browser,{width=390,enabled=true,mode='approved',serverEnabled=true,registration=true,entry=''}={}){
 const ctx=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});const calls=[],errors=[],unhandled=[];
 let rid=crypto.randomBytes(32).toString('base64url'),verifier=crypto.randomBytes(32).toString('base64url'),challenge=crypto.createHash('sha256').update(verifier).digest('hex'),ticket=crypto.randomBytes(32).toString('base64url'),releaseIssue,releaseRedeem;
 const held=mode==='cancel'?new Promise(r=>releaseIssue=r):null;
 const redeemHeld=mode==='approved-hold'?new Promise(r=>releaseRedeem=r):null;
 const reply=(r,status,data,origin=PARENT)=>r.fulfill({status,headers:{'content-type':'application/json','access-control-allow-origin':origin,'access-control-allow-headers':'Content-Type, Authorization','access-control-allow-methods':'GET, POST, OPTIONS'},body:JSON.stringify(data)});
 const makeFile=(r,contentType,body)=>r.fulfill({contentType,body});
 await ctx.route('**/*',async r=>{
  const request=r.request(),u=request.url(),method=request.method();
  if(u.startsWith(PARENT+'/')){
   const pathname=new URL(u).pathname;
   if(pathname==='/seller-workspace.js')return makeFile(r,'text/javascript',enabled?seller:seller.replace('const HANDOFF_V1_ENABLED=true;','const HANDOFF_V1_ENABLED=false;'));
   if(pathname==='/storefront-runtime.js')return makeFile(r,'text/javascript',runtime);
   if(pathname==='/integration.css')return makeFile(r,'text/css',css);
   if(pathname==='/seller-workspace.css')return makeFile(r,'text/css',sellerCss);
   if(pathname==='/api/ai/status')return reply(r,200,{success:true,status:'unavailable',inferenceVerified:false,requiresAuthentication:true});
   if(pathname==='/')return makeFile(r,'text/html',html);
   return r.abort();
  }
  if(u===CHILD)return makeFile(r,'text/html',childDoc({rid,challenge,verifier,mode}));
  if(u===LEGACY)return makeFile(r,'text/html','<main id="legacyFixture">Existing standalone seller login fixture</main>');
  if(u.startsWith('https://codex-wrapper.invalid/'))return makeFile(r,'text/html','<iframe id="nested" sandbox="allow-scripts allow-same-origin allow-forms" src="'+PARENT+'/"></iframe>');
  if(u.startsWith(API)){
   const key=u.slice(API.length),hdr=await request.allHeaders(),origin=hdr.origin===SELLER?SELLER:PARENT;
   if(method==='OPTIONS')return r.fulfill({status:204,headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'Content-Type, Authorization','access-control-allow-methods':'GET, POST, OPTIONS'}});
   if(key.startsWith('auth/seller/embed/')){
    const body=method==='POST'?request.postDataJSON():null;
    assert.equal(hdr.authorization,undefined,'handoff never receives bearer');
    calls.push({key,method,body});
    if(key.endsWith('/status'))return reply(r,200,{success:true,enabled:serverEnabled,protocol:1,registrationEnabled:registration});
    if(key.endsWith('/login')||key.endsWith('/register')){
     assert.equal(hdr.origin,PARENT);assert.equal(body.requestId,rid);assert.equal(body.challenge,challenge);
     if(held)await held;
     try{return await reply(r,key.endsWith('/register')?201:200,{success:true,requestId:rid,code:ticket,expiresIn:60})}catch(_){return;}
    }
    if(key.endsWith('/redeem')){assert.equal(hdr.origin,SELLER);assert.deepEqual(body,{requestId:rid,code:ticket,verifier});if(redeemHeld)await redeemHeld;return reply(r,200,{success:true,token:'fixture-child-only',user:{id:'fixture-seller',role:'seller',sellerStatus:mode==='pending'?'pending':'approved'}},SELLER);}
   }
   if(method==='GET'&&key.startsWith('products/public?cursorMode=1&'))return reply(r,200,{...publicData['products/public?limit=100&page=1'],pagination:'cursor-v1',limit:100,hasMore:false,nextCursor:null});
   if(method==='GET'&&key.startsWith('categories/home?cursorMode=1&'))return reply(r,200,{...publicData['categories/home'],pagination:'cursor-v1',limit:100,hasMore:false,nextCursor:null});
   if(method==='GET'&&publicData[key])return reply(r,200,publicData[key]);
   if(key==='auth/login'&&method==='POST'){const body=request.postDataJSON();calls.push({key,method,body});assert.equal(body.scope,'customer');return reply(r,200,{success:true,token:'fixture-customer-only',user:{id:'fixture-customer',role:'customer',name:'Fixture customer'}});}
   if(method==='GET'&&['wishlist','cart','price-alerts','store-follows'].includes(key))return reply(r,200,{items:[]});
   if(method==='GET'&&key==='orders/my-orders')return reply(r,200,{orders:[]});
   if(method==='GET'&&key==='addresses')return reply(r,200,{addresses:[]});
   if(method==='GET'&&key==='wallet')return reply(r,200,{wallet:null});
   if(method==='GET'&&key==='notifications')return reply(r,200,{notifications:[]});
  }
  if(/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(u))return r.abort();
  unhandled.push(u);return r.abort();
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 if(mode==='expiry')await page.addInitScript(()=>{const real=window.setTimeout.bind(window);window.setTimeout=(fn,ms,...args)=>real(fn,ms===60000?100:ms,...args);});
 await page.goto(PARENT+'/'+entry);await page.waitForFunction(()=>!document.body.classList.contains('static'));
 const guest=async()=>{await page.evaluate(()=>go('profile'));await page.locator('#pw-account-seller-tab').click();};
 const child=()=>page.frames().find(f=>f.url()===CHILD);
 const ready=async()=>{await page.waitForFunction(()=>document.querySelector('iframe[title="Popitry Satıcı Paneli"]'));const iframe=page.frameLocator('iframe[title="Popitry Satıcı Paneli"]');await iframe.locator('#nativeFixture').waitFor({state:'attached'});const f=child();assert.ok(f);await f.evaluate(()=>window.fixtureReady());await page.waitForFunction(()=>document.querySelector('#sellerBridgeFields')?.disabled===false);return f;};
 const login=async()=>{await page.locator('#sellerBridgeForm input[name=email]').fill('fixture@example.invalid');await page.locator('#sellerBridgeForm input[name=password]').fill('fixture-pass');await page.locator('#sellerBridgeForm button[type=submit]').click();};
 return {ctx,page,calls,errors,unhandled,guest,child,ready,login,rid,challenge,releaseIssue,releaseRedeem};
}
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{})});
 try{
  for(const entry of ['','#profile','#magazam']){
   const g=await install(browser,{entry});const p=g.page;
   if(!entry){assert.equal(await p.locator('#view-home').getAttribute('class').then(c=>c.includes('active')),true);await p.locator('.dock-item[data-dock="profile"]').click();}
   const assertGuestOverview=async()=>{await p.locator('#view-profile.active #ph .pc').waitFor({timeout:10000});assert.equal(await p.locator('#accountAuthDialog[open]').count(),0,'guest route must not open authentication');assert.equal(await p.locator('#pw-seller-workspace iframe').count(),0,'no automatic seller frame');assert.equal(g.calls.length,0,'no auth requests until explicit choice');assert.equal(await p.locator('#accContent button').count(),0,'no duplicate auth buttons in guest overview');};
   await assertGuestOverview();
   if(entry){await p.reload();await p.waitForFunction(()=>!document.body.classList.contains('static'));await assertGuestOverview();}
   await p.evaluate(()=>{location.hash='#magazam'});await p.waitForFunction(()=>location.hash==='#profile',{},{timeout:10000});await assertGuestOverview();
   await p.locator('#ph .pc').click();await p.locator('#accountAuthDialog[open] #accountLogin').waitFor();assert.equal(g.calls.length,0,'opening the customer form sends no credentials');await p.keyboard.press('Escape');await assertGuestOverview();
   await p.locator('#pw-account-seller-tab').click();await g.ready();assert.equal(g.calls.filter(c=>c.method==='POST').length,0,'explicit seller readiness alone sends no credentials');assert.equal(await p.locator('#accountAuthDialog[open]').count(),0);await p.locator('#sellerInlineEntry .pw-auth-back').click();await assertGuestOverviewAfterSeller();async function assertGuestOverviewAfterSeller(){await p.locator('#view-profile.active #ph .pc').waitFor();assert.equal(await p.locator('#sellerBridgeForm').count(),0);assert.equal(await p.locator('#accountAuthDialog[open]').count(),0);assert.equal(g.calls.filter(c=>c.method==='POST').length,0);}await g.ctx.close();
  }
  for(const width of [390,1440]){
   const x=await install(browser,{width,mode:'approved-hold'});const {page}=x;await page.evaluate(()=>go('profile'));await page.locator('#ph .pc').click();await page.locator('#accountAuthDialog[open] #accountLogin').waitFor();const customerStyle=await page.locator('#accountAuthTitle').evaluate(e=>({word:e.textContent,size:getComputedStyle(e).fontSize,weight:getComputedStyle(e).fontWeight}));const controls=async root=>page.locator(root).evaluate(el=>Object.fromEntries(['.pw-auth-remember input','.pw-auth-remember','.pw-auth-toggle','.pw-auth-role-switch button','.pw-auth-footer button','.pw-auth-social'].map(sel=>{const s=getComputedStyle(el.querySelector(sel));return [sel,[s.display,s.width,s.height,s.minHeight,s.borderTopWidth,s.borderRadius]]})));const customerControls=await controls('#accountAuthDialog');await page.screenshot({path:'/tmp/orig-pop-customer-login-'+width+'.png'});await page.locator('#accountAuthDialog .pw-auth-role-switch button').click();
   await page.frameLocator('iframe[title="Popitry Satıcı Paneli"]').locator('#nativeFixture').waitFor({state:'attached'});
   assert.equal(await page.locator('#accountAuthDialog[open]').count(),0,'Mağazam never opens customer authentication');assert.equal(await page.locator('#pw-seller-workspace #sellerBridgeForm').isVisible(),true,'seller-only form lives in account pane');const entryBox=await page.locator('#sellerInlineEntry[open]').boundingBox();assert.ok(entryBox&&entryBox.width>=width-1&&entryBox.height>=page.viewportSize().height-1,'seller auth fills viewport');assert.equal(await page.locator('#sellerInlineEntry').evaluate(e=>e.matches(':modal')),true,'seller screen is single explicit modal');assert.deepEqual(await page.locator('#sellerInlineEntry .pw-auth-head h2').evaluate(e=>({word:e.textContent,size:getComputedStyle(e).fontSize,weight:getComputedStyle(e).fontWeight})),customerStyle,'customer and seller share exact branded wordmark style');assert.equal(await page.locator('#sellerInlineEntry .pw-auth-role-switch span').textContent(),'Satıcı');assert.equal(await page.locator('#sellerInlineEntry form').count(),1,'one credential form');assert.equal(await page.locator('#authSpecial,.pw-auth-types').count(),0,'no customer registration chooser');
   const sellerFrame=page.locator('iframe[title="Popitry Satıcı Paneli"]');
   assert.equal(await sellerFrame.evaluate(e=>e.hidden&&getComputedStyle(e).display==='none'&&e.getBoundingClientRect().height===0),true,'child loading UI must be hidden before readiness');
   assert.equal(await page.locator('#sellerBridgeForm input[name=email]').isDisabled(),true,'no credentials before child readiness');
   await page.evaluate(({rid,challenge,origin})=>{const frame=document.querySelector('iframe[title="Popitry Satıcı Paneli"]');const data={v:1,type:'popitry:seller:ready',requestId:rid,challenge};window.dispatchEvent(new MessageEvent('message',{data,origin:'https://other.invalid',source:frame.contentWindow}));window.dispatchEvent(new MessageEvent('message',{data,origin,source:window}));window.dispatchEvent(new MessageEvent('message',{data:{...data,token:'fixture-counterfeit'},origin,source:frame.contentWindow}));},{rid:x.rid,challenge:x.challenge,origin:SELLER});
   assert.equal(await page.locator('#sellerBridgeForm input[name=email]').isDisabled(),true,'wrong origin/source/extra key do not unlock');
   const f=await x.ready();const sellerControls=await controls('#sellerInlineEntry');for(const sel of ['.pw-auth-remember input','.pw-auth-toggle','.pw-auth-role-switch button','.pw-auth-footer button','.pw-auth-social'])assert.deepEqual(sellerControls[sel],customerControls[sel],sel+' uses the same control sizing and borders');await page.screenshot({path:'/tmp/orig-pop-seller-login-'+width+'.png'});await x.login();await page.evaluate(()=>document.getElementById('sellerBridgeForm')?.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));await page.waitForFunction(()=>PopitrySellerWorkspace.handoffPhase()==='ticket');assert.equal(await sellerFrame.evaluate(e=>e.hidden&&getComputedStyle(e).display==='none'&&e.getBoundingClientRect().height===0),true,'child startup remains hidden through redeem');assert.equal(await page.locator('dialog[open]').count(),1,'single visible auth dialog while seller connection is pending');assert.equal(page.url().startsWith(PARENT),true);x.releaseRedeem();
   await f.getByText('Fixture seller app',{exact:true}).waitFor();await page.waitForFunction(()=>!document.querySelector('#accountAuthDialog').open&&!document.querySelector('#sellerBridgeForm'));
   assert.equal(x.calls.filter(c=>c.key.endsWith('/login')).length,1);assert.equal(x.calls.filter(c=>c.key.endsWith('/redeem')).length,1);
   assert.equal(await page.evaluate(()=>state.user),null,'customer remains guest');assert.equal(await page.locator('iframe[title="Popitry Satıcı Paneli"]').isVisible(),true);assert.equal(await page.locator('dialog[open]').count(),0,'authenticated dashboard replaces parent dialog');assert.equal(page.url().startsWith(PARENT),true,'seller remains embedded on shopper origin');
   if(width===390){const bounds=await page.evaluate(()=>{const f=document.querySelector('iframe[title="Popitry Satıcı Paneli"]').getBoundingClientRect(),d=document.querySelector('nav.dock-pill').getBoundingClientRect();return {frameBottom:f.bottom,dockTop:d.top,dockHeight:d.height}});assert.ok(bounds.dockHeight>0,'mobile customer dock is visible');assert.ok(bounds.frameBottom<=bounds.dockTop,'seller navigation must remain above the fixed customer dock');}
   const storage=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage},url:location.href}));assert.doesNotMatch(storage,/fixture-pass|fixture-child-only|fixture-customer-only/);
   assert.equal(await f.evaluate(()=>window.fixtureTickets),1);const count=x.calls.length;
   await page.locator('#pw-account-user-tab').click();await x.guest();assert.equal(x.child(),f,'existing child frame retained');assert.equal(x.calls.length,count,'no recurring authentication');await f.evaluate(()=>window.fixtureSignOut());await page.locator('#view-profile.active #ph .pc').waitFor({timeout:10000});assert.equal(await page.locator('#accountAuthDialog[open]').count(),0,'seller logout must not reopen login');assert.equal(await page.locator('#pw-seller-workspace iframe').count(),0,'signed-out seller frame discarded');assert.equal(x.calls.length,count,'no unsolicited reauthentication after logout');assert.deepEqual(x.errors,[]);await x.ctx.close();
  }
  let x=await install(browser,{enabled:false});await x.guest();await x.page.frameLocator('iframe[title="Popitry Satıcı Paneli"]').locator('#legacyFixture').waitFor();assert.equal(x.calls.length,0);assert.equal(await x.page.locator('#sellerBridgeForm').count(),0);await x.ctx.close();
  x=await install(browser,{serverEnabled:false});await x.guest();await x.page.locator('#sellerBridgeRetry').waitFor();assert.equal(await x.page.locator('#sellerBridgeForm input[name=email]').isDisabled(),true);assert.equal(x.calls.filter(c=>c.method==='POST').length,0);await x.ctx.close();
  x=await install(browser,{mode:'pending'});await x.page.evaluate(()=>go('profile'));await x.page.locator('#ph .pc').click();await x.page.locator('#accountAuthDialog .pw-auth-footer button').click();await x.page.locator('.pw-auth-type').filter({hasText:'Satıcı ol'}).click();await x.ready();assert.equal(await x.page.locator('#sellerInlineEntry .pw-auth-type.is-selected strong').textContent(),'Satıcı ol');await x.page.screenshot({path:'/tmp/orig-pop-seller-signup-390.png'});
  for(const [field,value] of Object.entries({name:'Fixture seller',storeName:'Fixture store',phone:'',email:'fixture@example.invalid',password:'fixture-pass',confirmPassword:'fixture-pass'}))await x.page.locator('#sellerBridgeForm input[name='+field+']').fill(value);
  await x.page.locator('#sellerBridgeForm button[type=submit]').click();await x.child().getByText('Fixture pending view',{exact:true}).waitFor();await x.page.waitForFunction(()=>!document.querySelector('#accountAuthDialog').open&&!document.querySelector('#sellerBridgeForm'));assert.equal(await x.page.evaluate(()=>state.user),null);assert.equal(x.calls.filter(c=>c.key.endsWith('/register')).length,1);const body=x.calls.find(c=>c.key.endsWith('/register')).body;assert.deepEqual(Object.keys(body).sort(),['requestId','challenge','email','password','name','storeName','phone'].sort());await x.ctx.close();
  x=await install(browser,{registration:false});await x.page.evaluate(()=>go('profile'));await x.page.locator('#ph .pc').click();await x.page.locator('#accountAuthDialog .pw-auth-footer button').click();await x.page.locator('.pw-auth-type').filter({hasText:'Satıcı ol'}).click();await x.page.frameLocator('iframe[title="Popitry Satıcı Paneli"]').locator('#nativeFixture').waitFor({state:'attached'});await x.child().evaluate(()=>window.fixtureReady());await x.page.waitForFunction(()=>document.querySelector('#accountAuthMessage').textContent.includes('kayıtları kapalı'));assert.equal(await x.page.locator('#sellerBridgeForm input[name=email]').isDisabled(),true);assert.equal(x.calls.filter(c=>c.method==='POST').length,0);await x.ctx.close();
  x=await install(browser,{mode:'expiry'});await x.guest();await x.ready();await x.login();await x.page.locator('#sellerBridgeRetry').waitFor();assert.equal(await x.page.locator('#sellerBridgeForm input[name=email]').isDisabled(),true);assert.equal(x.calls.filter(c=>c.key.endsWith('/redeem')).length,0);await x.ctx.close();
  x=await install(browser,{mode:'cancel'});await x.guest();await x.ready();await x.login();await x.page.waitForFunction(()=>document.querySelector('#sellerBridgeFields').disabled);await x.page.locator('#pw-seller-workspace .pw-auth-back').click();await x.page.waitForFunction(()=>!document.querySelector('#accountAuthDialog').open&&!document.querySelector('#sellerBridgeForm'));x.releaseIssue();assert.equal(await x.page.locator('iframe[title="Popitry Satıcı Paneli"]').count(),0);assert.equal(x.calls.filter(c=>c.key.endsWith('/redeem')).length,0);await x.ctx.close();
  x=await install(browser);await x.page.evaluate(()=>go('profile'));await x.page.locator('#ph .pc').click();await x.page.locator('#accountLogin input[name=email]').fill('fixture@example.invalid');await x.page.locator('#accountLogin input[name=password]').fill('fixture-pass');await x.page.locator('#accountLogin button[type=submit]').click();await x.page.waitForFunction(()=>state.user?.role==='customer'&&!document.querySelector('#accountAuthDialog').open);assert.equal(x.calls.filter(c=>c.key==='auth/login').length,1);assert.equal(x.calls.filter(c=>c.key.startsWith('auth/seller/embed/')).length,0);await x.guest();await x.ready();await x.login();await x.child().getByText('Fixture seller app',{exact:true}).waitFor();await x.page.waitForFunction(()=>!document.querySelector('#accountAuthDialog').open&&!document.querySelector('#sellerBridgeForm'));assert.equal(await x.page.evaluate(()=>state.user.id),'fixture-customer');assert.equal(x.calls.filter(c=>c.key.endsWith('/embed/login')).length,1);await x.child().evaluate(()=>window.fixtureSignOut());await x.page.locator('#pw-account-user-pane').waitFor({state:'visible'});assert.equal(await x.page.evaluate(()=>state.user.id),'fixture-customer','buyer remains signed in after seller logout');assert.equal(await x.page.locator('#accountAuthDialog[open]').count(),0);await x.ctx.close();
  x=await install(browser);const nested=await x.ctx.newPage();await nested.goto('https://codex-wrapper.invalid/');const frame=nested.frames().find(f=>f.url().startsWith(PARENT));await frame.waitForFunction(()=>!document.body.classList.contains('static'));await frame.evaluate(()=>go('profile'));await frame.locator('#pw-account-seller-tab').click();assert.equal(await frame.locator('#sellerBridgeForm').count(),0);assert.equal(x.calls.filter(c=>c.key.startsWith('auth/seller/embed/')).length,0);await x.ctx.close();
  console.log('Parent handoff isolated two-origin browser fixtures passed');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
