import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
const html=fs.readFileSync(new URL('index.html',import.meta.url),'utf8');
const script=fs.readFileSync(new URL('storefront-runtime.js',import.meta.url),'utf8');
const checks=fs.readFileSync(new URL('design-source.sha256',import.meta.url),'utf8').trim().split('\n');const reference=checks[0].split(' ')[0];
test('Original CSS and SVG artwork remain preserved beneath the responsive layer',()=>{
 const css=html.split('<style>')[1].split('</style>')[0];
 assert.equal(crypto.createHash('sha256').update(css).digest('hex'),reference);
 const svg=[...html.matchAll(/<svg\b[\s\S]*?<\/svg>/g)].map(x=>x[0]).join('\n');assert.equal(crypto.createHash('sha256').update(svg).digest('hex'),checks[2].split(' ')[0]);
 assert.ok(html.includes('id="view-profile"'));assert.ok(html.includes('id="view-detail"'));assert.ok(html.includes('id="quickViewModal"'));
 assert.ok(html.includes('data-dock="ai"'));assert.equal((html.match(/data-dock=/g)||[]).length,5);
 for(const view of ['home','categories','ai','search','deals','favorites','detail','store','cart','reels','profile']) assert.ok(html.includes('id="view-'+view+'"'));
});
test('Original v8 class order, source templates and handlers are retained',()=>{
 assert.ok(script.includes("'mosaic-1':mos(),'store':wide"));
 assert.ok(script.includes("'duo-1':duo(),'orders':wide"));
 assert.ok(script.includes("'tall-1':tall(),'coupons':wide"));
 assert.ok(script.includes("'rail':row(),'reels':wide"));
 assert.ok(script.includes("'mosaic-2':mos(),'cart':wide"));
 assert.ok(script.includes("'duo-2':duo(),'deals':wide"));
 assert.ok(script.includes("'tall-2':tall()"));
 assert.ok(script.includes('class="pc"'));assert.ok(script.includes('class="st3"'));assert.ok(script.includes('class="seg"'));
 assert.ok(script.includes('class="sl"'));assert.ok(script.includes('class="pnl"'));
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
 assert.match(script,/if\(a==='detail'\)openDetail\(id\)/);
 assert.match(script,/AI sağlayıcısı bağlı değil/);
});

test('Tracking uses authenticated API, real observed dates, and never sends notifications',()=>{
 for (const route of ['price-history/','price-alerts','store-follows']) assert.ok(script.includes(route));
 assert.match(script,/recorded_price_observations/);
 assert.match(script,/Harici bildirim gönderilmez/);
 assert.doesNotMatch(script,/Math\.sin|seedDemo|triggeredAt:\s*Date\.now/);
});

test('New responsive reference is tracked; stylesheet restores a desktop layout and live header controls',()=>{
 const css=fs.readFileSync(new URL('responsive.css',import.meta.url),'utf8');
 assert.match(checks[3],/^7516d8e2197a5e18c34475679ca52a7c36d73e41ffd34482505c1d6b33e36481 /);
 assert.ok(html.includes('href="./responsive.css"'));
 assert.match(css,/#view-home\{width:100%;max-width:none/);
 assert.match(css,/#view-categories \.split\{grid-template-columns:clamp/);
 for(const key of ['showHero','showFeaturedProducts','webWidgetOrder'])assert.ok(script.includes(key));
 assert.match(script,/state\.banners\.filter/);
 assert.match(script,/request\('settings\/public'\)/);
});
