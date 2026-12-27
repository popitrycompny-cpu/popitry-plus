import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const script=html.split('<script>')[1].split('</script>')[0];
test('Single runtime, no local customer fixtures or client keys',()=>{
 assert.equal(html.split('<script>').length,2);
 assert.doesNotMatch(script,/localStorage|sessionStorage|service_role|PopitryDB|sb_secret_/i);
 new Function(script);
});
const f=new Function(script.slice(0,script.indexOf('main.addEventListener'))+
 '\nreturn {e,pic,price,totals,set: value=>cfg=value}',);
function runtime(){
 const api=new Function("document","location", "innerWidth", "history", "window", "return ("+f.toString()+")()")({querySelector:()=>null},{hash:''},390,{},{});
 api.set({commerce:{shippingZones:[{countries:['TR'],methods:[{code:'standard',price:100,freeShippingThreshold:400}]}],taxProfiles:[{countryCode:'TR',rules:[{isDefault:true,rate:10}]}]}});
 return api;
}
test('Escape product markup and reject non-HTTPS images',()=>{
 const {pic,e}=runtime();
 assert.equal(pic('javascript:alert(1)'), '');
 assert.equal(e('<"test">'),'&lt;&quot;test&quot;&gt;');
});
test('Variant price wins over sale price',()=>assert.equal(runtime().price({price:899,salePrice:649},{price:499}),499));
test('Shipping threshold and tax use integer minor units',()=>{
 const {totals}=runtime();
 assert.equal(totals([{unit:39999,quantity:1}]).total,53999);
 assert.equal(totals([{unit:20000,quantity:2}]).total,44000);
 assert.equal(totals([{unit:20000,quantity:1}],10000,true).total,22000);
 assert.equal(totals([{unit:20000,quantity:1}],10000,false).total,21000);
});

test("Bestseller label is gated by paid delivery history",()=>{
 assert.ok(script.includes("ranking?.source==='recent_paid_deliveries'"));
 assert.ok(!script.includes("stock?.sold"));
});

const parseLayout=new Function(script.slice(script.indexOf('function publishedSections'),script.indexOf('function home()'))+';return publishedSections')();
function design(nodes){return JSON.stringify({renderTarget:'screen-overrides',screens:[{id:'cart'},{id:'home',root:{children:nodes}}]})}
const block=(id,type='grid')=>({id:'popitry-home-'+id,type});
test('Editor order, duplicate banners and omitted sections',()=>{
 assert.deepEqual(parseLayout(design([block('stores-grid'),block('banners-banner-0','card'),block('banners-banner-1','card'),block('new-arrivals-grid')])),['stores','banners','new_arrivals']);
});
test('Reject invalid documents and unsupported actions',()=>{
 for(const raw of ['{',null,'{}',design([block('stores-grid','button')]),design([block('unknown')]),design(Array(501).fill(block('stores-grid')))])assert.equal(parseLayout(raw),null);
});
test('Only published home changes the runtime and no saved product snapshot is injected',()=>{
 const home=new Function('cfg','products','cats','stores','banners','trending','seen','grid','nav','deals','banner','price','find','recommendationState','e','pic','card','attr','user','cart','ordersSummary','categoryPicture',script.slice(script.indexOf('function publishedSections'),script.indexOf('const option='))+';return home()');
 const run=flutterCanvas=>home({flutterCanvas,commerce:{homeLayout:['categories']}},[],[],[],[],[],[],()=>'',()=>'',()=>[],()=>'',()=>0,()=>null,null,runtime().e,()=>'',()=>'',()=>'',null,[],null,()=>'' );
 const raw=design([{...block('stores-grid'),children:[{props:{text:'STALE'}}]}]);
 assert.match(run({draft:raw}),/id="homeCats"/);
 const rendered=run({published:raw});assert.match(rendered,/Mağazalar/);assert.doesNotMatch(rendered,/STALE|id="homeCats"/);
});

test('Desktop home is not constrained to a mobile-width column',()=>{
 const css=html.split('<style>')[1].split('</style>')[0];
 assert.doesNotMatch(css,/#view-home\s*\{[^}]*max-width\s*:\s*540px/i);
 assert.match(css,/@media\s*\(min-width:\s*901px\)\s*\{[\s\S]*?#shop:has\(#view-home\)\s*\{[^}]*max-width:\s*none/);
 assert.match(css,/#shop #hf\s*\{[^}]*grid-template-columns:\s*repeat\(12,/);
});

test('An explicitly published empty home layout does not restore removed widgets',()=>{
 assert.deepEqual(parseLayout(design([])),[]);
});

test('Mercury AI widget never labels a generic/unavailable list as personalized AI',()=>{
 const result=new Function('grid','products',script.slice(script.indexOf('function aiRecommendationWidget'),script.indexOf('function home()'))+';return aiRecommendationWidget')((ps)=>ps.map(p=>p.name).join(','),[{id:'actual',name:'Real product'}]);
 assert.deepEqual(parseLayout(design([block('ai-recommendations-grid')])),['ai_recommendations']);
 assert.match(result({available:false,source:'unavailable',data:[{id:'actual'}]}),/henüz bağlı değil/);
 assert.doesNotMatch(result({available:false,source:'unavailable',data:[{id:'actual'}]}),/Real product/);
 assert.doesNotMatch(result({available:true,source:'catalog',data:[{id:'actual'}]}),/Real product/);
 assert.match(result(null),/ulaşılamadı/);
 assert.match(result({available:true,source:'ai_inference',data:[{id:'actual'},{id:'stale'}]}),/Real product/);
 assert.doesNotMatch(result({available:true,source:'ai_inference',data:[{id:'stale'}]}),/Real product/);
});

test('Sana Özel uses live product IDs, real ranking and discounts, never fabricated personalization',()=>{
 const fn=new Function('products','seen','trending','fav','e','nav','btn','pic','price','tl','find','relevant','deals',script.slice(script.indexOf('function reelFeed('),script.indexOf('function accountMenu('))+';return reelFeed');
 const p=[{id:'real-1',name:'<unsafe>',price:30,salePrice:20,store:{name:'shop'}},{id:'real-2',name:'Regular',price:40,store:{name:'shop'}}];
 const run=fn(p,[],[],new Set(),runtime().e,(l,page,id)=>l+':'+page+'/'+id,()=>'',()=>'',x=>x.salePrice??x.price,String,id=>p.find(x=>x.id===id),()=>[],()=>p.filter(x=>x.salePrice<x.price));
 assert.match(run('you'),/İncelediğin ürünlere göre/);
 assert.doesNotMatch(run('you'),/%98|<unsafe>/);
 assert.match(run('discover'),/real-1/);
 assert.match(run('sale'),/real-1/);assert.doesNotMatch(run('sale'),/real-2/);
 assert.match(run('top'),/Henüz doğrulanmış/);assert.doesNotMatch(run('top'),/real-1/);
});

test('Account keeps original menu while exposing only authenticated, verified account information',()=>{
 const funcs=script.slice(script.indexOf('function accountMenu('),script.indexOf('const addr='));
 const api=new Function('e','nav','btn','attr','linkSeller','field','user','request',funcs+';return {accountMenu,accountShell,sellerCenter,walletPanel}');
 const fn=api(runtime().e,(l,p)=>l+':'+p,(l)=>l,(a,v)=>'data-act="'+a+'" data-val="'+v+'"','<a href="https://popitry-seller-web.pages.dev/">Satıcı merkezi</a>',()=>'',null,async()=>({methods:[]}));
 const menu=fn.accountMenu('profile');
 for(const title of ['Genel Bakış','Siparişlerim','Cüzdan','Adreslerim','Fiyat Alarmları','Favorilerim','Mağazam','Ayarlar'])assert.match(menu,new RegExp(title));
 const shell=fn.accountShell({name:'<unsafe>',email:'e@example.test'},'profile','CONTENT');
 assert.match(shell,/&lt;unsafe&gt;/);assert.doesNotMatch(shell,/<unsafe>|DEMO-1042|4242/);
 assert.match(fn.sellerCenter({role:'customer',nextAction:'apply_as_seller'}),/Satıcı merkezi/);
});

test('Verified payment methods use a real API result and no stored card or balance fabrication',async()=>{
 const funcs=script.slice(script.indexOf('function accountMenu('),script.indexOf('const addr='));
 const factory=new Function('e','nav','btn','attr','linkSeller','field','user','request',funcs+';return walletPanel');
 const panel=factory(runtime().e,()=>'',()=>'',()=>'', '',()=>'',{},async(path)=>{if(path==='wallet')return {wallet:{balance:'12.50',loyaltyPoints:'45',currency:'TRY'}};assert.equal(path,'payments/methods');return {methods:[{id:'cash_on_delivery',label:'Kapıda Ödeme',enabled:true},{id:'card',label:'Kart',enabled:false}]}});
 const h=await panel();assert.match(h,/Kapıda Ödeme/);assert.doesNotMatch(h,/4242|Kartı kaydet/);assert.match(h,/Etkin değil/);assert.match(h,/45/);assert.match(h,/12,50/);
});

test('Account overview displays server counts and keeps failed reads unknown',async()=>{
 const funcs=script.slice(script.indexOf('function accountMenu('),script.indexOf('const addr='));
 let calls=[];
 const request=async path=>{
  calls.push(path);
  if(path==='auth/profile')return {user:{id:'u',name:'Customer',email:'c@example.test',role:'customer'}};
  if(path==='orders/my-orders')return {orders:[{id:'actual-order'}]};
  if(path==='wishlist')throw Error('unavailable');
  if(path==='addresses')return {addresses:[]};
  if(path==='cart')return {items:[{quantity:3}]};
  throw Error('unexpected path');
 };
 const factory=new Function('e','nav','btn','attr','linkSeller','field','user','request',funcs+';return account');
 const account=factory(runtime().e,(l,p)=>l+':'+p,(l)=>l,(a,v)=>'data-act="'+a+'" data-val="'+v+'"','',()=>'',{id:'u'},request);
 const result=await account('profile');
 assert.deepEqual(calls,['auth/profile','orders/my-orders','wishlist','addresses','cart']);
 assert.match(result,/data-val="orders"><b>1<\/b>/);
 assert.match(result,/data-val="favorites"><b>—<\/b>/);
 assert.match(result,/data-val="cart"><strong>Sepetim<\/strong><b>3<\/b>/);
 assert.doesNotMatch(result,/actual-order/);
});

test('Guest seller route retains the official seller center entry without inventing a shop',async()=>{
 const funcs=script.slice(script.indexOf('function accountMenu('),script.indexOf('const addr='));
 const factory=new Function('e','nav','btn','attr','linkSeller','field','user','request',funcs+';return account');
 const account=factory(runtime().e,()=>'',()=>'',()=>'', '<a href="https://popitry-seller-web.pages.dev/">Satıcı merkezi</a>',()=>'',null,()=>{throw Error('No guest private requests')});
 const result=await account('seller');
 assert.match(result,/Popitry’de mağazanı aç/);
 assert.match(result,/https:\/\/popitry-seller-web.pages.dev\//);
 assert.doesNotMatch(result,/Demo|Popitry Audio/);
});

test('Original supplied HTML navigation and mixed widget sequence are restored',()=>{
 const top=html.slice(html.indexOf('<header class="topbar">'),html.indexOf('</header>'));
 assert.match(top,/data-view="ai"[^>]*>AI Stil/);
 assert.doesNotMatch(top,/data-view="compare"/);
 const from=script.indexOf('function originalMixedFeed('),to=script.indexOf('function home()',from);
 assert.ok(from>=0&&to>from,'original mixed feed exists');
 const make=new Function('products','stores','user','cart','ordersSummary','e','price','tl','pic','card','attr','nav','btn','deals',script.slice(from,to)+';return originalMixedFeed');
 const p=Array.from({length:15},(_,i)=>({id:'actual-'+i,name:'Product '+i,price:100+i,store:{id:'store'}}));
 const safe=runtime().e;
 const feed=make(p,[{id:'store',name:'Real Store'}],null,[],null,safe,x=>x.price,String,()=>'',x=>'<article>'+x.id+'</article>',(a,v)=>'data-act="'+a+'" data-val="'+v+'"',()=>'',()=>'',()=>[])();
 const sequence=[...feed.matchAll(/class="(mos|duo|tall|rail|big)(?:\s[^"]*)?"/g)].map(x=>x[1]);
 assert.deepEqual(sequence,['mos','big','duo','big','tall','big','rail','big','mos','big','duo','big','tall']);
 assert.doesNotMatch(feed,/POPITRY10|DEMO-|₺3.839|%10 kupon/);
 assert.match(feed,/Real Store/);
 assert.match(feed,/actual-0/);
});

test('Original design makes AI styling a first-class navigation without falsely claiming inference',()=>{
 assert.ok(html.includes('data-dock="ai"'));
 assert.ok(script.includes("case 'ai':return"));
 assert.ok(script.includes('function originalAI('));
});

test('Mercury web widget order changes only selected original widget blocks; invalid and duplicate IDs are ignored',()=>{
 const code=script.slice(script.indexOf('function originalMixedFeed('),script.indexOf('function home()'));
 const make=new Function('products','stores','user','cart','ordersSummary','e','price','tl','pic','card','attr','nav','btn','deals',code+';return originalMixedFeed');
 const product={id:'p',name:'Real',price:42};
 const feed=make([product],[],null,[],null,runtime().e,x=>x.price,String,()=>'',()=>'<article>Real</article>',(a,v)=>'data-act="'+a+'" data-val="'+v+'"',()=>'',()=>'',()=>[]);
 const ordered=feed(['deals','mosaic-1','deals','<malicious>']);
 assert.deepEqual([...ordered.matchAll(/class="(mos|duo|tall|rail|big)"/g)].map(x=>x[1]),['big','mos']);
 assert.doesNotMatch(ordered,/malicious/);
 assert.equal(feed([]),'');
});
test('Original category and reels responsive DOM use actual categories and full-width layouts',()=>{
 assert.match(script,/case 'categories':return categoryScreen\(\)/);
 assert.match(html,/#view-categories #catSidebar\{display:grid!important/);
 assert.match(html,/#view-categories #catSidebar\{display:flex!important/);
 assert.match(html,/#view-reels-real\{position:fixed;inset:0;[^}]*scroll-snap-type:y mandatory/);
 assert.match(html,/#view-reels-real \.reel-grid\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)\}/);
});

test('AI catalogue results are not represented as inference and quick view opens in native modal top layer',()=>{
 const ai=script.slice(script.indexOf('function originalAI('),script.indexOf('function quickView('));
 const safe=runtime().e;
 const make=new Function('norm','products','e','card','btn','nav','aiRecommendationWidget','recommendationState',ai+';return originalAI');
 const call=make(s=>String(s??'').toLocaleLowerCase('tr').replace('ö','o'),[{id:'good',name:'Kulaklık'},{id:'other',name:'Mouse'}],safe,p=>'<article>'+p.id+'</article>',()=>'',()=>'',()=>'',null);
 const result=call('Kulaklık öner');
 assert.match(result,/AI önerisi değil/);assert.match(result,/good/);assert.doesNotMatch(result,/other/);
 assert.match(script,/dialog\.showModal\(\)/);
 assert.match(script,/attr\('quickView',p.id\)/);
 assert.match(script,/if\(a==='closeQuickView'\)/);
});

test('Mercury draft preview only accepts authorized parent, allowlisted appearance values and never writes data',()=>{
 const make=new Function(script.slice(script.indexOf('function validatedPreview('),script.indexOf('function withPreview('))+';return validatedPreview')();
 const patch=make({type:'popitry-preview-settings',homeHeader:{brandName:'Test',showCart:false,webWidgetOrder:['deals',42],adminToken:'secret'},theme:{primaryColor:'#123456',cardRadius:31,buttonRadius:999,darkModeEnabled:true}});
 assert.deepEqual(patch,{homeHeader:{brandName:'Test',showCart:false,webWidgetOrder:['deals']},theme:{primaryColor:'#123456',cardRadius:31,darkModeEnabled:true}});
 assert.match(script,/event\.origin!==mercuryOrigin\|\|event\.source!==window\.parent/);
 assert.match(script,/previewMode&&method!=='GET'/);
 assert.equal(make({type:'unknown'}),null);
});
