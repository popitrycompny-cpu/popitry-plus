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
