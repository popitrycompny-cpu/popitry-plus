/* Isolated embedded seller workspace — no customer-token reuse or local persistence. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PopitrySellerWorkspace=api})(globalThis,function(){
'use strict';
const production='https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/';
const staging='https://nzgghluxbfxcvzbfwjfk.supabase.co/functions/v1/popitry-commerce-api/api/';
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
 // Product creation is restricted to inactive drafts.
 return {name,description,categoryId,price,stock,status:'inactive'};
}
function createClient({base,transport=globalThis.fetch,allowWrites=false,allowRegistration=false,readTimeoutMs=12000,authTimeoutMs=20000}={}){
 if(!knownBases.has(base))throw Error('Satıcı API adresi doğrulanmadı.');
 // Only the live, top-level storefront can submit production forms. Seller approval is checked server-side.
 const live=base===production&&typeof window!=='undefined'&&window.parent===window&&window.location.origin==='https://popitry-plus.popitrycompny.workers.dev';
 const writesEnabled=allowWrites===true&&(base===staging||live);
 const registrationEnabled=allowRegistration===true&&(base===staging||live);
 let token='',profile=null,epoch=0,creating=false,blocked=false,registrationAttempted=false;
 const reset=()=>{epoch++;token='';profile=null;creating=false;blocked=false};
 const assertCurrent=e=>{if(e!==epoch)throw Error('Satıcı oturumu değişti.')};
 async function req(path,method='GET',body,auth='',e=epoch,expectedStatus){
  const headers={'Accept':'application/json'};if(auth)headers.Authorization='Bearer '+auth;
  if(body!==undefined)headers['Content-Type']='application/json';
  const controller=new AbortController(),limit=method==='GET'?readTimeoutMs:authTimeoutMs;
  let timer,timedOut=false,result;
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{timedOut=true;controller.abort();reject(Error('Satıcı API zaman aşımı. Sunucu yanıtı doğrulanamadı.'));},limit)});
  try{
   result=await Promise.race([(async()=>{
    let r;try{r=await transport(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),credentials:'omit',redirect:'error',cache:'no-store',signal:controller.signal})}catch(_){throw Error('Satıcı API bağlantısı kurulamadı.')}
    if(!r.ok)return {r,p:null}; // status errors are handled even with non-JSON bodies
    let p;try{p=await r.json()}catch(_){throw Error('Satıcı API yanıtı doğrulanamadı.')}
    return {r,p};
   })(),deadline]);
  }catch(err){assertCurrent(e);if(timedOut)throw Error('Satıcı API zaman aşımı. Sunucu yanıtı doğrulanamadı.');throw err}
  finally{clearTimeout(timer);}
  assertCurrent(e);const {r,p}=result;
  if(r.status===401&&auth){reset();throw Error('Satıcı oturumu sona erdi.');}
  if(!r.ok||!record(p)||p.success!==true||(expectedStatus!==undefined&&r.status!==expectedStatus)){
   if(path==='auth/login'&&r.status===401)throw Error('Satıcı e-postası veya şifre hatalı. Müşteri girişi için Kullanıcı sekmesine geçin.');
   if(path==='auth/seller/register'&&[400,403,409,429].includes(r.status))registrationAttempted=false;
   if(r.status===429)throw Error('Çok fazla deneme. Bir süre sonra tekrar deneyin.');
   if(r.status===403)throw Error('Bu satıcı işlemi için yetki veya onay gerekli.');
   if(path==='auth/seller/register'&&r.status===409)throw Error('Bu e-posta zaten kayıtlı. Satıcı hesabınız varsa giriş yapın veya başka bir e-posta kullanın.');
   throw Error('Satıcı işlemi sunucuda doğrulanamadı (HTTP '+r.status+').');
  }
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
 async function snapshot(){const e=epoch,u=await check(e);return snapshotVerified(u,e)}
 async function snapshotVerified(u,e){
  assertCurrent(e);if(!token||!profile||id(profile)!==id(u))throw Error('Satıcı oturumu değişti.');
  if(!approved(u))return {profile:u,pending:true,writesEnabled:false};
  const t=token;
  const [d,st,pr,or,ca]=await Promise.all([req('seller/dashboard','GET',undefined,t,e),req('stores','GET',undefined,t,e),req('seller/products','GET',undefined,t,e),req('seller/orders','GET',undefined,t,e),writesEnabled?req('categories','GET',undefined,'',e).catch(()=>({categories:[]})):Promise.resolve({categories:[]})]);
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
   writesEnabled:writesEnabled&&activeStores.length===1&&categories.length>0&&!blocked,blocked};
 }
 async function loginAndSnapshot(email,password){
  const u=await login(email,password),e=epoch;return snapshotVerified(u,e);
 }
 async function registerSeller(raw){
  if(!registrationEnabled||registrationAttempted)throw Error('Bu kayıt akışı kapalı veya önceki kayıt sonucu doğrulama bekliyor.');
  const name=text(raw.name).trim(),email=text(raw.email).trim().toLowerCase(),password=text(raw.password),storeName=text(raw.storeName).trim();
  if(name.length<2||name.length>120||storeName.length<2||storeName.length>120||!/^\S+@\S+\.\S+$/.test(email)||password.length<8||password.length>256)throw Error('Ad, e-posta, mağaza adı ve şifreyi kontrol edin.');
  reset();const e=epoch;registrationAttempted=true;
  try{
   const r=await req('auth/seller/register','POST',{name,email,password,storeName},'',e,201),u=r.user;
   if(!record(u)||u.role!=='seller'||!id(u)||typeof r.token!=='string'||!r.token||u.hasStore!==true||!text(u.storeSlug)||!['approved','pending'].includes(status(r.sellerStatus))||status(u.sellerStatus)!==status(r.sellerStatus)||status(r.storeStatus)!==(status(r.sellerStatus)==='approved'?'active':'pending'))throw Error('Satıcı kayıt makbuzu doğrulanamadı.');
   token=r.token;profile=u;const fresh=await check(e);
   if(fresh.hasStore!==true||fresh.storeSlug!==u.storeSlug||status(fresh.sellerStatus)!==status(r.sellerStatus)||status(fresh.storeStatus)!==status(r.storeStatus))throw Error('Satıcı hesabı ve mağaza bağlantısı yeniden doğrulanamadı.');
   const snapshot=await snapshotVerified(fresh,e);
   if(!snapshot.pending&&!snapshot.stores.some(x=>owner(x)===id(fresh)&&text(x.slug||x.domainSlug)===fresh.storeSlug&&text(x.name)===storeName&&status(x.status)==='active'))throw Error('Yeni mağaza sahipliği yeniden doğrulanamadı.');
   registrationAttempted=false;return {snapshot,pending:snapshot.pending};
  }catch(err){if(e===epoch){reset();if(!registrationAttempted)throw err;throw Error(err.message+' Kayıt sonucunu mevcut satıcı girişiyle kontrol edin; aynı kaydı otomatik tekrar göndermeyin.')}throw err}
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
  }catch(err){if(attempted&&e===epoch){blocked=true;throw Error('Ürün oluşturma sonucu belirsiz. Tekrar göndermeyin; ürün listenizi yenileyip kontrol edin.')}throw err}
  finally{if(e===epoch)creating=false;}
 }
 return {login,loginAndSnapshot,registerSeller,logout,snapshot,createProduct,hasSession:()=>Boolean(token),writesEnabled,registrationEnabled};
}
function mountFullSellerPanel(doc,{location=globalThis.location,win=globalThis.window}={}){
 const sellerUrl='https://popitry-seller-web.pages.dev/?mode=seller';
 const pane=doc.getElementById('pw-seller-workspace'),userPane=doc.getElementById('pw-account-user-pane'),buyerTab=doc.getElementById('pw-account-user-tab'),sellerTab=doc.getElementById('pw-account-seller-tab'),profileHead=doc.getElementById('ph');
 if(!pane||!userPane||!buyerTab||!sellerTab||!profileHead)throw Error('Hesap düzeni bulunamadı.');
 const node=(tag,label,klass)=>{const e=doc.createElement(tag);if(label!==undefined)e.textContent=label;if(klass)e.className=klass;return e;};
 function showMode(seller){pane.hidden=!seller;userPane.hidden=seller;profileHead.classList.toggle('pw-seller-mode',seller);buyerTab.classList.toggle('on',!seller);sellerTab.classList.toggle('on',seller);buyerTab.setAttribute('aria-selected',String(!seller));sellerTab.setAttribute('aria-selected',String(seller));buyerTab.tabIndex=seller?-1:0;sellerTab.tabIndex=seller?0:-1;}
 let frame=null, timeout=null,title=null;
 const isLive=()=>location.origin==='https://popitry-plus.popitrycompny.workers.dev'&&new URLSearchParams(location.search).get('preview')!=='mercury';
 function open(){
  const live=isLive();
  if(!pane.hidden){if(frame&&!live)leave();else return;}
  if(frame&&live){showMode(true);title.focus();win.scrollTo({top:0,behavior:'instant'});return;}
  if(frame)leave();
  pane.replaceChildren();
  pane.classList.add('pw-full-seller');
  const head=node('div',undefined,'pw-full-seller-bar');title=node('h2','Mağazam');title.id='pw-seller-title';title.tabIndex=-1;
  pane.setAttribute('aria-labelledby',title.id);
  head.append(title);
  pane.append(head);
  if(!live){
   pane.append(node('p','Görsel önizleme: satıcı paneli ve oturum işlemleri kapalıdır.'));
  }else{
   const fallback=node('a','Panel açılmıyorsa tam ekranda aç','pw-seller-link');
   fallback.href=sellerUrl;fallback.target='_self';fallback.rel='noreferrer';fallback.referrerPolicy='no-referrer';
   fallback.addEventListener('click',()=>{if(location.hash==='#magazam')win.history.replaceState(null,'',location.pathname+location.search);});
   head.append(fallback);
   const notice=node('p','Giriş ve kayıt mevcut satıcı uygulamasında yapılır.','pw-full-seller-notice');notice.setAttribute('role','status');pane.append(notice);
   const retry=node('button','Yeniden yükle','pw-full-seller-retry');retry.type='button';retry.hidden=true;head.append(retry);
   function attachFrame(){
    if(!isLive()||pane.hidden&&frame){leave();return;}
    if(frame){frame.remove();frame=null;}if(timeout!==null){win.clearTimeout(timeout);timeout=null;}
    const current=node('iframe',undefined,'pw-full-seller-frame');frame=current;current.title='Popitry Satıcı Paneli';current.setAttribute('sandbox','allow-scripts allow-same-origin allow-forms');current.setAttribute('referrerpolicy','no-referrer');current.src=sellerUrl;
    retry.hidden=false;notice.textContent='Giriş ve kayıt mevcut satıcı uygulamasında yapılır.';
    timeout=win.setTimeout(()=>{if(frame===current){notice.textContent='Panel yüklenmiyorsa yeniden yükle veya tam ekranda aç.';}},15000);
    current.addEventListener('load',()=>{if(frame===current){win.clearTimeout(timeout);timeout=null;}});
    current.addEventListener('error',()=>{if(frame===current){win.clearTimeout(timeout);timeout=null;notice.textContent='Panel yüklenemedi. Yeniden yükle veya tam ekranda aç.';}});
    pane.append(current);
   }
   retry.addEventListener('click',attachFrame);attachFrame();
  }
  showMode(true);title.focus();win.scrollTo({top:0,behavior:'instant'});
 }
 function suspend(){if(!pane.hidden)showMode(false);}
 function leave(){if(timeout!==null){win.clearTimeout(timeout);timeout=null;}frame?.remove();frame=null;title=null;pane.replaceChildren();pane.classList.remove('pw-full-seller');showMode(false);}
 return {active:()=>!pane.hidden,open,suspend,leave};
}
let mounted=null;
function open(existingBuyer=false,registration=true){
 if(typeof document==='undefined')return;
 if(!mounted)mounted=mountFullSellerPanel(document);
 mounted.open(existingBuyer,registration);
}
function suspend(){if(mounted)mounted.suspend();}
function leave(){if(mounted)mounted.leave();}
function mode(){return mounted?.active()?'seller':'user';}
function mount(doc){
 const stage=location.hostname==='popitry.local.test'; // CI fixture only.
 const productionHost=location.hostname==='popitry-plus.popitrycompny.workers.dev';
 // Never submit credentials outside the explicit live host or isolated fixture, or in any iframe.
 const embeddedView=window.parent!==window||(!productionHost&&!stage);
 const client=createClient({base:stage?staging:production,allowWrites:!embeddedView,allowRegistration:!embeddedView});
 const node=(tag,content,klass)=>{const e=doc.createElement(tag);if(content!==undefined)e.textContent=String(content);if(klass)e.className=klass;return e};
 const pane=doc.getElementById('pw-seller-workspace'),userPane=doc.getElementById('pw-account-user-pane'),buyerTab=doc.getElementById('pw-account-user-tab'),sellerTab=doc.getElementById('pw-account-seller-tab');
 if(!pane||!userPane||!buyerTab||!sellerTab)throw Error('Hesap düzeni bulunamadı.');
 const head=node('div',undefined,'pw-seller-head'),title=node('h2','Mağazam');title.id='pw-seller-title';title.tabIndex=-1;head.append(title);
 const info=node('p','Mağazanızı, ürünlerinizi ve siparişlerinizi buradan yönetin.');
 const main=node('div',undefined,'pw-seller-main'),notice=node('p');notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');
 pane.setAttribute('aria-labelledby','pw-seller-title');pane.append(head,info,notice,main);
 function showMode(seller){pane.hidden=!seller;userPane.hidden=seller;doc.getElementById('ph').classList.toggle('pw-seller-mode',seller);buyerTab.classList.toggle('on',!seller);sellerTab.classList.toggle('on',seller);buyerTab.setAttribute('aria-selected',String(!seller));sellerTab.setAttribute('aria-selected',String(seller));buyerTab.tabIndex=seller?-1:0;sellerTab.tabIndex=seller?0:-1;}
 const say=t=>{notice.textContent=t||''};
 const addButton=(parent,label,fn)=>{const b=node('button',label);b.type='button';b.onclick=fn;parent.append(b);return b};
 const input=(parent,label,type,required=true)=>{const wrap=node('label',label),e=node('input');e.type=type;e.required=required;wrap.append(e);parent.append(wrap);return e};
 let busy=false,version=0,buyerSignedIn=false,canRegister=false;
 function setBusy(b){busy=b;pane.setAttribute('aria-busy',String(b));for(const e of main.querySelectorAll('button,input,select,textarea')){if(b&&!e.disabled){e.disabled=true;e.dataset.pwBusy='1'}else if(!b&&e.dataset.pwBusy==='1'){e.disabled=false;delete e.dataset.pwBusy}}}
 function loginForm(){main.replaceChildren();main.classList.add('pw-seller-signin-layout');const f=node('form',undefined,'pw-seller-login'),email=input(f,'Satıcı e-postası','email'),password=input(f,'Şifre','password');f.prepend(node('h3','Satıcı girişi'));email.autocomplete='username';password.autocomplete='current-password';
  const submit=node('button','Satıcı hesabıyla giriş');submit.type='submit';f.append(submit);main.append(f);
  const registration=node('section',undefined,'pw-seller-section');
  registration.append(node('h3','Mağazanızı açın'));
  if(canRegister){
    registration.append(node('p',buyerSignedIn?'Müşteri oturumunuz açık kalır. Satış için farklı bir e-posta adresiyle satıcı hesabı oluşturun.':'Mağaza adınızı belirleyin ve satıcı hesabınızı oluşturun. Onay durumunu burada takip edebilirsiniz.'));
    const signup=addButton(registration,'Satıcı hesabı oluştur',registrationForm);signup.className='pw-seller-signup';
  }else registration.append(node('p','Yeni satıcı kayıtları şu anda kapalı. Mevcut satıcı hesabınızla giriş yapabilirsiniz.'));
  main.append(registration);
  f.onsubmit=async e=>{e.preventDefault();if(busy)return;const v=version;setBusy(true);say('Satıcı hesabı doğrulanıyor…');
   try{const secret=password.value;password.value='';const snapshot=await client.loginAndSnapshot(email.value,secret);if(v!==version)return;render(snapshot);say('Satıcı girişi başarılı.')}
   catch(err){if(v===version){say(err.message);if(client.hasSession()){main.replaceChildren();main.classList.remove('pw-seller-signin-layout');addButton(main,'Tekrar dene',async()=>{const v=version;setBusy(true);try{await refresh(v)}catch(e){if(v===version){say(e.message);if(!client.hasSession())loginForm()}}finally{if(v===version)setBusy(false)}});addButton(main,'Satıcı oturumunu kapat',async()=>{await client.logout().catch(()=>{});loginForm()})}}}finally{if(v===version)setBusy(false)}};
 }
 function registrationForm(){
  if(!canRegister||busy)return;
  main.replaceChildren();main.classList.remove('pw-seller-signin-layout');const f=node('form',undefined,'pw-seller-register');
  f.append(node('h3','Satıcı hesabı oluştur'),node('p','Mağaza adınız müşterilere gösterilir. En az 8 karakterli bir parola seçin.'));
  const name=input(f,'Ad soyad','text'),email=input(f,'E-posta','email'),store=input(f,'Mağaza adı','text'),password=input(f,'Parola','password');
  name.maxLength=120;store.maxLength=120;password.minLength=8;password.maxLength=256;password.autocomplete='new-password';email.autocomplete='email';
  const submit=node('button','Mağazamı oluştur');submit.type='submit';f.append(submit);addButton(f,'Satıcı girişine dön',loginForm);main.append(f);
  f.onsubmit=async e=>{e.preventDefault();if(busy)return;const v=version,secret=password.value;password.value='';setBusy(true);say('Mağazanız oluşturuluyor…');
   try{const r=await client.registerSeller({name:name.value,email:email.value,storeName:store.value,password:secret});if(v!==version)return;render(r.snapshot);say(r.pending?'Satıcı başvurusu sunucuda kaydedildi; onay bekliyor.':'Mağazanız oluşturuldu.')}
   catch(err){if(v===version){loginForm();say(err.message)}}finally{if(v===version)setBusy(false)}};
 }
 async function refresh(v=version){const s=await client.snapshot();if(v!==version)return;render(s);say('Sunucu verileri okundu.')}
 const card=(label,value)=>{const e=node('section',undefined,'pw-seller-card');e.append(node('h3',label),node('p',value));return e};
 const dashNumber=(x)=>number(x)===null?'Doğrulanamadı':String(x);
 function render(s){main.replaceChildren();main.classList.remove('pw-seller-signin-layout');const actions=node('div',undefined,'pw-seller-actions');
  addButton(actions,'Yenile',async()=>{if(busy)return;const v=version;setBusy(true);try{await refresh(v)}catch(err){if(v===version){main.replaceChildren(actions);say(err.message);if(!client.hasSession())loginForm()}}finally{if(v===version)setBusy(false)}});
  addButton(actions,'Oturumu kapat',async()=>{version++;setBusy(false);loginForm();try{await client.logout();say('Satıcı oturumu kapatıldı.')}catch(_){say('Yerel oturum temizlendi; sunucu çıkışı doğrulanamadı.')}});main.append(actions);
  if(s.pending){main.append(node('p',s.profile.sellerStatus==='pending'?'Mağazanız onay bekliyor. Durumu kontrol etmek için Yenile’ye dokunun.':'Satıcı hesabınızın yönetim izni henüz yok.'));return}
  const grid=node('div',undefined,'pw-seller-grid');
  for(const [label,key] of [['Ürünler','totalProducts'],['Etkin ürünler','activeProducts'],['Düşük stok','lowStockProducts'],['Siparişler','totalOrders']])grid.append(card(label,dashNumber(s.dashboard[key])));main.append(grid);
  const list=(title,rows,toLine)=>{const section=node('section',undefined,'pw-seller-section');section.append(node('h3',title));
    if(!rows.length)section.append(node('p','Sunucuda kayıt yok.'));else{const ul=node('ul');for(const row of rows)ul.append(node('li',toLine(row)));section.append(ul)}main.append(section)};
  list('Etkin mağazalar',s.activeStores,x=>text(x.name)+' · Etkin');
  const inactive=s.stores.filter(x=>!s.activeStores.includes(x));if(inactive.length)list('Etkin olmayan mağazalar',inactive,x=>text(x.name)+' · '+(status(x.status)==='pending'?'Onay bekliyor':'Etkin değil'));
  if(!s.activeStores.length){const noStore=node('section',undefined,'pw-seller-section');noStore.append(node('h3','Etkin mağaza bulunamadı'),node('p','Mağazanız etkinleştiğinde ürün ekleyebilirsiniz.'));main.append(noStore);}
  list('Ürünler ve stok',s.products,x=>text(x.name)+' · stok '+String(x.stock?.available??x.stock_available??'—')+' · '+text(x.status));
  list('Siparişler (mağazanıza ait satırlar)',s.orders,x=>x.orderNumber+' · '+x.items.map(i=>i.name+' × '+(i.quantity??'—')+' '+i.fulfillmentStatus).join('; '));
  if(!s.writesEnabled){main.append(node('p',s.blocked?'Ürün listesini yenileyerek son işlemi kontrol edin.':'Ürün taslağı için tek etkin mağaza ve kullanılabilir bir kategori gerekir.'));return}
  const f=node('form',undefined,'pw-seller-product-form');f.append(node('h3','Yeni ürün taslağı'));
  const name=input(f,'Ürün adı','text'),description=input(f,'Açıklama','text',false),price=input(f,'Fiyat (TRY)','number'),stock=input(f,'Stok','number');
  name.maxLength=160;description.maxLength=10000;price.min='0';price.step='0.01';price.max='1000000';stock.min='0';stock.step='1';stock.max='1000000';
  const label=node('label','Kategori'),select=node('select');select.required=true;for(const c of s.categories){const o=node('option',text(c.name));o.value=id(c);select.append(o)}label.append(select);f.append(label);
  const submit=node('button','Taslağı kaydet');submit.type='submit';f.append(submit);main.append(f);
  f.onsubmit=async e=>{e.preventDefault();if(busy)return;const v=version;setBusy(true);say('Kayıt ve yeniden okuma doğrulanıyor…');
    try{const saved=await client.createProduct({name:name.value,description:description.value,price:price.value,stock:stock.value,categoryId:select.value});if(v!==version)return;render(saved.snapshot);say('Sunucu ürün kaydı ve sahipliği doğrulandı: '+text(saved.product.name))}
    catch(err){if(v===version){say(err.message);submit.disabled=true; if(!client.hasSession())loginForm()}}
    finally{if(v===version){setBusy(false);if(f.isConnected&&notice.textContent.includes('belirsiz'))submit.disabled=true;}}};
 }
 const active=()=>!pane.hidden;
 return {
  active,
  open(existingBuyer,registration){if(active())return;buyerSignedIn=existingBuyer===true;canRegister=registration&&client.registrationEnabled;version++;say('');if(embeddedView){main.replaceChildren(node('p','Görsel önizleme: satıcı girişi, kayıt ve veri değişiklikleri bu ekranda kapalıdır.'));}else{loginForm();}showMode(true);title.focus();window.scrollTo({top:0,behavior:'instant'});},
  leave(){if(!active())return;version++;busy=false;main.replaceChildren();say('');showMode(false);void client.logout().catch(()=>{});}
 };
}
return {createClient,validateProduct,mountFullSellerPanel,open,suspend,leave,mode,production,staging};
});
