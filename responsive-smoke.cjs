/* Real public data, isolated browser routes for writes. Never sends any customer/order/payment mutation to production. */
const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict');
const path=require('path'),html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8'),runtime=fs.readFileSync(path.join(__dirname,'storefront-runtime.js'),'utf8'),responsive=fs.readFileSync(path.join(__dirname,'integration.css'),'utf8'),sellerJs=fs.readFileSync(path.join(__dirname,'seller-workspace.js'),'utf8'),sellerCss=fs.readFileSync(path.join(__dirname,'seller-workspace.css'),'utf8');
const base='https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/';
const sellerStageBase='https://nzgghluxbfxcvzbfwjfk.supabase.co/functions/v1/popitry-commerce-api/api/';
const publicPaths=['settings/public','products/public?limit=100&page=1','categories/home','stores/public','banners/active','products/trending?limit=30','products/recommendations?limit=6','payments/methods'];
const read=async k=>{const r=await fetch(base+k,{signal:AbortSignal.timeout(18000)});assert.equal(r.status,200,k);return r.json()};
(async()=>{
 const data=Object.fromEntries(await Promise.all(publicPaths.map(async k=>[k,await read(k)])));
 const actual=data['products/public?limit=100&page=1'].data;
 assert.ok(actual.length>0);
 const target=actual.find(p=>/kulaklık/i.test(p.name))||actual[0];
 const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{})});
 for(const width of [320,375,390,430,768,1024,1280,1440,1920]){
  const ctx=await browser.newContext({viewport:{width,height:({320:568,375:667,390:844,430:932,768:1024})[width]||900},reducedMotion:'reduce'});
  const embeddedSeller={id:'isolated-seller',name:'Isolated Seller',role:'seller',sellerStatus:'approved',status:'active',isActive:true,isBanned:false},embeddedStores=[{id:'isolated-store',ownerId:'isolated-seller',name:'Fixture Store',status:'active'}],embeddedProducts=[];let embeddedPosts=0,embeddedLoginAttempts=0;
  let aiCalls=[],aiFailure=false;let settings=structuredClone(data['settings/public']),role='customer',cart=[],fav=new Set(),calls=[],reviewReads=0,questions=0,authCalls=0,knownOrders=[],alerts=new Map(),follows=new Set(),wallet={balance:'12.50',loyaltyPoints:'20',currency:'TRY'};
  let failPrivate=new Set(),expireWallet=false,slowAddresses=false,rejectCartAdd=false;
  const address={id:'isolated-address',title:'Ev',fullName:'Isolated Test',phone:'5551234567',addressLine:'Test adresi',district:'Test',city:'İstanbul',postalCode:'34000',countryCode:'TR',isDefault:true};
  await ctx.addInitScript(()=>{Object.defineProperty(navigator,'share',{value:async value=>{window.__shared=value},configurable:true});window.open=(url)=>{window.__sellerOpened=url;return null}});
  await ctx.route('https://popitry.local.test/**',r=>{
   if(r.request().url().endsWith('/api/ai/chat')){
    assert.equal(r.request().headers().authorization,'Bearer isolated-test-token');const body=r.request().postDataJSON();aiCalls.push(body);
    if(aiFailure)return r.fulfill({status:503,json:{success:false,message:'AI test ortamında erişilemiyor.'}});
    return r.fulfill({json:{success:true,source:'workers-ai',answer:'Test modeli: yalnızca doğrulanmış ürün bilgisi.',productIds:[target.id,'invalid-id']}});
   }
   return r.request().url().includes('/seller-workspace.js')?r.fulfill({contentType:'text/javascript',body:sellerJs}):r.request().url().includes('/seller-workspace.css')?r.fulfill({contentType:'text/css',body:sellerCss}):r.request().url().includes('/storefront-runtime.js')?r.fulfill({contentType:'text/javascript',body:runtime}):r.request().url().includes('/integration.css')?r.fulfill({contentType:'text/css',body:responsive}):r.fulfill({contentType:'text/html',body:html})
  });
  await ctx.route(sellerStageBase+'**',async r=>{
   const req=r.request(),method=req.method(),k=req.url().slice(sellerStageBase.length),headers=req.headers();
   if(k==='auth/login'&&method==='POST'){embeddedLoginAttempts++;assert.equal(req.postDataJSON().scope,'seller');return r.fulfill({json:{success:true,token:'isolated-seller-token',user:embeddedSeller}})}
   if(k==='categories'&&method==='GET')return r.fulfill({json:{success:true,categories:[{id:'isolated-category',name:'Isolated Category'}]}});
   assert.equal(headers.authorization,'Bearer isolated-seller-token','embedded seller only, never buyer token');
   if(k==='auth/profile'&&method==='GET')return r.fulfill({json:{success:true,user:embeddedSeller}});
   if(k==='auth/logout'&&method==='POST')return r.fulfill({json:{success:true}});
   assert.equal(embeddedSeller.role,'seller');assert.equal(embeddedSeller.sellerStatus,'approved','no protected seller reads before approval');
   if(k==='seller/dashboard'&&method==='GET')return r.fulfill({json:{success:true,data:{totalProducts:embeddedProducts.length,activeProducts:0,lowStockProducts:0,totalOrders:0}}});
   if(k==='stores'&&method==='GET')return r.fulfill({json:{success:true,stores:embeddedStores}});
   if(k==='seller/products'&&method==='GET')return r.fulfill({json:{success:true,products:embeddedProducts}});
   if(k==='seller/orders'&&method==='GET')return r.fulfill({json:{success:true,orders:[]}});
   if(k==='products'&&method==='POST'){const p=req.postDataJSON();assert.equal(p.status,'inactive');assert.equal(p.categoryId,'isolated-category');embeddedPosts++;const saved={id:'isolated-draft',seller_id:'isolated-seller',store_id:'isolated-store',category_id:p.categoryId,name:p.name,price:p.price,stock:{available:p.stock},status:'inactive'};embeddedProducts.push(saved);return r.fulfill({status:201,json:{success:true,data:saved}})}
   throw Error('Unexpected isolated seller API route '+method+' '+k);
  });
  await ctx.route(base+'**',async r=>{
   const req=r.request(),method=req.method(),k=req.url().slice(base.length),headers=req.headers();
   if(k==='settings/public')return r.fulfill({json:settings});
   if(data[k])return r.fulfill({json:data[k]});
   if(method==='GET'&&(k.startsWith('reviews/product/')||k.startsWith('questions/product/'))){if(k.startsWith('reviews/'))reviewReads++;else questions++;return r.fulfill({json:await read(k)})}
   if(k==='auth/login'&&method==='POST'){authCalls++;return r.fulfill({json:{success:true,token:'isolated-test-token',user:{id:'isolated-user',name:'Isolated Test',email:'isolated@example.invalid',role}}})}
   if(method==='GET'&&k.startsWith('price-history/')){const id=decodeURIComponent(k.split('/').at(-1));assert.ok(actual.some(p=>p.id===id));return r.fulfill({json:{success:true,source:'recorded_price_observations',productId:id,currency:'TRY',points:[{price:120,observedAt:'2026-12-26T10:00:00Z'},{price:95,observedAt:'2026-12-27T10:00:00Z'}]}})}
   if(method==='GET'&&k.startsWith('store-follows/count/')){const id=decodeURIComponent(k.split('/').at(-1));return r.fulfill({json:{success:true,storeId:id,count:2+(follows.has(id)?1:0)}})}
   assert.equal(headers.authorization,'Bearer isolated-test-token','private API must use the authenticated test session');
   if(method==='GET'&&k==='wallet'&&expireWallet)return r.fulfill({status:401,contentType:'text/plain',body:'Expired'});
   if(method==='GET'&&failPrivate.has(k))return r.fulfill({status:503,json:{success:false,message:'Isolated unavailable'}});
   if(method==='GET'&&k==='addresses'&&slowAddresses)await new Promise(resolve=>setTimeout(resolve,200));
   if(method==='POST'&&k==='cart/items'&&rejectCartAdd)return r.fulfill({status:409,json:{success:false,message:'Isolated stock conflict'}});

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
  const page=await ctx.newPage(),errors=[];const noOverflow=async label=>{const dimensions=await page.evaluate(()=>({ok:document.documentElement.scrollWidth<=innerWidth+2,offenders:Array.from(document.querySelectorAll('.view.active *,header *')).filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>innerWidth+2&&getComputedStyle(e).position==='absolute'}).slice(0,10).map(e=>[e.id||String(e.className),Math.round(e.getBoundingClientRect().right)])}));assert.ok(dimensions.ok,label+' horizontal page overflow at '+width+' '+JSON.stringify(dimensions.offenders));};page.on('pageerror',e=>errors.push(e.message));const navClick=async view=>{const selector=width<=900?'[data-dock='+view+']':view==='profile'?'[data-icon=profile]':'.main-nav [data-view='+view+']';await page.locator(selector).click();};
  await page.goto('https://popitry.local.test/');await page.waitForSelector(width<=900?'#hf .feed-photo':'#homeProducts .prod-card',{timeout:25000});await page.waitForFunction(()=>!document.body.classList.contains('static'));
  assert.equal(await page.locator('#widgetSection').isVisible(),true,'source home widgets visible by default');assert.equal(await page.locator('#mw').isVisible(),width>900,'desktop source widget grid');assert.equal(await page.locator('#mobileHeroCarousel').isVisible(),width<=900,'missing mobile source carousel visible by default');
  const shape=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,home:Math.round(document.querySelector('#view-home').getBoundingClientRect().width),app:Math.round(document.querySelector('.app').getBoundingClientRect().width),hero:document.querySelector('.hero-bento').getBoundingClientRect().top,search:document.querySelector('.cmd-wrap').getBoundingClientRect().top}));
  assert.ok(shape.scroll<=width+2,'horizontal page overflow');assert.ok(shape.app<=Math.min(width,1320)+2&&shape.app>=Math.min(width,1320)-70,'source responsive app cap');if(width>900)assert.ok(shape.hero<shape.search,'desktop hero before search');
  assert.equal(await page.locator('.hero-flagship .hero-photo-frame').isVisible(),width>900);assert.equal(await page.locator('.hero-deal-card').isVisible(),width>900);if(width>900){const cta=await page.locator('.hero-deal-card .btn-primary').boundingBox(),card=await page.locator('.hero-deal-card').boundingBox();assert.ok(cta.width<=card.width&&cta.height>=30,'visible hero adjacent CTA');}
  if(width<=900){const promo=await page.locator('#mobileHeroCarousel').boundingBox(),search=await page.locator('.cmd-wrap').boundingBox();assert.ok(promo.y+promo.height<=search.y+2,'mobile promo carousel above search');const promoIds=await page.locator('#car [data-promo-id]').evaluateAll(e=>e.map(x=>Number(x.dataset.promoId)));assert.ok(promoIds.length>0&&promoIds.length<=3);assert.equal(promoIds.length,new Set(promoIds).size);assert.ok(await page.evaluate(ids=>ids.every(id=>!!P5(id)&&P5(id).stock>0),promoIds));assert.ok(await page.locator('#hf .feed-photo').first().isVisible(),'real mobile catalogue visible');assert.ok((await page.locator('#hf .mos').first().boundingBox()).width<=width,'original mobile source collage clipped to viewport');assert.equal(await page.locator('#homeProducts').isVisible(),false,'no duplicate grid');const products=await page.locator('#hf .feed-photo').evaluateAll(els=>els.map(x=>x.getAttribute('onclick')));assert.equal(products.length,new Set(products).size,'no repeated photo targets')}else assert.ok(await page.locator('#homeProducts .prod-card').first().isVisible(),'real desktop catalogue visible');
  if(width===1440){
   const baseAppearance=await page.evaluate(()=>{const button=document.querySelector('#homeProducts .btn-primary'),card=document.querySelector('#homeProducts .prod-card');return {button:getComputedStyle(button).backgroundColor,buttonRadius:getComputedStyle(button).borderRadius,cardRadius:getComputedStyle(card).borderRadius,custom:document.body.hasAttribute('data-mercury-theme-primary')}});
   assert.equal(baseAppearance.custom,false,'no invented default theme overrides');assert.ok(baseAppearance.buttonRadius&&baseAppearance.cardRadius);
  }
assert.equal(await page.locator('.main-nav').isVisible(),width>900);assert.equal((await page.locator('.main-nav [data-view=reels]').textContent()).trim(),'Sana Özel');assert.equal((await page.locator('[data-dock=reels]').textContent()).trim(),'Sana Özel');
  assert.equal(await page.locator('.bottom-dock-wrap').isVisible(),width<=900,'dock only where mobile navigation is needed');
  if(width<=640){
   const sizes=await page.evaluate(()=>({dock:document.querySelector('.dock-pill').getBoundingClientRect().height,hero:document.querySelector('.hero-flagship').getBoundingClientRect().height,nav:[...document.querySelectorAll('.dock-item')].map(el=>el.getBoundingClientRect().height)}));assert.ok(sizes.dock<=90&&sizes.nav.every(h=>h>=30),'source mobile dock with usable targets');
  }
  assert.equal(await page.locator('#homeCats img[src=""]').count(),0);assert.ok(await page.locator('#homeCats .cat-card').count()<=6);
  assert.equal(await page.locator('#homeProducts .prod-card').count(),Math.min(8,actual.length),'reference featured 8-card catalogue');
  assert.equal(await page.locator('#homeCats .cat-name').evaluateAll(els=>els.every(e=>e.scrollWidth<=e.clientWidth+1)),true,'category labels fit');
  if([390,1440].includes(width))await page.screenshot({path:'/tmp/orig-pop-home-'+width+'.png'});
 if(width===390){const ids=await page.locator('#car [data-promo-id]').evaluateAll(e=>e.map(x=>Number(x.dataset.promoId)));if(ids.length>1){await page.locator('#dots button').nth(1).click();await page.waitForFunction(()=>document.querySelector('#dots button:nth-child(2)').getAttribute('aria-current')==='true');await page.locator('#car [data-promo-id]').nth(1).click();await page.waitForSelector('#view-detail.active');assert.equal(await page.evaluate(()=>activeDetailId),ids[1]);await page.evaluate(()=>go('home'));await page.waitForSelector('#mobileHeroCarousel:not([hidden])');}}
 
  await navClick('categories');await page.waitForSelector('#catProducts .prod-card');assert.ok(await page.locator('#catSidebar .ct').count()>0);if(width<=900){const cat=await page.locator('#catSidebar').boundingBox();assert.ok(cat.width<=width,'source category layout fits mobile');}
  if(width>=1024){const bounds=await page.locator('#catSidebar').boundingBox();assert.ok(bounds.width>0,'source desktop category grid');}
  if([390,1440].includes(width))await page.screenshot({path:'/tmp/orig-pop-categories-'+width+'.png'});
  await page.evaluate(()=>runSmartSearch('kulaklık'));await page.waitForSelector('#searchResults .prod-card');const found=await page.locator('#searchResults .prod-card').count();assert.ok(found>=1);await page.locator('#searchInput').fill('xyzolmayanurun-987654');assert.equal(await page.locator('#searchResults .prod-card').count(),0);assert.match(await page.locator('#searchAiBubble').textContent(),/Sonuç yok/);
  // Header search, home search and shortcut share exactly one screen.
  await page.locator('.top-actions button[aria-label="Ara"]').click();assert.equal(await page.locator('#view-search.active').count(),1);assert.equal(await page.locator('#spotModal.open').count(),0);
  await page.locator('#searchInput').fill('');await page.locator('[data-search-mode=stores]').click();assert.equal(await page.locator('.search-entity').count(),data['stores/public'].data.length);
  await page.locator('[data-search-mode=categories]').click();assert.ok(await page.locator('.search-entity').count()>0);
  await page.locator('[data-search-mode=products]').click();await page.locator('#searchInput').fill('500,00 TL altı');assert.ok(await page.evaluate(()=>matchingProducts('500,00 TL altı').every(p=>p.price<=500)));
  await page.locator('#searchInput').fill('kulaklık');await noOverflow('search');if(width<=640&&found===1){const result=await page.locator('#searchResults').boundingBox(),card=await page.locator('#searchResults .prod-card').boundingBox();assert.ok(card.width<=result.width+2,'single result fits source grid');}if([390,1440].includes(width))await page.screenshot({path:'/tmp/orig-pop-new-search-'+width+'.png'});await page.locator('#searchResults [title="Hızlı Bakış"]').first().click();await page.waitForSelector('#quickViewModal.open');assert.ok(await page.locator('#quickViewModal .pro-close').isVisible());
  if([390,1440].includes(width))await page.screenshot({path:'/tmp/orig-pop-new-quickview-'+width+'.png'});await page.locator('#quickViewModal .pro-close').click();
  await navClick('ai');await page.locator('#aiInput').fill('Kulaklık öner');await page.locator('#aiInput').press('Enter');assert.match(await page.locator('#aiChatLog').textContent(),/giriş yap/);assert.equal(aiCalls.length,0);assert.equal(await page.locator('#aiPriceSummary').isVisible(),false);assert.equal(await page.locator('#aiSelectionTotal').isVisible(),false);await noOverflow('AI');if(width<=640){const composer=await page.locator('#aiInput').boundingBox();assert.ok(composer.height>=30&&composer.y+composer.height<=await page.evaluate(()=>innerHeight)+1,'source phone AI composer visible within viewport');assert.ok(await page.locator('#aiInput').evaluate(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return hit===el||el.contains(hit)}),'AI composer not obscured by dock');}
  await page.screenshot({path:'/tmp/orig-pop-new-ai-'+width+'.png'});
  await page.locator('#aix').click();await navClick('reels');await page.waitForSelector('#reelsTrack .reel-slide');assert.equal(await page.locator('#view-reels.active').count(),1);const rx=await page.locator('#rx.open').boundingBox();assert.ok(rx.width>=width-2&&rx.height>=await page.evaluate(()=>innerHeight)-2,'source fullscreen personal feed');assert.ok(await page.locator('#rx .sl .art').first().isVisible());assert.ok(await page.locator('#rx .sl .pnl').first().isVisible());const count=await page.locator('#personalCount').boundingBox();assert.ok(count.x+count.width<=width+1,'source fullscreen count remains inside viewport');
  if([390,1440].includes(width)){await page.screenshot({path:'/tmp/orig-pop-reels-'+width+'.png'});await page.locator('#rx .sl [aria-label=Yorumlar]').first().click();await page.waitForSelector('#sheet');await page.waitForFunction(()=>!document.querySelector('#sheet [role=status]')||document.querySelector('#sheet [role=status]').textContent.includes('alınamadı'));assert.doesNotMatch(await page.locator('#sheet').textContent(),/Örnek kullanıcı|Demo yorum/);await page.locator('#sheet button:has-text("Kapat")').click();}
  const detailId=Number(await page.locator('#reelsTrack .reel-slide').first().getAttribute('data-id'));const realDetail=await page.evaluate(id=>P5(id).realId,detailId);await page.locator('#reelsTrack .reel-slide [aria-label="İncele"]').first().click();await page.waitForSelector('#view-detail.active');await noOverflow('detail');assert.equal(await page.locator('.detail-media-capabilities button:disabled').count(),2);assert.match(await page.locator('.detail-media-capabilities').textContent(),/henüz bağlı değil/);if(width<=640){assert.ok(await page.locator('#buybar.on').isVisible(),'source sticky buybar');assert.ok((await page.locator('#buybar .go').boundingBox()).height>=34);}else assert.ok(await page.locator('#detAddBtn').isVisible(),'desktop real buy control');assert.equal(await page.evaluate(()=>P5(activeDetailId).realId),realDetail);await page.waitForFunction(()=>Object.keys(state.qa).length>0);assert.ok(questions>0);assert.ok(reviewReads>0);assert.doesNotMatch(await page.locator('#reviewList').textContent(),/Örnek kullanıcı|Demo yorum/);assert.doesNotMatch(await page.locator('#qaList').textContent(),/Demo yanıt/);assert.ok(page.url().endsWith('#product/'+encodeURIComponent(realDetail)));if([390,1440].includes(width)){
  const targetStore=await page.evaluate(()=>{const p=P5(activeDetailId),s=state.stores.find(x=>x.id===p.storeId);return s?{id:s.id,slug:s.slug,name:s.name}:null});assert.ok(targetStore,'product has published real store');
  await page.locator('.store-jump').click();await page.waitForSelector('#view-store.active');assert.equal(await page.locator('#sourceStoreTitle').textContent(),targetStore.name);assert.ok(page.url().endsWith('#store/'+encodeURIComponent(targetStore.slug||targetStore.id)));
  assert.equal(await page.locator('#storeProducts .prod-card').count(),await page.evaluate(id=>state.products.filter(p=>p.storeId===id).length,targetStore.id));await noOverflow('public store');await page.screenshot({path:'/tmp/orig-pop-store-'+width+'.png'});
  const link=await page.evaluate(()=>location.hash);await page.reload();await page.waitForSelector('#view-store.active');assert.equal(await page.evaluate(()=>location.hash),link);assert.equal(await page.locator('#sourceStoreTitle').textContent(),targetStore.name);
  await page.evaluate(real=>openDetail(productFromServer(real).id),realDetail);await page.waitForSelector('#view-detail.active');
 }
  await navClick('profile');await page.waitForSelector('#accountLogin');assert.doesNotMatch(await page.locator('.acc-hero-banner').textContent(),/Deniz|Ahmet/);
  if([390,1440].includes(width)){
   const sellerMenu=page.locator('#pw-account-seller-tab'),buyerTab=page.locator('#pw-account-user-tab'),sellerPane=page.locator('#pw-seller-workspace');assert.ok(await sellerMenu.isVisible(),'Mağazam full-page segment visible for guest');assert.match(await buyerTab.textContent(),/Kullanıcı/);
   const enterSeller=async()=>{await sellerMenu.click();assert.equal(await sellerMenu.getAttribute('aria-selected'),'true');assert.equal(await buyerTab.getAttribute('aria-selected'),'false');assert.equal(await page.locator('#pw-account-user-pane').isVisible(),false);assert.equal(await page.locator('dialog#pw-seller-workspace').count(),0);assert.ok(await sellerPane.isVisible());const paneSize=await sellerPane.evaluate(e=>{const p=e.closest('#view-profile'),c=getComputedStyle(p);return{actual:e.getBoundingClientRect().width,available:p.clientWidth-parseFloat(c.paddingLeft)-parseFloat(c.paddingRight)}});assert.ok(Math.abs(paneSize.actual-paneSize.available)<=4,'seller pane uses full account content width '+JSON.stringify(paneSize));assert.ok(await sellerPane.getByText('Satıcı hesabı oluştur',{exact:true}).isVisible());assert.equal(await sellerPane.locator('.pw-seller-signup').getAttribute('href'),'https://popitry-seller-web.pages.dev/?mode=seller');await noOverflow('embedded seller');};
   const signInSeller=async()=>{await sellerPane.locator('input[type=email]').fill('isolated-seller@example.invalid');await sellerPane.locator('input[type=password]').fill('fixture-only');await sellerPane.locator('form button[type=submit]').click()};
   const returnBuyer=async()=>{await buyerTab.click();assert.equal(await buyerTab.getAttribute('aria-selected'),'true');assert.equal(await sellerPane.isVisible(),false);assert.ok(await page.locator('#pw-account-user-pane').isVisible());assert.equal(await page.evaluate(()=>state.user),null);};
   await enterSeller();await returnBuyer();
   await enterSeller();assert.equal(await page.locator('#ph .pc').isVisible(),false);assert.equal(await page.locator('#ph .st3').isVisible(),false);await page.screenshot({path:'/tmp/orig-pop-seller-login-'+width+'.png'});await returnBuyer();
   embeddedSeller.role='customer';await enterSeller();await signInSeller();await sellerPane.getByText('Satıcı girişi doğrulanamadı.',{exact:true}).waitFor();assert.equal(embeddedPosts,0);await returnBuyer();embeddedSeller.role='seller';
   embeddedSeller.sellerStatus='pending';await enterSeller();await signInSeller();await sellerPane.getByText(/Satıcı başvurusu durumu: pending/).waitFor();assert.equal(await sellerPane.locator('.pw-seller-product-form').count(),0);await returnBuyer();embeddedSeller.sellerStatus='approved';
   const ownedStore=embeddedStores.pop();await enterSeller();await signInSeller();await sellerPane.getByText('Etkin mağaza bulunamadı',{exact:true}).waitFor();assert.equal(await sellerPane.locator('.pw-seller-product-form').count(),0);await returnBuyer();embeddedStores.push(ownedStore);
   await enterSeller();await signInSeller();await sellerPane.getByText('Fixture Store · active',{exact:true}).waitFor();const draftForm=sellerPane.locator('.pw-seller-product-form');await draftForm.getByLabel('Ürün adı').fill('Isolated Draft');await draftForm.getByLabel('Fiyat (TRY)').fill('12');await draftForm.getByLabel('Stok').fill('3');await draftForm.getByLabel('Kategori').selectOption('isolated-category');await draftForm.locator('button[type=submit]').click();await sellerPane.getByText('Sunucu ürün kaydı ve sahipliği doğrulandı: Isolated Draft',{exact:true}).waitFor();assert.equal(embeddedPosts,1);assert.equal(await page.evaluate(()=>state.user),null);await noOverflow('seller data');
   await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await page.waitForFunction(()=>scrollY<2);await page.screenshot({path:'/tmp/orig-pop-seller-workspace-'+width+'.png',fullPage:true});await returnBuyer();
   role='seller';await page.locator('#accountLogin input[name=email]').fill('isolated@example.invalid');await page.locator('#accountLogin input[name=password]').fill('test-password');await page.locator('#accountLogin button').click();await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('yalnızca müşteri'));assert.equal(await page.evaluate(()=>state.user),null);
   role='customer';await page.locator('#accountLogin button').click();await page.waitForFunction(()=>state.user?.role==='customer'&&privateRead.orders&&privateRead.favorites);assert.equal(await page.evaluate(()=>state.orders.length),0);
   await page.evaluate(()=>setAccTab('orders'));assert.match(await page.locator('#accContent').textContent(),/Henüz gerçek sipariş/);
   assert.ok(await page.locator('#pw-account-seller-tab').isVisible(),'Mağazam segment visible for buyer');const buyerId=await page.evaluate(()=>state.user.id);await page.locator('#pw-account-seller-tab').click();assert.ok(await page.locator('#pw-seller-workspace').isVisible());assert.equal(await page.evaluate(()=>state.user.id),buyerId);assert.ok(await page.locator('#pw-seller-workspace').getByText('Mevcut hesabımla satıcı başvurusu',{exact:true}).isVisible());assert.ok(await page.locator('#pw-seller-workspace').getByRole('button',{name:'Başvuru henüz etkin değil'}).isDisabled());await page.locator('#pw-account-user-tab').click();assert.equal(await page.evaluate(()=>state.user.id),buyerId);
   await page.evaluate(()=>go('ai'));await page.locator('#aiInput').fill('Kulaklık öner');await page.locator('#aiInput').press('Enter');await page.waitForSelector('#aiBoard .prod-card');assert.equal(await page.locator('#aiBoard .prod-card').count(),1);assert.equal(await page.locator('#aiPriceSummary').isVisible(),true);assert.equal(await page.locator('#aiPriceSummary svg').isVisible(),false);assert.equal(await page.locator('#aiSelectionTotal').isVisible(),true);
   if(width===390){const board=await page.locator('#aiBoard').boundingBox(),card=await page.locator('#aiBoard .prod-card').boundingBox();assert.ok(card.width<=board.width+2&&card.height<=190,'AI source recommendations fit compact chat card');}
   await page.locator('#aiInput').fill('Peki alternatif?');await page.locator('#aiInput').press('Enter');await page.waitForFunction(()=>document.querySelector('#aiChatLog').textContent.includes('Peki alternatif?')&&!document.querySelector('#aiChatLog .thinking'));assert.ok(aiCalls.at(-1).history.length===2);
   await page.locator('#aiBoard [title="Hızlı Bakış"]').first().click();await page.waitForSelector('#quickViewModal.open');await page.locator('#quickViewModal .pro-close').click();assert.equal(await page.locator('#view-ai.active').count(),1);
   await page.evaluate(()=>openDetail(state.products[0].id));await page.locator('#detAiInput').fill('Ürün hakkında bilgi');await page.locator('#detAiInput').press('Enter');await page.waitForFunction(()=>document.querySelector('#detAiLog').textContent.includes('Test modeli'));assert.equal(aiCalls.at(-1).productId,await page.evaluate(()=>P5(activeDetailId).realId));assert.equal(aiCalls.at(-1).history.length,0);if(width===390){const recommendations=page.locator('#detAiLog .chat-products').first(),rows=await recommendations.boundingBox(),card=await recommendations.locator('.prod-card').boundingBox();assert.ok(card.width<=rows.width+2&&card.height<=190,'detail AI recommendation fits compact source card');}
   assert.ok((await page.locator('#detShipping').textContent()).length>0);const preGalleryOverflow=await page.evaluate(()=>getComputedStyle(document.body).overflowY);await page.locator('#detZoom').click();await page.waitForSelector('#galleryZoom[open]');
   const bounds=await page.locator('#galleryZoom').boundingBox();assert.ok(bounds.width>=width-2&&bounds.height>=await page.evaluate(()=>innerHeight)-2,'full viewport gallery');assert.equal(await page.locator('#galleryZoomImg').evaluate(el=>getComputedStyle(el).objectFit),'contain');await page.waitForFunction(()=>document.querySelector('#galleryZoomImg').complete&&document.querySelector('#galleryZoomImg').naturalWidth>0);const frame=await page.locator('.gallery-zoom-figure').boundingBox(),image=await page.locator('#galleryZoomImg').boundingBox();assert.ok(image.x>=frame.x-1&&image.y>=frame.y-1&&image.x+image.width<=frame.x+frame.width+1&&image.y+image.height<=frame.y+frame.height+1,'image fully inside responsive viewport without clipping');assert.equal(await page.evaluate(()=>getComputedStyle(document.body).overflow),'hidden');assert.equal(await page.evaluate(()=>document.activeElement.id),'galleryCloseBtn');await page.screenshot({path:'/tmp/orig-pop-gallery-fullscreen-'+width+'.png'});
   await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#galleryZoom').open&&!history.state?.popitryGallery&&!document.body.classList.contains('gallery-open'));assert.equal(await page.evaluate(()=>document.activeElement.id),'detZoom');assert.equal(await page.evaluate(()=>getComputedStyle(document.body).overflowY),preGalleryOverflow,'scroll lock restores original state');
   await page.locator('#detZoom').click();await page.waitForSelector('#galleryZoom[open]');await page.evaluate(()=>history.back());await page.waitForFunction(()=>!document.querySelector('#galleryZoom').open&&!history.state?.popitryGallery&&!document.body.classList.contains('gallery-open'));assert.equal(await page.evaluate(()=>document.activeElement.id),'detZoom');
   await page.locator('#detZoom').click();await page.locator('#galleryCloseBtn').click();await page.waitForFunction(()=>!document.querySelector('#galleryZoom').open&&!history.state?.popitryGallery&&!document.body.classList.contains('gallery-open'));

   await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await page.waitForFunction(()=>scrollY===0);await page.screenshot({path:'/tmp/orig-pop-new-detail-'+width+'.png'});await page.screenshot({path:'/tmp/orig-pop-fullpage-detail-'+width+'.png',fullPage:true});await page.locator('#detAiCard').scrollIntoViewIfNeeded();await page.screenshot({path:'/tmp/orig-pop-new-product-ai-'+width+'.png'});
   aiFailure=true;await page.locator('#detAiInput').fill('Hata testi');await page.locator('#detAiInput').press('Enter');await page.waitForSelector('#detAiLog .chat-error');assert.equal(await page.locator('#detAiInput').inputValue(),'Hata testi');aiFailure=false;
   await page.evaluate(()=>openDetail(state.products[1].id));assert.doesNotMatch(await page.locator('#detAiLog').textContent(),/Test modeli|Hata testi/);

   await page.evaluate(()=>go('reels'));const first=page.locator('#reelsTrack .reel-slide').first();const id=await first.getAttribute('data-id');const real=await page.evaluate(id=>P5(id).realId,Number(id));await first.locator('[aria-label="Kaydet"]').click();await page.waitForFunction(id=>state.favorites.includes(Number(id)),id);assert.ok(fav.has(real));
   await first.locator('[aria-label="Kaydet"]').click();await page.waitForFunction(id=>!state.favorites.includes(Number(id)),id);assert.equal(fav.size,0);
   const simple=await page.evaluate(()=>state.products.find(p=>p.stock>0&&!p.variants.length)?.id);if(simple){await page.locator('#reelsTrack .reel-slide[data-id="'+simple+'"] [data-a=buy]').click();await page.waitForFunction(()=>state.cart.length>0);assert.ok(calls.some(x=>x.startsWith('cart:add:')));await page.evaluate(()=>go('cart'));await page.waitForSelector('#cartItems .cart-item');await page.locator('#cartItems button:has-text("Sil")').first().click();await page.waitForFunction(()=>state.cart.length===0);assert.ok(calls.includes('cart:remove'))}
   const pairCandidate=await page.evaluate(()=>state.products.find(p=>p.stock>0&&!p.variants.length&&state.products.some(q=>q.id!==p.id&&q.stock>0&&!q.variants.length&&(q.cat===p.cat||q.storeId===p.storeId)))?.id);
   if(pairCandidate){await page.evaluate(id=>openDetail(id),pairCandidate);await page.locator('#sourcePairBtn').click();await page.waitForFunction(()=>state.cart.length===2);await page.evaluate(()=>go('cart'));for(let remaining=2;remaining>0;remaining--){await page.locator('#cartItems button:has-text("Sil")').first().click();await page.waitForFunction(n=>state.cart.length===n,remaining-1);}await page.waitForFunction(()=>state.cart.length===0);}
   await page.evaluate(()=>openDetail(state.products[0].id));await page.waitForFunction(()=>Object.keys(state.qa).length>0);assert.ok(questions>0);await page.waitForFunction(()=>document.querySelector('#priceHistSvgWrap').textContent.includes('2 gerçek gözlem'));assert.match(await page.locator('#phMin').textContent(),/95/);assert.match(await page.locator('#phMax').textContent(),/120/);
   // New tracking API fixture is deliberately isolated; it never writes to production.
   const alertProduct=await page.evaluate(()=>P5(activeDetailId).realId);await page.locator('#detAlertBtn').click();await page.waitForFunction(()=>document.querySelector('#detAlertBtn').classList.contains('alert-on'));assert.ok(alerts.has(alertProduct));
   await page.evaluate(()=>{go('profile');setAccTab('alerts')});await page.waitForSelector('#accContent button:has-text("Kaldır")');assert.match(await page.locator('#accContent').textContent(),/Harici bildirim gönderilmez/);await page.locator('#accContent button:has-text("Kaldır")').click();await page.waitForFunction(()=>state.alerts.length===0);assert.equal(alerts.size,0);
   await page.evaluate(()=>go('store'));await page.locator('#sourceStoreTitle').click();await page.waitForSelector('[data-follow-index]');const storeId=await page.evaluate(()=>state.stores[0].id);await page.locator('[data-follow-index="0"]').click();await page.waitForFunction(id=>state.follows.some(x=>x.storeId===id),storeId);assert.ok(follows.has(storeId));await page.locator('[data-follow-count="0"]').waitFor();await page.waitForFunction(()=>document.querySelector('[data-follow-count="0"]')?.textContent.includes('3 takipçi'));await page.locator('[data-follow-index="0"]').click();await page.waitForFunction(()=>state.follows.length===0);assert.equal(follows.size,0);

   await page.evaluate(()=>go('profile'));await page.evaluate(()=>setAccTab('overview'));if([390,1440].includes(width))await page.screenshot({path:'/tmp/orig-pop-profile-'+width+'.png'});

  }
  for(const view of ['home','categories','search','deals','store','cart','favorites','profile','ai','reels']){
   await page.evaluate(v=>go(v),view);const active=page.locator('#view-'+view+'.active');assert.ok(await active.isVisible(),'visible '+view);const box=await active.boundingBox();const viewport=await page.evaluate(()=>{const app=document.querySelector('.app'),cs=getComputedStyle(app);return {w:innerWidth,h:innerHeight,content:app.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight)}});assert.ok(box.width>=viewport.content-2,view+' fills content column '+box.width+'/'+viewport.content);assert.ok(box.width>=Math.min(viewport.w,1320)-(width>900?100:60),view+' responsive viewport width '+box.width);if(['ai','reels'].includes(view)){const overlay=await page.locator(view==='ai'?'#ai2.open':'#rx.open').boundingBox();assert.ok(overlay.width>=viewport.w-2&&overlay.height>=viewport.h-2,view+' fullscreen source overlay');}await noOverflow(view);if([390,1440].includes(width))await page.screenshot({path:'/tmp/orig-pop-fullpage-'+view+'-'+width+'.png',fullPage:true});
  }
  if(width===1440){
   // Model a durable settings write in an isolated test endpoint, then reload from that persisted response.
   settings.data.homeHeader={brandName:'Saved Mercury',searchPlaceholder:'Kaydedilen arama',webWidgetOrder:['deals','mosaic-1'],showCart:false,showHero:false,showFeaturedProducts:false,showCategories:false,showRecentProducts:false};
   await page.reload();await page.waitForSelector('#hf > .big');await page.waitForFunction(()=>document.querySelector('.brand').textContent.includes('Saved Mercury'));
   assert.deepEqual(await page.locator('#hf > *').evaluateAll(e=>e.map(x=>x.className)),['big feed-widget feed-deals','mos']);assert.equal(await page.locator('#homeSearch').getAttribute('placeholder'),'Kaydedilen arama');
   assert.equal(await page.locator('[data-icon=cart]').isVisible(),false);assert.equal(await page.locator('.hero-bento').isVisible(),false);assert.equal(await page.locator('#mobileHeroCarousel').isVisible(),false);assert.equal(await page.locator('#mw').isVisible(),false);assert.equal(await page.locator('#homeProducts').isVisible(),false);assert.equal(await page.locator('#homeCats').isVisible(),false);assert.equal(await page.locator('#recentWrap').evaluate(e=>e.hidden),true);
   // Draft preview is separately checked, with a trusted test parent origin and no writes.
   await ctx.route('https://popitry-mercur-admin.pages.dev/original-preview-contract-test',route=>route.fulfill({contentType:'text/html',body:'<iframe id="preview" src="https://popitry.local.test/?preview=mercury" style="width:390px;height:900px"></iframe>'}));
   const parent=await ctx.newPage();await parent.goto('https://popitry-mercur-admin.pages.dev/original-preview-contract-test');
   await parent.frameLocator('#preview').locator('#hf .mos').first().waitFor();
   const frame=parent.frames().find(x=>x.url().startsWith('https://popitry.local.test/'));assert.ok(frame);
   await parent.evaluate(()=>document.querySelector('#preview').contentWindow.postMessage({type:'popitry-preview-settings',homeHeader:{brandName:'Mercury Draft',webWidgetOrder:['cart','mosaic-1'],showHero:true,showFeaturedProducts:true,showCategories:true,showRecentProducts:true},theme:{}},'https://popitry.local.test'));
   await frame.waitForFunction(()=>document.querySelector('.brand').textContent.includes('Mercury Draft'));assert.match(await frame.locator('#hf > .big').textContent(),/Sepetin/);assert.ok(await frame.locator('.hero-bento').isVisible());assert.ok(await frame.locator('#homeProducts').isVisible());assert.ok(await frame.locator('#homeCats').isVisible());assert.equal(await frame.locator('#recentWrap').evaluate(e=>e.hidden),false);
   // The preview writes only a draft postMessage. Baseline and custom computed
   // appearance are measured with the same actual source DOM, then reset.
   const styleSnapshot=()=>frame.evaluate(()=>{const button=document.querySelector('#homeProducts .btn-primary'),card=document.querySelector('#homeProducts .prod-card'),secondary=document.querySelector('.hero-flagship .btn-dark-glass');return {color:getComputedStyle(button).backgroundColor,radius:getComputedStyle(button).borderRadius,cardRadius:getComputedStyle(card).borderRadius,accent:getComputedStyle(document.body).getPropertyValue('--violet').trim(),font:getComputedStyle(document.body).fontFamily,secondary:getComputedStyle(secondary).borderRadius,secondaryColor:getComputedStyle(document.querySelector('#detFavBtn')).backgroundColor}});
   const originalStyle=await styleSnapshot();
   const originalFavicon=await frame.locator('link[rel=icon]').getAttribute('href');
   await parent.evaluate(()=>document.querySelector('#preview').contentWindow.postMessage({type:'popitry-preview-settings',homeHeader:{brandName:'Custom Brand',webLogoUrl:'https://popitry.local.test/logo.png?x=1&y=2',webFaviconUrl:'https://popitry.local.test/icon.png?x=1&y=2',showHero:true,showFeaturedProducts:true,showCategories:true,showRecentProducts:true},theme:{primaryColor:'#123456',secondaryColor:'#eeeeee',accentColor:'#d000ff',fontFamily:'System',buttonRadius:7,cardRadius:30}},'https://popitry.local.test'));
   // Reference reduced-motion CSS assigns 0.01ms transition duration to every
   // element, including persistent hero buttons. Wait for their computed values
   // (not merely attribute mutation) so a transition's first frame is not read.
   await frame.waitForFunction(()=>document.body.hasAttribute('data-mercury-theme-primary')&&getComputedStyle(document.querySelector('.hero-flagship .btn-dark-glass')).borderRadius==='7px'&&getComputedStyle(document.querySelector('#detFavBtn')).backgroundColor==='rgb(238, 238, 238)',{},{timeout:5000});
   const customStyle=await styleSnapshot();assert.equal(customStyle.color,'rgb(18, 52, 86)');assert.equal(customStyle.radius,'7px');assert.equal(customStyle.cardRadius,'30px');assert.equal(customStyle.secondary,'7px');assert.equal(customStyle.secondaryColor,'rgb(238, 238, 238)');assert.equal(customStyle.accent,'#d000ff');assert.match(customStyle.font,/system-ui/);assert.equal(await frame.locator('link[rel=icon]').getAttribute('href'),'https://popitry.local.test/icon.png?x=1&y=2');
   await parent.evaluate(()=>document.querySelector('#preview').contentWindow.postMessage({type:'popitry-preview-settings',homeHeader:{brandName:'Mercury Draft',webLogoUrl:'',webFaviconUrl:'',showHero:true,showFeaturedProducts:true,showCategories:true,showRecentProducts:true},theme:{primaryColor:'#0066cc',secondaryColor:'#6b7280',accentColor:'#f59e0b',fontFamily:'Poppins',buttonRadius:12,cardRadius:24}},'https://popitry.local.test'));
   await frame.waitForFunction(original=>!document.body.hasAttribute('data-mercury-theme-primary')&&document.querySelector('.brand').textContent.includes('Mercury Draft')&&getComputedStyle(document.querySelector('.hero-flagship .btn-dark-glass')).borderRadius===original.secondary&&getComputedStyle(document.querySelector('#detFavBtn')).backgroundColor===original.secondaryColor,originalStyle,{timeout:5000});
   assert.deepEqual(await styleSnapshot(),originalStyle);assert.equal(await frame.locator('link[rel=icon]').getAttribute('href'),originalFavicon);assert.equal(await frame.locator('.brand img').count(),0);

   assert.match(await frame.evaluate(async()=>{try{await request('wishlist/items','POST',{productId:'x'});return 'unexpected'}catch(e){return e.message}}),/veri değiştirilemez/);const beforeSellerPreview={logins:embeddedLoginAttempts,posts:embeddedPosts};await frame.evaluate(()=>go('profile'));await frame.locator('#pw-account-seller-tab').click();await frame.locator('#pw-seller-workspace').getByText('Görsel önizleme: satıcı girişi, kayıt ve veri değişiklikleri bu ekranda kapalıdır.').waitFor();assert.equal(await frame.locator('#pw-seller-workspace form').count(),0);assert.equal(await frame.locator('#pw-seller-workspace input').count(),0);assert.equal(await frame.locator('#pw-seller-workspace .pw-seller-signup').count(),0);assert.deepEqual({logins:embeddedLoginAttempts,posts:embeddedPosts},beforeSellerPreview);await frame.locator('#pw-account-user-tab').click();await parent.close();

  }
  if(width===1440){
   // Default uses the real catalogue image, not the existing CMS banner's
   // campaign image. Toggle only within mocked public settings response.
   settings=structuredClone(data['settings/public']);await page.reload();await page.waitForSelector('#homeProducts .prod-card');
   const baseline=await page.locator('#heroMainImg').getAttribute('src');
   const banner=data['banners/active'].data.find(b=>b.type==='home_hero'&&b.visibility?.desktop!==false&&b.linkUrl==='/deals');
   assert.ok(banner,'expected live public deals campaign');assert.notEqual(baseline,banner.imageUrl);
   assert.equal(await page.locator('.hero-cta .btn-white').textContent(),'Fırsatları Keşfet');
   settings.data.homeHeader={...settings.data.homeHeader,useCmsHeroImageLink:true};
   await page.evaluate(async()=>{await catalog(true);renderPublic()});
   assert.equal(await page.locator('#heroMainImg').getAttribute('src'),banner.imageUrl);
   assert.equal(await page.locator('.hero-photo-tag span').last().textContent(),'');
   assert.equal(await page.locator('.hero-cta .btn-white').textContent(),banner.buttonText);
   await page.locator('.hero-cta .btn-white').click();assert.equal(await page.locator('#view-deals.active').count(),1);
   await page.evaluate(()=>showView('home'));await page.waitForSelector('#view-home.active');
   const categories=await page.evaluate(()=>state.categories);
   const category=categories.find(c=>c.slug==='elektronik');assert.ok(category,'existing public category route');
   await page.evaluate(()=>{state.banners=state.banners.filter(b=>b.linkUrl==='/c/elektronik');renderBanners()});
   await page.locator('.hero-cta .btn-white').click();assert.equal(await page.locator('#view-categories.active').count(),1);assert.equal(await page.evaluate(()=>activeCat),category.id);
   await page.evaluate(async()=>{await catalog(true);renderPublic();showView('home');state.banners=state.banners.filter(b=>b.linkUrl==='/satici-ol');renderBanners()});
   await page.locator('.hero-cta .btn-white').click();assert.equal(await page.evaluate(()=>window.__sellerOpened),'https://popitry-seller-web.pages.dev/');
   settings.data.homeHeader.useCmsHeroImageLink=false;
   await page.evaluate(async()=>{await catalog(true);renderPublic();showView('home')});
   assert.equal(await page.locator('#heroMainImg').getAttribute('src'),baseline);
   assert.equal(await page.locator('.hero-cta .btn-white').textContent(),'Fırsatları Keşfet');
  }
  if([390,1440].includes(width)){
   // Isolated settings response: a known maintenance state closes an already
   // rendered storefront on refresh and blocks outgoing mutations.
   settings.data={...data['settings/public'].data,maintenanceMode:true,maintenanceTitle:'<b>Bakım başlığı</b>',maintenanceMessage:'Geçici bakım açıklaması.'};
   await page.evaluate(async()=>{try{await catalog(true)}catch{}});
   await page.locator('#nojs').waitFor({state:'visible'});
   assert.equal(await page.locator('#nojs h2').textContent(),'<b>Bakım başlığı</b>');
   assert.equal(await page.locator('#nojs b').count(),0);
   assert.equal(await page.locator('#nojs p').textContent(),'Geçici bakım açıklaması.');
   assert.equal(await page.locator('.app').isVisible(),false);assert.equal(await page.locator('.bottom-dock-wrap').isVisible(),false);
   assert.equal(await page.evaluate(async()=>{try{await request('wishlist/items','POST',{productId:'not-sent'});return 'unexpected'}catch(e){return e.message}}),'Geçici bakım açıklaması.');
   await page.screenshot({path:'/tmp/orig-pop-maintenance-'+width+'.png'});
   // A fresh boot with kill switch and no custom copy retains the default notice.
   settings.data={...data['settings/public'].data,appKillSwitch:true,maintenanceMode:false,maintenanceTitle:'',maintenanceMessage:''};
   await page.reload();await page.locator('#nojs p').waitFor();
   assert.equal(await page.locator('#nojs p').textContent(),'Mağaza şu anda bakımda.');
   assert.equal(await page.locator('#nojs h2').count(),0);assert.equal(await page.locator('.app').isVisible(),false);
   // Retry reads existing settings again; no simulated write escapes the test.
   settings=structuredClone(data['settings/public']);
   await page.locator('#nojs button').click();await page.waitForSelector(width<=900?'#hf .feed-photo':'#homeProducts .prod-card');
   assert.equal(await page.locator('#nojs').count(),0);assert.equal(await page.locator('.app').isVisible(),true);
  }
  assert.deepEqual(errors,[]);console.log(JSON.stringify({width,shape,found,reviewReads,questions,authCalls,calls,errors}));await ctx.close();
 }
 await browser.close();
})().catch(err=>{console.error(err);process.exit(1)});

