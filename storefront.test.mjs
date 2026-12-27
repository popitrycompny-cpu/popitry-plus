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
test('Legacy widgets remain optional and source layout is the default',()=>{
 assert.ok(script.includes("'mosaic-1':mos(),'store':wide"));
 assert.ok(script.includes("'duo-1':duo(),'orders':wide"));
 assert.ok(script.includes("'tall-1':tall(),'coupons':wide"));
 assert.ok(script.includes("'rail':row(),'reels':wide"));
 assert.ok(script.includes("'mosaic-2':mos(),'cart':wide"));
 assert.ok(script.includes("'duo-2':duo(),'deals':wide"));
 assert.ok(script.includes("'tall-2':tall()"));
 assert.match(script,/const keys=Array.isArray\(order\).*:\[\];/);assert.ok(script.includes('class="reel-slide"'));assert.ok(html.includes('class="acc-hero-banner"'));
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
