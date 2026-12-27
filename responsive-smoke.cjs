const {chromium}=require('playwright');
const fs=require('fs'),assert=require('assert/strict');
const index=fs.readFileSync(require('path').join(__dirname,'index.html'),'utf8');
async function visibleImages(page){await page.evaluate(async()=>{const images=[...document.images].filter(img=>{const r=img.getBoundingClientRect();return r.width>0&&r.height>0&&r.top<innerHeight&&r.bottom>0});await Promise.race([Promise.allSettled(images.map(img=>{img.loading="eager";return img.decode()})),new Promise(r=>setTimeout(r,6000))])})}
const api='https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/';
(async()=>{
 const paths=['settings/public','products/public?limit=100&page=1','categories/home','banners/active','stores/public','products/trending?limit=3','products/recommendations?limit=6'];
 const data=Object.fromEntries(await Promise.all(paths.map(async p=>{let r=await fetch(api+p,{signal:AbortSignal.timeout(15000)});assert.equal(r.status,200);return [p,await r.json()]})));
 const b=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
 for(const width of [390,768,1024,1440]){
  const ctx=await b.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
  let requests=0,settings=structuredClone(data['settings/public']);const testFavorites=new Set(),favoriteCalls=[];
  await ctx.route('https://popitry.local.test/**',r=>r.fulfill({contentType:'text/html',body:index}));
  await ctx.route(api+'**',r=>{
   const req=r.request(),method=req.method(),k=req.url().slice(api.length);requests++;
   // These routes are intercepted in the browser, never sent to production.
   if(k==='auth/login'&&method==='POST')return r.fulfill({json:{success:true,token:'isolated-test-session',user:{id:'isolated-test',name:'Test',role:'customer',email:'test@example.invalid'}}});
   if(k==='wishlist'&&method==='GET')return r.fulfill({json:{items:[...testFavorites].map(productId=>({productId}))}});
   if(k==='wishlist/items'&&method==='POST'){const id=req.postDataJSON().productId;assert.ok(data['products/public?limit=100&page=1'].data.some(p=>p.id===id));testFavorites.add(id);favoriteCalls.push('add:'+id);return r.fulfill({json:{success:true}})}
   if(k.startsWith('wishlist/items/')&&method==='DELETE'){const id=decodeURIComponent(k.slice('wishlist/items/'.length));assert.ok(testFavorites.delete(id));favoriteCalls.push('remove:'+id);return r.fulfill({json:{success:true}})}
   if(k==='cart'&&method==='GET')return r.fulfill({json:{items:[]}});
   if(k==='orders/my-orders'&&method==='GET')return r.fulfill({json:{orders:[]}});
   assert.equal(method,'GET');return r.fulfill({json:k==='settings/public'?settings:data[k]||{success:false,message:'Not part of read-only test'}});
  });
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('https://popitry.local.test/');await page.waitForSelector('#hf .mos');
  let m=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,home:Math.round(document.querySelector('#view-home').getBoundingClientRect().width),feed:[...document.querySelector('#hf').children].map(e=>e.className),cols:getComputedStyle(document.querySelector('#hf')).gridTemplateColumns}));
  assert.equal(m.feed.length,13);assert.ok(m.scroll<=width+1);if(width>=1024){assert.ok(m.home>=width*.78);assert.ok(m.cols.split(' ').length===12)}
  if([390,1440].includes(width))await visibleImages(page);if([390,1440].includes(width))await page.screenshot({path:'/tmp/pop-home-'+width+'.png',fullPage:false});
  await page.evaluate(()=>go('categories'));await page.waitForSelector('#catMain .prod-card');
  const c=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,sidebar:getComputedStyle(document.querySelector('#catSidebar')).display,main:Math.round(document.querySelector('#catMain').getBoundingClientRect().width),n:document.querySelectorAll('#catSidebar .ct').length}));
  assert.ok(c.scroll<=width+1);assert.equal(c.sidebar,width>=901?'grid':'flex');if(width>=1024)assert.ok(c.main>550);
  if([390,1440].includes(width))await visibleImages(page);if([390,1440].includes(width))await page.screenshot({path:'/tmp/pop-cat-'+width+'.png'});
  await page.evaluate(()=>go('reels'));await page.waitForSelector('.reel-grid .sl');
  const r=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,cols:getComputedStyle(document.querySelector('.reel-grid')).gridTemplateColumns,width:Math.round(document.querySelector('.reel-grid').getBoundingClientRect().width),snap:getComputedStyle(document.querySelector('#view-reels-real')).scrollSnapType}));
  assert.ok(r.scroll<=width+1);if(width>=901){assert.ok(r.width>width*.78);assert.equal(r.cols.split(' ').length,3)}else assert.equal(r.snap,'y mandatory');
  if([390,1440].includes(width))await visibleImages(page);if([390,1440].includes(width))await page.screenshot({path:'/tmp/pop-reel-'+width+'.png'});
  await page.evaluate(()=>go('profile'));await page.waitForSelector('#ph .seg');assert.equal(await page.locator('#ph .seg button').count(),2);
  if([390,1440].includes(width))await visibleImages(page);if([390,1440].includes(width))await page.screenshot({path:'/tmp/pop-profile-'+width+'.png'});
  await page.evaluate(()=>go('ai/'+encodeURIComponent('Kulaklık öner')));await page.waitForSelector('#ai2.open');await page.waitForSelector('#ailog [title="Hızlı Bakış"]');await page.locator('#ailog [title="Hızlı Bakış"]').first().click();await page.waitForSelector('#quickViewDialog[open]');assert.equal(await page.evaluate(()=>document.querySelector('#quickViewDialog').matches(':modal')),true);assert.equal(await page.locator('#ai2.open').count(),1);assert.equal(await page.locator('#quickViewDialog').isVisible(),true);if([390,1440].includes(width))await visibleImages(page);if([390,1440].includes(width))await page.screenshot({path:'/tmp/pop-quickview-'+width+'.png'});await page.locator('#quickViewDialog').getByRole('button',{name:'Kapat'}).click();await page.waitForSelector('#quickViewDialog',{state:'detached'});assert.equal(await page.locator('#ai2.open').count(),1);await page.evaluate(()=>go('home'));await page.waitForSelector('#hf .mos');
  // Real catalogue search, zero results, and isolated favorites API contract.
  await page.evaluate(()=>go('search/'+encodeURIComponent('kulaklık')));await page.waitForSelector('#matches .prod-card');
  const found=await page.locator('#matches .prod-card').count();assert.ok(found>0);
  await page.locator('#filter input[name=q]').fill('xyzolmayanurun-987654');await page.waitForSelector('#matches h2');assert.match(await page.locator('#matches').textContent(),/0 ürün/);assert.equal(await page.locator('#matches .prod-card').count(),0);
  await page.locator('#filter input[name=q]').fill('kulaklık');await page.waitForSelector('#matches .prod-card');
  if([390,1440].includes(width)){
   await page.evaluate(()=>go('favorites'));await page.waitForSelector('#login');
   await page.locator('#login input[name=email]').fill('test@example.invalid');await page.locator('#login input[name=password]').fill('isolated-test-password');await page.locator('#login button[type=submit],#login button.cta').first().click();await page.waitForSelector('#shop h1:has-text("Favorilerim")');
   await page.evaluate(()=>go('search/'+encodeURIComponent('kulaklık')));await page.waitForSelector('#matches .prod-card');const heart=page.locator('#matches .fav-dot').first(),pid=await heart.getAttribute('data-val');await heart.click();await page.waitForSelector('#matches .fav-dot.saved');
   await page.evaluate(()=>go('favorites'));await page.waitForSelector('#shop .prod-card');assert.equal(testFavorites.has(pid),true);assert.equal(await page.locator('#shop .prod-card').count(),1);
   await page.locator('#shop .fav-dot.saved').click();await page.waitForSelector('#shop :text("Gösterilecek ürün yok.")');assert.equal(testFavorites.size,0);assert.deepEqual(favoriteCalls,['add:'+pid,'remove:'+pid]);
   await page.evaluate(()=>go('home'));await page.waitForSelector('#hf .mos');
  }
  if(width===1440){
   // API contract test: emulate a saved Mercury response locally, never write production.
   settings.data.homeHeader={brandName:'Mercury Test',searchPlaceholder:'Kontrol araması',showCart:false};
   settings.data.theme={...settings.data.theme,primaryColor:'#123456',cardRadius:31};
   settings.data.flutterCanvas={published:JSON.stringify({renderTarget:'screen-overrides',screens:[{id:'home',root:{children:[{id:'popitry-home-stores-grid',type:'grid'}]}}]})};
   await page.evaluate(()=>{stamp=0;render()});await page.waitForSelector('#hf[data-layout=canvas]');
   assert.match(await page.locator('.brand').textContent(),/mercury test/i);assert.equal(await page.locator('#homeSearch').getAttribute('placeholder'),'Kontrol araması');assert.equal(await page.locator('[data-icon=cart]').isVisible(),false);assert.equal(await page.locator('#hf .mos').count(),0);assert.equal(await page.evaluate(()=>document.documentElement.style.getPropertyValue('--blue')),'#123456');
   settings.data.homeHeader.webWidgetOrder=['deals','mosaic-1'];await page.evaluate(()=>{stamp=0;render()});await page.waitForSelector('#hf[data-layout=original]');assert.deepEqual(await page.locator('#hf > *').evaluateAll(els=>els.map(e=>e.className)),['big','mos']);
   // Exact same-origin contract as the deployed Mercury iframe, but all hosts are intercepted locally.
   settings=structuredClone(data['settings/public']);
   await ctx.route('https://popitry-mercur-admin.pages.dev/preview-contract-test',route=>route.fulfill({contentType:'text/html',body:'<iframe id="preview" src="https://popitry.local.test/?preview=mercury" style="width:390px;height:900px"></iframe>'}));
   const previewParent=await ctx.newPage();await previewParent.goto('https://popitry-mercur-admin.pages.dev/preview-contract-test');
   await previewParent.frameLocator('#preview').locator('#hf .mos').first().waitFor();const frame=previewParent.frames().find(x=>x.url().startsWith('https://popitry.local.test/'));assert.ok(frame);await frame.waitForSelector('#hf .mos');
   await previewParent.evaluate(()=>document.querySelector('#preview').contentWindow.postMessage({type:'popitry-preview-settings',homeHeader:{brandName:'Draft Mercury',webWidgetOrder:['deals','mosaic-1']},theme:{primaryColor:'#123456'}},'https://popitry.local.test'));
   await frame.waitForFunction(()=>document.querySelector('.brand').textContent.includes('draft mercury'));await frame.waitForSelector('#hf > .big');
   assert.deepEqual(await frame.locator('#hf > *').evaluateAll(els=>els.map(e=>e.className)),['big','mos']);
   assert.match(await frame.evaluate(async()=>{try{await request('wishlist/items','POST',{productId:'x'});return 'unexpected'}catch(e){return e.message}}),/veri değiştirilemez/);
   assert.deepEqual(favoriteCalls,['add:'+favoriteCalls[0].split(':').slice(1).join(':'),'remove:'+favoriteCalls[0].split(':').slice(1).join(':')]);await previewParent.close();

  }
  assert.deepEqual(errors,[]);console.log(JSON.stringify({width,m,c,r,requests,found,favoriteCalls,errors}));await ctx.close();
 }
 await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
