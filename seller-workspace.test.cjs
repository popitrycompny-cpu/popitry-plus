const {test}=require('node:test');const assert=require('node:assert/strict');const api=require('./seller-workspace.js');
const baseUser={id:'seller-1',role:'seller',sellerStatus:'approved',status:'active',isActive:true,isBanned:false};
const baseStore={id:'store-1',ownerId:'seller-1',name:'A',status:'active'};
const product={id:'product-1',seller_id:'seller-1',store_id:'store-1',name:'Test',category_id:'category-1',price:12,stock:{available:3},status:'inactive'};
function fixture(api,opts={}){
 let calls=[],products=[],user={...baseUser,...opts.user},stores=opts.stores??[baseStore];
 const transport=async(url,request)=>{
  const path=url.split('/api/').pop(),body=request.body?JSON.parse(request.body):null;
  calls.push({path,method:request.method,auth:request.headers.Authorization,body});
  if(path==='auth/login')return reply({success:true,token:'seller-fixture-token',user});
  if(path==='auth/logout')return reply({success:true});
  if(path==='auth/profile')return reply({success:true,user});
  if(path==='seller/dashboard')return opts.dashboardError?reply({success:false},503):reply({success:true,data:{totalProducts:products.length,totalOrders:0}});
  if(path==='stores')return reply({success:true,stores});
  if(path==='seller/products')return reply({success:true,products:opts.foreignProduct?[{...product,seller_id:'other'}]:products});
  if(path==='seller/orders')return reply({success:true,orders:[{id:'o1',orderNumber:'S1',user_email:'private@example.test',total:999,items:[{name:'Test',quantity:2,fulfillmentStatus:'pending'}]}]});
  if(path==='categories')return reply({success:true,categories:[{id:'category-1',name:'K'}]});
  if(path==='products'&&request.method==='POST'){if(!opts.missingReadback)products.push({...product,...opts.readbackOverride});return reply({success:true,data:product},201)}
  throw Error(path);
 };
 function reply(value,code=200){return {status:code,ok:code>=200&&code<300,json:async()=>value};}
 return {client:api.createClient({base:opts.base??api.staging,transport,allowWrites:true}),calls,setUser:u=>user=u};
}
const payload={name:'Test',description:'fixture',price:'12',stock:'3',categoryId:'category-1'};
const scenarios=[
 ['seller login uses scope and private bearer only',async(api,a)=>{const f=fixture(api);await f.client.login('seller@example.test','fixture');const s=await f.client.snapshot();a.equal(f.calls[0].body.scope,'seller');a.equal(f.calls[0].auth,undefined);a.equal(f.calls.find(x=>x.path==='seller/dashboard').auth,'Bearer seller-fixture-token');a.equal(f.calls.find(x=>x.path==='categories').auth,undefined);a.equal(s.orders[0].total,undefined);a.equal(s.orders[0].user_email,undefined);}],
 ['customer role never reads seller data',async(api,a)=>{const f=fixture(api,{user:{role:'customer'}});await a.rejects(()=>f.client.login('a','b'));a.equal(f.client.hasSession(),false);a.equal(f.calls.length,1);}],
 ['pending seller sees only profile',async(api,a)=>{const f=fixture(api,{user:{sellerStatus:'pending'}});await f.client.login('a','b');const r=await f.client.snapshot();a.equal(r.pending,true);a.equal(f.calls.some(x=>x.path.startsWith('seller/')),false);await a.rejects(()=>f.client.createProduct(payload));}],
 ['banned revoked account no protected reads',async(api,a)=>{const f=fixture(api);await f.client.login('a','b');f.setUser({...baseUser,isBanned:true});await a.rejects(()=>f.client.snapshot());a.equal(f.client.hasSession(),false);a.equal(f.calls.some(x=>x.path.startsWith('seller/')),false);}],
 ['dashboard failure does not generate zero metrics',async(api,a)=>{const f=fixture(api,{dashboardError:true});await f.client.login('a','b');await a.rejects(()=>f.client.snapshot());}],
 ['foreign store denied',async(api,a)=>{const f=fixture(api,{stores:[{...baseStore,ownerId:'other'}]});await f.client.login('a','b');await a.rejects(()=>f.client.snapshot());}],
 ['foreign product denied',async(api,a)=>{const f=fixture(api,{foreignProduct:true});await f.client.login('a','b');await a.rejects(()=>f.client.snapshot());}],
 ['no active store or two stores disables creation',async(api,a)=>{for(const stores of [[{...baseStore,status:'pending'}],[baseStore,{...baseStore,id:'store-2'}]]){const f=fixture(api,{stores});await f.client.login('a','b');await a.rejects(()=>f.client.createProduct(payload));a.equal(f.calls.some(x=>x.path==='products'),false);}}],
 ['stage draft created and read back with exact owner/store',async(api,a)=>{const f=fixture(api);await f.client.login('a','b');const r=await f.client.createProduct(payload);a.equal(r.product.id,'product-1');a.equal(f.calls.find(x=>x.path==='products').body.status,'inactive');a.equal(f.calls.filter(x=>x.path==='seller/products').length,2);}],
 ['readback failure blocks repeat POST',async(api,a)=>{const f=fixture(api,{missingReadback:true});await f.client.login('a','b');await a.rejects(()=>f.client.createProduct(payload));await a.rejects(()=>f.client.createProduct(payload));a.equal(f.calls.filter(x=>x.path==='products').length,1);}],
 ['wrong category readback blocks repeat',async(api,a)=>{const f=fixture(api,{readbackOverride:{category_id:'different'}});await f.client.login('a','b');await a.rejects(()=>f.client.createProduct(payload));await a.rejects(()=>f.client.createProduct(payload));a.equal(f.calls.filter(x=>x.path==='products').length,1);}],
 ['unknown numeric readback cannot masquerade as zero',async(api,a)=>{const f=fixture(api,{readbackOverride:{price:null}});await f.client.login('a','b');await a.rejects(()=>f.client.createProduct({...payload,price:'0'}));}],
 ['production write gate closed even when caller requests enable',async(api,a)=>{const f=fixture(api,{base:api.production});await f.client.login('a','b');a.equal((await f.client.snapshot()).writesEnabled,false);await a.rejects(()=>f.client.createProduct(payload));a.equal(f.calls.some(x=>x.path==='products'),false);}],
 ['local logout clears token before subsequent read',async(api,a)=>{const f=fixture(api);await f.client.login('a','b');await f.client.logout();a.equal(f.client.hasSession(),false);await a.rejects(()=>f.client.snapshot());}],
 ['invalid price stock or category rejected before POST',async(api,a)=>{const f=fixture(api);await f.client.login('a','b');for(const p of [{...payload,price:null},{...payload,price:'-1'},{...payload,stock:'1.5'},{...payload,categoryId:'other'}])await a.rejects(()=>f.client.createProduct(p));a.equal(f.calls.some(x=>x.path==='products'),false);}]
];

for(const [name,run] of scenarios)test(name,()=>run(api,assert));

test('first approved login performs one fresh role check; every later refresh rechecks it',async()=>{
 const f=fixture(api,{base:api.production});const s=await f.client.loginAndSnapshot('a','b');assert.equal(s.pending,false);
 assert.equal(f.calls.filter(x=>x.path==='auth/profile').length,1);
 assert.equal(f.calls.some(x=>x.path==='categories'),false,'production read-only screen does not fetch draft categories');
 await f.client.snapshot();assert.equal(f.calls.filter(x=>x.path==='auth/profile').length,2);
});
test('bounded read timeout aborts transport without fake dashboard metrics',async()=>{
 let signals=[],profileReads=0;
 const client=api.createClient({base:api.production,readTimeoutMs:20,authTimeoutMs:50,transport:async(url,opts)=>{
 const path=url.split('/api/').pop();if(path==='auth/login')return {ok:true,status:200,json:async()=>({success:true,user:baseUser,token:'fixture'})};
 if(path==='auth/profile'){profileReads++;return {ok:true,status:200,json:async()=>({success:true,user:baseUser})}}
 signals.push(opts.signal);return new Promise(()=>{});
 }});
 await assert.rejects(()=>client.loginAndSnapshot('a','b'),/zaman aşımı/);assert.equal(profileReads,1);assert.ok(signals.some(signal=>signal.aborted));
});
const signupPayload={name:'Isolated Seller',email:'isolated@example.invalid',password:'test-password',storeName:'Isolated Store'};
function registrationFixture(opts={}){
 const pending=opts.pending===true,u={...baseUser,hasStore:true,storeSlug:'isolated-store',storeStatus:pending?'pending':'active',sellerStatus:pending?'pending':'approved'},calls=[];
 const transport=async(url,req)=>{const path=url.split('/api/').pop();calls.push({path,method:req.method,body:req.body?JSON.parse(req.body):null});const reply=(p,status=200)=>({status,ok:status>=200&&status<300,json:async()=>p});
 if(path==='auth/seller/register')return reply({success:true,user:u,token:'fixture',sellerStatus:u.sellerStatus,storeStatus:u.storeStatus},201);
 if(path==='auth/profile')return reply({success:true,user:opts.badProfile?{...u,storeSlug:'wrong'}:u});
 if(path==='seller/dashboard')return reply({success:true,data:{totalProducts:0,totalOrders:0}});
 if(path==='stores')return reply({success:true,stores:[{...baseStore,slug:opts.badStore?'wrong':u.storeSlug,name:signupPayload.storeName}]});
 if(path==='seller/products')return reply({success:true,products:[]});
 if(path==='seller/orders')return reply({success:true,orders:[]});
 throw Error(path);
 };
 return {client:api.createClient({base:opts.base||api.staging,allowRegistration:true,transport}),calls};
}
test('isolated registration requires 201 plus fresh profile and independent owned store readback',async()=>{const f=registrationFixture();const r=await f.client.registerSeller(signupPayload);assert.equal(r.pending,false);assert.equal(r.snapshot.stores[0].name,signupPayload.storeName);assert.equal(f.calls.filter(x=>x.path==='auth/profile').length,1);assert.deepEqual(f.calls[0].body,signupPayload);assert.equal(f.calls.filter(x=>x.path==='stores').length,1);});
test('pending registration does not expose protected seller workspace',async()=>{const f=registrationFixture({pending:true});const r=await f.client.registerSeller(signupPayload);assert.equal(r.pending,true);assert.equal(f.calls.some(x=>x.path.startsWith('seller/')||x.path==='stores'),false);});
test('receipt mismatched store or profile never announces success or repeats write',async()=>{for(const opts of [{badStore:true},{badProfile:true}]){const f=registrationFixture(opts);await assert.rejects(()=>f.client.registerSeller(signupPayload),/yeniden doğrulanamadı/);assert.equal(f.client.hasSession(),false);await assert.rejects(()=>f.client.registerSeller(signupPayload));assert.equal(f.calls.filter(x=>x.path==='auth/seller/register').length,1)}});
test('production signup transport never runs even if requested',async()=>{const f=registrationFixture({base:api.production});await assert.rejects(()=>f.client.registerSeller(signupPayload));assert.equal(f.calls.length,0)});

test('full seller panel uses isolated fixed real iframe, never edits parent identity and leaves cleanly',()=>{
 const ids={},timers=new Map(),urls=[];let next=1;
 function node(tag){let e={tag,children:[],attrs:{},hidden:false,classes:new Set(),isFocused:false,listeners:{},tabIndex:0};e.classList={add:x=>e.classes.add(x),remove:x=>e.classes.delete(x),toggle:(x,v)=>v?e.classes.add(x):e.classes.delete(x)};e.setAttribute=(k,v)=>e.attrs[k]=v;e.append=(...xs)=>{for(const x of xs){x.parent=e;e.children.push(x)}};e.replaceChildren=(...xs)=>{e.children=[];e.append(...xs)};e.remove=()=>{if(e.parent)e.parent.children=e.parent.children.filter(x=>x!==e)};e.addEventListener=(k,fn)=>e.listeners[k]=fn;e.focus=()=>e.isFocused=true;return e}
 for(const id of ['pw-seller-workspace','pw-account-user-pane','pw-account-user-tab','pw-account-seller-tab','ph'])ids[id]=node('div');ids['pw-seller-workspace'].hidden=true;
 const doc={createElement:node,getElementById:id=>ids[id]},loc={origin:'https://popitry-plus.popitrycompny.workers.dev',pathname:'/',search:'',hash:'#magazam'},win={history:{replaceState:(a,b,u)=>urls.push(u)},setTimeout:f=>{const i=next++;timers.set(i,f);return i},clearTimeout:i=>timers.delete(i),scrollTo(){}};
 const find=(e,tag)=>e.tag===tag?e:e.children.map(x=>find(x,tag)).find(Boolean);const panel=api.mountFullSellerPanel(doc,{location:loc,win});panel.open();const pane=ids['pw-seller-workspace'],frame=find(pane,'iframe');assert.equal(frame.src,'https://popitry-seller-web.pages.dev/?mode=seller');assert.equal(frame.attrs.sandbox,'allow-scripts allow-same-origin allow-forms');assert.equal(frame.attrs.referrerpolicy,'no-referrer');assert.equal(ids['pw-account-user-pane'].hidden,true);assert.equal(ids['pw-account-seller-tab'].attrs['aria-selected'],'true');assert.equal(find(pane,'form'),undefined);assert.equal(urls.length,0);panel.open();assert.equal(find(pane,'iframe'),frame);panel.suspend();assert.equal(panel.active(),false);assert.equal(find(pane,'iframe'),frame);assert.equal(ids['pw-account-user-pane'].hidden,false);panel.open();assert.equal(panel.active(),true);assert.equal(find(pane,'iframe'),frame);assert.equal(ids['pw-account-seller-tab'].attrs['aria-selected'],'true');panel.suspend();panel.leave();assert.equal(find(pane,'iframe'),undefined);assert.equal(ids['pw-account-user-pane'].hidden,false);assert.equal(timers.size,0);
 panel.open();assert.equal(find(pane,'iframe').src,'https://popitry-seller-web.pages.dev/?mode=seller');panel.suspend();loc.search='?preview=mercury';panel.open();assert.equal(find(pane,'iframe'),undefined);panel.leave();loc.search='';loc.origin='https://evil.invalid';panel.open();assert.equal(find(pane,'iframe'),undefined);panel.leave();
});
