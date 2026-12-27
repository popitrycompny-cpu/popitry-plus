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
 const home=new Function('cfg','products','cats','stores','banners','trending','seen','grid','nav','deals','banner','price','find',script.slice(script.indexOf('function publishedSections'),script.indexOf('const option='))+';return home()');
 const run=flutterCanvas=>home({flutterCanvas,commerce:{homeLayout:['categories']}},[],[],[],[],[],[],()=>'',()=>'',()=>[],()=>'',()=>0,()=>null);
 const raw=design([{...block('stores-grid'),children:[{props:{text:'STALE'}}]}]);
 assert.match(run({draft:raw}),/id="homeCats"/);
 const rendered=run({published:raw});assert.match(rendered,/Mağazalar/);assert.doesNotMatch(rendered,/STALE|id="homeCats"/);
});
