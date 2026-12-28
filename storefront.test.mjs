import './worker.test.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('index.html',import.meta.url),'utf8');
const script=fs.readFileSync(new URL('storefront-runtime.js',import.meta.url),'utf8');
const checks=fs.readFileSync(new URL('design-source.sha256',import.meta.url),'utf8').trim().split('\n');const reference=checks[0].split(' ')[0];
test('Attached reference CSS and all 28 inline SVGs are exactly preserved',()=>{
 const css=html.split('<style>')[1].split('</style>')[0];
 assert.equal(crypto.createHash('sha256').update(css).digest('hex'),reference);
 const svg=[...html.matchAll(/<svg\b[\s\S]*?<\/svg>/g)].map(x=>x[0]).join('\n');assert.equal(crypto.createHash('sha256').update(svg).digest('hex'),checks[2].split(' ')[0]);
 assert.ok(html.includes('id="view-profile"'));assert.ok(html.includes('id="view-detail"'));assert.ok(html.includes('id="quickViewModal"'));
 assert.ok(html.includes('data-dock="ai"'));assert.equal((html.match(/data-dock=/g)||[]).length,5);
 for(const view of ['home','categories','ai','search','deals','favorites','detail','store','cart','reels','profile']) assert.ok(html.includes('id="view-'+view+'"'));
});
test('Source widgets are default only for an unconfigured real catalogue; Mercury explicit empty remains empty',()=>{
 const plan=vm.runInNewContext(script.slice(script.indexOf('const SOURCE_HOME_WIDGETS='),script.indexOf('function homeFeed'))+'\nresolveHomeWidgetPlan');
 const keys=(h,available=true,mood='all')=>Array.from(plan(h,available,mood).keys);
 assert.deepEqual(keys({}),['mosaic-1','store','duo-1','orders','tall-1','coupons','rail','reels','mosaic-2','cart','duo-2','deals','tall-2']);
 assert.deepEqual(keys({webWidgetOrder:[]}),[]);
 assert.deepEqual(keys({webWidgetOrder:['orders','bad','orders','cart']}),['orders','cart']);
 assert.deepEqual(keys({showFeaturedProducts:false}),[]);
 assert.deepEqual(keys({},false),[]);assert.deepEqual(keys({},true,'deal'),[]);
 assert.equal(plan({},true,'all').mode,'source');assert.equal(plan({webWidgetOrder:['cart']},true,'all').mode,'configured');
 assert.ok(script.includes('class="reel-slide"'));assert.ok(html.includes('class="acc-hero-banner"'));
});
test('Mobile source feed uses real catalog records once and honors explicit enablement',()=>{
 const stub=(dataset={})=>{
  const nodes=Object.fromEntries(['view-home','widgetSection','hf'].map(id=>[id,{hidden:false,dataset:{},innerHTML:'',classList:{toggle(){}}}]));
  const state={settings:{homeHeader:{}},products:[{id:1,realId:'a',title:'Real A',price:20,stock:1,img:'https://test.invalid/a'},{id:2,realId:'b',title:'Real B',price:30,stock:2,img:'https://test.invalid/b'},{id:3,realId:'out',title:'Out of stock',price:10,stock:0,img:'https://test.invalid/o'}],orders:[],cart:[],user:null,store:null,...dataset};
  const source=script.slice(script.indexOf('const SOURCE_HOME_WIDGETS='),script.indexOf('function validHeroProductId'))+script.slice(script.indexOf('function validHeroProductId'),script.indexOf('function selectHeroProducts'))+'\nhomeFeed()';
  vm.runInNewContext(source,{state,homeMood:'all',privateRead:{cart:false,orders:false},$:(k)=>nodes[k],escHTML:String,fmt:v=>'TL '+v,cardHTML:p=>'<div>'+p.title+'</div>'});
  return nodes;
 };
 const nodes=stub();const output=nodes.hf.innerHTML;
 assert.match(output,/Real A/);assert.match(output,/Real B/);assert.doesNotMatch(output,/Out of stock|POPITRY10|%10 kupon/);
 assert.equal((output.match(/openDetail\(1\)/g)||[]).length,1);assert.equal((output.match(/openDetail\(2\)/g)||[]).length,1);
 assert.equal(nodes.widgetSection.dataset.mode,'source');assert.equal(nodes.widgetSection.hidden,false);
 assert.equal(stub({products:[]}).widgetSection.hidden,true);
 assert.equal(stub({settings:{homeHeader:{webWidgetOrder:[]}}}).widgetSection.hidden,true);
 assert.match(stub({settings:{homeHeader:{webWidgetOrder:['orders']}}}).hf.innerHTML,/Siparişlerin/);
 const css=fs.readFileSync(new URL('integration.css',import.meta.url),'utf8');
 assert.match(css,/#widgetSection\[data-mode="source"\]\{display:none!important\}/);
 assert.match(css,/#view-home.source-feed-ready #featuredHeading/);
 assert.match(css,/grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
});
test('No seed data, local database, fictitious invoice, demo user or simulated order',()=>{
 assert.doesNotMatch(script,/localStorage|sessionStorage|seedDemo|SEED_PRODUCTS|DEMO-1042|Deniz Yılmaz|4242|Math\.sin|%98 Uyum/);
 assert.doesNotMatch(html,/id="nojs"[\s\S]*DEMO-1042/);
 assert.match(script,/orders\/create/);
 assert.match(script,/if\(!token\)/);
});
test('Actual API routes connect login, account, wishlist, cart, orders, questions and reviews',()=>{
 for(const route of ['auth/','auth/profile','wishlist','cart/items','orders/my-orders','orders/create','questions/product/','reviews/product/','orders/eligible-reviews/me','wallet','payments/methods','settings/public'])assert.ok(script.includes(route),route);
 assert.match(script,/result.user\?\.role!=='customer'/);
 assert.match(script,/if\(!requireAuth/);
 assert.match(script,/event\.origin|e\.origin/);
 assert.match(script,/preview&&method!=='GET'/);
});
test('Quick view overlays AI and a share URL is a real storefront product deep link',()=>{
 assert.match(script,/quickViewModal"\)\.style\.zIndex="500"/);
 assert.match(script,/#product\//);
 assert.match(script,/action==='detail'\)openDetail\(id\)/);
 assert.match(script,/AI sağlayıcısı bağlı değil/);
});

test('Tracking uses authenticated API, real observed dates, and never sends notifications',()=>{
 for (const route of ['price-history/','price-alerts','store-follows']) assert.ok(script.includes(route));
 assert.match(script,/recorded_price_observations/);
 assert.match(script,/Harici bildirim gönderilmez/);
 assert.doesNotMatch(script,/Math\.sin|seedDemo|triggeredAt:\s*Date\.now/);
});

test('Exact source home and original views are not replaced by alternate layouts',()=>{
 assert.match(checks[1],/^7516d8e2197a5e18c34475679ca52a7c36d73e41ffd34482505c1d6b33e36481 /);
 for(const id of ['heroMainImg','heroSideImg','homeSearch','homeCats','homeProducts','aiBoard','reelsTrack','accContent','searchResults'])assert.ok(html.includes('id="'+id+'"'),id);
 assert.ok(html.indexOf('class="hero-bento"')<html.indexOf('class="cmd-wrap"'));
 assert.doesNotMatch(html,/<script>[\s\S]*?<\/script>/);
 assert.doesNotMatch(script,/id="view-find"|id="ai2"|hero.innerHTML|home.prepend/);
 for(const key of ['showHero','showFeaturedProducts','showCategories','showRecentProducts','webWidgetOrder'])assert.ok(script.includes(key));
 assert.match(script,/state\.banners\.filter/);
 assert.match(script,/request\('settings\/public'\)/);
});

test('Hero uses real active, available product IDs only, with stable fallback and no duplicate',()=>{
 const select=vm.runInNewContext(script.slice(script.indexOf('function validHeroProductId'),script.indexOf('function renderBanners'))+'\nselectHeroProducts');
 const available=[{realId:'db-z',price:80,old:100,stock:2},{realId:'db-a',price:50,old:50,stock:10},{realId:'db-m',price:30,old:60,stock:1}];
 const unavailable={realId:'db-oos',price:1,old:100,stock:0};
 const invalid={realId:'db-unknown',price:NaN,old:100,stock:10};
 const result=(products,banners=[],settings={})=>{const {main,side}=select(products,banners,settings);return [main?.realId||null,side?.realId||null]};
 assert.deepEqual(result([...available,unavailable,invalid]),['db-a','db-m']);
 assert.deepEqual(result([...available].reverse()),['db-a','db-m']);
 assert.deepEqual(result([...available,unavailable],[{productId:'db-oos'},{productId:'db-z'}]),['db-z','db-m']);
 assert.deepEqual(result(available,[{productId:'db-z'}],{heroProductId:'db-m',heroSideProductId:'db-a'}),['db-m','db-a']);
 assert.deepEqual(result(available,[{productId:'db-z'},{productId:'db-a'}],{heroProductId:'db-m',heroSideProductId:'db-m'}),['db-m','db-z']);
 assert.deepEqual(result([...available,unavailable],[{productId:'db-z'}],{heroProductId:'db-oos',heroSideProductId:'not-in-public-catalogue'}),['db-z','db-m']);
 assert.deepEqual(result(available,[],{heroProductId:'',heroSideProductId:'<bad-id>'}),['db-a','db-m']);
 assert.deepEqual(result([available[0]],[],{heroProductId:'db-z',heroSideProductId:'db-z'}),['db-z',null]);
 assert.deepEqual(result([unavailable,invalid]),[null,null]);
 assert.doesNotMatch(script.slice(script.indexOf('function renderBanners'),script.indexOf('function matchingProducts')),/kulaklik|openDetail\(1\)|openDetail\(6\)/i);
});
test('Mercury preview accepts only safe, bounded catalogue hero IDs and supports explicit clear',()=>{
 const read=vm.runInNewContext(script.slice(script.indexOf('function validHeroProductId'),script.indexOf('function selectHeroProducts'))+script.slice(script.indexOf('function readPreview'),script.indexOf('if(preview){window.addEventListener'))+'\nreadPreview');
 const input=homeHeader=>read({type:'popitry-preview-settings',homeHeader,theme:{}}).homeHeader;
 assert.equal(input({heroProductId:'db-123',heroSideProductId:''}).heroProductId,'db-123');
 assert.equal(input({heroProductId:'db-123',heroSideProductId:''}).heroSideProductId,'');
 assert.equal(input({heroProductId:{x:1}}).heroProductId,undefined);
 assert.equal(input({heroSideProductId:'javascript:alert(1)'}).heroSideProductId,undefined);
 assert.equal(input({heroProductId:'x'.repeat(129)}).heroProductId,undefined);
});

test('Configured featured products, root categories and fallback use only real records in order',()=>{
 const sandbox=vm.runInNewContext(script.slice(script.indexOf('function validHeroProductId'),script.indexOf('function renderBanners'))+'\n({rankHomeFeatured,rankHomeCategories})');
 const products=Array.from({length:10},(_,i)=>({realId:'db-p'+i,stock:1,price:10+i}));
 products.push({realId:'out-of-stock',stock:0,price:1});
 const featured=ids=>Array.from(sandbox.rankHomeFeatured(products,ids),x=>x.realId);
 assert.deepEqual(featured(),products.slice(0,8).map(p=>p.realId));
 assert.deepEqual(featured([]),featured());
 assert.deepEqual(featured(['db-p9','unknown','out-of-stock','db-p3','db-p9']),['db-p9','db-p3','db-p0','db-p1','db-p2','db-p4','db-p5','db-p6']);
 assert.deepEqual(featured(['<malformed>','',null]),featured());
 assert.equal(featured(products.map(p=>p.realId)).length,8);
 const roots=Array.from({length:8},(_,i)=>({id:'root-'+i,parentId:null,count:i}));
 const categories=[{id:'child',parentId:'root-0',count:100},...roots];
 const cats=ids=>Array.from(sandbox.rankHomeCategories(categories,ids),c=>c.id);
 assert.deepEqual(cats(),['root-7','root-6','root-5','root-4','root-3','root-2']);
 assert.deepEqual(cats([]),cats());
 assert.deepEqual(cats(['root-0','child','unknown','root-1','root-0']),['root-0','root-1','root-7','root-6','root-5','root-4']);
 assert.equal(cats(roots.map(c=>c.id)).length,6);
 assert.match(script,/homeMood==='all'\?rankHomeFeatured/);
 assert.match(script,/const homeItems=rankHomeCategories/);
});
test('Mercury preview safely clears, bounds and deduplicates ordered public ID arrays',()=>{
 const read=vm.runInNewContext(script.slice(script.indexOf('function validHeroProductId'),script.indexOf('function selectHeroProducts'))+script.slice(script.indexOf('function readPreview'),script.indexOf('if(preview){window.addEventListener'))+'\nreadPreview');
 const header=read({type:'popitry-preview-settings',homeHeader:{featuredProductIds:['db-X','db-X','',null,'bad id',...Array.from({length:12},(_,i)=>'p'+i)],homeCategoryIds:['root-1','root-1','bad id',...Array.from({length:12},(_,i)=>'r'+i)]},theme:{}}).homeHeader;
 assert.deepEqual(Array.from(header.featuredProductIds),['db-X','p0','p1','p2','p3','p4','p5','p6']);
 assert.deepEqual(Array.from(header.homeCategoryIds),['root-1','r0','r1','r2','r3','r4']);
 const clear=read({type:'popitry-preview-settings',homeHeader:{featuredProductIds:[],homeCategoryIds:[]},theme:{}}).homeHeader;
 assert.deepEqual(Array.from(clear.featuredProductIds),[]);
 assert.deepEqual(Array.from(clear.homeCategoryIds),[]);
 const invalid=read({type:'popitry-preview-settings',homeHeader:{featuredProductIds:'bad',homeCategoryIds:{}},theme:{}}).homeHeader;
 assert.equal(invalid.featuredProductIds,undefined);assert.equal(invalid.homeCategoryIds,undefined);
});

test('Stored production theme baseline leaves original colors, fonts and responsive radii untouched',()=>{
 const helpers=vm.runInNewContext(script.slice(script.indexOf('const THEME_BASELINE'),script.indexOf('function applyMerchantTheme'))+'\n({themeOverrides,contrastInk,safeHttpsUrl})',{URL});
 const base={primaryColor:'#0066cc',secondaryColor:'#6b7280',accentColor:'#f59e0b',fontFamily:'Poppins',cardRadius:24,buttonRadius:12};
 const defaults=helpers.themeOverrides(base);
 assert.equal(Object.keys(defaults.colors).length,0);
 assert.equal(defaults.fontFamily,'');assert.equal(defaults.cardRadius,null);assert.equal(defaults.buttonRadius,null);
 const custom=helpers.themeOverrides({...base,primaryColor:'#123456',secondaryColor:'#eeeeee',accentColor:'#D000FF',fontFamily:'System'}, {general:{borderRadius:36},buttons:{radius:0}});
 assert.equal(custom.colors.primaryColor,'#123456');assert.equal(custom.colors.secondaryColor,'#eeeeee');assert.equal(custom.colors.accentColor,'#d000ff');
 assert.match(custom.fontFamily,/^system-ui/);assert.equal(custom.buttonRadius,'0px');assert.equal(custom.cardRadius,'36px');
 assert.equal(helpers.contrastInk('#eeeeee'),'#000000');assert.equal(helpers.contrastInk('#123456'),'#ffffff');
 const draft=helpers.themeOverrides({...base,buttonRadius:8},{buttons:{radius:36}},{buttonRadius:12});
 assert.equal(draft.buttonRadius,null,'explicit baseline in preview restores original appearance');
 assert.equal(helpers.themeOverrides({...base,fontFamily:'constructor',cardRadius:900}).fontFamily,'');
 assert.equal(helpers.themeOverrides({...base,cardRadius:900}).cardRadius,null);
 assert.equal(helpers.safeHttpsUrl('https://example.com/icon.png?x=1&y=2'),'https://example.com/icon.png?x=1&y=2');
 assert.equal(helpers.safeHttpsUrl('https://user:password@example.com/icon.png'),'');
 assert.equal(helpers.safeHttpsUrl('javascript:alert(1)'),'');
});
test('Branding clears saved logo/favicon instead of reusing stale state; metadata returns to reference',()=>{
 const node=attrs=>({attrs:{...attrs},textContent:'',innerHTML:'',style:{},getAttribute(k){return this.attrs[k]},setAttribute(k,v){this.attrs[k]=v}});
 const icon=node({href:'data:image/svg+xml,source'}),meta=node({content:'Source description'}),brand=node({}),announcement=node({});
 const document={title:'Source title',querySelector(q){return {'link[rel=icon]':icon,'meta[name=description]':meta,'.brand':brand}[q]}};
 const apply=vm.runInNewContext(script.slice(script.indexOf('const THEME_BASELINE'),script.indexOf('function mapSettings'))+'\napplyBrandSettings',{URL,document,$:()=>announcement,escHTML:s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;')});
 apply({siteName:'Popitry',logoUrl:'https://example.com/saved-logo.png',siteDescription:'Store description'}, {brandName:'Mercury Draft',webLogoUrl:'https://example.com/new-logo.png?x=1&y=2',webFaviconUrl:'https://example.com/favicon.ico?x=1&y=2',webAnnouncementText:'Bildirilen metin'});
 assert.match(brand.innerHTML,/new-logo.*x=1&amp;y=2/);assert.equal(icon.getAttribute('href'),'https://example.com/favicon.ico?x=1&y=2');assert.equal(meta.getAttribute('content'),'Store description');assert.equal(announcement.textContent,'Bildirilen metin');
 apply({siteName:'Popitry',logoUrl:'https://example.com/saved-logo.png',faviconUrl:'https://example.com/saved.ico',announcementText:'Saved text',siteDescription:''},{brandName:'Mercury Draft',webLogoUrl:'',webFaviconUrl:'',webAnnouncementText:''});
 assert.match(brand.innerHTML,/Mercury Draft/);assert.doesNotMatch(brand.innerHTML,/<img/);assert.equal(icon.getAttribute('href'),'data:image/svg+xml,source');assert.equal(meta.getAttribute('content'),'Source description');assert.equal(announcement.hidden,true);
 apply({siteName:'Popitry'},{});assert.equal(document.title,'Source title');assert.match(brand.innerHTML,/^popitry/);
});
test('System selected in Mercury preview is accepted; custom style rules are opt-in',()=>{
 const read=vm.runInNewContext(script.slice(script.indexOf('function validHeroProductId'),script.indexOf('function selectHeroProducts'))+script.slice(script.indexOf('function readPreview'),script.indexOf('if(preview){window.addEventListener'))+'\nreadPreview');
 assert.equal(read({type:'popitry-preview-settings',homeHeader:{},theme:{fontFamily:'System'}}).theme.fontFamily,'System');
 const css=fs.readFileSync(new URL('integration.css',import.meta.url),'utf8');
 for(const field of ['primary','secondary','accent','card-radius','button-radius'])assert.ok(css.includes('body[data-mercury-theme-'+field+']'));
});

test('Maintenance title/message are bounded non-HTML text and false flags leave normal storefront unchanged',()=>{
 const read=vm.runInNewContext(script.slice(script.indexOf('function readMaintenanceNotice'),script.indexOf('function showMaintenanceNotice'))+'\nreadMaintenanceNotice');
 assert.equal(read({maintenanceMode:false,appKillSwitch:false,maintenanceTitle:'unused'}),null);
 assert.equal(read({maintenanceMode:'true'}),null);
 assert.equal(read({appKillSwitch:true}).message,'Mağaza şu anda bakımda.');
 assert.equal(read({maintenanceMode:true,maintenanceTitle:'  <b>Bakım</b>  ',maintenanceMessage:'  Açıklama  '}).title,'<b>Bakım</b>');
 assert.equal(read({maintenanceMode:true,maintenanceTitle:'x'.repeat(201),maintenanceMessage:'y'.repeat(4001)}).title.length,200);
 assert.equal(read({maintenanceMode:true,maintenanceMessage:'y'.repeat(4001)}).message.length,4000);
 assert.equal(read({maintenanceMode:true,maintenanceMessage:{unsafe:true}}).message,'Mağaza şu anda bakımda.');
 const gate=script.slice(script.indexOf('function showMaintenanceNotice'),script.indexOf('function mapSettings'));
 assert.match(gate,/heading.textContent=notice.title/);assert.match(gate,/message.textContent=notice.message/);assert.doesNotMatch(gate,/innerHTML/);
 assert.match(gate,/classList.add\('static'\)/);
 assert.match(script,/if\(maintenanceNotice&&method!=='GET'\)/);
});

test('CMS hero assets and actions are strictly opt-in, public HTTPS allowlisted, and mapped to known internal screens',()=>{
 const helper=vm.runInNewContext(script.slice(script.indexOf('function safeHttpsUrl'),script.indexOf('function contrastInk'))+script.slice(script.indexOf('function resolveCmsHeroBanner'),script.indexOf('function openCmsHeroTarget'))+'\nresolveCmsHeroBanner',{URL});
 const categories=[{slug:'elektronik',key:77}],banner={imageUrl:'https://images.unsplash.com/photo-123?w=80&x=2',linkUrl:'/deals',title:'Kampanya',buttonText:'Keşfet'};
 assert.equal(helper([banner],categories,false),null);assert.equal(helper([banner],categories,undefined),null);assert.equal(helper([banner],categories,'true'),null);
 const valid=helper([banner],categories,true);assert.equal(valid.imageUrl,banner.imageUrl);assert.equal(valid.target.view,'deals');
 assert.equal(helper([{...banner,linkUrl:'/c/elektronik'}],categories,true).target.key,77);
 assert.equal(helper([{...banner,linkUrl:'/satici-ol'}],categories,true).target.view,'seller');
 for(const linkUrl of ['https://example.com','//example.com','javascript:alert(1)','/c/unknown','/deals?redirect=x','/../deals'])assert.equal(helper([{...banner,linkUrl}],categories,true),null,linkUrl);
 for(const imageUrl of ['javascript:alert(1)','data:image/png,abc','http://images.unsplash.com/x','https://ev.il/x','https://images.unsplash.com.evil/x','https://images.unsplash.com:1234/x','https://user@images.unsplash.com/x','https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/api'])assert.equal(helper([{...banner,imageUrl}],categories,true),null,imageUrl);
 assert.ok(helper([{...banner,imageUrl:'https://xakkmdhjsfajsgqbeqdt.supabase.co/storage/v1/object/public/bucket/x.png'}],categories,true));
 assert.equal(helper([{...banner,linkUrl:'/unknown'},banner],categories,true).target.view,'deals');
 const read=vm.runInNewContext(script.slice(script.indexOf('function validHeroProductId'),script.indexOf('function selectHeroProducts'))+script.slice(script.indexOf('function readPreview'),script.indexOf('if(preview){window.addEventListener'))+'\nreadPreview');
 assert.equal(read({type:'popitry-preview-settings',homeHeader:{useCmsHeroImageLink:true}}).homeHeader.useCmsHeroImageLink,true);
 assert.equal(read({type:'popitry-preview-settings',homeHeader:{useCmsHeroImageLink:false}}).homeHeader.useCmsHeroImageLink,false);
 assert.equal(read({type:'popitry-preview-settings',homeHeader:{useCmsHeroImageLink:'true'}}).homeHeader.useCmsHeroImageLink,undefined);
});

test('Favorites and reviews distinguish an explicit disabled flag from an ordinary empty result',()=>{
 const nodes=new Map(),get=id=>{if(!nodes.has(id)) nodes.set(id,{style:{},textContent:'',innerHTML:''});return nodes.get(id)};
 const state={user:{id:'customer'},settings:{commerce:{}},products:[{id:1,price:5}],favorites:[],reviews:{1:[]}};
 const privateRead={favorites:false},context={state,PopitryDB:{data:state},privateRead,activeDetailId:1,$:get,document:{getElementById:get},empty:s=>s,fmt:String,cardHTML:p=>'product-'+p.id,escHTML:String};
 const functions=script.slice(script.indexOf('function renderFavorites()'),script.indexOf('function setRevStar'));
 const run=vm.runInNewContext(functions+'\n({renderFavorites,renderReviews})',context);
 run.renderFavorites();assert.match(get('favProducts').innerHTML,/alınamadı/);
 state.settings.commerce.wishlistEnabled=false;run.renderFavorites();assert.match(get('favProducts').innerHTML,/Favoriler şu anda kapalı/);
 state.favorites=[1];run.renderFavorites();assert.match(get('favProducts').innerHTML,/product-1/);
 privateRead.favorites=true;state.favorites=[];state.settings.commerce.wishlistEnabled=true;run.renderFavorites();assert.match(get('favProducts').innerHTML,/Henüz favori/);
 run.renderReviews();assert.match(get('reviewList').innerHTML,/Henüz yorum yok/);
 state.settings.commerce.reviewsEnabled=false;run.renderReviews();assert.match(get('reviewList').innerHTML,/değerlendirmeleri şu anda kapalı/);
 state.reviews[1]=[{user:'recorded',stars:5,text:'actual',date:''}];run.renderReviews();assert.match(get('reviewList').innerHTML,/actual/);
});
test('Notification rendering differentiates guest, unavailable, fresh empty and stale records',async()=>{
 const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,{style:{},innerHTML:''});return nodes.get(id)};
 const state={user:null,notifications:[]},privateRead={notifications:false};
 const context={state,privateRead,$:get,empty:s=>s,escHTML:String,validArray:d=>d.notifications,token:'customer-token',sessionEpoch:0,assertSession:()=>{},request:async()=>{throw Error('offline')}};
 const fn=script.slice(script.indexOf('function renderNotifs()'),script.indexOf('function toggleNotif()'));
 const sync=script.slice(script.indexOf('async function syncNotifs()'),script.indexOf('async function syncAlerts()'));
 const shared=script.slice(script.indexOf('async function syncPrivate('),script.indexOf('async function syncFavorites()'));
 const run=vm.runInNewContext(fn+'\n'+shared+'\n'+sync+'\n({renderNotifs,syncNotifs})',context);
 run.renderNotifs();assert.match(get('notifList').innerHTML,/giriş yap/);
 state.user={id:'customer'};run.renderNotifs();assert.match(get('notifList').innerHTML,/Bildirimler alınamadı/);
 privateRead.notifications=true;run.renderNotifs();assert.match(get('notifList').innerHTML,/Bildirim yok/);
 state.notifications=[{title:'Saved notice',message:'old',isRead:false}];run.renderNotifs();assert.equal(get('notifDot').style.display,'block');
 await assert.rejects(run.syncNotifs(),/offline/);assert.match(get('notifList').innerHTML,/son alınan kayıtlar/);assert.match(get('notifList').innerHTML,/Saved notice/);assert.equal(get('notifDot').style.display,'none');
});

function isolatedCatalogSearch(){
 const source=script.slice(script.indexOf('function parseCatalogBudget'),script.indexOf('let galleryIndex=0'));
 const normalize=script.split('\n').find(line=>line.startsWith('const norm='));
 return vm.runInNewContext(normalize+'\n'+source+'\nsearchCatalogPrompt')
}
test('catalog assistant uses actual titles, categories, tags and explicit color information, not generated recommendations',()=>{
 const search=isolatedCatalogSearch();
 const products=[
  {id:1,title:'Bluetooth Hoparlör',sub:'TV, Ses & Görüntü',price:1200,tags:['ses'],attributes:{colors:['Bej']},stock:5},
  {id:2,title:'Kablosuz Kulaklık',cat:'Telefon & Aksesuar',price:799,attributes:{},stock:4},
  {id:3,title:'USB şarj adaptörü',cat:'Telefon & Aksesuar',price:599,attributes:{brand:'Ses Market'},stock:3},
  {id:4,title:'Termos',price:299,attributes:{brand:'Bej Dükkan'},variants:[{color:'Bej',stock:1}],stock:3},
  {id:5,title:'Ajanda',price:99,attributes:{brand:'Bej Dükkan'},stock:3},
  {id:6,title:'Bej Çanta',price:450,attributes:{},stock:0}
 ];
 const ids=q=>Array.from(search(products,q).items,p=>p.id);
 assert.deepEqual(ids('Ses ürünleri öner'),[1,2]);
 assert.deepEqual(ids('Bej tonlarında hazırla'),[1,4]);
 assert.deepEqual(ids('Daha uygun fiyatlı öner'),[5,4,3,2]);
 assert.deepEqual(ids('olmayanürün'),[]);
 assert.deepEqual(ids('Kulaklık öner'),[2]);
 assert.deepEqual(ids('Hoparlör öner'),[1]);
});
test('catalog assistant Turkish budgets are parsed without converting decimals to thousands or model numbers to prices',()=>{
 const search=isolatedCatalogSearch();
 const products=[
  {id:1,title:'Kulaklık 500',price:500.01,stock:1},
  {id:2,title:'Kulaklık',price:500,stock:1},
  {id:3,title:'Kulaklık',price:1000.49,stock:1},
  {id:4,title:'Kulaklık',price:1000.51,stock:1},
  {id:5,title:'Matara',price:299,stock:1},
 ];
 const ids=q=>Array.from(search(products,q).items,p=>p.id);
 assert.deepEqual(ids('500,00 TL altı kulaklık'),[2]);
 assert.deepEqual(ids('Kulaklık 1.000,50 TL altı'),[1,2,3]);
 assert.deepEqual(ids('en fazla 500 TL kulaklık'),[2]);
 assert.deepEqual(ids('Kulaklık 500'),[1]);
 assert.deepEqual(ids('₺500 altı'),[2,5]);
 assert.deepEqual(ids('500 TL altı olmayan ürün'),[]);
 assert.equal(search(products,'500..00 TL altı').invalidBudget,true);
 assert.equal(search(products,'1.000,50 TL altı').max,1000.5);
 assert.match(script,/Ürün başına katalog fiyatı en fazla/);
});

function deferred(){let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
function sessionHarness(fetch){
 const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',value:'',classList:{open:true,remove(){this.open=false}}});return nodes.get(id)};
 const parent={},context=vm.createContext({window:{parent},location:{search:''},URLSearchParams,AbortSignal,fetch,document:{getElementById:get},renderCart(){},renderNotifs(){},syncAlertButton(){},updateFollowUI(){},setAccTab(){},renderPublic(){},updateBadge(){}});
 vm.runInContext(script.slice(0,script.indexOf('function mapProduct'))+script.slice(script.indexOf('async function syncPrivate('),script.indexOf('function requireAuth(')),context);
 const run=source=>vm.runInContext(source,context);
 run("token='old';state.user={id:'old'}");
 return {run,get};
}
test('401 expires the session before parsing JSON; delayed private reads cannot resurrect records',async()=>{
 const late=deferred(),h=sessionHarness(async url=>url.endsWith('/addresses')?late.promise:{status:401,ok:false,json(){throw Error('HTML gateway response')}});
 h.run("state.orders=[{id:'private-order'}];state.addresses=[{id:'private-address'}];selectedAddress='private-address';coupon='old';quote={ok:true};afterAuth=()=>{}");
 h.get('receiptBody').textContent='private receipt';h.get('chkAddrList').textContent='private address';h.get('couponInput').value='old';
 const addresses=h.run('syncAddresses()');const expired=h.run('syncOrders()');
 await assert.rejects(expired,/Oturumunuz sona erdi/);
 late.resolve({status:200,ok:true,json:async()=>({addresses:[{id:'late-private-address'}]})});
 await assert.rejects(addresses,/Oturum değişti/);
 for(const expression of ['state.user===null',"token===''",'state.orders.length===0','state.addresses.length===0','selectedAddress===null','quote===null','afterAuth===null','Object.values(privateRead).every(v=>v===false)'])assert.equal(h.run(expression),true,expression);
 assert.equal(h.get('receiptBody').textContent,'');assert.equal(h.get('chkAddrList').textContent,'');assert.equal(h.get('couponInput').value,'');assert.equal(h.get('receiptModal').classList.open,false);
});
test('An obsolete 401 does not log out a replacement session, even when its token text is identical',async()=>{
 const late=deferred(),h=sessionHarness(()=>late.promise);
 const old=h.run('syncOrders()');
 h.run("clearSession();sessionEpoch++;token='old';state.user={id:'new'};state.orders=[{id:'new-order'}];privateRead.orders=true");
 late.resolve({status:401,ok:false,json:async()=>({})});
 await assert.rejects(old,/Oturum değişti/);
 assert.equal(h.run('state.user.id'),'new');assert.equal(h.run('state.orders[0].id'),'new-order');assert.equal(h.run('privateRead.orders'),true);
});
test('Guard private-read commit even if session changes between request resolution and assignment',async()=>{
 const h=sessionHarness(async()=>({status:200,ok:true,json:async()=>({})}));
 h.run("request=async()=>{queueMicrotask(()=>clearSession());return {orders:[{id:'old-order'}]}}");
 // A separate microtask changes session before the syncPrivate continuation.
 // Supply this capability explicitly to the isolated VM.
 // The underlying request is never sent to production.
 h.run("globalThis.queueMicrotask=fn=>Promise.resolve().then(fn)");
 await assert.rejects(h.run('syncOrders()'),/Oturum değişti/);
 assert.equal(h.run('state.orders.length'),0);assert.equal(h.run('privateRead.orders'),false);
});
test('Wallet read requires an explicit null or a validated decimal balance, integer points and currency',async()=>{
 let payload={};const h=sessionHarness(async()=>({status:200,ok:true,json:async()=>payload}));
 await assert.rejects(h.run('syncWallet()'),/Cüzdan yanıtı/);
 assert.equal(h.run('privateRead.wallet'),false);
 payload={wallet:{balance:'abc',loyaltyPoints:'2',currency:'TRY'}};await assert.rejects(h.run('syncWallet()'),/Cüzdan yanıtı/);
 payload={wallet:null};await h.run('syncWallet()');assert.equal(h.run('privateRead.wallet'),true);assert.equal(h.run('state.wallet'),null);
 payload={wallet:{balance:'12.50',loyaltyPoints:'20',currency:'TRY'}};await h.run('syncWallet()');assert.equal(h.run('state.wallet.balance'),'12.50');
});
test('Buy now navigates only after a successful add and readback; guest continuation retains buy-now intent',async()=>{
 const product={realId:'p1',stock:5,variants:[]};let allowed=true,fail=false,busy=false,continuation,goCount=0,posts=0;
 const ctx={P5:()=>product,toast(){},openDetail(){},token:'test',coupon:'',quote:null,currentView:'detail',homeFeed(){},syncCart:async()=>{},renderCart(){},go(view){assert.equal(view,'cart');goCount++},requireAuth(next){continuation=next;return allowed},task:async fn=>{if(busy)return;try{return await fn()}catch{}},request:async()=>{posts++;if(fail)throw Error('Cart failure')}};
 const add=vm.runInNewContext(script.slice(script.indexOf('async function addToCart('),script.indexOf('async function addAllFavsToCart('))+'\naddToCart',ctx);
 fail=true;assert.equal(await add(1,null,1,null,true),false);assert.equal(goCount,0);
 fail=false;busy=true;assert.equal(await add(1,null,1,null,true),false);assert.equal(goCount,0);assert.equal(posts,1);
 busy=false;allowed=false;await add(1,null,1,null,true);assert.equal(posts,1);
 allowed=true;await continuation();assert.equal(goCount,1);assert.equal(posts,2);
 await add(1,null,1,null,false);assert.equal(goCount,1);assert.equal(posts,3);
});
test('Checkout stops if the selected address disappears or changes while refreshing; no order request',async()=>{
 const original={id:'a',countryCode:'TR',addressLine:'First address',city:'İstanbul'};
 for(const next of [[],[{...original,addressLine:'Edited address'}],[{...original,id:'replacement'}]]){
  let attempts=0,closed=0,confirmCalls=0;
  const bill={ok:true,items:[{productId:'p',quantity:1}],sum:{total:275},coupon:''};
  const ctx={token:'test',sessionEpoch:0,selectedAddress:'a',quote:bill,checkoutAddressChoices:[{id:'a',fingerprint:JSON.stringify([original.id,original.countryCode,original.title,original.fullName,original.phone,original.addressLine,original.district,original.city,original.postalCode])}],state:{addresses:[original]},requireAuth:()=>true,task:fn=>fn(),calculate:async()=>bill,syncAddresses:async()=>{ctx.state.addresses=next;if(!next.some(a=>a.id==='a'))ctx.selectedAddress=next[0]?.id||null},assertSession(){},closeCheckoutModal(){closed++},renderCart(){},request:async()=>{attempts++;throw Error('must not create an order')},confirm(){confirmCalls++;return true}};
  const checkout=vm.runInNewContext(script.slice(script.indexOf('function checkoutAddressFingerprint('),script.indexOf('function setAccTab('))+'\nconfirmCheckout',ctx);
  await assert.rejects(checkout(),/Teslimat adresi değişti/);assert.equal(attempts,0);assert.equal(confirmCalls,0);assert.equal(closed,1);assert.equal(ctx.quote,null);
 }
});
