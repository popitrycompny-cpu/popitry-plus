/* Isolated embedded seller workspace — no customer-token reuse or local persistence. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PopitrySellerWorkspace=api})(globalThis,function(){
'use strict';
const production='https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/';
const staging='https://nzgghluxbfxcvzbfwjfk.supabase.co/functions/v1/popitry-commerce-api/api/';
const standalone='https://popitry-seller-web.pages.dev/';
const signup='https://popitry-seller-web.pages.dev/?mode=seller';
const knownBases=new Set([production,staging]);
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'?x:'';
const id=x=>record(x)?text(x.id||x._id):text(x);
const status=x=>text(x).toLowerCase();
const number=x=>typeof x==='number'&&Number.isFinite(x)?x:null;
const finiteField=x=>(typeof x==='number'||typeof x==='string'&&x.trim())&&Number.isFinite(Number(x))?Number(x):null;
function validateProduct(raw,categories){
 const name=text(raw.name).trim(),description=text(raw.description).trim(),categoryId=text(raw.categoryId);
 const price=Number(raw.price),stock=Number(raw.stock);
 if(!name||name.length>160||description.length>10000||
 !(typeof raw.price==='number'||typeof raw.price==='string'&&raw.price.trim())||!Number.isFinite(price)||price<0||price>1000000||
 !(typeof raw.stock==='number'||typeof raw.stock==='string'&&raw.stock.trim())||!Number.isSafeInteger(stock)||stock<0||stock>1000000||
 !categoryId||!categories.some(c=>id(c)===categoryId))throw Error('Ürün adı, kategori, fiyat ve stok geçerli olmalıdır.');
 // Simple product, inactive draft only; publish/variants/order changes remain in standalone.
 return {name,description,categoryId,price,stock,status:'inactive'};
}
function createClient({base,transport=globalThis.fetch,allowWrites=false}={}){
 if(!knownBases.has(base))throw Error('Satıcı API adresi doğrulanmadı.');
 // Production write enable is intentionally not implemented in this review.
 const writesEnabled=allowWrites===true&&base===staging;
 let token='',profile=null,epoch=0,creating=false,blocked=false;
 const reset=()=>{epoch++;token='';profile=null;creating=false;blocked=false};
 const assertCurrent=e=>{if(e!==epoch)throw Error('Satıcı oturumu değişti.')};
 async function req(path,method='GET',body,auth='',e=epoch){
  const headers={'Accept':'application/json'};if(auth)headers.Authorization='Bearer '+auth;
  if(body!==undefined)headers['Content-Type']='application/json';
  let r;try{r=await transport(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),credentials:'omit',cache:'no-store'})}catch(_){assertCurrent(e);throw Error('Satıcı API bağlantısı kurulamadı.')}
  assertCurrent(e);
  if(r.status===401&&auth){reset();throw Error('Satıcı oturumu sona erdi.');}
  let p;try{p=await r.json()}catch(_){throw Error('Satıcı API yanıtı doğrulanamadı.')}
  assertCurrent(e);
  if(!r.ok||!record(p)||p.success!==true)throw Error('Satıcı işlemi sunucuda doğrulanamadı (HTTP '+r.status+').');
  return p;
 }
 async function check(e=epoch){
  if(!token)throw Error('Ayrı satıcı oturumu gerekli.');
  const p=await req('auth/profile','GET',undefined,token,e),u=p.user||p.data;
  if(!record(u)||u.role!=='seller'||!id(u)||u.isActive!==true||u.isBanned!==false||status(u.status)!=='active'){
   reset();throw Error('Etkin satıcı hesabı doğrulanamadı.');
  }
  if(profile&&id(profile)!==id(u)){reset();throw Error('Satıcı hesabı değişti.');}
  profile=u;
  return u;
 }
 async function login(email,password){
  reset();const e=epoch;
  const r=await req('auth/login','POST',{email:text(email).trim(),password:text(password),scope:'seller'},'',e);
  if(!record(r.user)||r.user.role!=='seller'||typeof r.token!=='string'||!r.token)throw Error('Satıcı girişi doğrulanamadı.');
  token=r.token;profile=r.user;
  try{return await check(e)}catch(err){if(e===epoch)reset();throw err}
 }
 async function logout(){
  const t=token;reset();const e=epoch;
  if(t)await req('auth/logout','POST',{},t,e); // local state already cleared
 }
 function list(p,key){const a=p[key]??p.data;if(!Array.isArray(a))throw Error('Sunucu liste yanıtı geçersiz.');return a}
 function owner(s){return text(s.ownerId||s.owner||s.owner_id)}
 function seller(p){return text(p.seller_id||p.seller)}
 function storeId(p){return text(p.store_id)||id(p.store)}
 function approved(u){return status(u.sellerStatus)==='approved'}
 async function snapshot(){
  const e=epoch,u=await check(e);
  if(!approved(u))return {profile:u,pending:true,writesEnabled:false};
  const t=token;
  const [d,st,pr,or,ca]=await Promise.all([req('seller/dashboard','GET',undefined,t,e),req('stores','GET',undefined,t,e),req('seller/products','GET',undefined,t,e),req('seller/orders','GET',undefined,t,e),req('categories','GET',undefined,'',e)]);
  assertCurrent(e);
  if(!record(d.data))throw Error('Satıcı özeti geçersiz.');
  const stores=list(st,'stores'),products=list(pr,'products'),orders=list(or,'orders'),categories=list(ca,'categories');
  if(stores.some(s=>!record(s)||!id(s)||owner(s)!==id(u))||products.some(p=>!record(p)||!id(p)||seller(p)!==id(u)))throw Error('Satıcı sahipliği doğrulanamadı.');
  // Display only seller line metadata; do not expose buyer identity/parent-order total.
  const safeOrders=orders.map(o=>{
   if(!record(o)||!id(o)||!Array.isArray(o.items))throw Error('Satıcı sipariş yanıtı geçersiz.');
   return {id:id(o),orderNumber:text(o.orderNumber||o.order_number)||id(o),items:o.items.map(i=>({name:text(i.name),quantity:number(i.quantity),fulfillmentStatus:text(i.fulfillmentStatus)}))};
  });
  const activeStores=stores.filter(s=>['active','published'].includes(status(s.status)));
  return {profile:u,pending:false,stores,products,orders:safeOrders,categories,dashboard:d.data,activeStores,
   writesEnabled:writesEnabled&&activeStores.length===1&&!blocked,blocked};
 }
 async function createProduct(raw){
  if(!writesEnabled||creating||blocked)throw Error('Yeni ürün yazma işlemi kapalı veya doğrulama bekliyor.');
  creating=true;const e=epoch;
  let attempted=false;
  try{
   const before=await snapshot();assertCurrent(e);
   if(before.pending||!before.writesEnabled)throw Error('Onaylı satıcı ve tek etkin mağaza gerekli.');
   const payload=validateProduct(raw,before.categories),t=token,ownerId=id(before.profile),expectedStore=id(before.activeStores[0]);
   attempted=true;
   const r=await req('products','POST',payload,t,e);assertCurrent(e);
   const created=r.data,createdId=id(created);
   if(!createdId||seller(created)!==ownerId||storeId(created)!==expectedStore)throw Error('Yeni ürün kaydı/sahipliği doğrulanamadı.');
   const after=await snapshot();assertCurrent(e);
   const readback=after.products?.find(p=>id(p)===createdId);
   if(!readback||seller(readback)!==ownerId||storeId(readback)!==expectedStore||
    text(readback.name)!==payload.name||finiteField(readback.price)!==payload.price||
    finiteField(readback.stock?.available??readback.stock_available)!==payload.stock||
    (text(readback.category_id)||id(readback.category))!==payload.categoryId||status(readback.status)!=='inactive')
    throw Error('Ürün kaydı yeniden okunamadı.');
   return {product:readback,snapshot:after};
  }catch(err){if(attempted&&e===epoch){blocked=true;throw Error('Ürün oluşturma sonucu belirsiz. Tekrar göndermeyin; mevcut ürünlerinizi bağımsız satıcı panelinden kontrol edin.')}throw err}
  finally{if(e===epoch)creating=false;}
 }
 return {login,logout,snapshot,createProduct,hasSession:()=>Boolean(token),writesEnabled};
}
let mounted=null;
function open(existingBuyer=false){
 if(typeof document==='undefined')return;
 if(!mounted)mounted=mount(document);
 mounted.open(existingBuyer);
}
function leave(){if(mounted)mounted.leave();}
function mode(){return mounted?.active()?'seller':'user';}
function mount(doc){
 const stage=location.hostname!=='popitry-plus.popitrycompny.workers.dev';
 // Never handle credentials or seller writes in an embedded visual preview (including Mercury).
 const embeddedView=window.parent!==window;
 const client=createClient({base:stage?staging:production,allowWrites:stage});
 const node=(tag,content,klass)=>{const e=doc.createElement(tag);if(content!==undefined)e.textContent=String(content);if(klass)e.className=klass;return e};
 const pane=doc.getElementById('pw-seller-workspace'),userPane=doc.getElementById('pw-account-user-pane'),buyerTab=doc.getElementById('pw-account-user-tab'),sellerTab=doc.getElementById('pw-account-seller-tab');
 if(!pane||!userPane||!buyerTab||!sellerTab)throw Error('Hesap düzeni bulunamadı.');
 const head=node('div',undefined,'pw-seller-head'),title=node('h2','Mağazam');title.id='pw-seller-title';title.tabIndex=-1;head.append(title);
 const portal=node('a','Bağımsız satıcı panelini aç');portal.href=standalone;portal.target='_blank';portal.rel='noopener noreferrer';head.append(portal);
 const info=node('p',stage?'İzole staging · ürün taslağı dışında yazma yapılmaz.':'Canlı katalog ve satıcı verilerini okur. Ürün yazma doğrulaması tamamlanana kadar bağımsız paneli kullanın.');
 const main=node('div',undefined,'pw-seller-main'),notice=node('p');notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');
 pane.setAttribute('aria-labelledby','pw-seller-title');pane.append(head,info,notice,main);
 function showMode(seller){pane.hidden=!seller;userPane.hidden=seller;doc.getElementById('ph').classList.toggle('pw-seller-mode',seller);buyerTab.classList.toggle('on',!seller);sellerTab.classList.toggle('on',seller);buyerTab.setAttribute('aria-selected',String(!seller));sellerTab.setAttribute('aria-selected',String(seller));buyerTab.tabIndex=seller?-1:0;sellerTab.tabIndex=seller?0:-1;}
 const say=t=>{notice.textContent=t||''};
 const addButton=(parent,label,fn)=>{const b=node('button',label);b.type='button';b.onclick=fn;parent.append(b);return b};
 const input=(parent,label,type,required=true)=>{const wrap=node('label',label),e=node('input');e.type=type;e.required=required;wrap.append(e);parent.append(wrap);return e};
 let busy=false,version=0,buyerSignedIn=false;
 function setBusy(b){busy=b;for(const e of main.querySelectorAll('button,input,select,textarea'))e.disabled=b;}
 function loginForm(){main.replaceChildren();const f=node('form'),email=input(f,'Satıcı e-posta','email'),password=input(f,'Satıcı parola','password');email.autocomplete='username';password.autocomplete='current-password';
  const submit=node('button','Satıcı hesabıyla giriş');submit.type='submit';f.append(submit);main.append(f);
  const registration=node('section',undefined,'pw-seller-section');registration.append(node('h3','Henüz satıcı hesabınız yok mu?'));
  const signupLink=node('a','Satıcı hesabı oluştur','pw-seller-signup');signupLink.href=signup;signupLink.target='_blank';signupLink.rel='noopener noreferrer';registration.append(signupLink,node('p','Yeni, ayrı satıcı hesabı için gerçek Popitry satıcı panelinde Hemen Kayıt Ol → Satıcı Ol seçeneğini kullanın. Kayıt ve onay sunucuda gerçekleşir. Aynı e-posta kayıtlıysa bu işlem otomatik hesap dönüşümü değildir; bu önizlemede hesap oluşturulmaz.'));main.append(registration);
  if(buyerSignedIn){const existing=node('section',undefined,'pw-seller-section');existing.append(node('h3','Mevcut hesabımla satıcı başvurusu'));const pending=node('button','Başvuru henüz etkin değil');pending.type='button';pending.disabled=true;existing.append(pending,node('p','Mevcut hesap başvurusu gerçek API üzerinden yapılmalıdır. İzole ortamda gerekli veritabanı işlevi henüz doğrulanamadığından bu işlem kapalıdır. Kullanıcı oturumunuz değiştirilmez.'));main.append(existing);}
  f.onsubmit=async e=>{e.preventDefault();if(busy)return;const v=version;setBusy(true);say('Satıcı hesabı doğrulanıyor…');
   try{const secret=password.value;password.value='';await client.login(email.value,secret);if(v!==version)return;await refresh(v)}
   catch(err){if(v===version)say(err.message)}finally{if(v===version)setBusy(false)}};
 }
 async function refresh(v=version){const s=await client.snapshot();if(v!==version)return;render(s);say('Sunucu verileri okundu.')}
 const card=(label,value)=>{const e=node('section',undefined,'pw-seller-card');e.append(node('h3',label),node('p',value));return e};
 const dashNumber=(x)=>number(x)===null?'Doğrulanamadı':String(x);
 function render(s){main.replaceChildren();const actions=node('div',undefined,'pw-seller-actions');
  addButton(actions,'Yenile',async()=>{if(busy)return;const v=version;setBusy(true);try{await refresh(v)}catch(err){if(v===version){main.replaceChildren(actions);say(err.message);if(!client.hasSession())loginForm()}}finally{if(v===version)setBusy(false)}});
  addButton(actions,'Oturumu kapat',async()=>{version++;setBusy(false);loginForm();try{await client.logout();say('Satıcı oturumu kapatıldı.')}catch(_){say('Yerel oturum temizlendi; sunucu çıkışı doğrulanamadı.')}});main.append(actions);
  if(s.pending){main.append(node('p','Satıcı başvurusu durumu: '+text(s.profile.sellerStatus)+'. Onay olmadan yönetim açılamaz.'));return}
  const grid=node('div',undefined,'pw-seller-grid');
  for(const [label,key] of [['Ürünler','totalProducts'],['Etkin ürünler','activeProducts'],['Düşük stok','lowStockProducts'],['Siparişler','totalOrders']])grid.append(card(label,dashNumber(s.dashboard[key])));main.append(grid);
  const list=(title,rows,toLine)=>{const section=node('section',undefined,'pw-seller-section');section.append(node('h3',title));
    if(!rows.length)section.append(node('p','Sunucuda kayıt yok.'));else{const ul=node('ul');for(const row of rows)ul.append(node('li',toLine(row)));section.append(ul)}main.append(section)};
  list('Mağazalar',s.stores,x=>text(x.name)+' · '+text(x.status));
  if(!s.activeStores.length){const noStore=node('section',undefined,'pw-seller-section');noStore.append(node('h3','Etkin mağaza bulunamadı'),node('p','Mağaza kaydını ve onay durumunu bağımsız satıcı panelinden kontrol edin.'));const link=node('a','Mağaza yönetimi ve başvuru');link.href=signup;link.target='_blank';link.rel='noopener noreferrer';noStore.append(link);main.append(noStore);}
  list('Ürünler ve stok',s.products,x=>text(x.name)+' · stok '+String(x.stock?.available??x.stock_available??'—')+' · '+text(x.status));
  list('Siparişler (mağazanıza ait satırlar)',s.orders,x=>x.orderNumber+' · '+x.items.map(i=>i.name+' × '+(i.quantity??'—')+' '+i.fulfillmentStatus).join('; '));
  if(!s.writesEnabled){main.append(node('p',s.blocked?'Önce belirsiz ürün kaydını bağımsız panelde doğrulayın.':'Yeni ürün taslağı yalnızca doğrulanmış staging hesabında, tek etkin mağaza ile açılır.'));return}
  const f=node('form',undefined,'pw-seller-product-form');f.append(node('h3','Yeni ürün taslağı'));
  const name=input(f,'Ürün adı','text'),description=input(f,'Açıklama','text',false),price=input(f,'Fiyat (TRY)','number'),stock=input(f,'Stok','number');
  name.maxLength=160;description.maxLength=10000;price.min='0';price.step='0.01';price.max='1000000';stock.min='0';stock.step='1';stock.max='1000000';
  const label=node('label','Kategori'),select=node('select');select.required=true;for(const c of s.categories){const o=node('option',text(c.name));o.value=id(c);select.append(o)}label.append(select);f.append(label);
  const submit=node('button','Gerçek sunucuya taslak kaydet');submit.type='submit';f.append(submit);main.append(f);
  f.onsubmit=async e=>{e.preventDefault();if(busy)return;const v=version;setBusy(true);say('Kayıt ve yeniden okuma doğrulanıyor…');
    try{const saved=await client.createProduct({name:name.value,description:description.value,price:price.value,stock:stock.value,categoryId:select.value});if(v!==version)return;render(saved.snapshot);say('Sunucu ürün kaydı ve sahipliği doğrulandı: '+text(saved.product.name))}
    catch(err){if(v===version){say(err.message);submit.disabled=true; if(!client.hasSession())loginForm()}}
    finally{if(v===version){setBusy(false);if(f.isConnected&&notice.textContent.includes('belirsiz'))submit.disabled=true;}}};
 }
 const active=()=>!pane.hidden;
 return {
  active,
  open(existingBuyer){if(active())return;buyerSignedIn=existingBuyer===true;version++;say('');if(embeddedView){main.replaceChildren(node('p','Görsel önizleme: satıcı girişi, kayıt ve veri değişiklikleri bu ekranda kapalıdır.'));}else{loginForm();}showMode(true);title.focus();window.scrollTo({top:0,behavior:'instant'});},
  leave(){if(!active())return;version++;busy=false;main.replaceChildren();say('');showMode(false);void client.logout().catch(()=>{});}
 };
}
return {createClient,validateProduct,open,leave,mode,production,staging,standalone,signup};
});
