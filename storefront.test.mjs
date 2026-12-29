import './worker.test.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('index.html',import.meta.url),'utf8');
const script=fs.readFileSync(new URL('storefront-runtime.js',import.meta.url),'utf8');
const checks=fs.readFileSync(new URL('design-source.sha256',import.meta.url),'utf8').trim().split('\n');const reference=checks[0].split(' ')[0];
test('Latest authorized reference stylesheet and sanitized inline SVGs retain checked byte hashes',()=>{
 const css=html.split('<style>')[1].split('</style>')[0];
 assert.equal(crypto.createHash('sha256').update(css).digest('hex'),reference);
 const svg=[...html.matchAll(/<svg\b[\s\S]*?<\/svg>/g)].map(x=>x[0]).join('\n');assert.equal(crypto.createHash('sha256').update(svg).digest('hex'),checks[2].split(' ')[0]);
 assert.ok(html.includes('id="view-profile"'));assert.ok(html.includes('id="view-find"'));assert.ok(html.includes('id="rx"'));assert.ok(html.includes('id="ai2"'));assert.ok(html.includes('id="ph"'));assert.ok(html.includes('id="buybar"'));assert.ok(html.includes('class="search-first-header"'));assert.ok(!html.includes('id="spotModal"'));assert.equal((html.match(/id="searchInput"/g)||[]).length,1);assert.equal((html.match(/<script\b/g)||[]).length,2);assert.doesNotMatch(html,/seedDemo|Ahmet Yılmaz|Demo Kart|42\.104|%96 Uyum|Popitry AI \(demo\)/);assert.ok(html.includes('id="view-detail"'));assert.ok(html.includes('id="quickViewModal"'));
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
 assert.ok(script.includes('class="sl reel-slide"'));assert.ok(html.includes('class="acc-hero-banner"'));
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
 assert.equal((output.match(/onclick="openDetail\(1\)"/g)||[]).length,1);assert.equal((output.match(/onclick="openDetail\(2\)"/g)||[]).length,1);
 assert.equal(nodes.widgetSection.dataset.mode,'source');assert.equal(nodes.widgetSection.hidden,false);
 assert.equal(stub({products:[]}).widgetSection.hidden,true);
 assert.equal(stub({settings:{homeHeader:{webWidgetOrder:[]}}}).widgetSection.hidden,true);
 assert.match(stub({settings:{homeHeader:{webWidgetOrder:['orders']}}}).hf.innerHTML,/Siparişlerin/);
 const css=fs.readFileSync(new URL('integration.css',import.meta.url),'utf8');
 assert.match(css,/#view-home.source-explicit-widgets #hf/);
 assert.match(html,/#hf\{display:flex;flex-direction:column/);
 assert.match(script,/id="mw"/);
});
test('No seed data, local database, fictitious invoice, demo user or simulated order',()=>{
 const safeCampaignRead="try{if(sessionStorage.getItem(key)===signature)return Promise.resolve()}catch{}";
 const safeCampaignSeen="try{sessionStorage.setItem(key,signature)}catch{}";
 const guestRead="localStorage.getItem(GUEST_FAVORITES_KEY)",guestWrite="localStorage.setItem(GUEST_FAVORITES_KEY,JSON.stringify(guestFavoriteIds))";
 assert.ok(script.includes(safeCampaignRead)&&script.includes(safeCampaignSeen));assert.ok(script.includes(guestRead)&&script.includes(guestWrite));assert.doesNotMatch(script.replace(safeCampaignRead,'').replace(safeCampaignSeen,'').replace(guestRead,'').replace(guestWrite,''),/localStorage|sessionStorage|seedDemo|SEED_PRODUCTS|DEMO-1042|Deniz Yılmaz|4242|Math\.sin|%98 Uyum/);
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
 assert.match(script,/AI_MODEL_BINDING/);
});

test('Tracking uses authenticated API, real observed dates, and never sends notifications',()=>{
 for (const route of ['price-history/','price-alerts','store-follows']) assert.ok(script.includes(route));
 assert.match(script,/recorded_price_observations/);
 assert.match(script,/Harici bildirim gönderilmez/);
 assert.doesNotMatch(script,/Math\.sin|seedDemo|triggeredAt:\s*Date\.now/);
});

test('Exact source home and original views are not replaced by alternate layouts',()=>{
 assert.match(checks[1],/^eaf967b416fb9f00cde8099bd5905780e6b2a7eb462176d9257f733d39b0cf4f /);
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
 assert.deepEqual(result([...available,unavailable],[{productId:'db-oos'},{productId:'db-z'}]),['db-z','db-a']);
 assert.deepEqual(result(available,[{productId:'db-z'}],{heroProductId:'db-m',heroSideProductId:'db-a'}),['db-m','db-a']);
 assert.deepEqual(result(available,[{productId:'db-z'},{productId:'db-a'}],{heroProductId:'db-m',heroSideProductId:'db-m'}),['db-m','db-z']);
 assert.deepEqual(result([...available,unavailable],[{productId:'db-z'}],{heroProductId:'db-oos',heroSideProductId:'not-in-public-catalogue'}),['db-z','db-a']);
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
 const helper=vm.runInNewContext(script.slice(script.indexOf('function safeHttpsUrl'),script.indexOf('function contrastInk'))+script.slice(script.indexOf('function isUnverifiedPriceBanner'),script.indexOf('function openCmsHeroTarget'))+'\nresolveCmsHeroBanner',{URL});
 const categories=[{slug:'elektronik',key:77}],banner={imageUrl:'https://images.unsplash.com/photo-123?w=80&x=2',linkUrl:'/c/elektronik',title:'Teknoloji seçkisi',buttonText:'Keşfet'};
 assert.equal(helper([banner],categories,false),null);assert.equal(helper([banner],categories,undefined),null);assert.equal(helper([banner],categories,'true'),null);
 const valid=helper([banner],categories,true);assert.equal(valid.imageUrl,banner.imageUrl);assert.equal(valid.target.view,'categories');assert.equal(helper([{...banner,linkUrl:'/deals',title:'%25 Fırsatlar'}],categories,true),null);assert.equal(helper([{...banner,title:'%25 indirim'}],categories,true),null);
 assert.equal(helper([{...banner,linkUrl:'/c/elektronik'}],categories,true).target.key,77);
 assert.equal(helper([{...banner,linkUrl:'/satici-ol'}],categories,true).target.view,'seller');
 for(const linkUrl of ['https://example.com','//example.com','javascript:alert(1)','/c/unknown','/deals?redirect=x','/../deals'])assert.equal(helper([{...banner,linkUrl}],categories,true),null,linkUrl);
 for(const imageUrl of ['javascript:alert(1)','data:image/png,abc','http://images.unsplash.com/x','https://ev.il/x','https://images.unsplash.com.evil/x','https://images.unsplash.com:1234/x','https://user@images.unsplash.com/x','https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/api'])assert.equal(helper([{...banner,imageUrl}],categories,true),null,imageUrl);
 assert.ok(helper([{...banner,imageUrl:'https://xakkmdhjsfajsgqbeqdt.supabase.co/storage/v1/object/public/bucket/x.png'}],categories,true));
 assert.equal(helper([{...banner,linkUrl:'/unknown'},banner],categories,true).target.view,'categories');
 const read=vm.runInNewContext(script.slice(script.indexOf('function validHeroProductId'),script.indexOf('function selectHeroProducts'))+script.slice(script.indexOf('function readPreview'),script.indexOf('if(preview){window.addEventListener'))+'\nreadPreview');
 assert.equal(read({type:'popitry-preview-settings',homeHeader:{useCmsHeroImageLink:true}}).homeHeader.useCmsHeroImageLink,true);
 assert.equal(read({type:'popitry-preview-settings',homeHeader:{useCmsHeroImageLink:false}}).homeHeader.useCmsHeroImageLink,false);
 assert.equal(read({type:'popitry-preview-settings',homeHeader:{useCmsHeroImageLink:'true'}}).homeHeader.useCmsHeroImageLink,undefined);
});

test('Favorites and reviews distinguish an explicit disabled flag from an ordinary empty result',()=>{
 const nodes=new Map(),get=id=>{if(!nodes.has(id)) nodes.set(id,{style:{},textContent:'',innerHTML:''});return nodes.get(id)};
 const state={user:{id:'customer'},settings:{commerce:{}},products:[{id:1,price:5}],favorites:[],reviews:{1:[]}};
 const privateRead={favorites:false},context={state,PopitryDB:{data:state},privateRead,preview:false,activeDetailId:1,$:get,document:{getElementById:get},empty:s=>s,fmt:String,cardHTML:p=>'product-'+p.id,escHTML:String};
 const functions=script.slice(script.indexOf('function renderFavorites()'),script.indexOf('function setRevStar'));
 const run=vm.runInNewContext(functions+'\n({renderFavorites,renderReviews})',context);
 run.renderFavorites();assert.match(get('favProducts').innerHTML,/alınamadı/);
 state.settings.commerce.wishlistEnabled=false;run.renderFavorites();assert.match(get('favProducts').innerHTML,/Favoriler şu anda kapalı/);
 state.favorites=[1];run.renderFavorites();assert.match(get('favProducts').innerHTML,/product-1/);
 privateRead.favorites=true;state.favorites=[];state.settings.commerce.wishlistEnabled=true;run.renderFavorites();assert.match(get('favProducts').innerHTML,/Henüz favori/);
 run.renderReviews();assert.match(get('reviewList').innerHTML,/Henüz yorum yok/);
 state.settings.commerce.reviewsEnabled=false;run.renderReviews();assert.match(get('reviewList').innerHTML,/değerlendirmeleri şu anda kapalı/);
 state.reviews[1]=[{user:'recorded',stars:5,text:'actual',date:''}];run.renderReviews();assert.match(get('reviewList').innerHTML,/değerlendirmeleri şu anda kapalı/);assert.doesNotMatch(get('reviewList').innerHTML,/actual/);
 state.settings.commerce.reviewsEnabled=true;run.renderReviews();assert.match(get('reviewList').innerHTML,/actual/);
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

test('Visual-only source feed never expands private order/cart display by default',()=>{assert.match(script,/plan\.mode==='configured'&&d\.user&&privateRead\.orders/);assert.match(script,/plan\.mode==='configured'&&d\.user&&privateRead\.cart/)});

test('Targeted search filters consume real catalogue fields and combine them with verified stock/pricing',()=>{
 const filter=vm.runInNewContext(script.slice(script.indexOf('function productBrand('),script.indexOf('function refreshSearchOptions('))+'\nfilterSearchProducts');
 const filters={category:'',brand:'',store:'',min:'',max:'',stock:false,sale:false,sort:''};
 const cats=[{id:'a'},{id:'sub',parentId:'a'},{id:'b'}];
 const data=[{id:1,title:'A',catId:'a',storeId:'one',attributes:{brand:'Real'},price:100,old:125,stock:2,rating:4,reviewCount:1},{id:2,title:'B',catId:'sub',storeId:'one',attributes:{brand:'Real'},price:80,old:80,stock:0,rating:0,reviewCount:0},{id:3,title:'C',catId:'b',storeId:'two',attributes:{brand:'Other'},price:120,old:150,stock:5,rating:5,reviewCount:2}];
 const ids=f=>Array.from(filter(data,{...filters,...f},cats).items,p=>p.id);
 assert.deepEqual(ids({category:'a',brand:'Real',store:'one',min:'80',max:'100'}),[1,2]);assert.deepEqual(ids({category:'a',stock:true,sale:true}),[],'list-price difference is not a verified campaign');assert.deepEqual(ids({sort:'rating'}),[3,1,2]);assert.deepEqual(ids({sort:'low'}),[2,1,3]);assert.equal(filter(data,{...filters,min:'200',max:'100'},cats).invalid,true);
});
test('Media contract refuses ordinary product photos and unverified or duplicate frames; AR requires verified HTTPS USDZ',()=>{
 const sandbox=vm.createContext({URL});const funcs=vm.runInContext(script.slice(script.indexOf('function verifiedSpinMedia('),script.indexOf('function mapProduct('))+script.slice(script.indexOf('function safeHttpsUrl('),script.indexOf('function contrastInk('))+'\n({verifiedSpinMedia,verifiedArMedia})',sandbox);
 const frames=Array.from({length:8},(_,i)=>'https://media.example.invalid/frame-'+i+'.jpg');
 assert.equal(funcs.verifiedSpinMedia({frames}),null);assert.equal(funcs.verifiedSpinMedia({kind:'ordered-spin-frames',verified:true,frames:frames.slice(0,3)}),null);assert.equal(funcs.verifiedSpinMedia({kind:'ordered-spin-frames',verified:true,frames:Array(8).fill(frames[0])}),null);assert.equal(funcs.verifiedSpinMedia({kind:'ordered-spin-frames',verified:true,frames:[...frames.slice(0,7),'http://example.invalid/frame.jpg']}),null);
 assert.equal(funcs.verifiedSpinMedia({kind:'ordered-spin-frames',verified:true,frames}).frames.length,8);
 assert.equal(funcs.verifiedArMedia({url:'https://media.example.invalid/object.usdz'}),null);assert.equal(funcs.verifiedArMedia({kind:'usdz-native-ar',verified:true,url:'https://media.example.invalid/object.glb'}),null);assert.equal(funcs.verifiedArMedia({kind:'usdz-native-ar',verified:true,url:'https://media.example.invalid/object.usdz'}).url,'https://media.example.invalid/object.usdz');
 assert.doesNotMatch(script,/getUserMedia\s*\(/);assert.match(script,/relList.supports\('ar'\)/);
});
test('Product AI uses canonical real product ID and preserves selected product route on back',()=>{
 assert.match(script,/aiOverlayContext=p.realId/);assert.match(script,/popitryProductAi/);assert.match(script,/body:JSON.stringify\(\{message,productId,history\}\)/);assert.match(script,/restoreProductAi/);assert.match(html,/id="detAskAi"[^>]*onclick="openProductAi\(activeDetailId\)"/);
});

test('Discovery navigation uses one actual Search page, native filter sheet and explicit history markers',()=>{
 assert.match(script,/homeSearch'\)\.addEventListener\('focus'/);
 assert.match(script,/function openSpotlight\(\)\{runSmartSearch/);
 assert.match(script,/popitrySearchDetail/);assert.match(script,/popitrySearchStore/);assert.match(script,/popitryReelDetail/);assert.match(script,/bindDiscoveryHistory/);
 assert.match(html,/<dialog id="searchFilters"/);assert.doesNotMatch(html,/id="spotModal"|id="spotInput"/);
});
test('Reel only accepts an explicit safe HTTPS supported video URL and actual save/share routes',()=>{
 const supported=vm.runInNewContext('const API="https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/";'+script.slice(script.indexOf('function safeHttpsUrl('),script.indexOf('function contrastInk('))+script.slice(script.indexOf('function supportedReelVideo('),script.indexOf('function reelProducts('))+'\nsupportedReelVideo',{URL});
 assert.equal(supported('https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/media/product-videos/11111111-1111-4111-8111-111111111111'),'https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/media/product-videos/11111111-1111-4111-8111-111111111111');assert.equal(supported('https://media.example.invalid/actual.mp4'),'');assert.equal(supported('https://media.example.invalid/actual.jpg'),'');assert.equal(supported('https://example.invalid/watch?v=dummy'),'');assert.equal(supported('http://example.invalid/unsafe.mp4'),'');
 assert.match(script,/video=supportedReelVideo\(p.video\)/);assert.match(script,/action==='share'\)shareProduct\(id\)/);assert.match(script,/action==='save'\)toggleFav\(id\)/);assert.doesNotMatch(script,/reelLikeCount|fakeLikes|demoReel/);
});

 test("Search uses one product results grid for every query, with no single-result template or layout switch",()=>{assert.doesNotMatch(html,/class="search-layout-switch"/);assert.doesNotMatch(script,/dataset\.single|function setSearchLayout|searchQuick[^\n]+hidden/);assert.match(html,/id="searchResults" data-layout="grid"/);assert.match(script,/dataset\.layout='grid'/)});

test('AI readiness reflects configuration only and no fake provider success; real catalogue fallback uses canonical Search',()=>{const start=script.indexOf('function parseAiReadiness('),end=script.indexOf('function repaintAiReadiness(');const x=vm.runInNewContext(script.slice(start,end)+'\n({parseAiReadiness,aiStatusCopy})');assert.equal(x.parseAiReadiness({success:true,source:'workers-ai',status:'configured',inferenceVerified:false,requiresAuthentication:true}),'configured');assert.equal(x.parseAiReadiness({success:true,source:'workers-ai',status:'configured',inferenceVerified:true,requiresAuthentication:true}),'unknown');assert.equal(x.parseAiReadiness({success:true,source:'unrelated',status:'configured',inferenceVerified:false,requiresAuthentication:true}),'unknown');assert.match(x.aiStatusCopy('unavailable',true,false,false,null,false),/Katalog araması açık/);assert.match(x.aiStatusCopy('configured',false,false,false,null,false),/Giriş gerekli/);assert.match(x.aiStatusCopy('configured',true,false,false,null,false),/yapılandırıldı/);assert.match(x.aiStatusCopy('configured',true,false,false,null,true),/katalogdan doğrula/);assert.match(script,/Katalogda ara · AI değil/);assert.match(script,/function openAiCatalogueSearch[\s\S]*?runSmartSearch\(q\)/);assert.match(script,/new URL\('\/api\/ai\/status',location.origin\)/)});

test('AI errors use only fixed local diagnostic text; remote provider or transport details are never rendered',()=>{
 const source=script.slice(script.indexOf('const AI_FAILURE_COPY='),script.indexOf('function parseAiReadiness('));
 const context=vm.runInNewContext(source+'\naiFailureText');
 assert.match(context('AI_MODEL_ERROR'),/AI_MODEL_ERROR/);
 assert.match(context('AI_MODEL_QUOTA'),/Günlük ücretsiz AI kotası doldu/);
 assert.match(context('AI_MODEL_ACCESS'),/AI_MODEL_ACCESS/);
 assert.match(context('AI_MODEL_CAPACITY'),/AI_MODEL_CAPACITY/);
 assert.match(context('AI_MODEL_TIMEOUT'),/AI_MODEL_TIMEOUT/);
 assert.match(context('AI_PROFILE'),/Müşteri oturumu/);
 assert.match(context('AI_RATE_UNAVAILABLE'),/AI_RATE_UNAVAILABLE/);
 assert.match(context('private-token-secret'),/AI_TRANSPORT/);
 assert.doesNotMatch(context('private-token-secret'),/private-token-secret/);
 assert.match(context('__proto__'),/AI_TRANSPORT/);
});

test('Published poster settings require valid enabled artwork, allow explicit web opt-out, and bound timing',()=>{
 const extract=(start,end)=>script.slice(script.indexOf(start),script.indexOf(end,script.indexOf(start)));
 const parse=vm.runInNewContext(extract('function safeHttpsUrl','function contrastInk')+extract('function introSettings','function playIntro')+';introSettings',{URL});
 assert.equal(parse({enabled:false}),null);assert.equal(parse({enabled:'true'}),null);assert.equal(parse({enabled:true}),null);assert.equal(parse({enabled:true,showOnWeb:false,image:'https://example.com/art.png'}),null);
 const splash=parse({enabled:true,image:'https://example.com/art.png',durationSeconds:3,title:' Yeni sezon ',backgroundColor:'#345678'});
 assert.equal(splash.image,'https://example.com/art.png');assert.equal(splash.title,'Yeni sezon');assert.equal(splash.start,'#345678');assert.equal(splash.duration,3000);
 assert.equal(parse({enabled:true,image:'https://example.com/art.png',durationSeconds:99}).duration,15000);
 assert.equal(parse({enabled:true,image:'https://example.com/art.png',durationSeconds:-10}).duration,1000);
 assert.equal(parse({enabled:true,image:'javascript:void(0)'}),null);
 assert.equal(parse({enabled:true,image:'https://example.com/art.png',gradientColor:'url(https://example.com/)'}).end,'#1E1B4B');
});

test('Published settings refresh on Home navigation after the real task releases busy, and on focus without claiming stale data is current', async()=>{
 const tail=script.slice(script.indexOf('// Re-read published settings'),script.indexOf("window.addEventListener('hashchange',",script.indexOf('// Re-read published settings')));
 const goHome=script.split('\n').find(line=>line.trim().startsWith("if(view==='home'){showView('home');"));
 const task=script.split('\n').find(line=>line.startsWith('async function task(fn)'));
 assert.ok(goHome&&task&&tail);
 const fixture=vm.runInNewContext(`(()=>{
 let preview=false,catalogAt=1,maintenanceNotice=null,currentView='detail',busy=false,baseSettings={title:'old'},count=0,renders=0,clock=60000,fail=false,dialog=false,staticState=false,status=null;
 const callbacks={};const window={addEventListener:(k,v)=>callbacks[k]=v};
 const document={hidden:false,body:{classList:{contains:()=>staticState},dataset:{}},querySelector:()=>dialog,addEventListener:(k,v)=>callbacks[k]=v,createElement:()=>({setAttribute(){}})};
 const $=id=>id==='mercurySettingsStatus'?status:{after:e=>{status=e}};
 const Date={now:()=>clock};const request=async()=>{count++;if(fail)throw Error('offline');return {data:{title:'new'}}};
 const mapSettings=x=>baseSettings=x;const renderPublic=()=>renders++;const showView=x=>currentView=x;const catalog=async()=>{};const toast=()=>{};
 ${task}
 ${tail}
 function go(view){${goHome}}
 return {goHome:()=>go('home'),focus:()=>callbacks.focus?.(),refresh:refreshPublishedHome,stats:()=>({count,renders,title:baseSettings.title,status:document.body.dataset.publishedSettingsStatus,hidden:status?.hidden}),advance:ms=>clock+=ms,fail:v=>fail=v,view:v=>currentView=v,busy:v=>busy=v,dialog:v=>dialog=v,hidden:v=>document.hidden=v};
 })()`,{});
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 fixture.goHome();await settle();assert.equal(fixture.stats().count,1,'home navigation must fetch current settings despite a fresh catalogue');assert.equal(fixture.stats().title,'new');
 await fixture.focus();assert.equal(fixture.stats().count,1,'focus dedupes a recent request');
 fixture.advance(5001);fixture.fail(true);await fixture.focus();assert.equal(fixture.stats().status,'stale');assert.equal(fixture.stats().title,'new');assert.equal(fixture.stats().hidden,false);
 fixture.advance(5001);fixture.fail(false);await fixture.focus();assert.equal(fixture.stats().status,'current');assert.equal(fixture.stats().hidden,true);
 for(const set of [v=>fixture.busy(v),v=>fixture.dialog(v),v=>fixture.hidden(v),v=>fixture.view(v?'cart':'home')]){fixture.advance(5001);set(true);await fixture.refresh();assert.equal(fixture.stats().count,3);set(false)}
 await fixture.focus();assert.equal(fixture.stats().count,4);
});

test('Reference auth validates real customer payloads and never exposes unconfigured login as working',()=>{
 const a=script.indexOf('function accountAuthPayload('),b=script.indexOf('function renderAccount()',a);assert.ok(a>=0&&b>a);
 const pre=script.split('\n').find(x=>x.startsWith('const escHTML='))+'\n'+script.split('\n').find(x=>x.startsWith('function accountInput('));
 const api=new Function('state','bridgeFeature',pre+script.slice(a,b)+';return {accountAuthPayload,accountAuthMarkup,toggleAccountPassword};')({settings:{commerce:{}}},()=>false);
 const {accountAuthPayload:p,accountAuthMarkup:markup}=api;
 assert.deepEqual(p('login',{email:' Test@Example.invalid ',password:' secret ',role:'seller'}),{email:'test@example.invalid',password:' secret '});
 assert.throws(()=>p('login',{email:'bad',password:'x'}));assert.throws(()=>p('register',{email:'a@example.invalid',name:'Test User',password:'12345678',confirmPassword:'not same'}));
 assert.deepEqual(p('register',{email:'test@example.invalid',name:' Test User ',password:'12345678',confirmPassword:'12345678',role:'seller'}),{name:'Test User',email:'test@example.invalid',password:'12345678'});
 assert.deepEqual(p('forgot',{email:'test@example.invalid',anything:true}),{email:'test@example.invalid'});
 assert.throws(()=>p('reset',{token:'short',newPassword:'12345678',confirmPassword:'12345678'}));
 assert.deepEqual(p('reset',{token:'a'.repeat(24),newPassword:'12345678',confirmPassword:'12345678'}),{token:'a'.repeat(24),newPassword:'12345678'});
 assert.match(markup('login'),/id="accountLogin"/);assert.match(markup('login'),/disabled>Telefon/);assert.match(markup('login'),/disabled>Apple ile giriş/);assert.match(markup('register'),/confirmPassword/);assert.match(markup('login'),/showSellerAuth/);assert.match(markup('register'),/Hesap türünü seç/);assert.match(markup('register'),/showAuth\('register','seller'\)/);assert.doesNotMatch(markup('register'),/Satıcı hesabı oluştur/);
 const authOpen=script.slice(script.indexOf("function showAuth(kind='login'"),script.indexOf('function closeAuth('));
 let sellerIntents=[],notices=[];const authState={settings:{commerce:{}}};const selectSeller=new Function('state','authSubmitting','preview','toast','showSellerAuth','$','bridgeFeature',authOpen+";return ()=>showAuth('register','seller');")(authState,false,false,x=>notices.push(x),x=>sellerIntents.push(x),(()=>({})),()=>false);selectSeller();assert.deepEqual(sellerIntents,['register']);authState.settings.commerce.sellerRegistrationEnabled=false;selectSeller();assert.deepEqual(sellerIntents,['register']);assert.deepEqual(notices,['Satıcı kayıtları kapalı.']);
 assert.match(script,/Hesap uygunsa ve e-posta hizmeti çalışıyorsa/);assert.doesNotMatch(markup('login'),/localStorage/);assert.match(markup('login'),/type="checkbox" disabled> Beni hatırla/);
});
test('Mağazam embeds the existing canonical seller application without redirects or preview access',()=>{
 const line=script.split('\n').find(x=>x.startsWith('function setAccTab('));
 const branch=line.slice(line.indexOf("if(tab==='seller')"),line.indexOf('if(window.PopitrySellerWorkspace)'));
 const run=(origin,hash,preview,iframe,search='?untrusted=1')=>{
  let calls=[],toasts=[];const location={origin,hash,pathname:'/',search,assign:x=>calls.push(x)};
  const history={replaceState:(...x)=>{calls.push(x[2]);location.hash=''}};
  const window={PopitrySellerWorkspace:{open:(...args)=>{assert.deepEqual(args,[false,true]);calls.push('embedded')}}};window.parent=iframe?{}:window;
  new Function('location','history','window','preview','toast','tab','state','PopitrySellerWorkspace','authSubmitting','closeAuth','enterSellerAuth','bridgeFeature',branch)(location,history,window,preview,x=>toasts.push(x),'seller',{user:null,settings:{}},{open:()=>calls.push('embedded')},false,()=>{calls.push('close-auth');return true},kind=>calls.push('fullscreen:'+kind),()=>false);
  return {calls,toasts};
 };
 const canonical='https://popitry-plus.popitrycompny.workers.dev';
 assert.deepEqual(run(canonical,'#magazam',false,false).calls,['close-auth','embedded','fullscreen:login']);
 assert.deepEqual(run(canonical,'',false,false).calls,['close-auth','embedded','#magazam','fullscreen:login']);
 assert.deepEqual(run(canonical,'#magazam',false,true).calls,['close-auth','embedded','fullscreen:login']);
 assert.deepEqual(run(canonical,'',false,true).calls,['close-auth','embedded','#magazam','fullscreen:login']);
 for(const [o,p,i] of [[canonical,true,false],[canonical,true,true],['https://evil.invalid',false,false],['http://popitry-plus.popitrycompny.workers.dev',false,false]])assert.equal(run(o,'#magazam',p,i).calls.length,0);
 for(const framed of [true,false])assert.equal(run(canonical,'#magazam',false,framed,'?preview=mercury').calls.length,0);
});


test('Product gallery uses real photo count, safe capability links, and no unverified discount badge',()=>{
 const html=fs.readFileSync(new URL('index.html',import.meta.url),'utf8');
 const css=fs.readFileSync(new URL('integration.css',import.meta.url),'utf8');
 assert.ok(html.includes('id="detGalleryDots"'));assert.ok(html.includes('id="detGalleryBadge"'));
 assert.match(css,/detail-gallery\[data-many="true"\]/);assert.match(css,/grid-template-areas:"thumbs photo actions"/);
 const excerpt=script.slice(script.indexOf('let galleryIndex=0;'),script.indexOf('let spinIndex=0,'));
 const fixture=new Function('const API="https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/";'+script.slice(script.indexOf('function safeHttpsUrl('),script.indexOf('function contrastInk('))+script.slice(script.indexOf('function supportedReelVideo('),script.indexOf('function reelProducts('))+excerpt+`
 return product=>{
  const nodes={};const gallery={dataset:{}};
  for(const id of ['detGalleryNav','detGalleryDots','detZoom','detVideo','detGalleryBadge','detImg','detailNoImage','detGalleryCount','detGalleryPrev','detGalleryNext'])nodes[id]={hidden:false,innerHTML:'',textContent:'',dataset:{},closest:()=>gallery,removeAttribute:k=>delete nodes[id][k]};
  $=id=>nodes[id];P5=()=>product;document={querySelectorAll:()=>[0,1].map(index=>({dataset:{imageIndex:String(index)},classList:{toggle(){}},setAttribute(){}}))};activeDetailId=1;escHTML=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;');
  renderGallery(product);const initial={many:gallery.dataset.many,hiddenDots:nodes.detGalleryDots.hidden,hiddenThumbs:nodes.detGalleryNav.hidden,discount:nodes.detGalleryBadge.textContent,video:nodes.detVideo.href,src:nodes.detImg.src,hiddenZoom:nodes.detZoom.hidden};
  selectGallery(20);return {initial,src:nodes.detImg.src,count:nodes.detGalleryCount.textContent};
 }; var $,P5,document,activeDetailId,escHTML;
 `)();
 const product={images:['https://example.invalid/a.png','https://example.invalid/b.png'],title:'Fixture product',old:100,price:75,video:'https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/media/product-videos/11111111-1111-4111-8111-111111111111'};
 const r=fixture(product),no=fixture({images:[],title:'No media',old:100,price:100}),single=fixture({images:[product.images[0]],title:'Single photo',old:99,price:99});
 assert.deepEqual(r.initial,{many:'true',hiddenDots:false,hiddenThumbs:false,discount:'',video:product.video,src:product.images[0],hiddenZoom:false});
 assert.equal(r.src,product.images[1]);assert.equal(r.count,'2 / 2');
 assert.equal(no.initial.hiddenZoom,true);assert.equal(no.initial.video,undefined);assert.equal(no.initial.hiddenDots,true);assert.equal(no.initial.discount,'');assert.equal(single.initial.many,'false');assert.equal(single.initial.hiddenDots,true);assert.equal(single.initial.hiddenThumbs,true);
});


test('Review distribution reports fetched ratings only and distinguishes empty, loading, unavailable and disabled states',()=>{
 const nodes=Object.fromEntries(['revCount','detReviewSummary','reviewList'].map(id=>[id,{hidden:false,innerHTML:'',textContent:''}]));
 const ctx={state:{reviews:{},settings:{commerce:{}}},activeDetailId:7,document:{getElementById:id=>nodes[id]},empty:s=>s,escHTML:s=>String(s??'')};
 vm.createContext(ctx);vm.runInContext(script.slice(script.indexOf('function detailReviewStats('),script.indexOf('function setRevStar(')),ctx);
 const rating=(stars)=>({stars,user:'Müşteri',text:'Gerçek yorum',date:''});
 const render=()=>vm.runInContext('renderReviews()',ctx);
 const valid=JSON.parse(JSON.stringify(vm.runInContext('detailReviewStats([{stars:5},{stars:5},{stars:"3"},{stars:1},{stars:0},{stars:6},{stars:2.5},{stars:true},{stars:null},{stars:"bad"}])',ctx)));
 assert.deepEqual(valid,{counts:[1,0,1,0,2],total:4,mean:3.5});
 render();assert.equal(nodes.revCount.textContent,'—');assert.equal(nodes.detReviewSummary.hidden,true);assert.match(nodes.reviewList.innerHTML,/yükleniyor/);
 ctx.state.reviews[7]=[rating(5),rating(3),rating(1),rating(6)];render();assert.equal(nodes.revCount.textContent,'4 yorum');assert.equal(nodes.detReviewSummary.hidden,false);assert.match(nodes.detReviewSummary.innerHTML,/Gösterilen 3 puanlama/);assert.match(nodes.detReviewSummary.innerHTML,/max="3" value="1"/);
 ctx.state.reviews[7]=[];render();assert.equal(nodes.revCount.textContent,'0 yorum');assert.equal(nodes.detReviewSummary.hidden,true);assert.match(nodes.reviewList.innerHTML,/Henüz yorum yok/);
 ctx.state.reviews[7]=null;render();assert.equal(nodes.revCount.textContent,'—');assert.equal(nodes.detReviewSummary.hidden,true);assert.match(nodes.reviewList.innerHTML,/alınamadı/);
 ctx.state.reviews[7]=[rating(5)];ctx.state.settings.commerce.reviewsEnabled=false;render();assert.equal(nodes.detReviewSummary.hidden,true);assert.match(nodes.reviewList.innerHTML,/kapalı/);
 assert.ok(html.includes('id="detReviewSummary" hidden'));
});

test('Campaign poster uses only real artwork, never blocks deep-link and appears once per artwork in a tab',async()=>{
 const extract=(start,end)=>script.slice(script.indexOf(start),script.indexOf(end,script.indexOf(start)));
 const elements=[],ticks=[],store=new Map(); const element=tag=>({tag,children:[],className:'',style:{setProperty(){}},classList:{add(){},toggle(){}},append(...els){this.children.push(...els)},replaceChildren(...els){this.children=[...els]},setAttribute(){},contains(x){return this.children.includes(x)},hidden:false});
 const host=element('host'),location={hash:''};Object.defineProperty(host,'textContent',{set(){this.children=[]}});const ctx={URL,state:{settings:{siteName:'Popitry'}},$:(id)=>id==='nojs'?host:null,preview:false,maintenanceNotice:null,location,sessionStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},document:{createElement:t=>{const e=element(t);elements.push(e);return e},addEventListener(){},removeEventListener(){}},setTimeout:(cb,ms)=>{ticks.push({cb,ms});return ticks.length},clearTimeout(){}};
 const play=vm.runInNewContext(extract('function safeHttpsUrl','function contrastInk')+extract('function introSettings','let firstPaint=')+';playIntro',ctx);
 const config={enabled:true,showOnWeb:true,image:'https://example.com/portrait.png',durationSeconds:3};
 location.hash='#magazam';await Promise.race([play(config),Promise.resolve()]);assert.equal(host.children.length,0,'direct seller navigation must never be blocked by an intro');
 location.hash='';const closing=play(config);const layer=host.children[0];assert.equal(layer.children[0].className,'pw-intro-poster-image');assert.equal(layer.hidden,true);assert.equal(store.size,0,'no impression recorded before a real image appears');assert.equal(ticks.filter(x=>x.ms===3000).length,0,'display timer does not run during image load');assert.equal(ticks.filter(x=>x.ms===4000).length,1,'bounded image load deadline');layer.children[0].onload();assert.equal(store.size,1);assert.equal(layer.hidden,false);assert.ok(elements.some(e=>e.textContent==='Geç'));assert.equal(elements.some(e=>e.textContent==='Alışverişe başla'),false);assert.equal(ticks.filter(x=>x.ms===3000).length,1,'display deadline begins on actual image load, not network start');
 const cta=elements.find(e=>e.textContent==='Geç');cta.onclick();await closing;await play(config);assert.equal(host.children.length,0,'no second intro for the same campaign');
 const retryConfig={...config,image:'https://example.com/retry.png'};const broken=play(retryConfig);host.children[0].children[0].onerror();await broken;const retry=play(retryConfig);assert.equal(host.children.length,1,'failed image remains eligible for later navigation');host.children[0].children[0].onload();host.children[0].children[1].onclick();await retry;
});


test('Product summary uses bounded actual product highlights, filters empty non-scalar data and escapes strings',()=>{
 const nodes={detHighlights:{hidden:false,innerHTML:''}};const ctx={$:id=>nodes[id],escHTML:v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')};
 vm.createContext(ctx);vm.runInContext(script.slice(script.indexOf('function specLabel('),script.indexOf('function renderQA(')),ctx);
 const read=p=>JSON.parse(JSON.stringify(vm.runInContext('detailHighlights('+JSON.stringify(p)+')',ctx)));
 assert.deepEqual(read({specs:[{name:'brand',value:'A&B'},{name:'waterproof',value:true},{name:'size',value:42},{name:'color',value:'Turuncu'}],attributes:{sku:'IGNORED'}}),[['Marka','A&B'],['Suya dayanıklılık','Evet'],['Beden / Ölçü',42]]);
 assert.deepEqual(read({specs:[],attributes:{waterproof:false}}),[['Suya dayanıklılık','Hayır']]);
 assert.deepEqual(read({specs:[],attributes:{x:{bad:true},name:'x'.repeat(49),color:'',nil:null}}),[]);
 vm.runInContext('renderDetailHighlights({specs:[null,"unsupported",{},["brand","<img>"]]})',ctx);assert.equal(nodes.detHighlights.hidden,false);assert.match(nodes.detHighlights.innerHTML,/&lt;img&gt;/);assert.doesNotMatch(nodes.detHighlights.innerHTML,/<img>/);
 vm.runInContext('renderDetailHighlights({specs:[],attributes:{}})',ctx);assert.equal(nodes.detHighlights.hidden,true);assert.equal(nodes.detHighlights.innerHTML,'');
 assert.ok(html.includes('id="detVariantPanel" class="detail-variant-panel" hidden'));assert.match(script,/detVariantPanel'\)\.hidden=!p\.variants\.length/);assert.match(script,/dataset\.available=String\(stock>0\)/);assert.match(script,/p\.rating>=1&&p\.rating<=5&&Number\.isInteger\(p\.reviewCount\)/);
});


test('Guest profile and protected actions never force navigation or authentication',()=>{
 assert.match(html,/<dialog id="accountAuthDialog"/);
 const account=script.slice(script.indexOf('function renderAccount(){'),script.indexOf("if(activeAccTab==='overview')",script.indexOf('function renderAccount(){')));
 assert.doesNotMatch(account,/guestLoginButton|guestRegisterButton/);assert.match(html,/onclick="openProfileIdentity\(\)"/);assert.match(script,/function openProfileIdentity\(\)\{if\(!state.user\)\{showAuth\(\x27login\x27\)/);assert.doesNotMatch(account,/box\.innerHTML=accountAuthMarkup\('login'\)/);
 const guard=script.slice(script.indexOf('function requireAuth('),script.indexOf('async function task(',script.indexOf('function requireAuth(')));assert.match(guard,/explicit=false/);assert.match(guard,/showGuestAuthPrompt\(/);assert.doesNotMatch(guard,/showView\('profile'\)|aiClose\(|rxClose\(|closeQuickView\(/);assert.match(guard,/if\(token\)return true/);
 assert.match(script,/function closeAuth\(/);assert.match(script,/function showSellerAuth\(/);assert.match(script,/Oturum doğrulanamadı; yeniden giriş yapın/);
});


test('exact owner AI reference uses one neutral composer, four real catalogue prompts and optional authenticated inference',()=>{const ai=html.slice(html.indexOf('id="view-ai"'),html.indexOf('id="view-search"'));assert.match(ai,/id="ai2" class="ai-reference"/);assert.match(ai,/placeholder="Bir ürün, hediye veya bütçe"/);assert.match(ai,/aria-label="Mesajı gönder">↑<\/button>/);assert.match(ai,/id="aiChatLog"[^>]*><\/div>\s*<aside id="aiRecommendations"/);assert.match(ai,/hidden onclick="loginForChat\(aiOverlayContext\)"/);assert.match(script,/Bugün ne arıyorsun\?/);for(const title of ['Kablosuz kulaklık','Minimalist hediye','Kahve makinesi','Günlük ayakkabı'])assert.ok(script.includes(title));assert.match(script,/openAiCatalogueSearch\(null,title\)/);assert.match(script,/Katalogda ara · AI değil/);assert.match(script,/new URL\('\/api\/ai\/chat',location.origin\)/);});


test('Reference product variant chips use only real available combinations',()=>{
 const fn=vm.runInNewContext(script.slice(script.indexOf('function detailVariantChoices'),script.indexOf('function renderDetailVariants'))+'\ndetailVariantChoices');
 const p={price:100,variants:[{color:'Beyaz',size:'42',stock:2,price:120},{color:'Beyaz',size:'43',stock:0,price:120},{color:'Siyah',size:'43',stock:4,price:130}]};
 const v=JSON.parse(JSON.stringify(fn(p,0)));assert.equal(v.groups[0].choices[1].index,2);assert.equal(v.groups[1].choices[1].available,false);assert.equal(v.groups[1].choices[0].active,true);
 const changed=JSON.parse(JSON.stringify(fn(p,2)));assert.equal(changed.groups[1].choices[0].index,-1);assert.equal(changed.groups[1].choices[0].available,false);assert.equal(changed.groups[1].choices[1].active,true);
 assert.equal(fn({variants:[]},0).groups.length,0);assert.match(script,/renderDetailVariants\(p\);updateDetailPrice\(p\);drawBar\(\)/);
});
test('Lower priced detail alternatives are in-stock catalogue records in the same category only',()=>{
 const fn=vm.runInNewContext(script.slice(script.indexOf('function detailLowerAlternatives'),script.indexOf('function detailCatalogRow'))+'\ndetailLowerAlternatives');
 const p={id:1,catId:'a',price:100};const results=fn(p,[{id:1,catId:'a',stock:1,price:80},{id:2,catId:'a',stock:1,price:90},{id:3,catId:'a',stock:1,price:70},{id:4,catId:'a',stock:0,price:20},{id:5,catId:'b',stock:9,price:10},{id:6,catId:'a',stock:1,price:100}]);
 assert.deepEqual(Array.from(results,x=>x.id),[3,2]);assert.equal(fn({id:1,price:100},results).length,0);
 assert.ok(html.includes('Bunlar birbirinin yerine geçebilen ürünler olarak doğrulanmış değildir; dış mağaza fiyat karşılaştırması da yapılmaz.'));assert.ok(html.includes('id="detSpinPreview" alt="" hidden'));assert.ok(html.includes('id="detArUnavailable"'));assert.ok(html.includes('id="detailPhotoActions"'));assert.ok(html.includes('detail-reference-layout'));
});


test('Guest favorites store only bounded public IDs on this device and never carry account data',()=>{
 const start=script.indexOf('const GUEST_FAVORITES_KEY='),end=script.indexOf('function toast(',start);
 assert.ok(start>=0&&end>start,'guest favorites implementation exists');
 const data=new Map(),writes=[];const context={preview:false,token:'',state:{products:[{id:1,realId:'real-1'},{id:2,realId:'real-2'}],favorites:[]},localStorage:{getItem:key=>data.get(key)??null,setItem:(key,v)=>{writes.push([key,v]);data.set(key,v)}},sanitizeCatalogIds:(xs,limit)=>Array.isArray(xs)?[...new Set(xs.filter(x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(x)))].slice(0,limit):[],validHeroProductId:id=>typeof id==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(id),P5:id=>context.state.products.find(p=>p.id===id),productFromServer:id=>context.state.products.find(p=>p.realId===id)};
 const run=vm.runInNewContext(script.slice(start,end)+'\n({refreshGuestFavorites,changeGuestFavorite,guestFavoriteIds,GUEST_FAVORITES_KEY})',context);
 run.refreshGuestFavorites();assert.equal(context.state.favorites.length,0);
 assert.equal(run.changeGuestFavorite(1).changed,true);
 assert.deepEqual(Array.from(context.state.favorites),[1]);
 assert.deepEqual(JSON.parse(data.get(run.GUEST_FAVORITES_KEY)),['real-1']);
 assert.equal(run.changeGuestFavorite(999).changed,false);
 context.token='account-token';context.state.favorites=[2];assert.equal(run.changeGuestFavorite(1).changed,false);assert.deepEqual(context.state.favorites,[2]);assert.equal(writes.length,1);
 context.token='';run.refreshGuestFavorites();assert.deepEqual(Array.from(context.state.favorites),[1]);
 assert.equal(run.changeGuestFavorite(1).changed,true);assert.deepEqual(JSON.parse(data.get(run.GUEST_FAVORITES_KEY)),[]);
 context.preview=true;assert.equal(run.changeGuestFavorite(2).changed,false);assert.equal(writes.length,2);
 context.preview=false;data.set(run.GUEST_FAVORITES_KEY,'{malformed');run.refreshGuestFavorites(true);assert.equal(context.state.favorites.length,0);
 data.set(run.GUEST_FAVORITES_KEY,JSON.stringify(['unknown','real-2','real-2',{},'bad token']));run.refreshGuestFavorites(true);assert.deepEqual(Array.from(context.state.favorites),[2]);
 context.localStorage.setItem=()=>{throw Error('blocked')};assert.equal(run.changeGuestFavorite(2).persistent,false);assert.equal(context.state.favorites.length,0);
});


test('Guest ordinary toggle does not invoke auth or server',async()=>{let auth=0,server=0;const context={token:'',preview:false,maintenanceNotice:null,state:{products:[{id:1,realId:'real-1'}],favorites:[],settings:{}},P5:id=>({id,realId:'real-1'}),requireAuth:()=>{auth++;return false},task:async f=>f(),request:()=>{server++;throw Error('no request')},changeGuestFavorite:()=>{context.state.favorites=[1];return {changed:true,remove:false,persistent:true}},renderPublic(){},document:{querySelectorAll:()=>[]},currentView:'home',toast(){}};const toggle=script.slice(script.indexOf('async function toggleFav('),script.indexOf('async function addToCart('));await vm.runInNewContext(toggle+'\ntoggleFav(1)',context);assert.equal(auth,0);assert.equal(server,0);assert.deepEqual(context.state.favorites,[1])});

test('All real categories remain discoverable with cycle-safe hierarchy and distinct icons; ancestor counts include grandchildren exactly once',()=>{
 const core=script.slice(script.indexOf('function categorySymbol('),script.indexOf('const THEME_BASELINE'))+script.slice(script.indexOf('function categoryParentMap('),script.indexOf('function searchFilterSelection('));
 const f=vm.runInNewContext(core+'\n({categorySymbol,categoryTreeRows,recountCategories,categoryMatchesIn})');
 const cats=[{id:'root',name:'Elektronik'},{id:'mid',name:'Ses',parentId:'root'},{id:'deep',name:'Kulaklık',parentId:'mid'},{id:'other',name:'Giyim'},{id:'orphan',name:'Kitap',parentId:'missing'},{id:'cycle-a',name:'A',parentId:'cycle-b'},{id:'cycle-b',name:'B',parentId:'cycle-a'}];
 const rows=Array.from(f.categoryTreeRows(cats),r=>[r.c.id,r.depth,r.parent]);
 assert.deepEqual(rows.slice(0,3),[['root',0,''],['mid',1,'Elektronik'],['deep',2,'Ses']]);
 assert.equal(new Set(rows.map(r=>r[0])).size,cats.length);assert.ok(rows.some(r=>r[0]==='orphan'));assert.ok(rows.some(r=>r[0]==='cycle-b'));
 const products=[{catId:'root',subId:'deep'},{catId:'deep'},{catId:'other'},{catId:'unknown'}];
 f.recountCategories(cats,products);assert.deepEqual(cats.slice(0,5).map(c=>c.count),[2,2,2,1,0]);
 assert.equal(f.categoryMatchesIn(products[0],cats[0],cats),true);assert.equal(f.categoryMatchesIn(products[1],cats[1],cats),true);assert.equal(f.categoryMatchesIn(products[2],cats[1],cats),false);
 assert.match(f.categorySymbol({name:'Elektronik'}),/<svg/);assert.notEqual(f.categorySymbol({name:'Elektronik'}),f.categorySymbol({name:'Giyim'}));assert.notEqual(f.categorySymbol({name:'Evcil Hayvan'}),f.categorySymbol({name:'Ev'}));assert.match(f.categorySymbol({name:'__unknown__'}),/<svg/);
 assert.match(script,/rankHomeCategories\(items,state.settings.homeHeader\?\.homeCategoryIds\)/);
});

test('Home discovery brand rail reads actual product brand fields without invented brands or price claims',()=>{
 const f=vm.runInNewContext(script.slice(script.indexOf('function productBrand('),script.indexOf('function categoryParentMap('))+script.slice(script.indexOf('function catalogBrands('),script.indexOf('function openHomeBrand('))+'\n({productBrand,catalogBrands})');
 const brands=Array.from(f.catalogBrands([{brand:'Real'},{attributes:{brand:'Real'}},{brand:'Other'},{brand:''},{attributes:{brand:{name:'Invalid'}}}]),x=>[x.name,x.count]);
 assert.deepEqual(brands,[['Real',2],['Other',1]]);
 assert.match(script,/header\.showCategories===false/);assert.match(script,/header\.showFeaturedProducts===false\?\[\]:catalogBrands/);
 assert.match(script,/openHomeStores\(\)\{runSmartSearch\(''\);setSearchMode\('stores'\)\}/);
 assert.match(script,/button\.onclick=\(\)=>openHomeBrand\(i\)/);
});

test('Reel videos only use real safe video URL, reset muted before autoplay, and provide honest photo fallback',()=>{
 const scope=script.slice(script.indexOf('function updateActiveReelVideo('),script.indexOf('function handleReelsScroll('));assert.match(scope,/active\.muted=true;active\.play\(\)/);
 assert.match(scope,/v\.pause\(\);v\.muted=true;delete v\.dataset\.activated/);
 assert.match(script,/video:p\.videoVerified===true\?supportedReelVideo\(p\.videoUrl\):''/);assert.match(script,/const video=supportedReelVideo\(p\.video\)/);
 assert.match(script,/frame\.querySelector\('\.reel-photo'\)\?'Ürün fotoğrafı':'Ürün görseli bulunamadı'/);
 const check=vm.runInNewContext('const API="https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/";'+script.slice(script.indexOf('function safeHttpsUrl('),script.indexOf('function contrastInk('))+script.slice(script.indexOf('function supportedReelVideo('),script.indexOf('function reelProducts('))+'\nsupportedReelVideo',{URL});const good='https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/media/product-videos/11111111-1111-4111-8111-111111111111';assert.equal(check(good),good);assert.equal(check(good+'?token=secret'),'');assert.equal(check('https://example.com/video.mp4'),'');assert.match(html,/id="rxAudioBtn"[^>]+hidden/);
});

test('Cart summary never advertises unquoted free shipping and disables unavailable purchase controls',()=>{
 const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'stale',innerHTML:'',style:{},disabled:false,value:'OLD'});return nodes.get(id)};
 let rows=[];const state={user:null,cart:[],products:[]},privateRead={cart:false};
 const ctx={state,privateRead,preview:false,cartRows:()=>rows,$:get,empty:s=>s,fmt:n=>'₺'+n,cardHTML:()=>'',escHTML:String,safeImage:()=>'',coupon:'',totals:()=>({sub:10000,discount:0,shipping:1000,tax:200,total:11200})};
 const fn=vm.runInNewContext(script.slice(script.indexOf('function renderCart('),script.indexOf('async function changeQty('))+'\nrenderCart',ctx);
 fn();assert.equal(get('shipTotal').textContent,'—');assert.equal(get('cartCheckoutButton').disabled,true);assert.equal(get('couponApplyButton').disabled,true);assert.equal(get('couponInput').disabled,true);assert.equal(get('couponInput').value,'');assert.equal(get('cartShipBar').style.width,'0%');
 state.user={id:'fixture'};privateRead.cart=true;fn();assert.equal(get('cartCheckoutButton').disabled,true);
 rows=[{ui:1,quantity:1,unit:10000,p:{img:'',title:'Fixture'}}];state.cart=[{productId:'fixture'}];fn();assert.equal(get('shipTotal').textContent,'Tahmini ₺10');assert.equal(get('cartCheckoutButton').disabled,false);assert.equal(get('couponApplyButton').disabled,false);
 privateRead.cart=false;fn();assert.equal(get('shipTotal').textContent,'—');assert.equal(get('grandTotal').textContent,'—');assert.equal(get('cartShipBar').style.width,'0%');
 assert.match(html,/id="shipTotal">—<\/strong>/);assert.doesNotMatch(html,/<span>Kargo<\/span><strong style="color:var\(--green\)">Ücretsiz/);
});
test('Deals never present raw price differences as verified campaigns; empty and unavailable AI states remain explicit',()=>{
 const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',innerHTML:''});return nodes.get(id)};const products=[{id:1,realId:'a',old:1100,price:1000,priorPrice:900},{id:2,realId:'b',old:200,price:180},{id:3,realId:'c',old:50,price:50}];
 const state={products,recommendations:{available:false,source:'unavailable',data:[]}},ctx={state,PopitryDB:{data:state},currentDealFilter:'all',document:{getElementById:get},fmt:n=>'₺'+n,empty:s=>s,cardHTML:p=>'product-'+p.id};
 const fn=vm.runInNewContext(script.slice(script.indexOf('function filterDeals('),script.indexOf('function renderRecent('))+'\nfilterDeals',ctx);
 for(const mode of ['all','pct25','save700']){fn(mode);assert.equal(get('dealMaxKpi').textContent,'—');assert.equal(get('dealSaveKpi').textContent,'—');assert.equal(get('dealCountKpi').textContent,'0');assert.match(get('dealProducts').innerHTML,/Doğrulanmış indirim kampanyası bulunmuyor/);assert.doesNotMatch(get('dealProducts').innerHTML,/product-/);}
 fn('ai');assert.match(get('dealProducts').innerHTML,/AI önerileri şu anda kullanılamıyor/);
 state.recommendations={available:true,source:'ai_inference',data:[{id:'b'}]};fn('ai');assert.equal(get('dealCountKpi').textContent,'0');assert.match(get('dealProducts').innerHTML,/Doğrulanmış indirim kampanyası bulunmuyor/);
});
test('Similar and lower-price products require same deepest genuine category, never merely same seller',()=>{
 const start=script.indexOf('function detailLowerAlternatives('),end=script.indexOf('function detailCatalogRow');assert.ok(start>=0&&end>start,'specific category matcher exists');
 const run=vm.runInNewContext(script.slice(start,end)+'\n({detailSimilarProducts,detailLowerAlternatives})');
 const p={id:1,catId:'tech',subId:'audio',storeId:'one',price:100};
 const list=[p,{id:2,catId:'tech',subId:'power',storeId:'one',stock:1,price:20},{id:3,catId:'books',storeId:'one',stock:1,price:10},{id:4,catId:'tech',subId:'audio',storeId:'two',stock:1,price:80},{id:5,catId:'audio',storeId:'two',stock:1,price:90},{id:6,catId:'tech',subId:'audio',stock:0,price:5}];
 assert.deepEqual(Array.from(run.detailSimilarProducts(p,list),x=>x.id),[4,5]);assert.deepEqual(Array.from(run.detailLowerAlternatives(p,list),x=>x.id),[4,5]);assert.deepEqual(Array.from(run.detailSimilarProducts({id:8},list)),[]);
});
test('Home AI collection does not misrepresent a seller AI tag as actual inference',()=>{
 const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',innerHTML:''});return nodes.get(id)};
 const state={products:[{id:1,realId:'tagged',tags:['ai'],price:100},{id:2,realId:'real',tags:[],price:50}],settings:{homeHeader:{}},recommendations:{available:false,source:'unavailable',data:[]}};
 const fn=vm.runInNewContext(script.slice(script.indexOf('function renderHomeProducts('),script.indexOf('const SOURCE_HOME_WIDGETS'))+'\nrenderHomeProducts',{state,homeMood:'ai',$:get,empty:s=>s,cardHTML:x=>'product-'+x.id,homeFeed:()=>{}});
 fn();assert.match(get('homeProducts').innerHTML,/AI önerileri şu anda kullanılamıyor/);assert.doesNotMatch(get('homeProducts').innerHTML,/product-1/);
 state.recommendations={available:true,source:'ai_inference',data:[{id:'real'}]};fn();assert.equal(get('homeProducts').innerHTML,'product-2');
});

test('Guest, preview, stale and empty favorites cannot batch add to account cart',()=>{
 const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,{style:{},textContent:'',innerHTML:'',disabled:false});return nodes.get(id)};
 const state={user:null,settings:{commerce:{}},products:[{id:1,price:5,stock:2,variants:[]}],favorites:[1]};const privateRead={favorites:false},ctx={state,PopitryDB:{data:state},privateRead,preview:false,guestFavoritesPersistent:true,refreshGuestFavorites:()=>{},$:get,document:{getElementById:get},empty:String,fmt:String,cardHTML:()=>'',escHTML:String};
 const fn=vm.runInNewContext(script.slice(script.indexOf('function renderFavorites()'),script.indexOf('function detailReviewStats('))+'\nrenderFavorites',ctx);
 fn();assert.equal(get('favAddAll').disabled,true);state.user={id:'fixture'};fn();assert.equal(get('favAddAll').disabled,true);privateRead.favorites=true;fn();assert.equal(get('favAddAll').disabled,false);state.favorites=[];fn();assert.equal(get('favAddAll').disabled,true);state.favorites=[1];state.settings.commerce.wishlistEnabled=false;fn();assert.equal(get('favAddAll').disabled,true);
});

test('Public share URL routing resolves exact known product/store references and ignores arbitrary hashes',()=>{
 const source=script.slice(script.indexOf('function restorePublicHash('),script.indexOf('function bindDiscoveryHistory('));
 assert.ok(source.includes('function restorePublicHash('));
 const views=[],toasts=[],state={stores:[{id:'s',slug:'real-store'}],store:null};const history={state:null,replaceState(s){this.state=s}};let product={id:7,realId:'real-product'};
 const context={state,history,location:{hash:'#product/real-product'},document:{body:{classList:{contains:()=>false}}},catalogAt:1,currentView:'favorites',activeDetailId:null,publicHashReturn:null,restoringDiscovery:false,productFromServer:id=>id===product.realId?product:null,P5:()=>product,discoverySnapshot:()=>({view:'favorites'}),toast:s=>toasts.push(s)};
 context.openDetail=id=>{views.push(['product',id]);context.currentView='detail';context.activeDetailId=id};context.selectStore=i=>{views.push(['store',i]);context.currentView='store';state.store=state.stores[i]};
 const restore=vm.runInNewContext(source+'\nrestorePublicHash',context);
 assert.equal(restore('#unrelated'),false);assert.equal(restore('#product/real-product'),true);assert.deepEqual(views,[['product',7]]);assert.equal(history.state.popitryPublicLink,true);
 assert.equal(restore('#product/real-product'),true);assert.equal(views.length,1,'popstate and hashchange cannot open duplicate views');
 context.location.hash='#store/real-store';assert.equal(restore('#store/real-store'),true);assert.deepEqual(views.at(-1),['store',0]);
 assert.equal(restore('#product/%zz'),true);assert.match(toasts.at(-1),/satışta değil/);assert.equal(views.length,2);
});

test('List price is not a verified campaign prior price: 1100 list, 900 pre-campaign floor, 1000 payable never claims a discount',()=>{
 const source=script.slice(script.indexOf('function mapProduct('),script.indexOf('function mappedCategory('));
 const map=vm.runInNewContext(source+'\nmapProduct',{uiId:()=>1,safeImage:()=>'',safeHttpsUrl:()=>'',supportedReelVideo:()=>'',verifiedSpinMedia:()=>null,verifiedArMedia:()=>null});
 const cases=[{price:1100,salePrice:1000,attributes:{priorPrice:900,campaignStart:'2026-12-20',sellerPriceFloor:900}},{price:1100,salePrice:1000},{price:1100,salePrice:null},{price:1100,salePrice:1000,discountVerified:true,priorPrice:1100}];
 for(let i=0;i<cases.length;i++){const p=map({id:'p',name:'Fixture',stock:{available:1},...cases[i]});assert.equal(p.price,i===2?1100:1000);assert.equal(p.old,null);assert.equal(p.badgeText,'');assert.equal(p.badge,'')}
});
test('Even a caller-supplied old price and sale badge cannot render an unsupported comparative card',()=>{
 const context={state:{favorites:[],compare:[]},PopitryDB:{data:{favorites:[],compare:[]}},fmt:x=>'₺'+x,escHTML:String,HEART_SVG:'heart',STAR_SVG:'star'};
 const card=vm.runInNewContext(script.slice(script.indexOf('function cardHTML('),script.indexOf('function openQuickView('))+'\ncardHTML',context);
 const markup=card({id:1,title:'Fixture',store:'Real',price:1000,old:1100,badge:'sale',badgeText:'-%9',stock:1,reviewCount:0,img:''});
 assert.match(markup,/₺1000/);assert.doesNotMatch(markup,/₺1100|-%9|prod-badge sale/);
});

test('Quick view never repeats a raw previous price even if one is passed to the renderer',()=>{
 const p={id:1,title:'Fixture',store:'Real',price:1000,old:1100,stock:1,img:''},nodes={quickViewBody:{},quickViewModal:{style:{},classList:{add(){}}}};
 const fn=vm.runInNewContext(script.slice(script.indexOf('function openQuickView('),script.indexOf('function closeQuickView('))+'\nopenQuickView',{PopitryDB:{data:{products:[p]}},document:{getElementById:id=>nodes[id]},escHTML:String,fmt:x=>'₺'+x});
 fn(1);assert.match(nodes.quickViewBody.innerHTML,/₺1000/);assert.doesNotMatch(nodes.quickViewBody.innerHTML,/₺1100|price-old/);
});


test('Storefront polish uses truthful category-only suggestions, prioritizes price info, and retains guest discovery without mandatory auth',()=>{
 assert.match(html,/<h2>Aynı kategoride daha düşük fiyatlı ürünler<\/h2>/);
 assert.match(html,/Bunlar birbirinin yerine geçebilen ürünler olarak doğrulanmış değildir/);
 assert.doesNotMatch(html,/Daha Uygun Alternatifleri Bul|<h3>Benzer Ürünler<\/h3>/);
 assert.ok(html.indexOf('id="detailPriceSection"')<html.indexOf('detail-reference-card detail-ar-card'));
 assert.ok(html.indexOf('id="detailPriceSection"')<html.indexOf('detail-reference-card detail-spin-card'));
 assert.match(script,/class="pw-guest-discovery"/);
 assert.match(script,/class="fav-empty-discovery"/);
 assert.match(script,/Aynı kategoride daha düşük fiyatlı ürün bulunamadı/);
 assert.match(script,/Aynı kategorideki diğer ürünler/);
});

test('Unverified same-category headphone and charger never create a paired-add offer',()=>{
 const p={id:1,realId:'headphone-a',title:'Bluetooth Kulaklık',price:799,stock:40,catId:'electronics',subId:'phones',specs:[],attributes:{},description:'Kulaklık',images:[],variants:[],storeId:'store-a',store:'Popitry'};
 const charger={...p,id:2,realId:'charger',title:'USB-C Şarj Adaptörü',price:599};
 const headphone={...p,id:3,realId:'headphone-b',title:'Diğer Kulaklık',price:699};
 const nodes=Object.fromEntries(['dx','detAlternativeList','detPairPanel','detStoreCard'].map(id=>[id,{innerHTML:'',hidden:false}]));
 const start=script.indexOf('function detailLowerAlternatives'),end=script.indexOf('async function shareProduct',start);
 const render=vm.runInNewContext(script.slice(start,end)+'\nrenderSourceDetailExtras',{state:{products:[p,charger,headphone],stores:[]},$:(id)=>nodes[id],empty:String,escHTML:String,fmt:x=>'₺'+x,safeHttpsUrl:()=>null,specLabel:String,specValue:String});
 for(const mate of [charger,headphone]) {
  render(p,[mate]);assert.equal(nodes.detPairPanel.hidden,false);
  assert.match(nodes.detPairPanel.innerHTML,new RegExp(mate.title));
  assert.doesNotMatch(nodes.detPairPanel.innerHTML,/sourcePairBtn|addSourcePair|İkisini ekle/);assert.match(nodes.detPairPanel.innerHTML,/ayrı ayrı/);
 }
 assert.match(nodes.detAlternativeList.innerHTML,/₺599/);assert.match(nodes.detAlternativeList.innerHTML,/₺699/);
 assert.doesNotMatch(script,/function addSourcePair\(/,'no unused unverified purchase helper remains');
});
