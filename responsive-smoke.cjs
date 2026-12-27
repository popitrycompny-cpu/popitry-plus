/* Real public data, isolated browser routes for writes. Never sends any customer/order/payment mutation to production. */
const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict');
const path=require('path'),html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8'),runtime=fs.readFileSync(path.join(__dirname,'storefront-runtime.js'),'utf8'),responsive=fs.readFileSync(path.join(__dirname,'responsive.css'),'utf8');
const base='https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/';
const publicPaths=['settings/public','products/public?limit=100&page=1','categories/home','stores/public','banners/active','products/trending?limit=30','products/recommendations?limit=6','payments/methods'];
const read=async k=>{const r=await fetch(base+k,{signal:AbortSignal.timeout(18000)});assert.equal(r.status,200,k);return r.json()};
(async()=>{
 const data=Object.fromEntries(await Promise.all(publicPaths.map(async k=>[k,await read(k)])));
 const actual=data['products/public?limit=100&page=1'].data;
 assert.ok(actual.length>0);
 const target=actual.find(p=>/kulaklık/i.test(p.name))||actual[0];
 const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{})});
 for(const width of [390,768,1024,1440]){
  const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
  let settings=structuredClone(data['settings/public']),role='customer',cart=[],fav=new Set(),calls=[],reviewReads=0,questions=0,authCalls=0,knownOrders=[],alerts=new Map(),follows=new Set(),wallet={balance:'12.50',loyaltyPoints:'20',currency:'TRY'};
  const address={id:'isolated-address',title:'Ev',fullName:'Isolated Test',phone:'5551234567',addressLine:'Test adresi',district:'Test',city:'İstanbul',postalCode:'34000',countryCode:'TR',isDefault:true};
  await ctx.addInitScript(()=>{Object.defineProperty(navigator,'share',{value:async value=>{window.__shared=value},configurable:true})});
  await ctx.route('https://popitry.local.test/**',r=>r.request().url().includes('/storefront-runtime.js')?r.fulfill({contentType:'text/javascript',body:runtime}):r.request().url().includes('/responsive.css')?r.fulfill({contentType:'text/css',body:responsive}):r.fulfill({contentType:'text/html',body:html}));
  await ctx.route(base+'**',async r=>{
   const req=r.request(),method=req.method(),k=req.url().slice(base.length),headers=req.headers();
   if(k==='settings/public')return r.fulfill({json:settings});
   if(data[k])return r.fulfill({json:data[k]});
   if(method==='GET'&&(k.startsWith('reviews/product/')||k.startsWith('questions/product/'))){if(k.startsWith('reviews/'))reviewReads++;else questions++;return r.fulfill({json:await read(k)})}
   if(k==='auth/login'&&method==='POST'){authCalls++;return r.fulfill({json:{success:true,token:'isolated-test-token',user:{id:'isolated-user',name:'Isolated Test',email:'isolated@example.invalid',role}}})}
   if(method==='GET'&&k.startsWith('price-history/')){const id=decodeURIComponent(k.split('/').at(-1));assert.ok(actual.some(p=>p.id===id));return r.fulfill({json:{success:true,source:'recorded_price_observations',productId:id,currency:'TRY',points:[{price:120,observedAt:'2026-12-26T10:00:00Z'},{price:95,observedAt:'2026-12-27T10:00:00Z'}]}})}
   if(method==='GET'&&k.startsWith('store-follows/count/')){const id=decodeURIComponent(k.split('/').at(-1));return r.fulfill({json:{success:true,storeId:id,count:2+(follows.has(id)?1:0)}})}
   assert.equal(headers.authorization,'Bearer isolated-test-token','private API must use the authenticated test session');
   if(k==='price-alerts'&&method==='GET')return r.fulfill({json:{items:[...alerts.values()],delivery:'in_app_status_only'}});
   if(k==='price-alerts'&&method==='POST'){const id=req.postDataJSON().productId;const p=actual.find(x=>x.id===id);assert.ok(p);alerts.set(id,{productId:id,targetPrice:Number(p.salePrice??p.price),createdAt:'2026-12-27T10:00:00Z',triggeredAt:null,triggeredPrice:null});calls.push('alert:add:'+id);return r.fulfill({json:{success:true}})}
   if(k.startsWith('price-alerts/')&&method==='DELETE'){const id=decodeURIComponent(k.split('/').at(-1));assert.ok(alerts.delete(id));calls.push('alert:remove:'+id);return r.fulfill({json:{success:true}})}
   if(k==='store-follows'&&method==='GET')return r.fulfill({json:{items:[...follows].map(storeId=>({storeId}))}});
   if(k==='store-follows'&&method==='POST'){const id=req.postDataJSON().storeId;assert.ok(data['stores/public'].data.some(x=>x.id===id));follows.add(id);calls.push('follow:add:'+id);return r.fulfill({json:{success:true}})}
   if(k.startsWith('store-follows/')&&method==='DELETE'){const id=decodeURIComponent(k.split('/').at(-1));assert.ok(follows.delete(id));calls.push('follow:remove:'+id);return r.fulfill({json:{success:true}})}

   if(k==='wishlist'&&method==='GET')return r.fulfill({json:{success:true,items:[...fav].map(productId=>({productId}))}});
   if(k==='wishlist/items'&&method==='POST'){const id=req.postDataJSON().productId;assert.ok(actual.some(p=>p.id===id));fav.add(id);calls.push('favorite:add:'+id);return r.fulfill({json:{success:true}})}
   if(k.startsWith('wishlist/items/')&&method==='DELETE'){const id=decodeURIComponent(k.split('/').at(-1));assert.ok(fav.delete(id));calls.push('favorite:remove:'+id);return r.fulfill({json:{success:true}})}
   if(k==='cart'&&method==='GET')return r.fulfill({json:{success:true,items:cart}});
   if(k==='cart/items'&&method==='POST'){const b=req.postDataJSON(),p=actual.find(x=>x.id===b.productId);assert.ok(p);assert.ok(Number(b.quantity)>0);cart.push({id:'isolated-cart-'+cart.length,productId:p.id,title:p.name,quantity:b.quantity,price:p.salePrice??p.price,color:b.color||'',size:b.size||'',imageUrl:p.image});calls.push('cart:add:'+p.id);return r.fulfill({json:{success:true}})}
   if(k.startsWith('cart/items/')&&method==='DELETE'){const id=decodeURIComponent(k.split('/').at(-1));cart=cart.filter(x=>x.id!==id);calls.push('cart:remove');return r.fulfill({json:{success:true}})}
   if(k==='orders/my-orders'&&method==='GET')return r.fulfill({json:{orders:knownOrders}});
   if(k==='addresses'&&method==='GET')return r.fulfill({json:{addresses:[address]}});
   if(k==='wallet'&&method==='GET')return r.fulfill({json:{wallet}});
   if(k==='notifications'&&method==='GET')return r.fulfill({json:{notifications:[]}});
   if(k==='auth/profile'&&method==='GET')return r.fulfill({json:{user:{id:'isolated-user',name:'Isolated Test',role:'customer',email:'isolated@example.invalid'}}});
   if(k==='orders/eligible-reviews/me'&&method==='GET')return r.fulfill({json:{items:[]}});
   if(k==='orders/create')throw Error('The isolated test must not submit an order');
   throw Error('Unexpected API route '+method+' '+k);
  });
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('https://popitry.local.test/');await page.waitForSelector('#hf .mos',{timeout:25000});await page.waitForFunction(()=>!document.body.classList.contains('static'));
  const sequence=await page.locator('#hf > *').evaluateAll(els=>els.map(e=>e.className));
  assert.deepEqual(sequence,['mos','big','duo','big','tall','big','rail','big','mos','big','duo','big','tall']);
  const shape=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,home:Math.round(document.querySelector('#view-home').getBoundingClientRect().width),css:getComputedStyle(document.querySelector('#view-home')).maxWidth}));
  assert.ok(shape.scroll<=width+2,'horizontal page overflow');assert.ok(shape.home>=width*.89,'home uses real width rather than a handset cap');
  assert.ok(await page.locator('.hero-bento').isVisible(),'real banner bento visible');assert.ok(await page.locator('#homeProducts .prod-card').first().isVisible(),'real product catalog visible');assert.equal(await page.locator('.main-nav').isVisible(),width>900);
  if(width>=1024){assert.ok(await page.locator('.hero-bento').evaluate(e=>e.getBoundingClientRect().width>900));assert.equal(await page.locator('#hf').evaluate(e=>getComputedStyle(e).display),'grid');}
  assert.equal(await page.locator('.bottom-dock-wrap').isVisible(),width<=900);assert.equal(await page.locator('#homeCats img[src=""]').count(),0);
  const categoryGeometry=await page.locator('#homeCats .cat-card').evaluateAll(cards=>cards.map(e=>{const r=e.getBoundingClientRect(),l=e.querySelector('.cat-name'),q=l.getBoundingClientRect();return {text:l.textContent,width:r.width,left:r.left,right:r.right,labelFits:q.left>=r.left-1&&q.right<=r.right+1&&q.top>=r.top-1&&q.bottom<=r.bottom+1&&l.scrollWidth<=l.clientWidth+1&&l.scrollHeight<=l.clientHeight+1}}));
  assert.ok(categoryGeometry.length>0);
  for(const [i,c] of categoryGeometry.entries()){assert.ok(c.width>=90,'narrow home category: '+c.text);assert.ok(c.labelFits,'clipped home category: '+c.text);if(i)assert.ok(c.left>=categoryGeometry[i-1].right-1,'overlapping category tiles');}
  if(width===390){const first=await page.locator('#homeProducts .prod-card').first().boundingBox(),dock=await page.locator('.bottom-dock-wrap').boundingBox();assert.ok(first.y+16<dock.y,'first catalogue cards should peek above dock');}
  if([390,1440].includes(width)){await page.waitForTimeout(900);await page.screenshot({path:'/tmp/orig-pop-home-'+width+'.png'})}
  await page.evaluate(()=>go('categories'));await page.waitForSelector('#catProducts .prod-card');assert.ok(await page.locator('#catSidebar .ct').count()>0);
  const catPanelLabels=await page.locator('#catSidebar .ct').evaluateAll(cards=>cards.map(e=>{const r=e.getBoundingClientRect(),l=e.querySelector(':scope >span'),q=l.getBoundingClientRect();return {text:l.textContent,width:r.width,labelFits:q.left>=r.left-1&&q.right<=r.right+1&&q.top>=r.top-1&&q.bottom<=r.bottom+1&&l.scrollWidth<=l.clientWidth+1&&l.scrollHeight<=l.clientHeight+1}}));
  for(const c of catPanelLabels){assert.ok(c.width>=90,'narrow category selector: '+c.text);assert.ok(c.labelFits,'clipped category selector: '+c.text);}
   if(width>=1024){const bounds=await page.locator('#catSidebar').evaluate(e=>({width:e.getBoundingClientRect().width,x:e.getBoundingClientRect().x})); const products=await page.locator('#catProducts').boundingBox();assert.ok(products.x>bounds.x+bounds.width,'desktop category sidebar next to products');assert.ok(products.width>width*.55,'catalog occupies desktop width');}
  if([390,1440].includes(width))await page.screenshot({path:'/tmp/orig-pop-categories-'+width+'.png'});
  await page.evaluate(()=>runSmartSearch('kulaklık'));await page.waitForSelector('#finr .prod-card');const found=await page.locator('#finr .prod-card').count();assert.ok(found>=1);await page.locator('#fin').fill('xyzolmayanurun-987654');assert.equal(await page.locator('#finr .prod-card').count(),0);assert.match(await page.locator('#finh').textContent(),/Sonuç yok/);
  await page.evaluate(()=>go('ai'));await page.locator('#aich button:has-text("Kulaklık öner")').click();await page.waitForSelector('#ailog [title="Hızlı Bakış"]');await page.locator('#ailog [title="Hızlı Bakış"]').first().click();await page.waitForSelector('#quickViewModal.open');
  const layer=await page.evaluate(()=>Number(getComputedStyle(document.querySelector('#quickViewModal')).zIndex)>Number(getComputedStyle(document.querySelector('#ai2')).zIndex));assert.equal(layer,true);
  if([390,1440].includes(width))await page.screenshot({path:'/tmp/orig-pop-quickview-'+width+'.png'});await page.locator('#quickViewModal .pro-close').click();assert.equal(await page.locator('#ai2.open').count(),1);
  await page.evaluate(()=>go('reels'));await page.waitForSelector('#rx .sl');assert.equal(await page.locator('#tabs [data-tab]').count(),3);
  if(width===390){const art=await page.locator('#rx .sl .art').first().boundingBox(),product=await page.locator('#rx .sl .art img').first().boundingBox(),actions=await page.locator('#rx .sl .acts').first().boundingBox(),dock=await page.locator('.bottom-dock-wrap').boundingBox();assert.ok(art.height<=900*.54);assert.ok(product.height<=art.height+2);assert.ok(actions.y+actions.height<=dock.y+2,'Sana Özel actions above mobile dock');}
  if(width>=1024)assert.ok((await page.locator('#rx .sl').first().boundingBox()).width>=width*.80,'wide Sana Özel');if([390,1440].includes(width))await page.screenshot({path:'/tmp/orig-pop-reels-'+width+'.png'});
  await page.locator('#rx .sl [aria-label="Yorumlar"]').first().click();await page.waitForSelector('#sheet');assert.ok(reviewReads>0);assert.doesNotMatch(await page.locator('#sheet').textContent(),/Demo yorum|Örnek kullanıcı/);await page.locator('#sheet button').first().click();
  const detailId=Number(await page.locator('#rx .sl').first().getAttribute('data-id'));const realDetail=await page.evaluate(id=>P5(id).realId,detailId);await page.locator('#rx .sl [aria-label="İncele"]').first().click();await page.waitForSelector('#view-detail.active');assert.equal(await page.evaluate(()=>P5(activeDetailId).realId),realDetail);await page.waitForFunction(()=>Object.keys(state.qa).length>0);assert.ok(questions>0);assert.doesNotMatch(await page.locator('#reviewList').textContent(),/Örnek kullanıcı|Demo yorum/);assert.doesNotMatch(await page.locator('#qaList').textContent(),/Demo yanıt/);assert.ok(page.url().endsWith('#product/'+encodeURIComponent(realDetail)));
  await page.evaluate(()=>go('profile'));await page.waitForSelector('#accountLogin');assert.doesNotMatch(await page.locator('#ph').textContent(),/Deniz|Ahmet/);
  if([390,1440].includes(width)){
   role='seller';await page.locator('#accountLogin input[name=email]').fill('isolated@example.invalid');await page.locator('#accountLogin input[name=password]').fill('test-password');await page.locator('#accountLogin button').click();await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('yalnızca müşteri'));assert.equal(await page.evaluate(()=>state.user),null);
   role='customer';await page.locator('#accountLogin button').click();await page.waitForFunction(()=>state.user?.role==='customer'&&privateRead.orders&&privateRead.favorites);assert.equal(await page.evaluate(()=>state.orders.length),0);
   await page.evaluate(()=>setAccTab('orders'));assert.match(await page.locator('#accContent').textContent(),/Henüz gerçek sipariş/);
   await page.evaluate(()=>setAccTab('seller'));assert.match(await page.locator('#accContent').textContent(),/Müşteri hesabı satıcı yetkisi vermez/);assert.doesNotMatch(await page.locator('#accContent').textContent(),/Demo mağazan|Demo satış/);
   await page.evaluate(()=>go('reels'));const first=page.locator('#rx .sl').first();const id=await first.getAttribute('data-id');const real=await page.evaluate(id=>P5(id).realId,Number(id));await first.locator('[aria-label="Kaydet"]').click();await page.waitForFunction(id=>state.favorites.includes(Number(id)),id);assert.ok(fav.has(real));
   await first.locator('[aria-label="Kaydet"]').click();await page.waitForFunction(id=>!state.favorites.includes(Number(id)),id);assert.equal(fav.size,0);
   const simple=await page.evaluate(()=>state.products.find(p=>p.stock>0&&!p.variants.length)?.id);if(simple){await page.locator('#rx .sl[data-id="'+simple+'"] [data-a=buy]').click();await page.waitForFunction(()=>state.cart.length>0);assert.ok(calls.some(x=>x.startsWith('cart:add:')));await page.evaluate(()=>go('cart'));await page.waitForSelector('#cartItems .cart-item');await page.locator('#cartItems button:has-text("Sil")').first().click();await page.waitForFunction(()=>state.cart.length===0);assert.ok(calls.includes('cart:remove'))}
   await page.evaluate(()=>openDetail(state.products[0].id));await page.waitForFunction(()=>Object.keys(state.qa).length>0);assert.ok(questions>0);await page.waitForFunction(()=>document.querySelector('#priceHistSvgWrap').textContent.includes('2 gerçek gözlem'));assert.match(await page.locator('#phMin').textContent(),/95/);assert.match(await page.locator('#phMax').textContent(),/120/);
   // New tracking API fixture is deliberately isolated; it never writes to production.
   const alertProduct=await page.evaluate(()=>P5(activeDetailId).realId);await page.locator('#detAlertBtn').click();await page.waitForFunction(()=>document.querySelector('#detAlertBtn').classList.contains('alert-on'));assert.ok(alerts.has(alertProduct));
   await page.evaluate(()=>{go('profile');setAccTab('alerts')});await page.waitForSelector('#accContent button:has-text("Kaldır")');assert.match(await page.locator('#accContent').textContent(),/Harici bildirim gönderilmez/);await page.locator('#accContent button:has-text("Kaldır")').click();await page.waitForFunction(()=>state.alerts.length===0);assert.equal(alerts.size,0);
   await page.evaluate(()=>go('store'));await page.locator('#storeOriginalHeading').click();await page.waitForSelector('[data-follow-index]');const storeId=await page.evaluate(()=>state.stores[0].id);await page.locator('[data-follow-index="0"]').click();await page.waitForFunction(id=>state.follows.some(x=>x.storeId===id),storeId);assert.ok(follows.has(storeId));await page.locator('[data-follow-count="0"]').waitFor();await page.waitForFunction(()=>document.querySelector('[data-follow-count="0"]')?.textContent.includes('3 takipçi'));await page.locator('[data-follow-index="0"]').click();await page.waitForFunction(()=>state.follows.length===0);assert.equal(follows.size,0);

   await page.evaluate(()=>go('profile'));await page.evaluate(()=>setAccTab('overview'));if([390,1440].includes(width))await page.screenshot({path:'/tmp/orig-pop-profile-'+width+'.png'});
  }
  if(width===1440){
   // Model a durable settings write in an isolated test endpoint, then reload from that persisted response.
   settings.data.homeHeader={brandName:'Saved Mercury',searchPlaceholder:'Kaydedilen arama',webWidgetOrder:['deals','mosaic-1'],showCart:false,showHero:false,showFeaturedProducts:false};
   await page.reload();await page.waitForSelector('#hf > .big');await page.waitForFunction(()=>document.querySelector('.brand').textContent.includes('saved mercury'));
   assert.deepEqual(await page.locator('#hf > *').evaluateAll(e=>e.map(x=>x.className)),['big','mos']);assert.equal(await page.locator('#homeSearch').getAttribute('placeholder'),'Kaydedilen arama');
   assert.equal(await page.locator('[data-icon=cart]').isVisible(),false);assert.equal(await page.locator('.hero-bento').isVisible(),false);assert.equal(await page.locator('#featuredSection').isVisible(),false);
   // Draft preview is separately checked, with a trusted test parent origin and no writes.
   await ctx.route('https://popitry-mercur-admin.pages.dev/original-preview-contract-test',route=>route.fulfill({contentType:'text/html',body:'<iframe id="preview" src="https://popitry.local.test/?preview=mercury" style="width:390px;height:900px"></iframe>'}));
   const parent=await ctx.newPage();await parent.goto('https://popitry-mercur-admin.pages.dev/original-preview-contract-test');
   await parent.frameLocator('#preview').locator('#hf .mos').first().waitFor();
   const frame=parent.frames().find(x=>x.url().startsWith('https://popitry.local.test/'));assert.ok(frame);
   await parent.evaluate(()=>document.querySelector('#preview').contentWindow.postMessage({type:'popitry-preview-settings',homeHeader:{brandName:'Mercury Draft',webWidgetOrder:['cart','mosaic-1'],showHero:true,showFeaturedProducts:true},theme:{}},'https://popitry.local.test'));
   await frame.waitForFunction(()=>document.querySelector('.brand').textContent.includes('mercury draft'));assert.match(await frame.locator('#hf > .big').textContent(),/Sepetin/);assert.ok(await frame.locator('.hero-bento').isVisible());assert.ok(await frame.locator('#featuredSection').isVisible());
   assert.match(await frame.evaluate(async()=>{try{await request('wishlist/items','POST',{productId:'x'});return 'unexpected'}catch(e){return e.message}}),/veri değiştirilemez/);await parent.close();

  }
  assert.deepEqual(errors,[]);console.log(JSON.stringify({width,shape,found,reviewReads,questions,authCalls,calls,errors}));await ctx.close();
 }
 await browser.close();
})().catch(err=>{console.error(err);process.exit(1)});
