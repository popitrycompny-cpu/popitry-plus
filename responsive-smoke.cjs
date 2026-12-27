const {chromium}=require('playwright');
const fs=require('fs'),assert=require('assert/strict');
const index=fs.readFileSync(require('path').join(__dirname,'index.html'),'utf8');
const api='https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/';
(async()=>{
 const paths=['settings/public','products/public?limit=100&page=1','categories/home','banners/active','stores/public','products/trending?limit=3','products/recommendations?limit=6'];
 const data=Object.fromEntries(await Promise.all(paths.map(async p=>{let r=await fetch(api+p,{signal:AbortSignal.timeout(15000)});assert.equal(r.status,200);return [p,await r.json()]})));
 const b=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
 for(const width of [390,768,1024,1440]){
  const ctx=await b.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
  let requests=0,settings=structuredClone(data['settings/public']);
  await ctx.route('https://popitry.local.test/**',r=>r.fulfill({contentType:'text/html',body:index}));
  await ctx.route(api+'**',r=>{assert.equal(r.request().method(),'GET');const k=r.request().url().slice(api.length);requests++;return r.fulfill({json:k==='settings/public'?settings:data[k]||{success:false,message:'Not part of read-only test'}})});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('https://popitry.local.test/');await page.waitForSelector('#hf .mos');
  let m=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,home:Math.round(document.querySelector('#view-home').getBoundingClientRect().width),feed:[...document.querySelector('#hf').children].map(e=>e.className),cols:getComputedStyle(document.querySelector('#hf')).gridTemplateColumns}));
  assert.equal(m.feed.length,13);assert.ok(m.scroll<=width+1);if(width>=1024){assert.ok(m.home>=width*.78);assert.ok(m.cols.split(' ').length===12)}
  if([390,1440].includes(width))await page.screenshot({path:'/tmp/pop-home-'+width+'.png',fullPage:false});
  await page.evaluate(()=>go('categories'));await page.waitForSelector('#catMain .prod-card');
  const c=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,sidebar:getComputedStyle(document.querySelector('#catSidebar')).display,main:Math.round(document.querySelector('#catMain').getBoundingClientRect().width),n:document.querySelectorAll('#catSidebar .ct').length}));
  assert.ok(c.scroll<=width+1);assert.equal(c.sidebar,width>=901?'grid':'flex');if(width>=1024)assert.ok(c.main>550);
  if([390,1440].includes(width))await page.screenshot({path:'/tmp/pop-cat-'+width+'.png'});
  await page.evaluate(()=>go('reels'));await page.waitForSelector('.reel-grid .sl');
  const r=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,cols:getComputedStyle(document.querySelector('.reel-grid')).gridTemplateColumns,width:Math.round(document.querySelector('.reel-grid').getBoundingClientRect().width),snap:getComputedStyle(document.querySelector('#view-reels-real')).scrollSnapType}));
  assert.ok(r.scroll<=width+1);if(width>=901){assert.ok(r.width>width*.78);assert.equal(r.cols.split(' ').length,3)}else assert.equal(r.snap,'y mandatory');
  if([390,1440].includes(width))await page.screenshot({path:'/tmp/pop-reel-'+width+'.png'});
  await page.evaluate(()=>go('profile'));await page.waitForSelector('#ph .seg');assert.equal(await page.locator('#ph .seg button').count(),2);
  if([390,1440].includes(width))await page.screenshot({path:'/tmp/pop-profile-'+width+'.png'});
  await page.evaluate(()=>go('ai/'+encodeURIComponent('Kulaklık öner')));await page.waitForSelector('#ai2.open');await page.waitForSelector('#ailog [title="Hızlı Bakış"]');await page.locator('#ailog [title="Hızlı Bakış"]').first().click();await page.waitForSelector('#quickViewDialog[open]');assert.equal(await page.evaluate(()=>document.querySelector('#quickViewDialog').matches(':modal')),true);assert.equal(await page.locator('#ai2.open').count(),1);assert.equal(await page.locator('#quickViewDialog').isVisible(),true);if([390,1440].includes(width))await page.screenshot({path:'/tmp/pop-quickview-'+width+'.png'});await page.locator('#quickViewDialog').getByRole('button',{name:'Kapat'}).click();await page.waitForSelector('#quickViewDialog',{state:'detached'});assert.equal(await page.locator('#ai2.open').count(),1);await page.evaluate(()=>go('home'));await page.waitForSelector('#hf .mos');
  if(width===1440){
   // API contract test: emulate a saved Mercury response locally, never write production.
   settings.data.homeHeader={brandName:'Mercury Test',searchPlaceholder:'Kontrol araması',showCart:false};
   settings.data.theme={...settings.data.theme,primaryColor:'#123456',cardRadius:31};
   settings.data.flutterCanvas={published:JSON.stringify({renderTarget:'screen-overrides',screens:[{id:'home',root:{children:[{id:'popitry-home-stores-grid',type:'grid'}]}}]})};
   await page.evaluate(()=>{stamp=0;render()});await page.waitForSelector('#hf[data-layout=canvas]');
   assert.match(await page.locator('.brand').textContent(),/mercury test/i);assert.equal(await page.locator('#homeSearch').getAttribute('placeholder'),'Kontrol araması');assert.equal(await page.locator('[data-icon=cart]').isVisible(),false);assert.equal(await page.locator('#hf .mos').count(),0);assert.equal(await page.evaluate(()=>document.documentElement.style.getPropertyValue('--blue')),'#123456');
   settings.data.homeHeader.webWidgetOrder=['deals','mosaic-1'];await page.evaluate(()=>{stamp=0;render()});await page.waitForSelector('#hf[data-layout=original]');assert.deepEqual(await page.locator('#hf > *').evaluateAll(els=>els.map(e=>e.className)),['big','mos']);
  }
  assert.deepEqual(errors,[]);console.log(JSON.stringify({width,m,c,r,requests,errors}));await ctx.close();
 }
 await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
