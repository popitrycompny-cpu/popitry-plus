'use strict';
/* The supplied HTML and stylesheet are the UI; this file replaces only the local demo data layer. */
const API='https://xakkmdhjsfajsgqbeqdt.supabase.co/functions/v1/popitry-commerce-api/api/';
const MERCURY='https://popitry-mercur-admin.pages.dev';
const previewOrigins=new Set([MERCURY,'https://popitry-yonetim.popitrycompny.workers.dev']);
const preview=window.parent!==window&&new URLSearchParams(location.search).get('preview')==='mercury';
const $=id=>document.getElementById(id);
const fmt=n=>'₺'+Number(n||0).toLocaleString('tr-TR',{maximumFractionDigits:2});
const cents=n=>Math.round(Number(n)*100);
const escHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeImage=s=>typeof s==='string'&&/^https:\/\/[^/]/i.test(s)?escHTML(s):'';
const norm=s=>String(s??'').toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu,'').replaceAll('ı','i');
const empty=(message='Gösterilecek ürün yok.')=>`<div style="padding:16px;color:var(--muted)">${escHTML(message)}</div>`;
const STAR_SVG='<svg class="ic ic-sm" viewBox="0 0 24 24"><path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.1-3.2-6.1 3.2 1.2-6.8-5-4.9 6.9-1z"/></svg>';
const HEART_SVG='<svg class="ic ic-sm" viewBox="0 0 24 24"><path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.6l-1-1a5.5 5.5 0 00-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 000-7.8z"/></svg>';
const STAGES=['Alındı','Hazırlanıyor','Kargoda','Teslim Edildi'];
const privateRead={favorites:false,cart:false,orders:false,addresses:false,wallet:false,notifications:false,alerts:false,follows:false};
const state={products:[],categories:[],stores:[],banners:[],settings:{},recommendations:null,trending:[],user:null,cart:[],favorites:[],recent:[],compare:[],orders:[],addresses:[],wallet:null,notifications:[],alerts:[],follows:[],priceHistory:{},followerCounts:{},reviews:{},qa:{},views:{},store:null};
const PopitryDB={data:state}; // compatibility for the original rendering templates; no demo database.
let token='',currentView='home',activeCat='Tümü',activeAccTab='overview',activeDetailId=null,onlySale=false,currentDealFilter='all',currentStoreFilter='all',discountRate=0,revStar=5,specsExpanded=false,homeMood='all',qty=1,coupon='',quote=null,selectedAddress=null,selectedVariant=0,busy=false,catalogAt=0,previewPatch=null,baseSettings={};
let nextId=1;const ids=new Map();
function uiId(real){if(!ids.has(real))ids.set(real,nextId++);return ids.get(real)}
function P5(id){return state.products.find(p=>p.id===Number(id))}
function productFromServer(id){return state.products.find(p=>p.realId===id)}
// Guest collection stores public product identifiers only, never customer or seller sessions.
const GUEST_FAVORITES_KEY='popitry:guest-favorites:v1',GUEST_FAVORITES_LIMIT=200;
let guestFavoriteIds=null,guestFavoritesPersistent=true;
function refreshGuestFavorites(reload=false){
 if(preview||token)return;
 if(guestFavoriteIds===null||reload){
  try{const raw=localStorage.getItem(GUEST_FAVORITES_KEY);let data=[];try{if(raw&&raw.length<=32000)data=JSON.parse(raw)}catch{}guestFavoriteIds=sanitizeCatalogIds(data,GUEST_FAVORITES_LIMIT);guestFavoritesPersistent=true}
  catch{if(guestFavoriteIds===null)guestFavoriteIds=[];guestFavoritesPersistent=false}
 }
 state.favorites=guestFavoriteIds.map(id=>productFromServer(id)?.id).filter(id=>id!==undefined);
}
function changeGuestFavorite(id){
 if(preview||token)return {changed:false};
 const product=P5(id);if(!product||!validHeroProductId(product.realId)||!product.realId)return {changed:false};
 refreshGuestFavorites();const remove=guestFavoriteIds.includes(product.realId);
 if(!remove&&guestFavoriteIds.length>=GUEST_FAVORITES_LIMIT)return {changed:false,limit:true};
 guestFavoriteIds=remove?guestFavoriteIds.filter(x=>x!==product.realId):[...guestFavoriteIds,product.realId];
 try{localStorage.setItem(GUEST_FAVORITES_KEY,JSON.stringify(guestFavoriteIds));guestFavoritesPersistent=true}catch{guestFavoritesPersistent=false}
 refreshGuestFavorites();return {changed:true,remove,persistent:guestFavoritesPersistent};
}
function toast(message){const m=$('accountAuthMessage');if($('accountAuthDialog')?.open&&m)m.textContent=String(message);$('toast').textContent=String(message);$('toast').classList.remove('pw-guest-auth-prompt');$('toast').classList.add('show');clearTimeout(window._toastT);window._toastT=setTimeout(()=>$('toast').classList.remove('show'),4000)}
let afterAuth=null,maintenanceNotice=null,authSubmitting=false;
function clearSession(){if(bridgeAuthKind!==null)closeAuth(true);window.PopitrySellerWorkspace?.leave();resetSellerAuth();token='';Object.keys(privateRead).forEach(k=>privateRead[k]=false);Object.assign(state,{user:null,views:{},recent:[],compare:[],cart:[],favorites:[],orders:[],addresses:[],wallet:null,notifications:[],alerts:[],follows:[]});coupon='';quote=null;resetAllChats();refreshGuestFavorites();if(currentView==='profile')renderAccount()}
async function request(path,method='GET',body){
 if(preview&&method!=='GET')throw Error('Önizlemede veri değiştirilemez.');
 if(maintenanceNotice&&method!=='GET')throw Error(maintenanceNotice.message);
 const headers={};if(token)headers.Authorization='Bearer '+token;if(body!==undefined)headers['Content-Type']='application/json';
 const r=await fetch(API+path,{method,headers,credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(18000),...(body===undefined?{}:{body:JSON.stringify(body)})});
 let d;try{d=await r.json()}catch{throw Error('Sunucu yanıtı okunamadı.')}
 if(r.status===401&&token){clearSession();throw Error('Oturumunuz sona erdi. Yeniden giriş yapın.')}
 if(!r.ok||d?.success===false)throw Error(d?.message||'İşlem tamamlanamadı.');return d
}
function validArray(d,k='data'){if(!Array.isArray(d?.[k]))throw Error('Sunucu verisi geçersiz.');return d[k]}
function verifiedSpinMedia(raw){
 if(raw?.kind!=='ordered-spin-frames'||raw.verified!==true||!Array.isArray(raw.frames)||raw.frames.length<8||raw.frames.length>120)return null;
 const frames=raw.frames.map(safeHttpsUrl);if(frames.some(x=>!x)||new Set(frames).size!==frames.length)return null;
 return {frames};
}
function verifiedArMedia(raw){
 if(raw?.kind!=='usdz-native-ar'||raw.verified!==true)return null;const url=safeHttpsUrl(raw.url);
 if(!url||!/\.usdz$/i.test(new URL(url).pathname))return null;return {url};
}
// Current public API supplies the payable price, not authoritative campaign prior-price evidence. Never infer comparative advertising from list price, seller attributes, or price observations.
function mapProduct(p){const id=uiId(String(p.id)),price=Number(p.salePrice??p.price),old=null;return {id,realId:String(p.id),title:String(p.name||''),brand:String(typeof p.brand==='string'?p.brand:typeof p.brand?.name==='string'?p.brand.name:typeof p.attributes?.brand==='string'?p.attributes.brand:''),cat:String(p.category?.name||''),catId:p.category?.id,subId:p.subCategory?.id,sub:String(p.subCategory?.name||''),store:String(p.store?.name||''),storeId:p.store?.id||p.store_id,price,old,reviewCount:Number(p.reviewCount||0),rating:Number(p.reviewAverage||0),img:safeImage(p.image||p.imageUrl),images:[...new Set([p.image||p.imageUrl,...(Array.isArray(p.images)?p.images:[])].map(x=>safeHttpsUrl(typeof x==='string'?x:x?.url)).filter(Boolean))],video:p.videoVerified===true?supportedReelVideo(p.videoUrl):'',spin360:verifiedSpinMedia(p.media360),arModel:verifiedArMedia(p.arModel),badge:'',badgeText:'',stock:Number(p.stock?.available||0),variants:Array.isArray(p.variants)?p.variants:[],attributes:p.attributes||{},specs:Array.isArray(p.specs)?p.specs:[],description:String(p.description||''),tags:Array.isArray(p.tags)?p.tags:[],sku:String(p.sku||'')}}
function mappedCategory(c){const id=String(c.id),parent=c.parentId??c.parent?.id??c.parent_id??c.parent;return {id,key:uiId('category:'+id),name:String(c.name||'').trim(),slug:String(c.slug||''),parentId:typeof parent==='string'||typeof parent==='number'?String(parent):null,img:safeImage(c.image||c.imageUrl),count:0}}
function categoryMatches(p,c){return categoryMatchesIn(p,c,state.categories)}
function relevantCategory(p,c){return categoryMatches(p,c)}
function categoryImg(c){return c.img||state.products.find(p=>categoryMatches(p,c)&&p.img)?.img||''}
function categorySymbol(c){
 const title=String(c?.name||'')+' '+String(c?.slug||'');const key=title.toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu,'').replace(/ı/g,'i');
 const icons=[
  [/elektr|teknoloji|bilgisayar|telefon|ses|kulaklik/, '<rect x="5" y="4" width="14" height="13" rx="2"/><path d="M3 20h18M9 20v-3m6 3v-3"/>'],
  [/moda|giyim|kiyafet|ayakkabi|tekstil/, '<path d="m9 4-5 3-2 5 5 2v6h10v-6l5-2-2-5-5-3c-1 2-5 2-6 0Z"/>'],
  [/kozmetik|bakim|guzellik|parfum/, '<rect x="7" y="10" width="10" height="11" rx="3"/><path d="M10 10V6h4v4M9 6h6M12 2v4"/>'],
  [/(?:^|\s)ev(?:\s|$)|mobilya|mutfak|yasam/, '<path d="m3 11 9-8 9 8M5 10v10h14V10M9 20v-7h6v7"/>'],
  [/spor|outdoor|fitness/, '<path d="M4 9v6m3-8v10m10-10v10m3-8v6M7 12h10"/>'],
  [/kitap|kirtasiye|egitim/, '<path d="M12 5C8 3 5 3 3 5v14c3-2 6-2 9 0 3-2 6-2 9 0V5c-2-2-5-2-9 0Zm0 0v14"/>'],
  [/cocuk|bebek|oyuncak/, '<circle cx="12" cy="12" r="8"/><path d="M9 10h.01M15 10h.01M8 15c2 2 6 2 8 0M10 4V2h4"/>'],
  [/gida|market|yiyecek|icecek/, '<path d="M3 10h18l-2 10H5L3 10Zm4 0 3-7m7 7-3-7M9 13v4m6-4v4"/>'],
  [/otomotiv|arac|motosiklet/, '<path d="m5 8 2-4h10l2 4M4 8h16l1 4v5H3v-5l1-4Zm2 9v3m12-3v3M6 13h2m8 0h2"/>'],
  [/evcil|hayvan|pet/, '<path d="M7 18c0-2 2-5 5-5s5 3 5 5c0 2-2 3-5 3s-5-1-5-3Z"/><circle cx="5" cy="9" r="2"/><circle cx="10" cy="6" r="2"/><circle cx="14" cy="6" r="2"/><circle cx="19" cy="9" r="2"/>']
 ];const path=icons.find(([pattern])=>pattern.test(key))?.[1]||'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>';
 return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>';
}
function categoryImage(c){const src=c.key?categoryImg(c):c.img;return src?'<img src="'+src+'" alt="">':'<div class="category-placeholder category-symbol" aria-hidden="true">'+categorySymbol(c)+'</div>'}
function categoryTreeRows(categories){
 const index=categoryParentMap(categories),children=new Map(),rows=[],visited=new Set();
 for(const c of index.values()){const parent=c.parentId&&index.has(String(c.parentId))&&String(c.parentId)!==c.id?String(c.parentId):null;if(!children.has(parent))children.set(parent,[]);children.get(parent).push(c)}
 const visit=(c,depth,parent)=>{if(visited.has(c.id))return;visited.add(c.id);rows.push({c,depth,parent});for(const child of children.get(c.id)||[])visit(child,depth+1,c.name)};
 for(const root of children.get(null)||[])visit(root,0,'');
 // Cyclic or orphaned real records remain discoverable without inventing a parent.
 for(const c of index.values())if(!visited.has(c.id))visit(c,0,'');
 return rows;
}
function recountCategories(categories,products){
 const index=categoryParentMap(categories);for(const c of categories)c.count=0;
 for(const p of products){const ids=new Set([...categoryAncestorIds(p.catId,index),...categoryAncestorIds(p.subId,index)]);for(const id of ids){const c=index.get(id);if(c)c.count++}}
}
const THEME_BASELINE={primaryColor:'#0066cc',secondaryColor:'#6b7280',accentColor:'#f59e0b',fontFamily:'Poppins',cardRadius:24,buttonRadius:12};
function safeHttpsUrl(value){
 if(typeof value!=='string'||value.length>2000)return '';
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:''}catch{return ''}
}
function contrastInk(hex){
 const parts=hex.slice(1).match(/.{2}/g).map(n=>parseInt(n,16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
 const luminance=.2126*parts[0]+.7152*parts[1]+.0722*parts[2];
 return luminance>.179?'#000000':'#ffffff';
}
function themeOverrides(theme={},design={},draft={}){
 const colors={};for(const key of ['primaryColor','secondaryColor','accentColor']){
  const value=theme[key];if(typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)&&value.toLowerCase()!==THEME_BASELINE[key])colors[key]=value.toLowerCase();
 }
 const radius=(key,configured)=>{const value=draft[key]!==undefined?draft[key]:configured??theme[key];return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=80&&value!==THEME_BASELINE[key]?value+'px':null};
 const fonts={Inter:'Inter, Arial, sans-serif',Roboto:'Roboto, Arial, sans-serif',Arial:'Arial, sans-serif',System:'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif','system-ui':'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'};
 return {colors,cardRadius:radius('cardRadius',design?.general?.borderRadius),buttonRadius:radius('buttonRadius',design?.buttons?.radius),fontFamily:Object.hasOwn(fonts,theme.fontFamily)?fonts[theme.fontFamily]:''};
}
function applyMerchantTheme(theme,design,draft){
 const values=themeOverrides(theme,design,draft),body=document.body;
 const set=(key,value)=>{const property='--mercury-'+key,attribute='data-mercury-theme-'+key;if(value){body.style.setProperty(property,value);body.setAttribute(attribute,'')}else{body.style.removeProperty(property);body.removeAttribute(attribute)}};
 for(const [key,short] of [['primaryColor','primary'],['secondaryColor','secondary'],['accentColor','accent']]){
  const value=values.colors[key];set(short,value);
  if(value)body.style.setProperty('--mercury-'+short+'-ink',contrastInk(value));else body.style.removeProperty('--mercury-'+short+'-ink');
 }
 set('card-radius',values.cardRadius);set('button-radius',values.buttonRadius);
 if(values.fontFamily)body.style.fontFamily=values.fontFamily;else body.style.removeProperty('font-family');
 // Poppins is the stored platform baseline, not the source document's font.
 // It is deliberately not forced onto the original reference layout.
 if(theme.darkModeEnabled===true&&!body.dataset.userTheme)body.classList.add('dark');
 if(theme.darkModeEnabled===false&&!body.dataset.userTheme)body.classList.remove('dark');
}
let sourceBranding=null;
function applyBrandSettings(settings,header){
 const icon=document.querySelector('link[rel=icon]'),meta=document.querySelector('meta[name=description]');
 if(!sourceBranding)sourceBranding={icon:icon?.getAttribute('href')||'',description:meta?.getAttribute('content')||'',title:document.title};
 const site=String(settings.siteName||'Popitry').trim().slice(0,200)||'Popitry';
 const brand=String(header.brandName||site).trim().slice(0,200)||site;
 const visibleBrand=brand.toLowerCase()==='popitry'?'popitry':brand;
 const logo=safeHttpsUrl(header.webLogoUrl??settings.logoUrl);
 const branding=document.querySelector('.brand');
 if(logo)branding.innerHTML=`<img src="${escHTML(logo)}" alt="${escHTML(site)}" style="max-height:34px;max-width:150px;object-fit:contain">`;
 else branding.innerHTML=escHTML(visibleBrand)+'<span class="brand-plus">+</span>';
 const favicon=safeHttpsUrl(header.webFaviconUrl??settings.faviconUrl);
 if(icon)icon.setAttribute('href',favicon||sourceBranding.icon);
 if(meta)meta.setAttribute('content',String(settings.siteDescription||'').trim().slice(0,4000)||sourceBranding.description);
 document.title=site.toLowerCase()==='popitry'?sourceBranding.title:site+' — Akıllı Alışveriş';
 let announcement=$('mercuryAnnouncement');if(!announcement){announcement=document.createElement('div');announcement.id='mercuryAnnouncement';announcement.className='surface';document.querySelector('.topbar').after(announcement)}
 announcement.textContent=String(header.webAnnouncementText??settings.announcementText??'');announcement.hidden=!announcement.textContent;announcement.style.display=announcement.hidden?'none':'';
}
function readMaintenanceNotice(settings){
 if(settings.maintenanceMode!==true&&settings.appKillSwitch!==true)return null;
 const text=(value,limit)=>typeof value==='string'?value.trim().slice(0,limit):'';
 return {title:text(settings.maintenanceTitle,200),message:text(settings.maintenanceMessage,4000)||'Mağaza şu anda bakımda.'};
}
function showMaintenanceNotice(notice){
 maintenanceNotice=notice;
 let loading=$('nojs');
 if(!loading){loading=document.createElement('div');loading.id='nojs';loading.setAttribute('role','status');loading.style.cssText='padding:24px;text-align:center';document.body.append(loading)}
 loading.replaceChildren();
 if(notice.title){const heading=document.createElement('h2');heading.textContent=notice.title;loading.append(heading)}
 const message=document.createElement('p');message.textContent=notice.message;loading.append(message);
 const retry=document.createElement('button');retry.className='btn-primary';retry.textContent='Tekrar dene';retry.onclick=()=>location.reload();loading.append(retry);
 document.body.classList.add('static');
}
function mapSettings(data){
 baseSettings=data;state.settings=preview&&previewPatch?{...data,homeHeader:{...data.homeHeader,...previewPatch.homeHeader},theme:{...data.theme,...previewPatch.theme}}:data;
 const settings=state.settings,h=settings.homeHeader||{},t=settings.theme||{};
 const notice=readMaintenanceNotice(settings);if(notice){showMaintenanceNotice(notice);throw Error(notice.message)}
 document.querySelector('.hero-bento').hidden=h.showHero===false; for(const id of ['featuredHeading','featuredMood','homeProducts'])$(id).hidden=h.showFeaturedProducts===false; for(const id of ['homeCatHeading','homeCats'])$(id).hidden=h.showCategories===false; $('recentWrap').hidden=h.showRecentProducts===false;
 $('homeSearch').placeholder=String(h.searchPlaceholder||'Ürün, kategori veya marka ara').slice(0,180);
 for(const [k,selector] of [['showCart','[data-icon=cart]'],['showFavorites','[data-icon=favorites]'],['showNotifications','#notifTrigger']]){const el=document.querySelector(selector);if(el)el.style.display=h[k]===false?'none':''}
 applyBrandSettings(settings,h);
 applyMerchantTheme(t,settings.design,preview&&previewPatch?.theme?previewPatch.theme:{});
}

// Public settings are authoritative on each full page load. Do not replay the intro on in-app navigation.
function introSettings(value) {
 // A verified configured poster may appear at cold web startup; explicit opt-out wins.
 if(!value || value.enabled!==true||value.showOnWeb===false||!safeHttpsUrl(value.image))return null;
 const copy=(key,n)=>typeof value[key]==='string'?value[key].trim().slice(0,n):'';
 const color=(key,fallback)=>/^#[a-f0-9]{6}$/i.test(value[key])?value[key]:fallback;
 const seconds=Number(value.durationSeconds);
 return {image:safeHttpsUrl(value.image),title:copy('title',200),subtitle:copy('subtitle',300),badge:copy('badge',120),
   start:color('backgroundColor','#0A0A14'),end:color('gradientColor','#1E1B4B'),accent:color('accentColor','#A855F7'),
   duration:1000*Math.min(15,Math.max(1,Number.isFinite(seconds)?seconds:3))};
}
function playIntro(value) {
 const intro=introSettings(value),host=$('nojs');
 if(!host||!intro||preview||maintenanceNotice||(location.hash&&location.hash!=='#home'))return Promise.resolve();
 // A published campaign is shown once per tab and never delays a bookmarked screen.
 const key='popitry:intro:v2',signature=JSON.stringify(intro);
 try{if(sessionStorage.getItem(key)===signature)return Promise.resolve()}catch{}
 return new Promise(resolve=>{
   const layer=document.createElement('div');layer.className='pw-intro pw-intro-poster';layer.hidden=true;
   layer.setAttribute('role','region');layer.setAttribute('aria-label','Mağaza açılışı');
   const image=document.createElement('img');image.alt=intro.title||'Popitry kampanya görseli';image.referrerPolicy='no-referrer';image.className='pw-intro-poster-image';
   const skip=document.createElement('button');skip.type='button';skip.textContent='Geç';skip.className='pw-intro-skip';
   layer.append(image,skip);host.replaceChildren(layer);
   let ended=false,shown=false,loadDeadline,displayDeadline;
   const onKey=e=>{if(e.key==='Escape')finish()};
   function finish(){
     if(ended)return;ended=true;clearTimeout(loadDeadline);clearTimeout(displayDeadline);document.removeEventListener('keydown',onKey);image.onload=image.onerror=null;
     if(host.contains(layer))host.textContent='Mağaza yükleniyor…';resolve();
   }
   skip.onclick=finish;document.addEventListener('keydown',onKey);
   // Bound a failed/slow image independently of the configured visible duration.
   loadDeadline=setTimeout(finish,4000);
   image.onload=()=>{if(ended||shown)return;if(location.hash&&location.hash!=='#home'){finish();return}shown=true;clearTimeout(loadDeadline);layer.hidden=false;layer.classList.add('pw-intro-picture');try{sessionStorage.setItem(key,signature)}catch{}displayDeadline=setTimeout(finish,intro.duration)};image.onerror=finish;image.src=intro.image
 });
}
let firstPaint=Promise.resolve();
async function catalog(force=false,opening=false){
 if(!force&&Date.now()-catalogAt<60000)return;
 const settings=await request('settings/public');if(!settings.data||typeof settings.data!=='object'||Array.isArray(settings.data))throw Error('Ayarlar doğrulanamadı.');mapSettings(settings.data);if(catalogAt&&!preview)markPublishedHomeSettings(false);
 if(opening)firstPaint=playIntro(state.settings.splashScreen);
 const [items,cats,stores,banners,trending,recommendations]=await Promise.all([
 request('products/public?limit=100&page=1'),request('categories/home'),request('stores/public'),request('banners/active'),request('products/trending?limit=30').catch(()=>null),request('products/recommendations?limit=6').catch(()=>null)]);
 let all=validArray(items),page=1;
 while(all.length===page*100&&page<100){page++;const more=validArray(await request('products/public?limit=100&page='+page));const known=new Set(all.map(p=>p.id));const fresh=more.filter(p=>!known.has(p.id));all.push(...fresh);if(fresh.length<100)break}
 state.products=all.filter(p=>p.id&&p.name&&Number.isFinite(Number(p.salePrice??p.price))&&Number(p.salePrice??p.price)>=0).map(mapProduct);
 refreshGuestFavorites();
 state.categories=[...new Map(validArray(cats).filter(c=>c&&c.id!=null&&String(c.id).trim()&&typeof c.name==='string'&&c.name.trim()).map(mappedCategory).map(c=>[c.id,c])).values()];recountCategories(state.categories,state.products);
 state.stores=validArray(stores);state.banners=validArray(banners);
 state.trending=trending?.source==='recent_paid_deliveries'&&Array.isArray(trending.data)?trending.data.map(p=>p.id):[];
 state.recommendations=recommendations;
 state.store=state.stores.find(x=>x.id===state.store?.id)||state.stores.find(s=>state.products.some(p=>p.storeId===s.id))||null;
 catalogAt=Date.now();
}
async function syncFavorites(){if(!token)return;const session=token;privateRead.favorites=false;const received=validArray(await request('wishlist'),'items');if(!token||token!==session)return;state.favorites=[...new Set(received.map(x=>productFromServer(x.productId)?.id).filter(Boolean))];privateRead.favorites=true}
async function syncCart(){privateRead.cart=false;state.cart=validArray(await request('cart'),'items').map(row=>({...row,ui:uiId('cart:'+row.id),productUi:productFromServer(row.productId)?.id}));privateRead.cart=true;updateBadge()}
async function syncOrders(){privateRead.orders=false;state.orders=validArray(await request('orders/my-orders'),'orders');privateRead.orders=true}
async function syncAddresses(){privateRead.addresses=false;state.addresses=validArray(await request('addresses'),'addresses');if(!state.addresses.some(a=>a.id===selectedAddress))selectedAddress=state.addresses[0]?.id||null;privateRead.addresses=true}
async function syncWallet(){privateRead.wallet=false;state.wallet=(await request('wallet')).wallet||null;privateRead.wallet=true}
async function syncNotifs(){privateRead.notifications=false;try{state.notifications=validArray(await request('notifications'),'notifications');privateRead.notifications=true}finally{renderNotifs()}}
async function syncAlerts(){privateRead.alerts=false;state.alerts=validArray(await request('price-alerts'),'items');privateRead.alerts=true;syncAlertButton()}
async function syncFollows(){privateRead.follows=false;state.follows=validArray(await request('store-follows'),'items');privateRead.follows=true;updateFollowUI()}
async function refreshPrivate(){if(!token)return;const results=await Promise.allSettled([syncFavorites(),syncCart(),syncOrders(),syncAddresses(),syncWallet(),syncNotifs(),syncAlerts(),syncFollows()]);if(results.some(x=>x.status==='rejected'))toast('Bazı hesap verileri alınamadı. Yeniden deneyin.')}
function showGuestAuthPrompt(){toast('Bu işlem için profilinden giriş yapabilirsin. Alışverişe misafir olarak devam edebilirsin.');}
function requireAuth(next,{explicit=false}={}){if(preview){toast('Önizlemede hesap işlemleri kapalıdır.');return false}if(token)return true;if(!explicit){showGuestAuthPrompt();return false}afterAuth=next||null;showAuth('login');return false}
async function task(fn){if(busy)return;busy=true;try{return await fn()}catch(err){toast(err.message||'İşlem başarısız.')}finally{busy=false}}
let searchReturnState=null,reelsReturnState=null,restoringDiscovery=false,publicHashReturn=null;
function discoverySnapshot(){return {view:currentView,productId:currentView==='detail'?P5(activeDetailId)?.realId:null,storeId:currentView==='store'?state.store?.id:null,query:$('searchInput')?.value||''}}
function restoreDiscoveryView(snapshot){
 const target=snapshot?.view||'home';restoringDiscovery=true;
 try{if(target==='detail'&&snapshot.productId){const p=productFromServer(snapshot.productId);if(p){openDetail(p.id);return}}if(target==='store'&&snapshot.storeId){const i=state.stores.findIndex(st=>st.id===snapshot.storeId);if(i>=0){selectStore(i);return}}if(target==='search'){restoreSearch(snapshot.query||'',history.state);return}if(target==='reels'){restoreReels(history.state);return}go(['home','categories','deals','favorites','cart','profile','ai'].includes(target)?target:'home')}finally{restoringDiscovery=false}
}
// A copied share URL pasted into an already open storefront changes only the
// fragment. Resolve known public records and preserve the preceding view for Back.
function restorePublicHash(hash,origin=null){
 const match=String(hash||'').match(/^#(product|store)\/(.+)$/);if(!match||!catalogAt||document.body.classList.contains('static'))return false;
 let ref='';try{ref=decodeURIComponent(match[2])}catch{}
 const product=match[1]==='product'&&ref?productFromServer(ref):null,storeIndex=match[1]==='store'&&ref?state.stores.findIndex(st=>st.id===ref||st.slug===ref):-1;
 if(!product&&storeIndex<0){toast(match[1]==='product'?'Ürün satışta değil.':'Yayımlanmış mağaza bulunamadı.');return true}
 if(product&&currentView==='detail'&&P5(activeDetailId)?.realId===product.realId||storeIndex>=0&&currentView==='store'&&state.store?.id===state.stores[storeIndex].id){if(origin)publicHashReturn=origin;return true}
 const previous=origin||discoverySnapshot(),wasRestoring=restoringDiscovery;restoringDiscovery=true;
 try{if(product)openDetail(product.id);else selectStore(storeIndex)}finally{restoringDiscovery=wasRestoring}
 publicHashReturn=previous;history.replaceState({...history.state,popitryPublicLink:true,publicLinkOrigin:previous},'',location.hash);
 return true;
}
function bindDiscoveryHistory(){
 window.addEventListener('popstate',event=>{
  const h=event.state||{};
  if(h.popitrySearch){publicHashReturn=null;restoreSearch(h.query||'',h);return}
  if(h.popitryReels){publicHashReturn=null;restoreReels(h);return}
  if(h.popitrySearchStore||h.popitryReelStore){publicHashReturn=null;const i=state.stores.findIndex(st=>st.id===h.storeId);if(i>=0&&(currentView!=='store'||state.store?.id!==h.storeId)){restoringDiscovery=true;try{selectStore(i)}finally{restoringDiscovery=false}}return}
  if(h.popitrySearchDetail||h.popitryReelDetail){publicHashReturn=null;const p=productFromServer(h.productId);if(p&&(currentView!=='detail'||P5(activeDetailId)?.realId!==p.realId)){restoringDiscovery=true;try{openDetail(p.id)}finally{restoringDiscovery=false}}return}
  if(h.popitryPublicLink&&restorePublicHash(location.hash,h.publicLinkOrigin))return;
  if(restorePublicHash(location.hash))return;
  if(publicHashReturn&&['detail','store'].includes(currentView)&&!['#profile','#magazam'].includes(location.hash)){const snapshot=publicHashReturn;publicHashReturn=null;restoreDiscoveryView(snapshot);return}
  if(currentView==='search'&&searchReturnState){const snapshot=searchReturnState;searchReturnState=null;restoreDiscoveryView(snapshot);return}
  if(currentView==='reels'&&reelsReturnState){const snapshot=reelsReturnState;reelsReturnState=null;restoreDiscoveryView(snapshot)}
 });
}
function showView(view){
 if(!restoringDiscovery&&view!=='detail'&&view!=='store')publicHashReturn=null;
 if(view!=='profile'&&bridgeAuthKind!==null)closeAuth();
 if(view!=='profile')resetSellerAuth();
 if(view!=='profile'&&['#magazam','#profile'].includes(location.hash))history.replaceState(null,'',location.pathname+location.search);
 if(view!=='search'&&$('searchFilters')?.open)toggleSearchFilters(false);if(view!=='reels')pauseReelMedia();if(view!=='profile'&&window.PopitrySellerWorkspace)PopitrySellerWorkspace.suspend();
 const el=$('view-'+view);if(!el)return;document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v===el));currentView=view;document.body.classList.toggle('source-overlay',view==='ai'||view==='reels');$('ai2').classList.toggle('open',view==='ai');$('rx').classList.toggle('open',view==='reels');$('buybar').classList.toggle('on',view==='detail');if((view!=='detail'&&location.hash.startsWith('#product/'))||(view!=='store'&&location.hash.startsWith('#store/'))||(view!=='search'&&location.hash==='#search')||(view!=='reels'&&location.hash==='#sana-ozel'))history.replaceState(null,'',location.pathname+location.search);
 document.querySelectorAll('.nav-btn').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
 document.querySelectorAll('.dock-item').forEach(b=>b.classList.toggle('active',b.dataset.dock===view));
 document.querySelectorAll('.icon-btn').forEach(b=>b.classList.toggle('active',b.dataset.icon===view));
 window.scrollTo({top:0,behavior:view==='ai'||view==='reels'?'instant':'smooth'});
}
function go(view){
 if(view==='ai'){aiClose();rxClose();showView('ai');updateAiContext();renderChat(null);refreshAiReadiness();$('aix').focus({preventScroll:true});return}
 aiClose();rxClose();
 if(view==='reels'||view==='foryou'){enterReels();return}
 if(view==='find'||view==='search'){runSmartSearch($('searchInput').value);return}
 if(view==='home'){showView('home');const previousCatalogAt=catalogAt;task(async()=>{if(publishedHomeRequest)await publishedHomeRequest;await catalog();renderPublic()}).then(()=>{if(catalogAt===previousCatalogAt)return refreshPublishedHome()});return}
 if(view==='cart'){showView(view);renderCart();if(token)task(async()=>{await syncCart();await renderCart()});return}
 if(view==='favorites'){showView(view);renderFavorites();if(token)task(async()=>{await syncFavorites();renderFavorites()});return}
 if(view==='profile'){showView(view);renderAccount();if(token)task(async()=>{await refreshPrivate();renderAccount()});return}
 if(view==='categories')renderCategories();if(view==='deals')filterDeals(currentDealFilter);if(view==='store'){syncStoreUI();loadFollowerCount(state.store?.id);if(token&&!privateRead.follows)syncFollows().catch(()=>{})}showView(view);if(view==='store'&&state.store)writeStoreLink(state.store)
}
function toggleTheme(){document.body.classList.toggle('dark');document.body.dataset.userTheme='true'}
function updateBadge(){const n=state.cart.reduce((s,i)=>s+Number(i.quantity||0),0);$('cartCount').textContent=n;$('cartCount').style.display=n?'grid':'none'}

/* Original source templates, with only false data claims removed. */
function cardHTML(p, showMatch = false) {
  if (!p) return "";
  // No comparative badge until campaign-specific prior price is verified.
  const saved = PopitryDB.data.favorites.includes(p.id);
  const cmp = PopitryDB.data.compare.includes(p.id);
  return `<div class="prod-card" tabindex="0" aria-label="${escHTML(p.title)}" onclick="openDetail(${p.id})" onkeydown="if(event.target===this&&(event.key==='Enter'||event.key===' ')){event.preventDefault();openDetail(${p.id})}">
    <div class="prod-img">
      <button class="fav-dot ${saved ? 'saved' : ''}" onclick="event.stopPropagation();toggleFav(${p.id})" aria-label="Favorile" aria-pressed="${saved}">${HEART_SVG}</button>
      <div class="card-mini-actions">
        <button class="mini-act-btn" onclick="event.stopPropagation();openQuickView(${p.id})" title="Hızlı Bakış"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg></button>
        <button class="mini-act-btn ${cmp ? 'active' : ''}" onclick="event.stopPropagation();toggleCompare(${p.id})" title="Karşılaştır">⇄</button>
      </div>
      ${p.img?`<img src="${p.img}" alt="${escHTML(p.title)}">`:'<div class="category-placeholder">Görsel yok</div>'}
    </div>
    <div class="prod-store">${escHTML(p.store)}</div>
    <div class="prod-title">${escHTML(p.title)}</div>
    <div class="prod-meta"><span class="star-val">${p.reviewCount ? STAR_SVG+" "+Number(p.rating).toFixed(1) : "Henüz değerlendirme yok"}</span><span class="fast-tag">${p.stock>0?"Stokta":"Stokta yok"}</span></div>
    <div class="prod-foot">
      <div class="prod-price-col"><strong>${fmt(p.price)}</strong></div>
      <button class="btn-primary btn-sm" onclick="event.stopPropagation();addToCart(${p.id},this)">+ Ekle</button>
    </div>
  </div>`;
}
function openQuickView(id) {
  const p = PopitryDB.data.products.find(x => x.id === id); if (!p) return;
  document.getElementById("quickViewBody").innerHTML = `<div style="display:grid;grid-template-columns:1fr 1.1fr;gap:16px;align-items:center;">
    <img src="${p.img}" style="width:100%;aspect-ratio:1;object-fit:cover;border-radius:16px;">
    <div><div style="font-size:11px;color:var(--muted);">${escHTML(p.store)} · ${p.reviewCount?Number(p.rating).toFixed(1)+" ★":"Henüz değerlendirme yok"}</div><h3 style="font-size:19px;font-weight:600;margin:4px 0;">${escHTML(p.title)}</h3><div class="price-row"><span class="price-now">${fmt(p.price)}</span></div><div style="display:flex;gap:7px;"><button class="btn-primary" style="flex:1;" onclick="addToCart(${p.id});closeQuickView()">Sepete Ekle</button><button class="btn-secondary" onclick="closeQuickView();openDetail(${p.id})">Detay</button></div></div>
  </div>`;
  document.getElementById("quickViewModal").style.zIndex="500"; document.getElementById("quickViewModal").classList.add("open");
}
function closeQuickView() { document.getElementById("quickViewModal").classList.remove("open"); }
function syncCompareBar() {
  const c = PopitryDB.data.compare;
  document.getElementById("compareBar").classList.toggle("show", c.length > 0);
  document.getElementById("cmpBarText").textContent = `${c.length}/3`;
  document.getElementById("cmpThumbs").innerHTML = c.map(id => { const p = PopitryDB.data.products.find(x => x.id === id); return p ? `<img src="${p.img}">` : ""; }).join("");
}
function openCompareModal() {
  const items = PopitryDB.data.compare.map(id => PopitryDB.data.products.find(p => p.id === id)).filter(Boolean);
  document.getElementById("compareContent").innerHTML = `<table class="cmp"><tbody>
    <tr><td>Ürün</td>${items.map(p => `<td><img src="${p.img}" style="width:56px;height:56px;object-fit:cover;border-radius:10px;display:block;margin-bottom:4px;"><strong>${escHTML(p.title)}</strong></td>`).join("")}</tr>
    <tr><td>Fiyat</td>${items.map(p => `<td><strong>${fmt(p.price)}</strong></td>`).join("")}</tr>
    <tr><td>Puan</td>${items.map(p => `<td>${p.reviewCount?Number(p.rating).toFixed(1)+" ★":"—"}</td>`).join("")}</tr>
    <tr><td></td>${items.map(p => `<td><button class="btn-primary btn-sm" onclick="addToCart(${p.id});closeCompareModal()">Ekle</button></td>`).join("")}</tr>
  </tbody></table>`;
  document.getElementById("compareModal").style.zIndex="500"; document.getElementById("compareModal").classList.add("open");
}
function closeCompareModal() { document.getElementById("compareModal").classList.remove("open"); }function renderFavorites() {
  $('favAddAll').disabled=true;
  if (!state.user) {
    if(preview){$('favCountLabel').textContent='—';$('favTotalValue').textContent='—';$('favProducts').innerHTML=empty('Önizlemede favoriler kapalıdır.');return}
    refreshGuestFavorites();const list=state.products.filter(p=>state.favorites.includes(p.id)),disabled=state.settings?.commerce?.wishlistEnabled===false;
    $('favCountLabel').textContent=list.length+' Ürün';$('favTotalValue').textContent='Toplam '+fmt(list.reduce((sum,p)=>sum+p.price,0));
    const message=disabled?'Favoriler şu anda kapalı. Cihaz kayıtları silinmedi.':guestFavoritesPersistent?'Bu cihazdaki favoriler. Hesabındakilerden ayrı tutulur; kaydetmek için giriş gerekmez. Sepete eklemek için hesabına geç.':'Bu oturumdaki favoriler. Tarayıcı kayıt izni vermedi; sayfa kapatılınca kaybolabilir.';
    $('favProducts').innerHTML='<div style="grid-column:1/-1;padding:12px 0"><p>'+escHTML(message)+'</p><button type="button" class="btn-secondary btn-sm" onclick="requireAuth(()=>go(\'favorites\'),{explicit:true})">Hesap favorilerini görmek için giriş yap</button></div>'+(list.length?list.map(p=>cardHTML(p)).join(''):'<div class="fav-empty-discovery"><strong>Henüz favori eklemediniz.</strong><p>'+escHTML(disabled?'Favoriler etkinleşene kadar ürünleri keşfetmeye devam edebilirsin.':'Beğendiğin ürünlerde kalp simgesine dokun, burada tekrar bul.')+'</p><a href="#search" onclick="runSmartSearch(\'\');return false">Ürünleri keşfet →</a></div>');return;
  }
  if (!privateRead.favorites) {
    const disabled=state.settings?.commerce?.wishlistEnabled===false;
    const last=state.products.filter(p=>state.favorites.includes(p.id));
    const message=disabled?'Favoriler şu anda kapalı. Kayıtlı favoriler silinmedi.':'Favori bilgisi alınamadı. Yeniden dene.';
    $('favProducts').innerHTML=empty(message)+(last.length?empty('Son alınan kayıtlar:')+last.map(p=>cardHTML(p)).join(''):'');
    $('favCountLabel').textContent='—'; $('favTotalValue').textContent='—'; return;
  }
  const list = PopitryDB.data.products.filter(p => PopitryDB.data.favorites.includes(p.id));
  $('favAddAll').disabled=preview||state.settings?.commerce?.wishlistEnabled===false||!list.some(p=>p.stock>0&&!p.variants?.length);
  document.getElementById("favCountLabel").textContent = `${list.length} Ürün`;
  document.getElementById("favTotalValue").textContent = `Toplam ${fmt(list.reduce((s, p) => s + p.price, 0))}`;
  document.getElementById("favProducts").innerHTML = '<div style="grid-column:1/-1;padding:8px 0;color:var(--muted)">Hesap favorilerin. Cihaz favorileri hesabına otomatik aktarılmadı.</div>'+(list.length ? list.map(p => cardHTML(p)).join("") : `<div style="color:var(--muted);padding:16px;">Henüz favori eklemediniz.</div>`);
}function detailReviewStats(list){
 const counts=[0,0,0,0,0];
 for(const row of Array.isArray(list)?list:[]){
  const value=row?.stars;if(typeof value!=='number'&&typeof value!=='string')continue;
  const score=Number(value);if(Number.isInteger(score)&&score>=1&&score<=5)counts[score-1]++;
 }
 const total=counts.reduce((sum,count)=>sum+count,0),mean=total?counts.reduce((sum,count,index)=>sum+count*(index+1),0)/total:null;
 return {counts,total,mean};
}
function renderReviews() {
 const disabled=state.settings?.commerce?.reviewsEnabled===false;
 const available=Object.hasOwn(state.reviews,activeDetailId);
 const rows=state.reviews[activeDetailId];
 const list=Array.isArray(rows)?rows:[];
 const stats=detailReviewStats(list);
 const status=disabled?'disabled':!available?'loading':!Array.isArray(rows)?'unavailable':'loaded';
 const count=document.getElementById("revCount"),summary=document.getElementById("detReviewSummary");
 count.textContent=status==='loaded'?list.length+' yorum':'—';
 if(summary){
  summary.hidden=status!=='loaded'||!stats.total;
  summary.innerHTML=summary.hidden?'':`<div class="detail-review-score"><strong>${stats.mean.toLocaleString('tr-TR',{minimumFractionDigits:1,maximumFractionDigits:1})}<small>/ 5</small></strong><span>Gösterilen ${stats.total} puanlama</span></div><div class="detail-review-dist">${[5,4,3,2,1].map(score=>`<div><span>${score} ★</span><progress aria-label="${score} yıldız: ${stats.counts[score-1]} puanlama" max="${stats.total}" value="${stats.counts[score-1]}"></progress><span>${stats.counts[score-1]}</span></div>`).join('')}</div>`;
 }
 document.getElementById("reviewList").innerHTML=status==='disabled'?empty('Ürün değerlendirmeleri şu anda kapalı.'):status==='loading'?empty('Yorumlar yükleniyor…'):status==='unavailable'?empty('Yorumlar alınamadı.'):list.length?list.map(r=>`
    <div style="background:var(--bg);padding:10px 12px;border-radius:12px;font-size:12.5px;">
      <div style="display:flex;justify-content:space-between;"><strong>${escHTML(r.user)}</strong><span style="color:#ff9f0a;font-weight:600;">${"★".repeat(detailReviewStats([r]).total?Number(r.stars):0)}</span></div>
      <div style="color:var(--ink-2);margin-top:3px;">${escHTML(r.text)}</div>
      <div style="font-size:10.5px;color:var(--muted);margin-top:3px;">${escHTML(r.date)}</div>
    </div>`).join(""):empty('Henüz yorum yok.');
}
function setRevStar(n, btn) { revStar = n; document.querySelectorAll("#revStars .chip").forEach(b => b.classList.remove("active")); btn.classList.add("active"); }function filterOnlySale(flag, btn) { onlySale = flag; btn.parentNode.querySelectorAll(".chip").forEach(b => b.classList.remove("active")); btn.classList.add("active"); renderCatProducts(); }function filterDeals(mode, btn) {
 currentDealFilter=mode;
 if(btn){document.querySelectorAll("#dealFilters .chip").forEach(b=>b.classList.remove("active"));btn.classList.add("active")}
 const aiAvailable=state.recommendations?.available===true&&state.recommendations?.source==="ai_inference"&&Array.isArray(state.recommendations.data);
 const message=mode==="ai"&&!aiAvailable?"AI önerileri şu anda kullanılamıyor. Doğrulanmış indirim kampanyası bulunmuyor.":"Doğrulanmış indirim kampanyası bulunmuyor. Güncel fiyatlarla kataloğu keşfedebilirsin.";
 // No campaign receipt exists in this API. An empty verified set is honest.
 document.getElementById("dealProducts").innerHTML=empty(message)+'<button type="button" class="btn-secondary" onclick="go(\'search\')">Ürünleri keşfet</button>';
 document.getElementById("dealCountKpi").textContent="0";
 document.getElementById("dealMaxKpi").textContent="—";
 document.getElementById("dealSaveKpi").textContent="—";
}function renderRecent() {
  const items = PopitryDB.data.recent.map(id => PopitryDB.data.products.find(p => p.id === id)).filter(Boolean);
  document.getElementById("recentWrap").style.display = items.length ? "block" : "none";
  document.getElementById("recentGrid").innerHTML = items.map(p => cardHTML(p)).join("");
}
function clearRecent() { PopitryDB.data.recent = []; renderRecent(); }function selectCat(key){const c=state.categories.find(x=>x.key===Number(key));activeCat=c?c.id:'Tümü';$('catViewTitle').textContent=c?.name||'Tüm Ürünler';renderCategories()}
function renderCategories(){
 const items=state.categories;const tree=categoryTreeRows(items);
 const homeItems=rankHomeCategories(items,state.settings.homeHeader?.homeCategoryIds);
 $('homeCats').innerHTML=homeItems.map(c=>`<div class="cat-card" role="button" tabindex="0" onclick="selectCat(${c.key});go('categories')" onkeydown="if(event.key==='Enter'){selectCat(${c.key});go('categories')}"><div class="cat-thumb">${categoryImage(c)}<span class="cat-icon-badge">${categorySymbol(c)}</span></div><div><div class="cat-name">${escHTML(c.name)}</div><div class="cat-count">${c.count||''}</div></div></div>`).join('');
 const all=[{c:{key:0,name:'Tümü',id:'Tümü',count:state.products.length},depth:0,parent:''},...tree];
 $('catSidebar').innerHTML=all.map(({c,depth,parent})=>`<button type="button" class="ct category-tree-tile ${c.id===activeCat?'on':''}" data-category-key="${c.key}" data-depth="${depth}" aria-pressed="${c.id===activeCat}" onclick="selectCat(${c.key})"><i class="cat-tree-icon">${categorySymbol(c)}</i><div class="cat-tree-copy"><strong>${escHTML(c.name)}</strong>${parent?'<small class="cat-parent-label">'+escHTML(parent)+'</small>':''}<small>${c.count} ürün</small></div></button>`).join('');renderHomeDiscovery();
 renderCatProducts();
}
function renderCatProducts(){
 let list=state.products.filter(p=>activeCat==='Tümü'||categoryMatches(p,state.categories.find(x=>x.id===activeCat)));
 if(onlySale)list=[]; // Campaign evidence unavailable.
 const mode=$('sortSelect').value;
 if(mode==='low')list=[...list].sort((a,b)=>a.price-b.price);
 if(mode==='high')list=[...list].sort((a,b)=>b.price-a.price);
 $('catProducts').innerHTML=list.map(p=>cardHTML(p)).join('')||empty(onlySale?'Doğrulanmış indirim kampanyası bulunmuyor.':'Bu filtrede ürün bulunamadı.');
}
let homeDiscoveryBrands=[];
function catalogBrands(products){
 const counts=new Map();for(const p of products){const name=productBrand(p);if(name)counts.set(name,(counts.get(name)||0)+1)}
 return [...counts.entries()].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'tr'));
}
function openHomeBrand(index){const brand=homeDiscoveryBrands[index];if(!brand)return;runSmartSearch('');setSearchMode('products');clearSearchFilters();$('searchBrand').value=brand.name;applySearchFilters()}
function openHomeStores(){runSmartSearch('');setSearchMode('stores')}
function renderHomeDiscovery(){
 const host=$('homeDiscovery'),header=state.settings.homeHeader||{};if(!host)return;
 homeDiscoveryBrands=header.showFeaturedProducts===false?[]:catalogBrands(state.products).slice(0,6);
 const links=[state.categories.length?{action:()=>{selectCat(0);go('categories')},title:"Kategoriler",sub:state.categories.length+' kategori',icon:categorySymbol({})}:null,state.stores.length?{action:openHomeStores,title:"Mağazalar",sub:state.stores.length+' yayımdaki mağaza',icon:'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m3 9 2-5h14l2 5v3a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0V9Zm2 6v5h14v-5M9 20v-5h6v5"/></svg>'}:null,state.products.length?{action:()=>go('reels'),title:"Sana Özel",sub:"Katalogdan keşfet",icon:'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3Z"/></svg>'}:null].filter(Boolean);
 host.hidden=header.showCategories===false||(!links.length&&!homeDiscoveryBrands.length);host.replaceChildren();if(host.hidden)return;
 host.innerHTML='<div class="home-discovery-head"><div><h2>Popitry’de keşfet</h2><p>Katalogda kendi yolunu bul</p></div><span class="home-discovery-brand" aria-hidden="true">popitry<span>+</span></span></div><div class="home-discovery-links"></div>';
 const linkHost=host.querySelector('.home-discovery-links');
 for(const link of links){const button=document.createElement('button');button.type='button';button.className='home-discovery-link';button.innerHTML='<i>'+link.icon+'</i><div><strong>'+escHTML(link.title)+'</strong><small>'+escHTML(link.sub)+'</small></div><span aria-hidden="true">›</span>';button.onclick=link.action;linkHost.append(button)}
 if(homeDiscoveryBrands.length){const brands=document.createElement('div');brands.className='home-discovery-brands';brands.innerHTML='<div class="home-brand-head"><h3>Markaları keşfet</h3><small>Gerçek katalogdan</small></div><div class="home-brand-list"></div>';for(const [i,brand] of homeDiscoveryBrands.entries()){const button=document.createElement('button');button.type='button';button.className='home-brand-tile';button.innerHTML='<strong>'+escHTML(brand.name)+'</strong><small>'+brand.count+' ürün</small>';button.onclick=()=>openHomeBrand(i);brands.querySelector('.home-brand-list').append(button)}host.append(brands)}
}
function setHomeMood(mood,button){homeMood=mood;document.querySelectorAll('#homeMoodPills .chip').forEach(b=>b.classList.toggle('active',b===button));renderHomeProducts()}
function renderHomeProducts(){
 const aiAvailable=state.recommendations?.available===true&&state.recommendations?.source==='ai_inference'&&Array.isArray(state.recommendations.data);
 const items=homeMood==='all'?rankHomeFeatured(state.products,state.settings.homeHeader?.featuredProductIds):state.products.filter(p=>homeMood==='ai'?aiAvailable&&state.recommendations.data.some(x=>x?.id===p.realId):homeMood==='deal'?false:p.tags.includes(homeMood));
 $('homeMoodNote').textContent=Math.min(items.length,8)+' ürün';$('homeProducts').innerHTML=items.slice(0,8).map(p=>cardHTML(p)).join('')||empty(homeMood==='ai'&&!aiAvailable?'AI önerileri şu anda kullanılamıyor. Gerçek katalogdan keşfetmeye devam edebilirsin.':homeMood==='deal'?'Doğrulanmış indirim kampanyası bulunmuyor.':'Bu koleksiyonda ürün bulunamadı.');
 homeFeed();
}
const SOURCE_HOME_WIDGETS=['mosaic-1','store','duo-1','orders','tall-1','coupons','rail','reels','mosaic-2','cart','duo-2','deals','tall-2'];
function resolveHomeWidgetPlan(header,hasProducts,mood){
 const allowed=new Set(SOURCE_HOME_WIDGETS);
 if(Array.isArray(header.webWidgetOrder))return {mode:'configured',keys:[...new Set(header.webWidgetOrder.filter(key=>allowed.has(key)))]};
 if(header.showFeaturedProducts===false||!hasProducts||mood!=='all')return {mode:'none',keys:[]};
 return {mode:'source',keys:[...SOURCE_HOME_WIDGETS]};
}
function homeFeed(){
 // Restore the supplied v8 feed; no fabricated products, promotion codes or private records.
 const d=state,header=d.settings.homeHeader||{};
 const products=orderedCatalogSelection(d.products.filter(p=>p&&Number.isFinite(p.stock)&&p.stock>0&&Number.isFinite(p.price)&&p.price>=0),header.featuredProductIds,d.products.length,'realId');
 const plan=resolveHomeWidgetPlan(header,products.length>0,homeMood); let k=0;
 const next=()=>products[k++]||null;
 const detailLabel=p=>escHTML(p.title);
 const tall=()=>{const p=next();return p?`<article class="tall"><button class="feed-photo" onclick="openDetail(${p.id})" aria-label="${detailLabel(p)}"><img src="${p.img}" alt="${detailLabel(p)}"></button><div class="gl"><span>${detailLabel(p)}<b>${fmt(p.price)}</b></span><button onclick="addToCart(${p.id},this)" aria-label="${detailLabel(p)} sepete ekle">Ekle</button></div></article>`:''};
 const duo=()=>{const items=[next(),next()].filter(Boolean);return items.length?`<div class="duo">${items.map(p=>cardHTML(p)).join('')}</div>`:''};
 const mos=()=>{const items=[next(),next(),next()].filter(Boolean);return items.length?`<div class="mos" data-count="${items.length}">${items.map(p=>`<div class="feed-photo" role="button" tabindex="0" onclick="openDetail(${p.id})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openDetail(${p.id})}" aria-label="${detailLabel(p)}"><img src="${p.img}" alt="${detailLabel(p)}"><em>${fmt(p.price)}</em></div>`).join('')}</div>`:''};
 const row=()=>{const items=[next(),next(),next(),next()].filter(Boolean);return items.length?`<div class="rail">${items.map(p=>cardHTML(p)).join('')}</div>`:''};
 const active=plan.mode==='configured'&&d.user&&privateRead.orders?d.orders.find(x=>['pending','processing','confirmed','shipped'].includes(x.status)):null;
 const t=d.cart.reduce((n,i)=>n+Number(i.quantity||0)*Number(i.price||0),0),count=d.cart.reduce((n,i)=>n+Number(i.quantity||0),0);
 const wide=(action,title,sub,kind)=>`<button class="big feed-widget feed-${kind}" onclick="${action}"><span>${escHTML(title)}</span><small>${escHTML(sub)}</small><span class="feed-arrow" aria-hidden="true">→</span></button>`;
 const selected=d.store;const blocks={
 'mosaic-1':mos,'store':()=>wide("go('store')",selected?.name||'Mağazalar',"Yayımlanmış mağazaları keşfet","store"),
 'duo-1':duo,'orders':()=>wide("go('profile');setAccTab('orders')",active?stateName(active.status):"Siparişlerin",active?active.items?.[0]?.name||"Siparişini takip et":d.user?'Geçmişine bak':'Giriş yap',"orders"),
 'tall-1':tall,'coupons':()=>wide("go('cart')","Kuponlar","Geçerli kodu sepette uygula","coupons"),
 'rail':row,'reels':()=>wide("go('reels')","Sana Özel","Katalogdan keşfet","reels"),
 'mosaic-2':mos,'cart':()=>wide("go('cart')",plan.mode==='configured'&&d.user&&privateRead.cart?"Sepetin "+fmt(t):"Sepetin",plan.mode==='configured'&&d.user&&privateRead.cart?count+" ürün bekliyor":d.user?'Sepetini kontrol et':'Giriş yap',"cart"),
 'duo-2':duo,'deals':()=>wide("go('deals')","Kampanya bilgisi","Doğrulanmış kampanya yok","deals"),'tall-2':tall};
 const html=plan.keys.map(key=>blocks[key]()).filter(Boolean).join('');
 const desktop=$('mw');if(desktop){desktop.hidden=plan.mode!=='source';desktop.innerHTML=desktop.hidden?'':`<button class="big" onclick="go('store')">${escHTML(selected?.name||'Mağazalar')}<small>Mağazayı aç</small></button><button class="sq" onclick="go('favorites')"><span>Favorilerin</span><b>${!d.user||privateRead.favorites?d.favorites.length+' ürün':'Aç'}</b><span>Koleksiyonunu aç</span></button><button class="sq" onclick="go('cart')" style="background:#ffe9c7;color:#4a2b00"><span>Kuponlar</span><b>Sepette</b><span>Geçerli kodu uygula</span></button><button class="big" style="background:linear-gradient(135deg,#6e3ff3,#d9468f)" onclick="go('reels')">Sana Özel<small>Katalogdan keşfet</small></button><button class="sq" style="background:#111;color:#fff" onclick="go('cart')"><span>Sepetin</span><b>Aç</b><span>Ürünlerine bak</span></button><button class="sq" style="background:#d8f3e0;color:#0c3b1c" onclick="go('deals')"><span>Kampanya bilgisi</span><b>—</b><span>Doğrulanmış kampanya yok</span></button>`}
 const view=$('view-home'),section=$('widgetSection');view.classList.toggle('source-explicit-widgets',plan.mode==='configured');
 section.hidden=!html;section.dataset.mode=plan.mode;
 view.classList.toggle('source-feed-ready',plan.mode==='source'&&!!html);
 view.classList.toggle('source-feed-no-hero',plan.mode==='source'&&!!html&&header.showHero!==true&&header.useCmsHeroImageLink!==true);
 $('hf').innerHTML=html;
}
function validHeroProductId(id){return typeof id==='string'&&(id===''||/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(id))}
function sanitizeCatalogIds(value,limit){
 if(!Array.isArray(value))return [];
 const result=[];
 for(const id of value){
  if(id!==''&&validHeroProductId(id)&&!result.includes(id))result.push(id);
  if(result.length===limit)break;
 }
 return result;
}
function orderedCatalogSelection(records,configured,limit,idKey){
 const available=new Map(records.filter(r=>r&&r[idKey]!==''&&validHeroProductId(r[idKey])).map(r=>[r[idKey],r]));
 const ids=sanitizeCatalogIds(configured,limit),selected=[];
 for(const id of ids){const record=available.get(id);if(record){selected.push(record);available.delete(id)}}
 return [...selected,...available.values()].slice(0,limit);
}
function rankHomeFeatured(products,configured){
 const available=products.filter(p=>p&&Number.isFinite(p.stock)&&p.stock>0&&Number.isFinite(p.price)&&p.price>=0);
 return orderedCatalogSelection(available,configured,8,'realId');
}
function rankHomeCategories(categories,configured){
 const roots=categories.filter(c=>c&&!c.parentId).sort((a,b)=>Number(b.count||0)-Number(a.count||0));
 return orderedCatalogSelection(roots,configured,6,'id');
}
function selectHeroProducts(products,banners,header={}){
 // Only currently public, purchasable catalogue records may be featured.
 const available=products.filter(p=>p&&validHeroProductId(p.realId)&&p.realId!==''&&Number.isFinite(p.stock)&&p.stock>0&&Number.isFinite(p.price)&&p.price>=0)
  .sort((a,b)=>a.realId<b.realId?-1:a.realId>b.realId?1:0);
 const get=id=>validHeroProductId(id)&&id!==''?available.find(p=>p.realId===id):undefined;
 const linked=banners.map(b=>get(b.productId)).filter(Boolean);
 const main=get(header.heroProductId)||linked[0]||available[0]||null;
 const others=available.filter(p=>p.realId!==main?.realId);
 const selectedSide=get(header.heroSideProductId);
 const side=(selectedSide?.realId!==main?.realId?selectedSide:null)||linked.find(p=>p.realId!==main?.realId)||others[0]||null;
 return {main,side};
}
function isUnverifiedPriceBanner(banner){
 const text=[banner?.title,banner?.subtitle,banner?.alt,banner?.buttonText].filter(v=>typeof v==='string').join(' ');
 return banner?.linkUrl==='/deals'||/[%₺]|indirim|fırsat|tasarruf|kampanya|avantajlı\s+fiyat|ucuz|önceki\s+fiyat|eski\s+fiyat|fiyat[ıi]\s+düş/i.test(text);
}
function resolveCmsHeroBanner(banners,categories,enabled){
 if(enabled!==true)return null;
 for(const banner of banners){
  if(isUnverifiedPriceBanner(banner))continue;
  const imageUrl=safeHttpsUrl(banner.imageUrl||banner.image);
  if(!imageUrl)continue;
  const image=new URL(imageUrl);
  if(image.port||!(image.hostname==='images.unsplash.com'||(image.hostname==='xakkmdhjsfajsgqbeqdt.supabase.co'&&/^\/storage\/v1\/(object|render\/image)\/public\//.test(image.pathname))))continue;
  const link=banner.linkUrl;
  let target=null;
  if(link==='/satici-ol')target={view:'seller'};
  if(typeof link==='string'&&/^\/c\/[A-Za-z0-9_-]{1,128}$/.test(link)){
   const category=categories.find(c=>c.slug===link.slice(3));if(category)target={view:'categories',key:category.key};
  }
  if(!target)continue;
  const label=(value,limit)=>typeof value==='string'?value.trim().slice(0,limit):'';
  return {imageUrl,alt:label(banner.alt,200)||label(banner.title,200),title:label(banner.title,200),buttonText:label(banner.buttonText,100)||'Keşfet',target};
 }
 return null;
}
function openCmsHeroTarget(target){
 if(target.view==='seller'){openSeller()}
 else if(target.view==='categories'){selectCat(target.key);go('categories')}
 else go('deals');
}
function renderBanners(){
 const supplied=state.banners.filter(b=>b.type==='home_hero'&&b.visibility?.[innerWidth<=900?'mobile':'desktop']!==false&&!isUnverifiedPriceBanner(b));
 const {main,side}=selectHeroProducts(state.products,supplied,state.settings.homeHeader||{});
 const frame=$('heroMainImg').parentElement,tag=frame.querySelector('.hero-photo-tag'),mainImg=$('heroMainImg'),sideImg=$('heroSideImg'),deal=sideImg.closest('.hero-deal-card'),content=deal.children[1],badge=content.querySelector('.prod-badge');
 const bannerText=supplied.find(b=>b.subtitle||b.title);
 document.querySelector('.hero-flagship .hero-sub').textContent=bannerText?.subtitle||bannerText?.title||'Ürünleri, fiyat geçmişini ve mağazaları keşfet.';
 mainImg.hidden=!main?.img;if(main?.img)mainImg.src=main.img.replace(/&amp;/g,'&');else mainImg.removeAttribute('src');
 mainImg.alt=main?.title||'';tag.children[0].textContent=main?.title||'Henüz ürün yok';tag.children[1].textContent='';
 frame.onclick=()=>main?openDetail(main.id):go('categories');
 const cta=document.querySelector('.hero-flagship .hero-cta .btn-white'),cms=resolveCmsHeroBanner(supplied,state.categories,state.settings.homeHeader?.useCmsHeroImageLink);
 cta.textContent=cms?.buttonText||'Ürünleri Keşfet';cta.onclick=()=>cms?openCmsHeroTarget(cms.target):go('search');
 if(cms){mainImg.hidden=false;mainImg.src=cms.imageUrl;mainImg.alt=cms.alt;tag.children[0].textContent=cms.title;tag.children[1].textContent='';frame.onclick=()=>openCmsHeroTarget(cms.target)}

 sideImg.hidden=!side?.img;if(side?.img)sideImg.src=side.img.replace(/&amp;/g,'&');else sideImg.removeAttribute('src');
 sideImg.alt=side?.title||'';badge.hidden=true;badge.style.display='none';badge.textContent='';
 content.children[1].textContent=side?.title||'Henüz ürün yok';content.querySelector('.price-now').textContent=side?fmt(side.price):'—';content.querySelector('.price-old').textContent='';content.querySelector('.price-old').hidden=true;
 const buy=content.querySelector('button');buy.disabled=!side||side.stock<=0;buy.onclick=e=>{e.stopPropagation();if(side)addToCart(side.id,buy)};
 deal.onclick=()=>side?openDetail(side.id):go('categories');
 document.querySelector('.hero-ai-mini div[style*="white-space"]').textContent=state.recommendations?.available===true?'Katalogda stil araması':'Gerçek katalogdan ürün ara';
 renderMobileCarousel(main,side);
}
function renderMobileCarousel(main,side){
 const h=state.settings.homeHeader||{},section=$('mobileHeroCarousel'),car=$('car'),dots=$('dots');
 if(!section||!car||!dots)return;
 const fallback=h.showHero===undefined&&!Array.isArray(h.webWidgetOrder)&&h.useCmsHeroImageLink!==true&&h.showFeaturedProducts!==false;
 const available=[main,side,...state.products].filter(p=>p&&p.stock>0&&Number.isFinite(p.price)&&p.price>=0);
 const items=[...new Map(available.map(p=>[p.realId,p])).values()].slice(0,3);
 section.hidden=!fallback||!items.length;
 document.querySelector('#view-home').classList.toggle('source-carousel-ready',!section.hidden);
 if(section.hidden){car.replaceChildren();dots.replaceChildren();return}
 car.innerHTML=items.map((p,i)=>`<button class="cs" type="button" data-promo-id="${p.id}" onclick="openDetail(${p.id})"><span><small>Popitry · Seçki</small><b>Öne çıkan</b><small>${escHTML(p.title)}</small></span>${p.img?`<img src="${p.img}" alt="">`:''}</button>`).join('');
 dots.innerHTML=items.map((_,i)=>`<button type="button" aria-label="Vitrin ${i+1}" aria-current="${i===0?'true':'false'}" onclick="selectMobilePromo(${i})"><i class="${i===0?'on':''}"></i></button>`).join('');
 car.onscroll=()=>{const active=Math.round(car.scrollLeft/Math.max(1,car.clientWidth));[...dots.children].forEach((b,i)=>{b.setAttribute('aria-current',String(i===active));b.firstElementChild?.classList.toggle('on',i===active)})};
 car.onkeydown=e=>{if(!['ArrowRight','ArrowLeft'].includes(e.key))return;e.preventDefault();selectMobilePromo(Math.round(car.scrollLeft/Math.max(1,car.clientWidth))+(e.key==='ArrowRight'?1:-1))};
}
function selectMobilePromo(index){const car=$('car');if(!car)return;const i=Math.max(0,Math.min(index,car.children.length-1));car.scrollTo({left:i*car.clientWidth,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});[...$('dots').children].forEach((b,j)=>{b.setAttribute('aria-current',String(j===i));b.firstElementChild?.classList.toggle('on',j===i)})}
let searchMode='products',searchRefreshState='idle';
function matchingProducts(q){
 const {max,query,invalidBudget}=parseCatalogBudget(norm(q));
 if(invalidBudget)return [];
 const words=catalogTokens([query]);
 return state.products.filter(p=>p.price<=max&&words.every(w=>norm([p.title,p.cat,p.sub,p.store,p.sku,productBrand(p),...p.tags].join(' ')).includes(w)));
}
function productBrand(p){const brand=typeof p?.brand==='string'&&p.brand.trim()?p.brand:p?.attributes?.brand;return typeof brand==='string'?brand.trim().slice(0,100):''}
function categoryParentMap(categories){return new Map(categories.filter(c=>c&&c.id!=null&&String(c.id)!=='').map(c=>[String(c.id),c]))}
function categoryAncestorIds(id,index){const ids=[],seen=new Set();let next=id==null?'':String(id);while(next&&index.has(next)&&!seen.has(next)){seen.add(next);ids.push(next);const p=index.get(next).parentId;next=p==null?'':String(p)}return ids}
function categoryMatchesIn(p,c,categories){if(!p||!c)return false;const index=categoryParentMap(categories),id=String(c.id);return [p.catId,p.subId].some(key=>key!=null&&(String(key)===id||categoryAncestorIds(key,index).includes(id)))}
function searchFilterSelection(){
 const get=k=>$(k)?.value||'';
 return {category:get('searchCategory'),brand:get('searchBrand'),store:get('searchStore'),min:get('searchMin'),max:get('searchMax'),stock:!!$('searchInStock')?.checked,sale:!!$('searchSale')?.checked,sort:get('searchSort')};
}
function filterSearchProducts(products,filters,categories){
 const min=filters.min===''?0:Number(filters.min),max=filters.max===''?Infinity:Number(filters.max);
 if(!Number.isFinite(min)||min<0||Number.isNaN(max)||max<0||min>max)return {items:[],invalid:true};
 const category=categories.find(c=>c.id===filters.category);
 let items=products.filter(p=>Number.isFinite(p.price)&&p.price>=min&&p.price<=max&&(!filters.category||category&&categoryMatchesIn(p,category,categories))&&(!filters.brand||productBrand(p)===filters.brand)&&(!filters.store||p.storeId===filters.store)&&(!filters.stock||p.stock>0)&&!filters.sale);
 if(filters.sort==='low')items.sort((a,b)=>a.price-b.price);if(filters.sort==='high')items.sort((a,b)=>b.price-a.price);if(filters.sort==='rating')items.sort((a,b)=>(b.reviewCount>0?b.rating:-1)-(a.reviewCount>0?a.rating:-1)||b.reviewCount-a.reviewCount);if(filters.sort==='name')items.sort((a,b)=>a.title.localeCompare(b.title,'tr'));
 return {items,invalid:false};
}
function refreshSearchOptions(){
 const opts=(id,items,placeholder)=>{const el=$(id),value=el.value;el.replaceChildren(new Option(placeholder,''),...items.map(([key,label])=>new Option(label,key)));if(items.some(([key])=>key===value))el.value=value};
 opts('searchCategory',categoryTreeRows(state.categories).map(({c,depth})=>[c.id,(depth?'› '.repeat(Math.min(depth,5)):'')+c.name]),'Tüm kategoriler');
 opts('searchBrand',[...new Set(state.products.map(productBrand).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'tr')).map(x=>[x,x]),'Tüm markalar');
 opts('searchStore',state.stores.filter(st=>state.products.some(p=>p.storeId===st.id)).map(st=>[st.id,st.name]),'Tüm mağazalar');
}
function renderSearchApplied(f){
 const chips=[];for(const [key,id,label] of [['category','searchCategory','Kategori'],['brand','searchBrand','Marka'],['store','searchStore','Mağaza'],['min','searchMin','En az'],['max','searchMax','En çok']])if(f[key]!==''){const el=$(id),value=el.tagName==='SELECT'?el.selectedOptions[0]?.textContent:fmt(Number(f[key]));chips.push([id,label+': '+value])}
 if(f.stock)chips.push(['searchInStock','Stokta']);if(f.sale)chips.push(['searchSale','Kampanya doğrulanmadı']);
 $('searchFilterCount').textContent=chips.length?'('+chips.length+')':'';
 $('searchApplied').replaceChildren(...chips.map(([id,label])=>{const button=document.createElement('button');button.className='chip';button.type='button';button.textContent=label+' ×';button.setAttribute('aria-label',label+' filtresini kaldır');button.onclick=()=>{const el=$(id);if(el.type==='checkbox')el.checked=false;else el.value='';applySearchFilters()};return button}));
}
function clearSearchFilters(){for(const key of ['searchCategory','searchBrand','searchStore','searchMin','searchMax'])$(key).value='';for(const key of ['searchInStock','searchSale'])$(key).checked=false;$('searchSort').value='';applySearchFilters()}
let searchFilterReturn=null;
function toggleSearchFilters(force){
 const panel=$('searchFilters'),show=typeof force==='boolean'?force:!panel.open;if(show){if(searchMode!=='products'||panel.open)return;searchFilterReturn=document.activeElement;panel.hidden=false;panel.showModal();$('searchFilterToggle').setAttribute('aria-expanded','true');$('searchFilterClose').focus({preventScroll:true})}else if(panel.open){panel.close();finishSearchFilters()}
}
function finishSearchFilters(){$('searchFilterToggle').setAttribute('aria-expanded','false');searchFilterReturn?.focus({preventScroll:true});searchFilterReturn=null}
function bindSearchFilters(){const panel=$('searchFilters');panel.addEventListener('close',finishSearchFilters);panel.addEventListener('cancel',e=>{e.preventDefault();toggleSearchFilters(false)});panel.addEventListener('click',e=>{if(e.target===panel){const r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)toggleSearchFilters(false)}})}
function applySearchFilters(){find($('searchInput').value.trim())}
function searchEmpty(q,filtered,invalid){const message=invalid?'Fiyat aralığının üst sınırı alt sınırdan küçük olamaz.':q?'Aramana uygun ürün bulunamadı.':'Bu katalogda filtrelere uygun ürün yok.';return `<div class="search-empty"><span aria-hidden="true">⌕</span><b>${escHTML(message)}</b><p>Aramanı değiştir veya filtreleri temizleyerek yeniden dene.</p>${filtered||invalid?'<button class="btn-secondary" onclick="clearSearchFilters()">Filtreleri temizle</button>':''}<button class="btn-primary" onclick="clearSearchFilters();runSmartSearch('')">Tümünü göster</button></div>`}
function find(q){
 const list=matchingProducts(q),query=norm(q),budget=parseCatalogBudget(norm(q));refreshSearchOptions();
 const cats=state.categories.filter(c=>!query||norm(c.name).includes(query));
 const stores=state.stores.filter(st=>!query||norm(st.name+' '+(st.description||'')).includes(query));
 let html='',count=0,invalid=false;const f=searchFilterSelection(),filtered=!!(f.category||f.brand||f.store||f.min||f.max||f.stock||f.sale);
 if(searchMode==='products'){
  const result=filterSearchProducts(list,f,state.categories);invalid=result.invalid||budget.invalidBudget;count=result.items.length;html=result.items.map(p=>cardHTML(p)).join('');renderSearchApplied(f);$('searchSheetCount').textContent=count?' · '+count:'';
 }else if(searchMode==='categories'){count=cats.length;html=cats.map(c=>`<button class="search-entity" onclick="go('categories');selectCat(${c.key})">${categoryImage(c)}<span><b>${escHTML(c.name)}</b><small>${c.count} ürün</small></span></button>`).join('')
 }else{count=stores.length;html=stores.map(st=>`<button class="search-entity" onclick="selectStore(${state.stores.indexOf(st)})"><span class="search-store-avatar">${escHTML(st.name?.slice(0,2)||'P')}</span><span><b>${escHTML(st.name)}</b><small>${state.products.filter(p=>p.storeId===st.id).length} ürün</small></span></button>`).join('')}
 $('searchAiBubble').textContent=invalid?'Fiyat aralığını kontrol et.':(q&&!count?'Sonuç yok; farklı bir kelime ile ara.':'Gerçek katalog')+(searchMode==='products'&&Number.isFinite(budget.max)&&!budget.invalidBudget?' · Ürün başına katalog fiyatı en fazla '+fmt(budget.max):'');
 $('searchCount').textContent=count+' sonuç';$('searchResults').innerHTML=html||(searchMode==='products'?searchEmpty(q,filtered,invalid):'<div class="search-empty"><b>Sonuç yok.</b><p>Farklı bir arama yapabilirsin.</p></div>');
 const productMode=searchMode==='products';if(!productMode&&$('searchFilters').open)toggleSearchFilters(false);$('searchFilters').hidden=!productMode;$('searchApplied').hidden=!productMode;$('searchResultsActions').hidden=!productMode;$('view-search').classList.toggle('search-entities',!productMode);$('searchResults').dataset.layout='grid';
}
async function refreshSearchCatalog(){
 if(searchRefreshState==='loading')return;const status=$('searchStatus');searchRefreshState='loading';$('searchRefresh').disabled=true;status.hidden=false;status.textContent='Katalog güncelleniyor…';status.dataset.kind='loading';
 try{await catalog(true);renderPublic();find($('searchInput').value.trim());status.textContent='Katalog güncellendi.';status.dataset.kind='ok';searchRefreshState='idle'}catch{status.textContent='Katalog yenilenemedi. Son alınan sonuçlar gösteriliyor; fiyat ve stok ödeme öncesinde doğrulanır.';status.dataset.kind='error';searchRefreshState='error'}finally{$('searchRefresh').disabled=false}
}
function setSearchMode(mode){if(!['products','stores','categories'].includes(mode))return;searchMode=mode;document.querySelectorAll('[data-search-mode]').forEach(b=>{b.classList.toggle('active',b.dataset.searchMode===mode);b.setAttribute('aria-pressed',String(b.dataset.searchMode===mode))});find($('searchInput').value.trim())}
function normalizedSearchQuery(q){return String(q||'').slice(0,500)}
function updateSearchHistory(){if(history.state?.popitrySearch)history.replaceState({...history.state,query:$('searchInput').value},'','#search')}
function restoreSearch(q,h={}){searchReturnState=h?.origin||searchReturnState||{view:'home'};$('searchInput').value=normalizedSearchQuery(q);showView('search');find($('searchInput').value.trim());if(!history.state?.popitrySearch)history.replaceState({popitrySearch:true,query:$('searchInput').value,origin:{view:'home'},internal:false},'','#search')}
function runSmartSearch(q){
 closeSpotlight();if($('searchStatus').dataset.kind==='ok')$('searchStatus').hidden=true;const wasSearch=currentView==='search';const query=normalizedSearchQuery(q);
 if(!wasSearch&&!restoringDiscovery){searchReturnState=discoverySnapshot();history.pushState({popitrySearch:true,query,origin:searchReturnState,internal:true},'','#search')}
 $('searchInput').value=query;showView('search');if(!wasSearch)setSearchMode('products');else find(query.trim());updateSearchHistory();$('searchInput').focus({preventScroll:true})
}
function searchBack(){const h=history.state||{};if(h.popitrySearch&&h.internal){history.back();return}const snapshot=searchReturnState||{view:'home'};searchReturnState=null;restoreDiscoveryView(snapshot)}
function openSpotlight(){runSmartSearch(currentView==='home'?$('homeSearch').value:$('searchInput').value)}
function closeSpotlight(){$('spotModal')?.classList.remove('open')}
function renderSpotlight(q){runSmartSearch(q)}

function syncStoreUI(){
 const st=state.store;$('sourceStoreTitle').textContent=st?.name||'Mağazalar';$('sourceStoreFollow').disabled=!st;if(!st){$('storeHeroTitle').textContent='Mağazalar';$('storeHeroDesc').textContent='Yayımlanmış mağaza yok.';$('storeAvatar').replaceChildren();$('storeHeroImgs').replaceChildren();$('storeFollowerCount').textContent='—';$('storeProdCountKpi').textContent='—';$('storeFollowBtn').disabled=true;$('storeProducts').innerHTML=empty();return}
 $('storeFollowBtn').disabled=false;$('storeHeroTitle').textContent=st.name;$('storeHeroDesc').textContent=st.description||'Mağaza açıklaması henüz eklenmemiş.';const avatar=$('storeAvatar');avatar.replaceChildren();const logo=safeHttpsUrl(st.logo);if(logo){const img=document.createElement('img');img.src=logo;img.alt=st.name+' logosu';avatar.append(img)}else avatar.textContent=st.name.slice(0,2).toUpperCase();$('storeFollowerCount').textContent=Number.isSafeInteger(state.followerCounts[st.id])?String(state.followerCounts[st.id]):'—';updateFollowUI();
 const ps=state.products.filter(p=>p.storeId===st.id);$('storeProdCountKpi').textContent=ps.length;const cover=safeHttpsUrl(st.coverImage);$('storeHeroImgs').innerHTML=cover?`<img class="store-cover" src="${escHTML(cover)}" alt="${escHTML(st.name)} mağaza kapağı">`:ps.slice(0,3).filter(p=>p.img).map(p=>`<img src="${p.img}" alt="${escHTML(p.title)}">`).join('');
 filterStoreProds(currentStoreFilter);
}
function filterStoreProds(mode,button){
 currentStoreFilter=mode;if(button){button.parentNode.querySelectorAll('.chip').forEach(b=>b.classList.toggle('active',b===button))}
 const q=norm($('storeSearchInput').value);let list=state.products.filter(p=>p.storeId===state.store?.id&&(!q||norm(p.title).includes(q)));
 if(mode==='sale')list=[];if(mode==='top')list.sort((a,b)=>b.rating-a.rating);const sort=$('storeSort')?.value;if(sort==='low')list.sort((a,b)=>a.price-b.price);if(sort==='high')list.sort((a,b)=>b.price-a.price);
 const grid=$('storeProducts');grid.innerHTML=list.map(p=>cardHTML(p)).join('')||empty(mode==='sale'?'Doğrulanmış indirim kampanyası bulunmuyor.':'Ürün bulunamadı.');
}
// Account bookmarks never authorize a login. The Mağazam tab remains an explicit choice.
function openAccountOverview(){if(!closeAuth())return;setAccTab('overview');go('profile');if(location.hash!=='#profile')history.replaceState(null,'','#profile')}
function openSeller(){go('profile');setAccTab('seller')}
function isFollowing(storeId){return state.follows.some(f=>f.storeId===storeId)}
function updateFollowUI(){
 const id=state.store?.id;
 if($('sourceStoreFollow'))$('sourceStoreFollow').textContent=id&&privateRead.follows&&isFollowing(id)?'Takip Ediliyor':'Takip Et';
 if($('storeFollowBtn')){$('storeFollowBtn').textContent=id&&privateRead.follows&&isFollowing(id)?'Takip Ediliyor':'Takip Et';$('storeFollowBtn').classList.toggle('active',!!(id&&privateRead.follows&&isFollowing(id)))}
 document.querySelectorAll('[data-follow-index]').forEach(b=>{const store=state.stores[Number(b.dataset.followIndex)];if(store)b.textContent=privateRead.follows&&isFollowing(store.id)?'Takipten çıkar':'Takip et'});
}
async function loadFollowerCount(storeId){
 if(!storeId)return;
 try{const r=await request('store-follows/count/'+encodeURIComponent(storeId));if(!Number.isSafeInteger(r.count)||r.count<0||r.storeId!==storeId)throw Error('Takipçi sayısı doğrulanamadı.');state.followerCounts[storeId]=r.count}
 catch{delete state.followerCounts[storeId]}
 if(state.store?.id===storeId&&$('storeFollowerCount'))$('storeFollowerCount').textContent=Number.isSafeInteger(state.followerCounts[storeId])?String(state.followerCounts[storeId]):'—';
 document.querySelectorAll('[data-follow-count]').forEach(el=>{if(state.stores[Number(el.dataset.followCount)]?.id===storeId)el.textContent=Number.isSafeInteger(state.followerCounts[storeId])?state.followerCounts[storeId]+' takipçi':'Takipçi sayısı alınamadı.'});
}
async function changeStoreFollow(index){
 const store=state.stores[Number(index)];if(!store)return;
 if(!requireAuth(()=>{go('store');openStorePicker();changeStoreFollow(index)}))return;
 await task(async()=>{await syncFollows();const remove=isFollowing(store.id);
 if(remove)await request('store-follows/'+encodeURIComponent(store.id),'DELETE');else await request('store-follows','POST',{storeId:store.id});
 await syncFollows();await loadFollowerCount(store.id);toast(remove?'Mağaza takipten çıkarıldı.':'Mağaza takip edildi.')})
}
function toggleStoreFollow(){if(!state.store)return toast('Önce mağaza seç.');return changeStoreFollow(state.stores.findIndex(s=>s.id===state.store.id))}

function toggleCompare(id){const n=state.compare.indexOf(id);if(n>=0)state.compare.splice(n,1);else if(state.compare.length<3)state.compare.push(id);else return toast('En fazla 3 ürün');syncCompareBar();renderPublic()}
function clearCompare(){state.compare=[];syncCompareBar();renderPublic()}
function renderPublic(){renderBanners();renderCategories();renderHomeProducts();filterDeals(currentDealFilter);syncStoreUI();renderFavorites();renderRecent();updateBadge();syncCompareBar();if(currentView==='search')find($('searchInput').value.trim());if(currentView==='reels')rxOpen()}
async function toggleFav(id){
 const p=P5(id);if(!p)return;if(preview)return toast('Önizlemede favoriler değiştirilemez.');if(maintenanceNotice)return toast(maintenanceNotice.message);if(state.settings?.commerce?.wishlistEnabled===false)return toast('Favoriler şu anda kapalı.');
 const updateView=()=>{renderPublic();document.querySelectorAll('button.fav-dot').forEach(b=>{if(b.getAttribute('onclick')?.includes('toggleFav('+id+')')){b.classList.toggle('saved',state.favorites.includes(id));b.setAttribute('aria-pressed',String(state.favorites.includes(id)))}});if(currentView==='detail')$('detFavBtn').setAttribute('aria-pressed',String(state.favorites.includes(activeDetailId)));if(currentView==='profile')renderAccount()};
 if(!token){const result=changeGuestFavorite(id);if(result.limit)return toast('Bu cihazda en fazla 200 favori tutulabilir.');if(!result.changed)return;updateView();return toast((result.remove?'Favorilerden çıkarıldı':'Favorilere eklendi')+(result.persistent?' · Bu cihazda':' · Yalnızca bu oturumda'))}
 await task(async()=>{const session=token;await syncFavorites();if(!token||token!==session)return;const remove=state.favorites.includes(id);if(remove)await request('wishlist/items/'+encodeURIComponent(p.realId),'DELETE');else await request('wishlist/items','POST',{productId:p.realId});if(!token||token!==session)return;await syncFavorites();if(!token||token!==session)return;updateView();toast(remove?'Favorilerden çıkarıldı':'Favorilere eklendi')})
}
async function addToCart(id,button,amount=1,variant=null){
 const p=P5(id);if(!p||p.stock<=0||variant&&!(Number(variant.stock)>0))return toast('Ürün stokta yok.');
 if(p.variants.length&&!variant){openDetail(id);toast('Ürün seçeneğini belirle.');return}
 if(!requireAuth(()=>addToCart(id,button,amount,variant)))return;
 return task(async()=>{const n=Math.min(99,p.stock,variant?Number(variant.stock):Infinity,Math.max(1,Math.floor(Number(amount)||1)));await request('cart/items','POST',{productId:p.realId,quantity:n,color:variant?.color||'',size:variant?.size||''});await syncCart();coupon='';quote=null;homeFeed();if(currentView==='cart')await renderCart();if(button?.isConnected){const old=button.textContent;button.classList.add('added');button.textContent='Eklendi ✓';setTimeout(()=>{button.classList.remove('added');button.textContent=old},850)}toast('Sepete eklendi');return true})
}
async function addAllFavsToCart(selected=state.favorites.slice()){if(!requireAuth(()=>addAllFavsToCart(selected)))return;const items=selected.map(P5).filter(p=>p&&p.stock>0&&!p.variants.length);if(!items.length)return toast('Sepete eklenebilecek seçeneksiz favori bulunamadı.');await task(async()=>{for(const p of items){await request('cart/items','POST',{productId:p.realId,quantity:1,color:'',size:''})}await syncCart();await renderCart();toast('Stokta ve seçeneksiz favoriler sepete eklendi. Seçenekli ürünleri ayrı ekle.')})}
function addAiBundle(){if(!aiSelection.length)return toast('Önce katalogdan ürün seç.');if(!requireAuth(()=>addAiBundle()))return;return task(async()=>{let count=0;for(const id of aiSelection){const p=P5(id);if(!p||p.stock<=0||p.variants.length)continue;await request('cart/items','POST',{productId:p.realId,quantity:1,color:'',size:''});count++}await syncCart();homeFeed();toast(count?count+' seçeneksiz ürün sepete eklendi.':'Seçenekli ürünleri ayrı ayrı sepete ekle.')})}
function stateName(s){return ({pending:'Bekliyor',confirmed:'Onaylandı',processing:'Hazırlanıyor',paid:'Ödendi',shipped:'Kargoda',delivered:'Teslim edildi',cancelled:'İptal edildi',refunded:'İade edildi',requested:'Talep alındı',approved:'Onaylandı',rejected:'Reddedildi'})[s]||String(s||'—')}
function stage(s){return ['delivered'].includes(s)?3:s==='shipped'?2:['processing','confirmed','paid'].includes(s)?1:0}
function totals(rows,discount=0,free=false){
 const c=state.settings?.commerce||{},ship=c.shippingZones?.find(z=>z.countries.includes('TR'))?.methods.find(m=>m.enabled!==false&&m.code==='standard');
 const rules=c.taxProfiles?.find(t=>t.countryCode==='TR')?.rules||[];const rate=Number((rules.find(r=>r.isDefault)||rules[0])?.rate);
 if(!ship||!Number.isFinite(rate)||rate<0||rate>100)throw Error('Kargo ve vergi ayarları alınamadı.');
 const sub=rows.reduce((s,r)=>s+r.unit*r.quantity,0),shipping=ship.freeShippingThreshold>0&&sub>=cents(ship.freeShippingThreshold)?0:cents(ship.price);
 const tax=Math.round((sub-(free?0:discount))*(rate>1?rate/100:rate));return {sub,shipping,tax,discount,total:sub+shipping+tax-discount}
}
function cartRows(){return state.cart.map(row=>{
 const p=productFromServer(row.productId),v=p?.variants.find(x=>(x.color||'')===(row.color||'')&&(x.size||'')===(row.size||''));
 const valid=p&&(!p.variants.length||v)&&Number(row.quantity)<=Math.min(99,p.stock,v?.stock??Infinity);
 return {...row,unit:valid?cents(v?.price??p.price):null,p}
})}
// This adapter is intentionally COD-only: orders/create rejects all other methods.
function checkoutMoney(minor){return Number.isSafeInteger(minor)?'₺'+(minor/100).toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2}):'—'}
function checkoutPaymentReadiness(methods,total){
 const matches=Array.isArray(methods)?methods.filter(m=>m?.id==='cash_on_delivery'):[];
 const method=matches.length===1?matches[0]:null;
 const limit=method?.maxOrderTotal;
 if(!Number.isSafeInteger(total)||total<=0)return {ok:false,message:'Sipariş tutarı doğrulanamadı.'};
 if(!method||method.enabled!==true||method.mode!=='manual'||method.status!=='ready'||typeof limit!=='number'||!Number.isFinite(limit)||limit<0||!Number.isSafeInteger(Math.round(limit*100)))return {ok:false,message:'Kapıda ödeme şu anda kullanılamıyor. Kart ve cüzdanla ödeme bu siteye bağlı değil.'};
 if(limit>0&&total>Math.round(limit*100))return {ok:false,message:'Sipariş tutarı kapıda ödeme üst sınırını aşıyor.'};
 return {ok:true,message:'Ödeme teslimatta alınır. Son tutar sipariş sırasında sunucuda doğrulanır.'};
}
async function calculate(){
 await catalog(true);await syncCart();const rows=cartRows();
 if(!rows.length||rows.some(r=>!Number.isSafeInteger(r.unit)||r.unit<0))return {rows};
 const items=rows.map(({productId,quantity,color,size})=>({productId,quantity,color,size}));let sum=totals(rows);
 if(coupon){const d=await request('coupons/validate','POST',{items,code:coupon,shippingCharge:sum.shipping/100,currency:'TRY'});if(!d.valid||cents(d.subtotal)!==sum.sub)throw Error('Kupon tutarı sepetle uyuşmuyor.');sum=totals(rows,cents(d.discountAmount),d.discountType==='free_shipping')}
 const payment=checkoutPaymentReadiness((await request('payments/methods')).methods,sum.total);
 return {rows,items,sum,coupon,ok:payment.ok,payment}
}
function renderCart(bill){
 const rows=cartRows(),count=rows.reduce((n,i)=>n+Number(i.quantity||0),0),signed=!!state.user,readable=signed&&privateRead.cart;
 $('cartHeader').textContent=!signed?'Sepetim':readable?'Sepetim ('+count+')':'Sepetim (—)';
 const reset=message=>{for(const k of ['subTotal','discTotal','shipTotal','grandTotal'])$(k).textContent='—';$('cartShipGoal').textContent=message;$('cartShipBar').style.width='0%';$('couponQuickPill').textContent='Kupon kodu';if(!signed)$('couponInput').value=''};
 const controls=(enabled,checkout=enabled)=>{for(const k of ['couponQuickPill','couponInput','couponApplyButton'])$(k).disabled=!enabled;$('cartCheckoutButton').disabled=!checkout};
 if(!readable){reset(signed?'Sepet verisi doğrulanamadı.':'Teslimat adresine göre hesaplanır');controls(false,!preview&&signed&&rows.length>0);$('cartItems').innerHTML=signed?empty('Sepet bilgisi alınamadı. Yeniden dene.'):'<div style="padding:26px;text-align:center;color:var(--muted)">Sepetini görüntülemek için giriş yap.<br><button class="btn-primary" onclick="requireAuth(()=>go(\'cart\'),{explicit:true})">Giriş yap</button></div>';$('cartSuggestions').innerHTML=state.products.slice(0,4).map(p=>cardHTML(p)).join('');return}
 $('cartItems').innerHTML=rows.length?rows.map(r=>`<div class="cart-item"><div class="cart-thumb"><img src="${r.p?.img||safeImage(r.imageUrl)}" alt=""></div><div><div style="font-weight:550;font-size:13.5px;">${escHTML(r.p?.title||r.title)} </div><div style="font-size:11px;color:var(--muted);">${escHTML([r.storeName,r.color,r.size].filter(Boolean).join(' · '))}</div></div><div class="stepper"><button onclick="changeQty(${r.ui},-1)">−</button><span>${Number(r.quantity)}</span><button onclick="changeQty(${r.ui},1)">+</button></div><strong style="font-size:14px;font-weight:600;">${r.unit===null?'Stok veya seçenek değişti':fmt(r.unit*r.quantity/100)}</strong><button class="btn-secondary btn-sm" onclick="removeCart(${r.ui})">Sil</button></div>`).join(''):empty('Sepetiniz boş.');
 let sum=bill?.sum;if(!sum&&rows.length&&rows.every(r=>Number.isSafeInteger(r.unit)&&r.unit>=0))try{sum=totals(rows)}catch{}
 if(sum&&['sub','discount','shipping','tax','total'].some(k=>!Number.isSafeInteger(sum[k])||sum[k]<0))sum=null;
 reset(rows.length?'Teslimat ve vergi, onayda hesaplanır':'Sepet boş.');
 controls(!preview&&rows.length>0&&!!sum);
 if(sum&&rows.length){$('subTotal').textContent=fmt(sum.sub/100);$('discTotal').textContent=fmt(-sum.discount/100);$('shipTotal').textContent='Tahmini '+fmt(sum.shipping/100);$('grandTotal').textContent=fmt(sum.total/100);$('cartShipGoal').textContent='Tahmini vergi '+fmt(sum.tax/100)+' · Son tutar sipariş sırasında sunucuda doğrulanır';$('cartShipBar').style.width=sum.shipping===0?'100%':'0%'}
 $('cartSuggestions').innerHTML=state.products.filter(p=>!state.cart.some(c=>c.productId===p.realId)).slice(0,4).map(p=>cardHTML(p)).join('');
 $('couponQuickPill').textContent=coupon?'Kupon: '+coupon:'Kupon kodu';
}
async function changeQty(id,delta){const row=state.cart.find(r=>r.ui===id);if(!row)return;await task(async()=>{const n=Number(row.quantity)+delta;if(n<=0)await request('cart/items/'+encodeURIComponent(row.id),'DELETE');else await request('cart/items/'+encodeURIComponent(row.id),'PUT',{quantity:n});coupon='';quote=null;await syncCart();renderCart();homeFeed()})}
function removeCart(id){const row=state.cart.find(r=>r.ui===id);if(!row)return;task(async()=>{await request('cart/items/'+encodeURIComponent(row.id),'DELETE');coupon='';quote=null;await syncCart();renderCart();homeFeed()})}
async function applyCoupon(){if(!requireAuth(()=>go('cart')))return;await task(async()=>{coupon=$('couponInput').value.trim();try{quote=await calculate();if(!quote.sum)throw Error('Sepet tutarı doğrulanamadı.');renderCart(quote);toast(coupon?'Kupon sunucuda doğrulandı.':'Kupon kaldırıldı.')}catch(err){coupon='';quote=null;renderCart();throw err}})}
function closeCheckoutModal(){const dialog=$('checkoutModal');if(dialog?.open){dialog.close();quote=null}}
async function openCheckoutModal(){if(!requireAuth(()=>openCheckoutModal()))return;if(busy)return toast('Sepet güncelleniyor. Lütfen tekrar dene.');await task(async()=>{quote=await calculate();await syncAddresses();if(!quote.rows.length)return toast('Sepetiniz boş.');if(!quote.sum||!quote.payment)return toast('Stok veya sipariş tutarı doğrulanamadı.');
 const addr=state.addresses.filter(a=>a.countryCode==='TR');if(!addr.length){go('profile');setAccTab('addresses');return toast('Önce teslimat adresi ekle.')}
 if(!addr.some(a=>a.id===selectedAddress))selectedAddress=addr[0].id;
 $('chkAddrList').innerHTML=addr.map((a,i)=>`<button type="button" class="checkout-address ${a.id===selectedAddress?'active':''}" aria-pressed="${a.id===selectedAddress}" onclick="selectCheckoutAddress(${i})"><span><strong>${escHTML(a.title||'Adres')}</strong><small>${escHTML([a.addressLine,a.district,a.city].filter(Boolean).join(' · '))}</small></span><span class="checkout-selection" aria-hidden="true"></span></button>`).join('');
 $('chkCardList').innerHTML=`<div class="checkout-method checkout-cod ${quote.ok?'checkout-cod-active':''}" aria-label="${quote.ok?'Kapıda ödeme seçili':'Kapıda ödeme kullanılamıyor'}"><span class="checkout-method-icon checkout-cash-icon" aria-hidden="true">₺</span><div><strong>Kapıda ödeme</strong><small>${quote.ok?'Teslimatta tahsilat':'Kullanılamıyor'}</small></div><span class="${quote.ok?'checkout-selection checkout-selected':'checkout-method-status'}" aria-hidden="true">${quote.ok?'✓':'Kapalı'}</span></div>`;
 $('checkoutBackendNotice').textContent=quote.payment.message;
 $('checkoutBackendNotice').classList.toggle('checkout-notice-error',!quote.ok);
 $('chkShipOpts').textContent='Standart kargo · '+checkoutMoney(quote.sum.shipping);
 $('chkSummaryMeta').textContent=quote.rows.reduce((n,r)=>n+Number(r.quantity),0)+' ürün · TRY';
 $('chkFinalTotal').textContent=checkoutMoney(quote.sum.total);
 $('checkoutBreakdown').textContent='Ürünler '+checkoutMoney(quote.sum.sub)+' · Kargo '+checkoutMoney(quote.sum.shipping)+' · Vergi '+checkoutMoney(quote.sum.tax)+(quote.sum.discount?' · İndirim '+checkoutMoney(quote.sum.discount):'');
 $('checkoutConfirm').disabled=!quote.ok;
 $('checkoutConfirm').textContent=quote.ok?'Kapıda ödemeli siparişi onayla':'Ödeme yöntemi kullanılamıyor';
 $('checkoutModal').querySelector('details').open=false;
 if(!$('checkoutModal').open)$('checkoutModal').showModal();
 })}
function selectCheckoutAddress(index){const a=state.addresses.filter(a=>a.countryCode==='TR')[index];if(!a)return;selectedAddress=a.id;document.querySelectorAll('#chkAddrList .checkout-address').forEach((b,i)=>{b.classList.toggle('active',i===index);b.setAttribute('aria-pressed',String(i===index))})}
async function confirmCheckout(){if(!requireAuth(null))return;await task(async()=>{if(!$('checkoutModal').open||!quote?.ok||!selectedAddress)throw Error('Siparişi yeniden kontrol et.');
 const button=$('checkoutConfirm');button.disabled=true;
 try{
  const expected={items:quote.items,sum:quote.sum,coupon:quote.coupon};const addressId=selectedAddress;const now=await calculate();
  if(!$('checkoutModal').open||!quote?.ok)return;
  if(!now.ok||JSON.stringify({items:now.items,sum:now.sum,coupon:now.coupon})!==JSON.stringify(expected)){quote=null;closeCheckoutModal();renderCart(now);throw Error('Sepet değişti. Güncel tutarı tekrar kontrol et.')}
  if(selectedAddress!==addressId)throw Error('Teslimat adresi değişti. Güncel seçimi tekrar kontrol et.');
  const addr=state.addresses.find(a=>a.id===addressId&&a.countryCode==='TR');if(!addr)throw Error('Teslimat adresi doğrulanamadı.');
  if(!confirm(checkoutMoney(now.sum.total)+' tutarında kapıda ödemeli sipariş oluşturulsun mu?'))return;
  quote=null;
  try{const data=await request('orders/create','POST',{items:now.items,addressId:addr.id,countryCode:'TR',shippingMethod:'standard',currency:'TRY',paymentMethod:'cash_on_delivery',couponCode:now.coupon});if(!data.order?.id)throw Error('Sipariş kimliği dönmedi.');coupon='';await syncCart();await syncOrders();closeCheckoutModal();showView('profile');setAccTab('orders');toast('Sipariş '+data.order.orderNumber+' oluşturuldu. Ödeme teslimatta yapılır.')}catch(err){closeCheckoutModal();throw Error(err.message+' Yeniden denemeden önce siparişlerini kontrol et.')}
 }finally{if($('checkoutModal').open)button.disabled=!quote?.ok}
 })}
function setAccTab(tab){if(tab==='seller'){if(bridgeFeature())return showBridgeSellerAuth('login');if(preview||new URLSearchParams(location.search).get('preview')==='mercury'||location.origin!=='https://popitry-plus.popitrycompny.workers.dev'){toast('Görsel önizlemede satıcı paneli açılmaz.');return;}if(authSubmitting||!closeAuth())return;window.PopitrySellerWorkspace.open(Boolean(state.user&&state.user.role==='customer'),state.settings.commerce?.sellerRegistrationEnabled!==false);if(location.hash!=='#magazam')history.replaceState(null,'','#magazam');enterSellerAuth('login');return;}if(bridgeAuthKind!==null)closeAuth();if(window.PopitrySellerWorkspace)PopitrySellerWorkspace.suspend();resetSellerAuth();if(location.hash==='#magazam')history.replaceState(null,'',location.pathname+location.search);if(!state.user&&tab==='collection'){go('favorites');return;}if(!state.user&&tab!=='overview'){requireAuth(()=>setAccTab(tab));return;}activeAccTab=tab;document.querySelectorAll('#accMenu .acc-nav-item').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));renderAccount();if(tab==='seller')window.scrollTo(0,0)}
function openProfileIdentity(){if(!state.user){showAuth('login');return;}setAccTab('settings');}
function accountInput(name,placeholder,type='text',value='',more=''){return `<input class="field-input" name="${name}" type="${type}" placeholder="${escHTML(placeholder)}" value="${escHTML(value)}" ${more}>`}
function accountAuthPayload(kind,raw){
 const data=raw||{},email=String(data.email||'').trim().toLowerCase(),password=String(data.password||'');
 const validEmail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&email.length<=254;
 if(kind==='reset'){
  const token=String(data.token||'').trim(),newPassword=String(data.newPassword||'');
  if(token.length<20||token.length>256||newPassword.length<8||newPassword.length>256||newPassword!==String(data.confirmPassword||''))throw Error('Kod ve yeni şifreyi kontrol edin; şifreler aynı olmalı.');
  return {token,newPassword};
 }
 if(!validEmail)throw Error('Geçerli bir e-posta adresi girin.');
 if(kind==='forgot')return {email};
 if(kind==='login'){if(!password||password.length>256)throw Error('Şifreni kontrol et.');return {email,password};}
 if(kind==='register'){
  const name=String(data.name||'').trim();
  if(name.length<2||name.length>120||password.length<8||password.length>256||password!==String(data.confirmPassword||''))throw Error('Adını ve şifreni kontrol et. Şifreler aynı ve en az 8 karakter olmalı.');
  return {name,email,password};
 }
 throw Error('Geçersiz hesap işlemi.');
}
function authField(name,label,type='text',extra=''){
 const secret=type==='password',icon=secret?'<path d="M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/>':type==='email'?'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>':name==='name'?'<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>':'<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>';
 return '<div class="pw-auth-field"><label for="pw-auth-'+name+'">'+escHTML(label)+'</label><span class="pw-auth-input-wrap"><svg class="pw-auth-field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">'+icon+'</svg>'+accountInput(name,label,type,'',extra+' id="pw-auth-'+name+'" aria-label="'+escHTML(label)+'"')+(secret?'<button class="pw-auth-toggle" type="button" aria-pressed="false" aria-label="'+escHTML(label)+' göster" onclick="toggleAccountPassword(this)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg></button>':'')+'</span></div>';
}
function toggleAccountPassword(button){
 const field=button.closest('.pw-auth-input-wrap')?.querySelector('input');if(!field)return;const visible=field.type==='password';field.type=visible?'text':'password';button.setAttribute('aria-pressed',String(visible));button.setAttribute('aria-label',field.getAttribute('aria-label')+(visible?' gizle':' göster'));
}
function accountRoleChoices(seller,sellerClosed){
 const icon=(type)=>'<span class="pw-role-icon '+type+'" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round">'+(type==='customer'?'<path d="M5 8h14l2 13H3L5 8zM8 9V6a4 4 0 0 1 8 0v3"/>':'<path d="M3 10 5 3h14l2 7M3 10v2a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0v-2M5 14v7h14v-7M10 21v-5h4v5"/>')+'</svg></span>';
 const choice=(type,selected,title,desc,disabled=false)=>'<button type="button" class="pw-auth-type '+(selected?'is-selected':'')+'" aria-pressed="'+selected+'" '+(disabled?'disabled':'onclick="showAuth(\'register\',\''+type+'\')"')+'>'+icon(type)+'<strong>'+title+'</strong><p>'+desc+'</p><span class="'+(selected?'pw-auth-selected':'pw-auth-choice')+'">'+(selected?'✓ Seçili':disabled?'Kayıt kapalı':'○ Seç')+'</span></button>';
 return '<div class="pw-auth-types" aria-label="Hesap türünü seç">'+choice('customer',!seller,'Kullanıcı ol','Ürün satın al, favorilerini kaydet ve siparişlerini takip et.')+choice('seller',seller,'Satıcı ol','Mağazanı aç, ürünlerini sergile ve satış yap.',sellerClosed)+'</div>';
}
function accountAuthMarkup(kind='login',role='customer'){
 const register=kind==='register',forgot=kind==='forgot',reset=kind==='reset',login=!register&&!forgot&&!reset,sellerClosed=bridgeFeature()?!sellerRegistrationAllowed():state.settings.commerce?.sellerRegistrationEnabled===false;
 const heading=login?'Mağazanı yönetmek ve alışverişe devam etmek için giriş yap.':register?'Hesabını oluştur ve hemen başlayalım.':forgot?'Şifreni sıfırlamak için e-posta adresini gir.':'E-postana ulaşan kodla yeni şifreni belirle.';
 const email=authField('email','E-posta adresi','email','required maxlength="254" autocomplete="username"');
 const pass=authField('password','Şifre','password','required maxlength="256" autocomplete="'+(register?'new-password':'current-password')+'" '+(register?'minlength="8"':''));
 const confirm=authField('confirmPassword','Şifreyi tekrar gir','password','required minlength="8" maxlength="256" autocomplete="new-password"');
 const choices=accountRoleChoices(false,sellerClosed);
 const top='<button type="button" class="pw-auth-back" aria-label="'+(login?'Giriş ekranını kapat':'Girişe dön')+'" onclick="'+(login?'closeAuth()':'showAuth(\'login\')')+'">‹</button>';
 return '<section class="pw-auth" aria-label="'+(register?'Kayıt ol':login?'Giriş yap':'Şifre sıfırlama')+'"><header class="pw-auth-head">'+top+'<h2 id="accountAuthTitle">popitry</h2><p>'+heading+'</p></header><p id="accountAuthMessage" class="pw-auth-message" role="alert" aria-live="assertive"></p>'+
 (login?'<div class="pw-auth-role-switch" aria-label="Hesap türü"><span>Kullanıcı</span><button type="button" onclick="showSellerAuth(\'login\')">Satıcı</button></div><div class="pw-auth-methods" aria-label="Giriş yöntemi"><span>✉ &nbsp; E-posta</span><button type="button" disabled>Telefon</button></div><p class="pw-auth-muted">Telefon ile giriş henüz kullanılamıyor.</p><form id="accountLogin">'+email+pass+'<div class="pw-auth-options"><label class="pw-auth-remember"><input type="checkbox" disabled> Beni hatırla <small>Henüz kullanılamıyor</small></label><button type="button" class="pw-auth-link pw-auth-forgot" onclick="showAuth(\'forgot\')">Şifremi unuttum?</button></div><button class="pw-auth-primary" type="submit">Giriş Yap</button></form><div class="pw-auth-divider">veya</div><button class="pw-auth-social" type="button" disabled>Apple ile giriş · Henüz kullanılamıyor</button><p class="pw-auth-footer">Hesabın yok mu? <button class="pw-auth-link" type="button" onclick="showAuth(\'register\')">Hemen Kayıt Ol</button></p>':
 (register?'<h3>Hesap türünü seç</h3><p class="pw-auth-subtitle">İhtiyacına en uygun seçeneği belirle.</p>'+choices+'<h3>Bilgilerini gir</h3><p class="pw-auth-subtitle">Hesap bilgilerini doldurarak devam et.</p>':'')+('<form id="authSpecial" data-kind="'+(register?'register':forgot?'forgot':'reset')+'">'+(register?authField('name','Ad soyad','text','required minlength="2" maxlength="120" autocomplete="name"')+email+pass+confirm:forgot?email:authField('token','Sıfırlama kodu','text','required minlength="20" maxlength="256" autocomplete="one-time-code"')+authField('newPassword','Yeni şifre','password','required minlength="8" maxlength="256" autocomplete="new-password"')+confirm)+'<button class="pw-auth-primary" type="submit">'+(register?'Devam Et':forgot?'Sıfırlama kodu iste':'Şifreni yenile')+'</button></form>')+'<p class="pw-auth-footer">'+(register?'Zaten hesabın var mı? ':'')+'<button class="pw-auth-link" type="button" onclick="showAuth(\'login\')">Giriş Yap</button></p>')+
 '<div class="pw-auth-brand-footer">popitry company</div></section>';
}
function renderAccount(){
 const d=state,u=d.user;
 $('view-profile').dataset.accountState=u?'authenticated':'guest';
 if(!u){activeAccTab='overview';document.querySelectorAll('#accMenu .acc-nav-item').forEach(b=>b.classList.toggle('active',b.dataset.tab==='overview'));}

 for(const [key,value] of [['sourceProfileInitial',(u?.name||'P').slice(0,2).toUpperCase()],['sourceProfileName',u?.name||'Misafir'],['sourceProfileEmail',u?.email||''],['sourceOrderCount',u&&privateRead.orders?d.orders.length:'—'],['sourceFavCount',!u&&!preview||u&&privateRead.favorites?d.favorites.length:'—']])$(key).textContent=value;
 for(const [id,value] of [['accDisplayName',u?.name||'Misafir Kullanıcı'],['accDisplayEmail',u?.email||''],['accAvatar',(u?.name||'Misafir').slice(0,2).toUpperCase()],['accOrderCount',u&&privateRead.orders?d.orders.length:'—'],['accAddrCount',u&&privateRead.addresses?d.addresses.length:'—'],['accCardCount','—'],['accAlertCount',u&&privateRead.alerts?d.alerts.length:'—'],['accFavCount',u&&privateRead.favorites?d.favorites.length:'—'],['statOrders',u&&privateRead.orders?d.orders.length:'—'],['statFavs',u&&privateRead.favorites?d.favorites.length:'—'],['statPoints',u&&d.wallet?d.wallet.loyaltyPoints:'—'],['statAlerts',u&&privateRead.alerts?d.alerts.length:'—']]){if($(id))$(id).textContent=value}
 const box=$('accContent');
 if(!u){
  box.innerHTML='<section class="pw-guest-card"><h2>Misafir hesabın</h2><p>Alışverişe devam edebilirsin. Favorilerini bu cihazda giriş yapmadan kaydedebilirsin. Siparişler, hesap favorileri ve kayıtlı adresler için profilinden hesabına geçebilirsin.</p><nav class="pw-guest-discovery" aria-label="Misafir keşif bağlantıları"><a href="#search" onclick="runSmartSearch(\'\');return false">Ürünleri keşfet →</a><a href="#favorites" onclick="go(\'favorites\');return false">Bu cihazdaki favorilerim</a></nav></section>';return
 }
 if(activeAccTab==='overview'){
  const w=privateRead.wallet?d.wallet:null,activeOrd=d.orders.find(o=>['pending','confirmed','processing','shipped'].includes(o.status));
  box.innerHTML=`<div class="wallet-pass"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;position:relative;z-index:1;"><div><div style="font-size:11.5px;color:rgba(255,255,255,0.68);letter-spacing:0.04em;text-transform:uppercase;">popitry+ puan cüzdanı</div><div style="font-size:30px;font-weight:650;letter-spacing:-0.03em;margin-top:4px;">${w?escHTML(w.loyaltyPoints):'—'} <span style="font-size:15px;font-weight:450;color:rgba(255,255,255,0.72);">puan</span></div><div style="font-size:12px;color:rgba(255,255,255,0.72);margin-top:3px;">${w?escHTML(fmt(w.balance)+' '+w.currency+' bakiye'):'Cüzdan kaydı bulunamadı.'}</div></div><button class="btn-white" style="padding:8px 13px;font-size:12px;" onclick="setAccTab('cards')">Cüzdanım</button></div></div>${activeOrd?`<div class="ios-group-title">Aktif Sipariş</div>${orderCard(activeOrd,d.orders.indexOf(activeOrd))}`:empty('Aktif siparişin bulunmuyor.')}<div class="surface ai-glow-card" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;"><div><div style="font-size:13.5px;font-weight:600;">Sana Özel</div><div style="font-size:12px;color:var(--muted);">Gerçek katalogdan ürünleri keşfet.</div></div><button class="btn-primary btn-sm" onclick="go('reels')">Sana Özel'i aç</button></div>`;return
 }
 if(activeAccTab==='orders'){
  box.innerHTML='<div class="ios-group-title">Siparişlerim ('+d.orders.length+')</div>'+(!privateRead.orders?empty('Sipariş bilgisi alınamadı. Yeniden dene.'):d.orders.length?d.orders.map(orderCard).join(''):empty('Henüz gerçek siparişiniz bulunmuyor.'));return
 }
 if(activeAccTab==='addresses'){
  box.innerHTML=`<div class="ios-group-title">Kayıtlı Adresler</div><div class="ios-group">${d.addresses.map((a,i)=>`<div class="ios-row"><div><div class="ios-row-title">${escHTML(a.title)} ${a.isDefault?'<span class="status-pill ok">Varsayılan</span>':''}</div><div class="ios-row-sub">${escHTML([a.addressLine,a.district,a.city].join(' · '))}</div></div><div style="display:flex;gap:6px;">${!a.isDefault?`<button class="btn-secondary btn-sm" onclick="setDefaultAddr(${i})">Seç</button>`:''}<button class="btn-danger" onclick="deleteAddr(${i})">Sil</button></div></div>`).join('')||empty('Kayıtlı adres yok.')}</div><div class="surface"><div style="font-size:14px;font-weight:600;margin-bottom:10px;">Yeni Adres Ekle</div><form id="addressForm"><div class="field-grid" style="margin-bottom:10px">${accountInput('title','Başlık (Ev, İş...)','text','','required')}${accountInput('fullName','Ad soyad','text',u.name,'required')}${accountInput('phone','Telefon','tel',u.phone||'','required')}${accountInput('addressLine','Açık adres','text','','required')}${accountInput('district','İlçe','text','','required')}${accountInput('city','İl','text','','required')}${accountInput('postalCode','Posta kodu','text','','required pattern="[0-9]{5}"')}</div><button class="btn-primary btn-sm">Adresi Kaydet</button></form></div>`;return
 }
 if(activeAccTab==='cards'){
  box.innerHTML=`<div class="ios-group-title">popitry+ Cüzdan</div><div class="wallet-pass"><div>${d.wallet?fmt(d.wallet.balance)+' '+escHTML(d.wallet.currency):'Cüzdan kaydı bulunamadı.'}</div><div>${d.wallet?escHTML(d.wallet.loyaltyPoints)+' puan':'—'}</div></div><div class="surface"><b>Ödeme yöntemleri</b><div id="paymentMethods">Yükleniyor…</div></div>`;
  request('payments/methods').then(x=>{if($('paymentMethods'))$('paymentMethods').innerHTML=validArray(x,'methods').map(m=>`<div class="ios-row"><div>${escHTML(m.label||m.id)}</div><span class="status-pill ${m.enabled?'ok':''}">${m.enabled?'Etkin':'Etkin değil'}</span></div>`).join('')}).catch(err=>{if($('paymentMethods'))$('paymentMethods').textContent=err.message});return
 }
 if(activeAccTab==='collection'){
  const ps=d.products.filter(p=>d.favorites.includes(p.id));box.innerHTML='<div class="ios-group-title">Favorilerim ('+ps.length+')</div><div class="prod-grid-3">'+(ps.map(p=>cardHTML(p)).join('')||empty('Henüz favori eklemediniz.'))+'</div>';return
 }
 if(activeAccTab==='alerts'){
  box.innerHTML='<div class="ios-group-title">Fiyat Alarmları</div><div class="ios-group">'+(!privateRead.alerts?empty('Fiyat alarmı bilgisi alınamadı. Yeniden dene.'):d.alerts.length?d.alerts.map((a,i)=>{const p=productFromServer(a.productId);return `<div class="ios-row"><div style="display:flex;align-items:center;gap:10px;">${p?.img?`<img src="${p.img}" style="width:42px;height:42px;border-radius:10px;object-fit:cover;">`:''}<div><div class="ios-row-title"${p?` onclick="openDetail(${p.id})"`:''}>${escHTML(p?.title||'Ürün artık katalogda değil')}</div><div class="ios-row-sub">Hedef ${fmt(a.targetPrice)}${p?' · Güncel '+fmt(p.price):''}</div><div class="ios-row-sub">${a.triggeredAt?'Fiyat düştü: '+fmt(a.triggeredPrice)+' · '+escHTML(new Date(a.triggeredAt).toLocaleDateString('tr-TR')):'Fiyat hedefinin altına inmesi bekleniyor.'}</div></div></div><button class="btn-danger" onclick="removePriceAlert(${i})">Kaldır</button></div>`}).join(''):empty('Kayıtlı fiyat alarmın yok.'))+'</div><p style="color:var(--muted);font-size:12px">Alarmlar bu ekranda takip edilir. Harici bildirim gönderilmez.</p>';return
 }
 box.innerHTML=`<div class="ios-group-title">Profil Bilgileri</div><div class="surface" style="margin-bottom:14px;"><form id="profileForm"><div class="field-grid" style="margin-bottom:10px;">${accountInput('name','Ad Soyad','text',u.name,'required minlength="2"')}${accountInput('email','E-posta','email',u.email,'readonly')}${accountInput('phone','Telefon','tel',u.phone||'')}</div><button class="btn-primary btn-sm">Bilgileri Kaydet</button></form></div><div class="surface"><form id="passwordForm"><b>Şifre değiştir</b><div class="field-grid" style="margin:10px 0;">${accountInput('currentPassword','Mevcut şifre','password','','required autocomplete="current-password"')}${accountInput('newPassword','Yeni şifre','password','','required minlength="8" autocomplete="new-password"')}</div><button class="btn-primary btn-sm">Şifreyi Güncelle</button></form></div><div class="ios-group-title">Tercihler</div><div class="ios-group"><div class="ios-row"><div><div class="ios-row-title">Koyu Görünüm</div></div><button class="ios-switch ${document.body.classList.contains('dark')?'on':''}" onclick="toggleTheme();renderAccount()"></button></div></div><button class="btn-danger" onclick="logout()">Çıkış Yap</button>`;
}
function orderCard(o,index){
 const st=stage(o.status),active=!['cancelled','refunded'].includes(o.status);
 return `<div class="surface" style="margin-bottom:12px;"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;"><div><strong style="font-size:15px;font-weight:600;">#${escHTML(o.orderNumber||o.id)}</strong> <span style="font-size:12px;color:var(--muted);margin-left:6px;">${escHTML(o.createdAt?new Date(o.createdAt).toLocaleDateString('tr-TR'):'')}</span></div><span class="status-pill ${o.status==='delivered'?'ok':'info'}">${escHTML(stateName(o.status))}</span></div><div style="font-size:13px;color:var(--ink-2);margin-top:6px;">${(o.items||[]).map(i=>`${Number(i.quantity)}× ${escHTML(i.name)}`).join(', ')}</div>${active?`<div class="track-steps">${STAGES.map((label,i)=>`<div class="track-step ${i<st?'done':i===st?'now':''}"><div class="track-dot">${i<st?'✓':i+1}</div><span>${label}</span></div>`).join('')}</div>`:''}<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding-top:10px;border-top:1px solid var(--hairline);"><strong style="font-size:15px;font-weight:600;">${fmt(o.total)}</strong><div style="display:flex;gap:6px;flex-wrap:wrap;"><button class="btn-secondary btn-sm" onclick="showReceipt(${index})">Sipariş Özeti</button><button class="btn-secondary btn-sm" onclick="reorder(${index})">Tekrar Al</button><button class="btn-secondary btn-sm" onclick="orderSupport(${index})">Destek / İade</button></div></div></div>`;
}
function showReceipt(index){const o=state.orders[index];if(!o)return;$('receiptBody').innerHTML=`<strong>#${escHTML(o.orderNumber||o.id)}</strong><p>${escHTML(stateName(o.status))} · ${escHTML(stateName(o.paymentStatus))}</p>${(o.items||[]).map(i=>`<div class="ios-row"><span>${escHTML(i.name)} × ${Number(i.quantity)}</span><b>${fmt(i.total)}</b></div>`).join('')}<b>Toplam: ${fmt(o.total)}</b>`;$('receiptModal').style.zIndex='500';$('receiptModal').classList.add('open')}
function reorder(index){const o=state.orders[index];if(!o)return;task(async()=>{for(const i of o.items||[]){const p=productFromServer(i.productId||i.product?.id||i.product);if(!p||p.stock<=0||p.variants.length)continue;await request('cart/items','POST',{productId:p.realId,quantity:Math.min(99,Number(i.quantity)||1),color:'',size:''})}await syncCart();go('cart');toast('Satışta olan seçeneksiz ürünler sepete eklendi.')})}
function orderSupport(index){
 const o=state.orders[index];if(!o)return;
 $('accContent').innerHTML=`<div class="ios-group-title">Sipariş #${escHTML(o.orderNumber||o.id)} destek</div><div class="surface"><form id="supportForm" data-order="${index}"><div class="field-grid">${accountInput('subject','Konu','text','','required minlength="4"')}${accountInput('description','Açıklama','text','','required minlength="10"')}</div><button class="btn-primary btn-sm">Destek talebi oluştur</button></form></div>${['delivered','shipped'].includes(o.status)?`<div class="surface"><form id="returnForm" data-order="${index}"><select class="field-input" name="item" required>${(o.items||[]).map((i,j)=>`<option value="${j}">${escHTML(i.name)}</option>`).join('')}</select>${accountInput('reason','İade nedeni','text','','required minlength="3"')}${accountInput('quantity','Adet','number','1','required min="1"')}<button class="btn-primary btn-sm">İade talebi oluştur</button></form></div>`:''}<button class="btn-secondary" onclick="setAccTab('orders')">Geri</button>`;
}
let bridgeAuthKind=null;
function bridgeFeature(){return window.PopitrySellerWorkspace?.handoffEnabled?.()===true;}
function sellerRegistrationAllowed(){return state.settings.commerce?.sellerRegistrationEnabled===true;}
function sellerBridgeMarkup(kind){
 const register=kind==='register';
 const email=authField('email','E-posta adresi','email','required maxlength="254" autocomplete="username"');
 const pass=authField('password','Şifre','password','required maxlength="256" autocomplete="'+(register?'new-password':'current-password')+'" '+(register?'minlength="8"':''));
 const fields=register?authField('name','Ad soyad','text','required minlength="2" maxlength="120" autocomplete="name"')+authField('storeName','Mağaza adı','text','required minlength="2" maxlength="120"')+authField('phone','Telefon (isteğe bağlı)','tel','maxlength="40" autocomplete="tel"')+email+pass+authField('confirmPassword','Şifreyi tekrar gir','password','required minlength="8" maxlength="256" autocomplete="new-password"'):email+pass;
 const head='<section class="pw-auth pw-seller-inline-card" aria-label="Satıcı hesabı"><header class="pw-auth-head"><button type="button" class="pw-auth-back" aria-label="Hesabıma dön" onclick="openAccountOverview()">‹</button><h2>popitry</h2><p>'+ (register?'Hesabını oluştur ve hemen başlayalım.':'Mağazanı yönetmek ve alışverişe devam etmek için giriş yap.')+'</p></header><p id="accountAuthMessage" class="pw-auth-message" role="alert" aria-live="assertive">Satıcı bağlantısı doğrulanıyor…</p>';
 const selector=register?'<h3>Hesap türünü seç</h3><p class="pw-auth-subtitle">İhtiyacına en uygun seçeneği belirle.</p>'+accountRoleChoices(true,false)+'<h3>Bilgilerini gir</h3><p class="pw-auth-subtitle">Hesap bilgilerini doldurarak devam et.</p>':'<div class="pw-auth-role-switch" aria-label="Hesap türü"><button type="button" onclick="showAuth(\'login\')">Kullanıcı</button><span>Satıcı</span></div><div class="pw-auth-methods" aria-label="Giriş yöntemi"><span>✉ &nbsp; E-posta</span><button type="button" disabled>Telefon</button></div><p class="pw-auth-muted">Telefon ile giriş henüz kullanılamıyor.</p>';
 const options=register?'':'<div class="pw-auth-options"><label class="pw-auth-remember"><input type="checkbox" disabled> Beni hatırla <small>Henüz kullanılamıyor</small></label><button type="button" class="pw-auth-link pw-auth-forgot" disabled>Şifremi unuttum? · Henüz kullanılamıyor</button></div>';
 const footer=register?'Zaten hesabın var mı? <button type="button" class="pw-auth-link" onclick="showBridgeSellerAuth(\'login\')">Giriş Yap</button>':sellerRegistrationAllowed()?'Hesabın yok mu? <button type="button" class="pw-auth-link" onclick="showBridgeSellerAuth(\'register\')">Hemen Kayıt Ol</button>':'Yeni satıcı kayıtları kapalı.';
 return head+selector+'<form id="sellerBridgeForm" data-kind="'+kind+'"><fieldset id="sellerBridgeFields" class="pw-seller-bridge-fields" disabled>'+fields+options+'<button class="pw-auth-primary" type="submit">'+(register?'Devam Et':'Giriş Yap')+'</button></fieldset></form><button type="button" id="sellerBridgeRetry" class="pw-auth-link" hidden onclick="showBridgeSellerAuth(\''+kind+'\')">Bağlantıyı yeniden doğrula</button>'+(register?'':'<div class="pw-auth-divider">veya</div><button class="pw-auth-social" type="button" disabled>Apple ile giriş · Henüz kullanılamıyor</button>')+'<p class="pw-auth-footer">'+footer+'</p><div class="pw-auth-brand-footer">popitry company</div></section>';
}
function onSellerBridge(value){
 const phase=value.phase;
 if(['authenticated','pending'].includes(phase)){
  bridgeAuthKind=null;afterAuth=null;closeAuth(true);resetSellerAuth();toast(phase==='pending'?'Satıcı hesabınız onay bekliyor.':'Satıcı paneliniz açıldı.');return;
 }
 if(phase==='signed-out'){
  const visibleSeller=currentView==='profile'&&window.PopitrySellerWorkspace?.mode()==='seller';
  window.PopitrySellerWorkspace?.leave();
  if(visibleSeller)openAccountOverview();
  return;
 }
 if(bridgeAuthKind===null||!$('sellerInlineEntry')?.isConnected)return;
 const form=$('sellerBridgeForm'),fields=$('sellerBridgeFields'),msg=$('accountAuthMessage'),retry=$('sellerBridgeRetry');
 if(!form||!fields||!msg||!retry)return;
 const ready=phase==='ready'&&(bridgeAuthKind!=='register'||value.registrationEnabled===true&&sellerRegistrationAllowed());
 fields.disabled=!ready;retry.hidden=phase!=='failed';
 if(!ready)form.querySelectorAll('input').forEach(input=>input.value='');
 msg.textContent=value.message||(phase==='ready'?(ready?'':'Satıcı kayıtları kapalı.'):phase==='issuing'?'Satıcı hesabı doğrulanıyor…':phase==='ticket'?'Satıcı paneli oturumu açılıyor…':'Satıcı bağlantısı doğrulanıyor…');
}
function showBridgeSellerAuth(kind='login'){
 if(authSubmitting||!bridgeFeature()||!window.PopitrySellerWorkspace.handoffAllowed()){toast('Bu ekranda ortak satıcı girişi desteklenmiyor.');return;}
 if(!['login','register'].includes(kind))return;
 if(kind==='register'&&!sellerRegistrationAllowed()){toast('Satıcı kayıtları kapalı.');return;}
 closeAuth(true);afterAuth=null;bridgeAuthKind=kind;
 go('profile');if(location.hash!=='#magazam')history.replaceState(null,'','#magazam');
 const entry=document.createElement('dialog');entry.id='sellerInlineEntry';entry.setAttribute('aria-label',kind==='register'?'Satıcı kaydı':'Satıcı girişi');entry.innerHTML=sellerBridgeMarkup(kind);entry.addEventListener('cancel',event=>{event.preventDefault();openAccountOverview()});
 if(!window.PopitrySellerWorkspace.openHandoff(onSellerBridge,entry)){bridgeAuthKind=null;toast('Satıcı bağlantısı açılamadı.');return;}
 if(entry.isConnected){entry.showModal();entry.querySelector('.pw-auth-back')?.focus({preventScroll:true});}
}

function showAuth(kind='login',role='customer',internal=false){
 if(authSubmitting&&!internal)return;if(preview){toast('Önizlemede hesap işlemleri kapalıdır.');return;}
 const dialog=$('accountAuthDialog'),body=$('accountAuthBody');if(!dialog||!body)return;
 if(!['register','forgot','reset','login'].includes(kind))kind='login';if(role==='seller'&&['login','register'].includes(kind)&&bridgeFeature())return showBridgeSellerAuth(kind);if(role==='seller'&&kind==='register'){if(state.settings.commerce?.sellerRegistrationEnabled===false)return toast('Satıcı kayıtları kapalı.');return showSellerAuth('register');}if(bridgeAuthKind!==null){bridgeAuthKind=null;window.PopitrySellerWorkspace.cancelHandoff();if(location.hash==='#magazam')history.replaceState(null,'',location.pathname+location.search);}
 body.innerHTML=accountAuthMarkup(kind,role);document.body.classList.add('pw-auth-dialog-open');if(!dialog.open)dialog.showModal();dialog.scrollTop=0;body.querySelector('.pw-auth-back')?.focus({preventScroll:true});
}
function closeAuth(force=false){if(authSubmitting&&!force)return false;if(bridgeAuthKind!==null){bridgeAuthKind=null;if(!force){window.PopitrySellerWorkspace.cancelHandoff();if(location.hash==='#magazam')history.replaceState(null,'',location.pathname+location.search);}}const dialog=$('accountAuthDialog');if(dialog?.open)dialog.close();if($('accountAuthBody'))$('accountAuthBody').replaceChildren();document.body.classList.remove('pw-auth-dialog-open');if(!force)afterAuth=null;return true;}
$('accountAuthDialog')?.addEventListener('cancel',event=>{event.preventDefault();closeAuth()});
function resetSellerAuth(){document.body.classList.remove('pw-seller-auth-open','pw-seller-register-open');const note=document.querySelector('#pw-seller-workspace .pw-full-seller-notice');if(note&&note.textContent.includes('Hemen Kayıt Ol'))note.textContent='Giriş ve kayıt mevcut satıcı uygulamasında yapılır.';if($('pw-seller-auth-toolbar'))$('pw-seller-auth-toolbar').hidden=true;}
function expandSellerAuth(){resetSellerAuth();window.scrollTo({top:0,behavior:'instant'});}
function returnFromSellerAuth(){resetSellerAuth();setAccTab('overview');}
function showSellerAuth(kind='login'){
 if(bridgeFeature())return showBridgeSellerAuth(kind);
 if(authSubmitting||preview||new URLSearchParams(location.search).get('preview')==='mercury'||location.origin!=='https://popitry-plus.popitrycompny.workers.dev')return;
 if(kind==='register'&&state.settings.commerce?.sellerRegistrationEnabled===false)return toast('Satıcı kayıtları kapalı.');
 closeAuth();openSeller();enterSellerAuth(kind);
}
function enterSellerAuth(kind='login'){
 if(window.PopitrySellerWorkspace?.mode()!=='seller')return;
 document.body.classList.add('pw-seller-auth-open');document.body.classList.toggle('pw-seller-register-open',kind==='register');$('pw-seller-auth-toolbar').hidden=false;const note=document.querySelector('#pw-seller-workspace .pw-full-seller-notice');if(note&&kind==='register')note.textContent='Satıcı uygulamasında Hemen Kayıt Ol seçeneğiyle devam et.';window.scrollTo({top:0,behavior:'instant'});
}
async function logout(){await task(async()=>{try{await request('auth/logout','POST')}finally{clearSession();afterAuth=null;renderPublic();renderAccount();toast('Çıkış yapıldı.')}})}
function setDefaultAddr(index){const a=state.addresses[index];if(!a)return;task(async()=>{await request('addresses/'+encodeURIComponent(a.id),'PUT',{isDefault:true});await syncAddresses();renderAccount()})}
function deleteAddr(index){const a=state.addresses[index];if(!a||!confirm('Kayıtlı adres silinsin mi?'))return;task(async()=>{await request('addresses/'+encodeURIComponent(a.id),'DELETE');await syncAddresses();renderAccount()})}
async function invokeAuth(kind,data){const result=await request('auth/'+kind,'POST',{...data,scope:'customer'});if(!result.token||result.user?.role!=='customer')throw Error('Bu alan yalnızca müşteri hesabıyla kullanılabilir.');token=result.token;state.user=result.user;state.favorites=[];privateRead.favorites=false;await refreshPrivate();if(!token||state.user?.role!=='customer'||state.user.id!==result.user.id)throw Error('Oturum doğrulanamadı; yeniden giriş yapın.');const next=afterAuth;afterAuth=null;closeAuth(true);renderPublic();renderAccount();toast('Giriş yapıldı.');if(next)setTimeout(next,0)}
document.addEventListener('submit',event=>{
 const f=event.target;if(f.id==='sellerBridgeForm'){event.preventDefault();if(!bridgeFeature()||bridgeAuthKind!==f.dataset.kind||window.PopitrySellerWorkspace.handoffPhase()!=='ready')return;const data=Object.fromEntries(new FormData(f));f.querySelectorAll('input[name=password],input[name=confirmPassword]').forEach(i=>i.value='');void window.PopitrySellerWorkspace.submitHandoff(f.dataset.kind,data,sellerRegistrationAllowed());return;}const recognized=['accountLogin','authSpecial','profileForm','passwordForm','addressForm','supportForm','returnForm','aif'];if(!recognized.includes(f.id))return;
 event.preventDefault();const data=Object.fromEntries(new FormData(f));
 if(f.id==='aif'){const input=$('aiq');ask(input.value.trim());input.value='';return}
 const authForm=f.id==='accountLogin'||f.id==='authSpecial';if(authForm&&(authSubmitting||busy))return;if(authForm){authSubmitting=true;f.querySelector('[type=submit]').disabled=true;}
 const operation=task(async()=>{
  if(f.id==='accountLogin')return invokeAuth('login',accountAuthPayload('login',data));
  if(f.id==='authSpecial'){const kind=f.dataset.kind;if(kind==='register')return invokeAuth('register',accountAuthPayload(kind,data));if(kind==='forgot'){await request('auth/forgot-password','POST',accountAuthPayload(kind,data));toast('Hesap uygunsa ve e-posta hizmeti çalışıyorsa kod gönderilir. Gelen kutunu kontrol et.');showAuth('reset','customer',true);return}if(kind==='reset'){await request('auth/reset-password','POST',accountAuthPayload(kind,data));showAuth('login','customer',true);toast('Şifre yenilendi.');return}throw Error('Geçersiz hesap işlemi.')}
  if(!token)throw Error('Giriş yapman gerekiyor.');
  if(f.id==='profileForm'){const r=await request('auth/profile','PUT',{name:data.name,phone:data.phone});if(r.user?.id!==state.user.id)throw Error('Profil yanıtı doğrulanamadı.');state.user=r.user;renderAccount();toast('Profil kaydedildi.')}
  if(f.id==='passwordForm'){await request('auth/profile/password','PUT',data);clearSession();renderPublic();renderAccount();toast('Şifre değiştirildi; tekrar giriş yap.')}
  if(f.id==='addressForm'){await request('addresses','POST',{...data,countryCode:'TR'});await syncAddresses();renderAccount();toast('Adres kaydedildi.')}
  if(f.id==='supportForm'||f.id==='returnForm'){const o=state.orders[Number(f.dataset.order)];if(!o)throw Error('Sipariş bulunamadı.');if(f.id==='supportForm')await request('orders/'+encodeURIComponent(o.id)+'/disputes','POST',data);else {const item=o.items[Number(data.item)];if(!item)throw Error('Sipariş kalemi yok.');await request('orders/'+encodeURIComponent(o.id)+'/returns','POST',{orderItemId:item.id,reason:data.reason,quantity:Number(data.quantity)})}setAccTab('orders');toast('Talep sunucuya kaydedildi.')}
 });
 if(authForm)operation.finally(()=>{authSubmitting=false;if(f.isConnected)f.querySelector('[type=submit]').disabled=false;});
});
function variantFor(p){return p?.variants?.[Number(selectedVariant)]||null}
function drawBar(){const p=P5(activeDetailId);if(!p)return;const v=variantFor(p),stock=Math.max(0,Math.min(99,p.stock,v?Number(v.stock):p.stock));$('detAddBtn').disabled=stock<=0;$('detailBuyNow').disabled=stock<=0;$('detInstallmentText').nextElementSibling.textContent=stock>0?stock+' adet stokta':'Stokta yok';$('detInstallmentText').parentElement.dataset.available=String(stock>0);const total=Number(v?.price??p.price)*qty;$('detAddBtn').dataset.total=fmt(total);$('sourceBuyBtn').disabled=stock<=0;$('sourceBuyTotal').textContent=fmt(total);$('sourceBuyQty').textContent=qty;bar.innerHTML=`<div class="detail-quantity-control"><span>Adet</span><button class="btn-secondary btn-sm" data-q="-1" aria-label="Azalt" onclick="changeDetailQty(-1)" ${qty<=1?'disabled':''}>−</button><b>${qty}</b><button class="btn-secondary btn-sm" data-q="1" aria-label="Artır" onclick="changeDetailQty(1)" ${qty>=stock?'disabled':''}>+</button></div><span class="detail-quantity-total">Toplam <b>${fmt(total)}</b></span>`;const sticky=$('buybar');sticky.querySelector('[aria-label=Azalt]').disabled=qty<=1;sticky.querySelector('[aria-label=Artır]').disabled=qty>=stock;}
function changeDetailQty(delta){const p=P5(activeDetailId);if(!p)return;qty=Math.max(1,Math.min(99,p.stock,variantFor(p)?.stock??Infinity,qty+delta));drawBar()}
function updateDetailPrice(p){
 const v=variantFor(p),price=Number(v?.price??p.price);
 $('detPrice').textContent=fmt(price);$('detOld').textContent='';$('detOld').hidden=true;$('detDiscount').textContent='';$('detDiscount').hidden=true;$('detDiscount').style.display='none';
 const ship=state.settings?.commerce?.shippingZones?.find(z=>Array.isArray(z.countries)&&z.countries.includes('TR'))?.methods?.find(m=>m.enabled!==false&&m.code==='standard'&&m.currency==='TRY');
 const threshold=Number(ship?.freeShippingThreshold),fee=Number(ship?.price),min=Number(ship?.minDeliveryDays),max=Number(ship?.maxDeliveryDays);
 const heading=document.createElement('strong');heading.textContent=ship?.label||'Teslimat';const summary=document.createElement('span');summary.textContent=ship&&Number.isFinite(fee)?'Standart kargo: '+fmt(fee)+(Number.isFinite(threshold)&&threshold>0?' · '+fmt(threshold)+' üzeri ücretsiz kargo':''):'Kargo bedeli ödeme öncesi hesaplanır.';
 const days=document.createElement('span');days.textContent=ship&&min>0&&max>=min?'Tahmini teslimat: '+min+'–'+max+' gün. Adrese göre değişebilir.':'Teslimat süresi için satıcıya sor.';
 const help=document.createElement('button');help.type='button';help.className='sec-link';help.textContent='Satıcıya teslimat veya iade sor';help.onclick=()=>{$('qaInput').focus();$('qaInput').scrollIntoView({block:'center',behavior:'smooth'})};
 $('detShipping').replaceChildren(heading,summary,days,help)
}
function detailVariantChoices(p,index){
 const rows=(p?.variants||[]).map((v,i)=>({index:i,color:String(v.color??'').trim(),size:String(v.size??'').trim(),available:Number(v.stock)>0,price:Number(v.price??p.price),stock:Math.max(0,Number(v.stock)||0)})),selected=rows[index];
 const clean=(list,key)=>[...new Set(list.map(v=>v[key]).filter(Boolean))];
 const choose=(list)=>list.find(v=>v.available&&v.size===selected?.size)||list.find(v=>v.available)||list[0];
 if(!rows.length)return {rows,groups:[]};
 const color=clean(rows,'color'),size=clean(rows,'size'),groups=[];
 if(color.length&&rows.every(v=>v.color)&&rows.every(v=>v.size||!size.length)){
  groups.push({label:'Renk',choices:color.map(label=>{const v=choose(rows.filter(x=>x.color===label));return{label,index:v.index,available:v.available,active:selected?.color===label}})});
  if(size.length){const within=rows.filter(v=>v.color===selected?.color);groups.push({label:'Beden / Ölçü',choices:size.map(label=>{const v=within.find(x=>x.size===label&&x.available)||within.find(x=>x.size===label);return{label,index:v?.index??-1,available:!!v?.available,active:selected?.size===label}})})}
 }else if(size.length&&rows.every(v=>v.size)&&!color.length){groups.push({label:'Beden / Ölçü',choices:rows.map(v=>({label:v.size,index:v.index,available:v.available,active:v.index===index}))})}
 else{groups.push({label:'Ürün seçeneği',choices:rows.map(v=>({label:[v.color,v.size].filter(Boolean).join(' · ')||'Seçenek '+(v.index+1),index:v.index,available:v.available,active:v.index===index}))})}
 return{rows,groups};
}
function renderDetailVariants(p){
 const swatches=document.querySelector('#view-detail .swatches'),panel=$('detVariantChoicesCard'),listing=$('detVariantChoices');if(!swatches)return;
 const index=Number(selectedVariant),{rows,groups}=detailVariantChoices(p,index),oldFocus=document.activeElement?.dataset?.variantKey;
 $('detColorName').textContent=variantFor(p)?[variantFor(p).color,variantFor(p).size].filter(Boolean).join(' · ')||'Seçenek':'';
 if(!rows.length){swatches.innerHTML='';panel.hidden=true;listing.innerHTML='';return}
 const selectHtml='<select class="field-input detail-native-variant" aria-label="Tüm ürün seçenekleri" onchange="selectVariant(this.value)">'+rows.map(v=>'<option value="'+v.index+'"'+(v.index===index?' selected':'')+(!v.available?' disabled':'')+'>'+escHTML([v.color,v.size].filter(Boolean).join(' · ')||'Seçenek '+(v.index+1))+' · '+fmt(v.price)+' · '+v.stock+' stok</option>').join('')+'</select>';
 swatches.innerHTML=groups.map((g,gi)=>'<div class="detail-variant-group" role="group" aria-label="'+escHTML(g.label)+'"><strong>'+escHTML(g.label)+'</strong><div class="detail-variant-chips">'+g.choices.map((v,vi)=>'<button type="button" class="detail-variant-chip" data-variant-index="'+v.index+'" data-variant-key="'+gi+'-'+vi+'" aria-pressed="'+v.active+'" onclick="selectVariant('+v.index+')"'+(!v.available?' disabled':'')+'>'+escHTML(v.label)+'</button>').join('')+'</div></div>').join('')+selectHtml;
 panel.hidden=false;listing.innerHTML=rows.map(v=>'<button type="button" class="detail-variant-option" aria-pressed="'+(v.index===index)+'" onclick="selectVariant('+v.index+');jumpDetail(\'detVariantPanel\')"'+(!v.available?' disabled':'')+'><span><strong>'+escHTML([v.color,v.size].filter(Boolean).join(' · ')||'Seçenek '+(v.index+1))+'</strong><small>'+v.stock+' adet</small></span><b>'+fmt(v.price)+'</b></button>').join('');
 if(oldFocus){const next=[...swatches.querySelectorAll('[data-variant-key]')].find(b=>b.dataset.variantKey===oldFocus);next?.focus({preventScroll:true})}
}
function selectVariant(index){const p=P5(activeDetailId);if(!p?.variants?.[Number(index)]||Number(p.variants[Number(index)].stock)<=0)return;selectedVariant=Number(index);qty=1;renderDetailVariants(p);updateDetailPrice(p);drawBar()}
function addDetailToCart(){const p=P5(activeDetailId);if(p)addToCart(p.id,$('detAddBtn'),qty,variantFor(p))}
async function buyNowDetail(){const p=P5(activeDetailId),amount=qty,v=variantFor(p);if(!p)return;if(!requireAuth(()=>{openDetail(p.id);if(v)selectVariant(p.variants.indexOf(v));qty=amount;drawBar();buyNowDetail()}))return;if(await addToCart(p.id,$('detAddBtn'),amount,v))go('cart')}
function pickSwatch(){toast('Mevcut seçeneklerden renk ve beden seç.')}
function syncAlertButton(){const p=P5(activeDetailId),active=!!(p&&privateRead.alerts&&state.alerts.some(a=>a.productId===p.realId));if($('detAlertBtn')){$('detAlertBtn').classList.toggle('alert-on',active);$('detAlertBtn').setAttribute('aria-pressed',String(active));$('detAlertBtn').setAttribute('aria-label',active?'Fiyat alarmını kaldır':'Fiyat alarmı kur')}$('detAlertState').textContent=active?'Fiyat alarmın aktif · Hesabım’dan takip et.':state.user?'Fiyat düşüşlerini Hesabım’da takip etmek için alarm kur.':'Fiyat alarmı için giriş yap.'}
async function toggleDetailAlert(){
 const p=P5(activeDetailId);if(!p)return;
 if(!requireAuth(()=>{openDetail(p.id);toggleDetailAlert()}))return;
 await task(async()=>{await syncAlerts();const remove=state.alerts.some(a=>a.productId===p.realId);
 if(remove)await request('price-alerts/'+encodeURIComponent(p.realId),'DELETE');else await request('price-alerts','POST',{productId:p.realId});
 await syncAlerts();syncAlertButton();toast(remove?'Fiyat alarmı kaldırıldı.':'Fiyat alarmı kaydedildi. Durumu Hesabım’dan takip edebilirsin.')})
}
function removePriceAlert(index){const a=state.alerts[index];if(!a)return;task(async()=>{await request('price-alerts/'+encodeURIComponent(a.productId),'DELETE');await syncAlerts();renderAccount();toast('Fiyat alarmı kaldırıldı.')})}
function renderPriceHistory(id){
 const h=state.priceHistory[id],wrap=$('priceHistSvgWrap');if(!wrap)return;
 const points=Array.isArray(h?.points)?[...h.points].sort((a,b)=>new Date(a.observedAt)-new Date(b.observedAt)):[];
 const numbers=points.map(p=>Number(p.price)).filter(x=>Number.isFinite(x)&&x>=0);
 if(!numbers.length||numbers.length!==points.length){wrap.innerHTML=empty(h?.unavailable?'Fiyat gözlemleri alınamadı.':h?'Doğrulanmış fiyat geçmişi bulunamadı.':'Fiyat gözlemleri yükleniyor…');for(const k of ['phMin','phAvg','phMax'])$(k).textContent='—';$('priceVerdict').textContent=h?.unavailable?'Veri alınamadı':h?'Fiyat geçmişi yok':'Yükleniyor';$('detailHistoryNote').textContent='Yalnızca kaydedilen fiyatlar gösterilir; kampanya indiriminin kanıtı değildir.';return}
 const min=Math.min(...numbers),max=Math.max(...numbers),avg=numbers.reduce((a,b)=>a+b,0)/numbers.length,W=360,H=85,pad=8,span=Math.max(1,max-min);
 const dates=points.map(x=>new Date(x.observedAt).getTime());const range=Math.max(1,dates.at(-1)-dates[0]);
 const coords=numbers.map((v,i)=>[points.length===1?W/2:pad+(dates[i]-dates[0])/range*(W-2*pad),max===min?H/2:pad+(1-(v-min)/span)*(H-2*pad)]);
 const path=coords.map(([x,y],i)=>(i?'L':'M')+x.toFixed(1)+','+y.toFixed(1)).join(' '),last=coords.at(-1);
 const dateText=escHTML(new Date(points.at(-1).observedAt).toLocaleDateString('tr-TR'));
 wrap.innerHTML=points.length===1?`<div class="price-first-observation"><span>İlk kayıt · ${dateText}</span><strong>${fmt(numbers[0])}</strong><small>Henüz fiyat eğilimi oluşturacak ikinci kayıt yok.</small></div>`:`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${numbers.length} kaydedilmiş fiyat gözlemi" style="width:100%;height:85px;display:block;"><path d="${path}" fill="none" stroke="#0071e3" stroke-width="2" stroke-linejoin="round"/>${coords.map(([x,y],i)=>`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i===coords.length-1?4:2}" fill="#0071e3"/>`).join('')}</svg><div class="detail-price-dates">${escHTML(new Date(points[0].observedAt).toLocaleDateString('tr-TR'))} – ${dateText} · ${points.length} gerçek gözlem</div>`;
 $('phMin').textContent=fmt(min);$('phAvg').textContent=fmt(avg);$('phMax').textContent=fmt(max);$('priceVerdict').textContent=points.length===1?'İlk gözlem':'Kaydedilen gözlemler';$('detailHistoryNote').textContent=points.length+' kayıt · Son kayıt '+dateText+' · Kampanya indirimi kanıtı değildir.';
}
function specLabel(value){const key=String(value??'').trim(),labels={brand:'Marka',waterproof:'Suya dayanıklılık',color:'Renk',size:'Beden / Ölçü',material:'Malzeme',weight:'Ağırlık',capacity:'Kapasite',power:'Güç',connectivity:'Bağlantı',battery:'Pil',model:'Model',dimensions:'Boyutlar',warranty:'Garanti',compatibility:'Uyumluluk',voltage:'Voltaj',bluetooth:'Bluetooth'};return labels[key.toLowerCase()]||key}
function specValue(value){if(value===true)return 'Evet';if(value===false)return 'Hayır';return value}
function renderSpecs(id){const p=P5(id),raw=p?.specs?.length?p.specs:Object.entries(p?.attributes||{}).filter(([k,v])=>typeof v==='string'||typeof v==='number'||typeof v==='boolean');const rows=raw.map(x=>Array.isArray(x)?x:[x.name||x.key,x.value]).filter(x=>x[0]&&x[1]!==undefined);
 $('detSpecs').innerHTML=(specsExpanded?rows:rows.slice(0,4)).map(([k,v])=>`<div style="display:flex;justify-content:space-between;padding:9px 12px;border-radius:11px;background:var(--bg);font-size:12.5px;"><span style="color:var(--muted)">${escHTML(specLabel(k))}</span><strong style="font-weight:550;">${escHTML(specValue(v))}</strong></div>`).join('')||empty('Satıcı tarafından teknik bilgi eklenmemiş.');
 $('specToggleBtn').textContent=specsExpanded?'Daralt':'Tümünü Göster ('+rows.length+')';
}
function detailHighlights(p){
 const rows=Array.isArray(p.specs)&&p.specs.length?p.specs:Object.entries(p.attributes||{});
 return rows.filter(row=>row&&typeof row==='object').map(row=>Array.isArray(row)?row:[row.name||row.key,row.value]).filter(([key,value])=>typeof key==='string'&&key.trim()&&['string','number','boolean'].includes(typeof value)&&String(value).trim()&&String(value).length<=48&&String(key).length<=42).slice(0,3).map(([key,value])=>[specLabel(key),specValue(value)]);
}
function renderDetailHighlights(p){
 const node=$('detHighlights'),rows=detailHighlights(p);node.hidden=!rows.length;
 node.innerHTML=rows.map(([key,value])=>`<div><span>${escHTML(key)}</span><strong>${escHTML(value)}</strong></div>`).join('');
}
function toggleAllSpecs(){specsExpanded=!specsExpanded;renderSpecs(activeDetailId)}
function renderQA(){const list=state.qa[activeDetailId]||[];$('qaList').innerHTML=list.map(r=>`<div style="background:var(--bg);padding:10px 12px;border-radius:12px;font-size:12.5px;"><strong>S: ${escHTML(r.question)}</strong><div style="color:var(--muted);margin-top:3px;">Yanıt: ${escHTML(r.answer||'Yanıt bekleniyor')}</div></div>`).join('')||empty('Henüz soru sorulmadı.')}
const detailReadEpoch=new Map();
async function loadDetailData(id){
 const p=P5(id);if(!p)return;const version=(detailReadEpoch.get(id)||0)+1;detailReadEpoch.set(id,version);
 const [reviews,questions,history]=await Promise.allSettled([request('reviews/product/'+encodeURIComponent(p.realId)),request('questions/product/'+encodeURIComponent(p.realId)),request('price-history/'+encodeURIComponent(p.realId))]);
 if(detailReadEpoch.get(id)!==version)return;
 if(history.status==='fulfilled'&&history.value.source==='recorded_price_observations'&&history.value.currency==='TRY'&&history.value.productId===p.realId&&Array.isArray(history.value.points)&&history.value.points.every(x=>Number.isFinite(Number(x.price))&&Number.isFinite(new Date(x.observedAt).getTime())))state.priceHistory[id]=history.value;else state.priceHistory[id]={unavailable:true};
 const reviewRows=reviews.status==='fulfilled'?(Array.isArray(reviews.value)?reviews.value:reviews.value?.data):null;
 state.reviews[id]=Array.isArray(reviewRows)?reviewRows.filter(r=>r&&typeof r==='object'&&!Array.isArray(r)).map(r=>({user:r.user_name||r.userName||'Kullanıcı',stars:r.rating,text:r.comment||r.title,date:r.createdAt?new Date(r.createdAt).toLocaleDateString('tr-TR'):''})):null;
 if(questions.status==='fulfilled')state.qa[id]=questions.value.questions||questions.value.data||[];
 if(activeDetailId===id){renderReviews();renderQA();renderPriceHistory(id);syncAlertButton();if(questions.status==='rejected')$('qaList').textContent='Sorular alınamadı.'}
}
async function askQuestion(){const q=$('qaInput').value.trim(),p=P5(activeDetailId);if(!p||q.length<5)return toast('En az 5 karakterlik soru yaz.');if(!requireAuth(()=>{openDetail(p.id);$('qaInput').value=q;askQuestion()}))return;await task(async()=>{await request('questions','POST',{productId:p.realId,question:q});$('qaInput').value='';await loadDetailData(p.id);toast('Soru satıcıya iletildi.')})}
async function submitReview(){const txt=$('revInput').value.trim(),p=P5(activeDetailId);if(!txt||!p)return;if(!requireAuth(()=>{openDetail(p.id);$('revInput').value=txt;submitReview()}))return;
 await task(async()=>{const d=await request('orders/eligible-reviews/me');const item=(d.items||d.data||[]).find(i=>i.productId===p.realId);if(!item)throw Error('Yalnızca teslim edilmiş, kendi siparişini değerlendirebilirsin.');await request('reviews','POST',{productId:p.realId,orderId:item.orderId,orderItemId:item.id,rating:revStar,comment:txt});$('revInput').value='';await loadDetailData(p.id);toast('Yorumunuz değerlendirme için gönderildi.')})
}
let detailOrigin='home';
function backFromDetail(){if(history.state?.popitrySearchDetail||history.state?.popitryReelDetail||history.state?.popitryPublicLink){history.back();return}go(['home','categories','search','deals','favorites','store','cart','reels','profile'].includes(detailOrigin)?detailOrigin:'home')}
function openDetailCategory(){const p=P5(activeDetailId),c=state.categories.find(x=>x.id===p?.catId)||state.categories.find(x=>x.id===p?.subId);if(c){go('categories');selectCat(c.key)}else go('categories')}
function jumpDetail(id){const el=$(id);if(el){el.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});el.setAttribute('tabindex','-1');el.focus({preventScroll:true})}}
function openDetail(id){
 const p=P5(id);if(!p)return toast('Ürün satışta değil.');const fromSearch=!restoringDiscovery&&currentView==='search'&&history.state?.popitrySearch,fromReels=!restoringDiscovery&&currentView==='reels'&&history.state?.popitryReels; if(fromReels)history.replaceState({...history.state,scroll:feed.scrollTop,tab:reelTab},'','#sana-ozel');if(fromSearch||fromReels)history.pushState({productId:p.realId,...(fromSearch?{popitrySearchDetail:true}:{popitryReelDetail:true})},'','#product/'+encodeURIComponent(p.realId));if(currentView!=='detail'&&currentView!=='ai')detailOrigin=currentView;
 if(activeDetailId!==p.id)$('detAiInput').value='';activeDetailId=p.id;selectedVariant=Math.max(0,p.variants.findIndex(v=>Number(v.stock)>0));qty=1;specsExpanded=false;state.views[id]=(state.views[id]||0)+1;state.recent=[p.id,...state.recent.filter(x=>x!==p.id)].slice(0,4);renderRecent();
 aiClose();rxClose();state.store=state.stores.find(s=>s.id===p.storeId)||null;
 renderGallery(p);renderMediaCapabilities(p);$('detStore').textContent=p.store||'Mağaza';$('detRating').innerHTML=Number.isFinite(p.rating)&&p.rating>=1&&p.rating<=5&&Number.isInteger(p.reviewCount)&&p.reviewCount>0?STAR_SVG+' '+p.rating.toLocaleString('tr-TR',{minimumFractionDigits:1,maximumFractionDigits:1})+' · '+p.reviewCount+' değerlendirme':'Henüz değerlendirme yok';$('detTitle').textContent=p.title;$('detBrand').textContent=p.brand||'';$('detBrand').hidden=!p.brand;$('detCategory').textContent=p.cat||'';$('detCategory').hidden=!p.cat;$('detBreadcrumbTitle').textContent=p.title;$('detBreadcrumbCategory').textContent=p.cat||'Kategori';$('detShortDesc').textContent=p.description?p.description.slice(0,230)+(p.description.length>230?'…':''):'';$('detShortDesc').hidden=!p.description;
 updateDetailPrice(p);
 $('detInstallmentText').textContent='Güncel stok';$('detInstallmentText').nextElementSibling.textContent=p.stock>0?p.stock+' adet':'Stokta yok';
 renderPriceHistory(id);
 $('detVariantPanel').hidden=!p.variants.length;renderDetailVariants(p);renderDetailHighlights(p);
 $('detAddBtn').onclick=addDetailToCart;$('detFavBtn').onclick=()=>toggleFav(p.id);$('detFavBtn').setAttribute('aria-pressed',String(state.favorites.includes(p.id)));syncAlertButton();if(token&&!privateRead.alerts)syncAlerts().catch(()=>{});renderSpecs(id);renderReviews();renderQA();if(!Object.hasOwn(state.qa,id))$('qaList').textContent='Sorular yükleniyor…';
 const sim=detailSimilarProducts(p,state.products);$('relatedProducts').innerHTML=sim.slice(0,8).map(x=>cardHTML(x)).join('')||empty('Aynı kategoride başka ürün bulunamadı.');
 renderSourceDetailExtras(p,sim);renderChat(p.realId);
 showView('detail');const marker=history.state?.popitrySearchDetail||history.state?.popitryReelDetail?{...history.state,productId:p.realId}:null;history.replaceState(marker,'','#product/'+encodeURIComponent(p.realId));drawBar();loadDetailData(p.id).catch(()=>{});
}
function detailLowerAlternatives(p,products){
 const price=Number(p.price);if(!Number.isFinite(price))return [];
 return detailSimilarProducts(p,products).filter(x=>Number.isFinite(x.price)&&x.price>=0&&x.price<price).sort((a,b)=>a.price-b.price).slice(0,4);
}
function detailCategoryKey(p){const id=p?.subId||p?.catId;if(id)return 'id:'+String(id);const name=String(p?.sub||p?.cat||'').trim().toLocaleLowerCase('tr');return name?'name:'+name:''}
function detailSimilarProducts(p,products){const category=detailCategoryKey(p);if(!category)return [];return products.filter(x=>x.id!==p.id&&x.stock>0&&detailCategoryKey(x)===category)}

function detailCatalogRow(p){const image=p.images?.[0]||'';return '<button type="button" class="detail-catalog-row" onclick="openDetail('+p.id+')">'+(image?'<img src="'+escHTML(image)+'" alt="" loading="lazy">':'<span class="detail-row-no-image">Görsel yok</span>')+'<span><strong>'+escHTML(p.title)+'</strong><small>'+escHTML(p.store||'Popitry')+'</small></span><b>'+fmt(p.price)+'</b><span aria-hidden="true">›</span></button>'}
function renderSourceDetailExtras(p,similar){
 const raw=p.specs.length?p.specs:Object.entries(p.attributes||{}),specs=raw.map(x=>Array.isArray(x)?x:[x.name||x.key,x.value]).filter(([k,v])=>typeof k==='string'&&['string','number','boolean'].includes(typeof v)).slice(0,4);
 const mate=similar.find(x=>x.stock>0&&!x.variants.length)||similar.find(x=>x.stock>0);
 const pair=mate&&p.stock>0&&!p.variants.length&&!mate.variants.length;
 $('dx').innerHTML='<div class="box detail-description-box"><h3>Ürün Açıklaması</h3><p>'+escHTML(p.description||'Satıcı ürün açıklaması eklememiş.')+'</p></div>'+(specs.length?'<div class="box detail-feature-box"><h3>Öne Çıkan Özellikler</h3><ul>'+specs.map(([k,v])=>'<li><strong>'+escHTML(specLabel(k))+'</strong> · '+escHTML(String(specValue(v)))+'</li>').join('')+'</ul></div>':'');
 const alternatives=detailLowerAlternatives(p,state.products);$('detAlternativeList').innerHTML=alternatives.length?alternatives.map(detailCatalogRow).join(''):empty('Aynı kategoride daha düşük fiyatlı ürün bulunamadı.');
 const panel=$('detPairPanel');panel.hidden=!mate;panel.innerHTML=mate?'<header><h2>Birlikte İncele</h2><p>Aynı kategorideki diğer ürünler arasından. Ürün uyumluluğu doğrulanmamıştır.</p></header>'+detailCatalogRow(mate)+(pair?'<button class="btn-primary" id="sourcePairBtn" style="width:100%" onclick="addSourcePair('+p.id+','+mate.id+')">İkisini ekle, '+fmt(p.price+mate.price)+'</button>':'<small class="detail-source-note">Ürün seçeneklerini ayrı ayrı belirle.</small>'):'';
 const store=state.stores.find(s=>s.id===p.storeId),storeImage=safeHttpsUrl(store?.logo||store?.logoUrl||store?.image);
 $('detStoreCard').innerHTML='<div class="detail-store-info">'+(storeImage?'<img src="'+escHTML(storeImage)+'" alt="" loading="lazy">':'')+'<div><h3>'+escHTML(p.store||'Mağaza')+'</h3><p>Satıcının Popitry mağazasını inceleyin.</p></div></div><button type="button" class="btn-secondary btn-sm" onclick="openProductStore(activeDetailId)">Mağazaya Git →</button>';
}
async function addSourcePair(first,second){
 const ids=[first,second];if(first===second||ids.some(id=>{const p=P5(id);return !p||p.stock<=0||p.variants.length}))return toast('Ürün seçeneklerini ve stoku kontrol et.');
 if(!requireAuth(()=>addSourcePair(first,second)))return;
 let added=0;for(const id of ids){if(await addToCart(id,null,1))added++;else break;}
 if(added===1)toast('İlk ürün sepete eklendi; ikinci eklenemedi. Sepeti kontrol et.');
 else if(added===2)toast('İki ürün sepete eklendi.');
}
async function shareProduct(id){const p=P5(id);if(!p)return;const url='https://popitry-plus.popitrycompny.workers.dev/#product/'+encodeURIComponent(p.realId);try{if(navigator.share){await navigator.share({title:p.title,url});return}if(navigator.clipboard){await navigator.clipboard.writeText(url);toast('Ürün bağlantısı kopyalandı.');return}}catch(err){if(err.name==='AbortError')return}prompt('Ürün bağlantısı',url)}
function renderNotifs(){
 const list=state.notifications,fresh=privateRead.notifications;
 $('notifDot').style.display=state.user&&fresh&&list.some(n=>n.isRead===false)?'block':'none';
 if(!state.user){$('notifList').innerHTML=empty('Bildirimler için giriş yap.');return}
 const rows=list.map((n,i)=>`<div class="notif-item" onclick="openNotif(${i})" style="opacity:${n.isRead?0.65:1};"><div><strong style="font-weight:600;">${escHTML(n.title)}</strong><div style="color:var(--muted)">${escHTML(n.message)}</div></div></div>`).join('');
 $('notifList').innerHTML=fresh?(rows||empty('Bildirim yok.')):(rows?empty('Bildirimler yenilenemedi; son alınan kayıtlar.')+rows:empty('Bildirimler alınamadı. Yeniden dene.'));
}
function toggleNotif(){if(!requireAuth(()=>toggleNotif()))return;$('notifPop').classList.toggle('open');task(syncNotifs)}
function openNotif(i){const n=state.notifications[i];if(!n)return;task(async()=>{await request('notifications/'+encodeURIComponent(n.id)+'/read','POST');await syncNotifs();$('notifPop').classList.remove('open')})}
function markNotifsRead(){if(!requireAuth(()=>markNotifsRead()))return;task(async()=>{await request('notifications/read/all','POST');await syncNotifs()})}
let feed,ai2,log,bar,reelTab='you',activeReelIdx=0,aiSelection=[];
function ranked(){const w={};for(const [id,n] of Object.entries(state.views)){const p=P5(id);if(p)w[p.cat]=(w[p.cat]||0)+n}for(const id of state.favorites){const p=P5(id);if(p)w[p.cat]=(w[p.cat]||0)+3}for(const row of state.cart){const p=P5(row.productUi);if(p)w[p.cat]=(w[p.cat]||0)+2}return [...state.products].filter(p=>p.stock>0).sort((a,b)=>(w[b.cat]||0)-(w[a.cat]||0)||Number(state.favorites.includes(b.id))-Number(state.favorites.includes(a.id)))}
const SOURCE_RX_ICONS={save:'<path d="M12 20s-8-4.7-8-10.5A4.5 4.5 0 0112 7a4.500 4.500 0 018 2.500C20 15.300 12 20 12 20z"/>',comments:'<path d="M4 5h16v11H9l-5 4z"/>',share:'<path d="M12 16V3m-5 5 5-5 5 5M5 13v7h14v-7"/>',detail:'<path d="M7 17L17 7M9 7h8v8"/>'};
let reelFramePending=false,reelWheelAt=0,reelWheelDelta=0,reelUserPaused=false,reelCommentFocus=null;
function supportedReelVideo(url){const valid=safeHttpsUrl(url);if(!valid)return '';const base=new URL('media/product-videos/',API).href;return valid.startsWith(base)&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valid.slice(base.length))?valid:''}
function reelProducts(){let products=reelTab==='trending'?state.trending.map(id=>productFromServer(String(id))).filter(p=>p?.stock>0):ranked();if(reelTab==='sale')products=[];return products}
function reelReasonText(){return reelTab==='trending'?'Doğrulanmış tamamlanan satışlardan':reelTab==='sale'?'Doğrulanmış indirim kampanyası yok':Object.keys(state.views).length||state.favorites.length||state.cart.length?'İncelediğin ve kaydettiğin ürünlere göre':'Gerçek katalogdan yeni keşifler'}
function rxOpen(reset=false){
 if(!feed)return;const prior=feed.querySelectorAll('.reel-slide')[activeReelIdx]?.dataset.id,items=reelProducts();pauseReelMedia();$('personalReason').textContent=reelReasonText();$('personalGrid').innerHTML=items.map(p=>cardHTML(p)).join('')||empty('Gösterilecek ürün yok.');
 const button=(p,a,label,on=false)=>`<button type="button" class="natural-reel-action ${on?'on':''}" data-a="${a}" aria-label="${label}" ${a==='save'?'aria-pressed="'+on+'"':''} onclick="reelAction(${p.id},'${a}')"><span><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">${SOURCE_RX_ICONS[a]}</svg></span><small>${label}</small></button>`;
 feed.innerHTML=items.map((p,i)=>{
  const video=supportedReelVideo(p.video),image=p.images?.[0]||safeHttpsUrl(p.img),store=state.stores.find(x=>x.id===p.storeId);
  return `<section class="sl reel-slide" data-id="${p.id}" data-idx="${i}" aria-label="${escHTML(p.title)}"><article class="reel-stage"><div class="reel-visual-frame">${image?`<img class="reel-ambient" src="${escHTML(image)}" alt="" loading="${i===0?'eager':'lazy'}"><img class="reel-photo" src="${escHTML(image)}" alt="${escHTML(p.title)}" loading="${i===0?'eager':'lazy'}">`:'<div class="reel-no-media">Ürün görseli bulunamadı.</div>'}${video?`<video class="reel-video" data-src="${escHTML(video)}" ${image?'poster="'+escHTML(image)+'"':''} playsinline muted controls preload="none" hidden></video>`:''}<span class="reel-media-label">${video?'Ürün videosu':image?'Ürün fotoğrafı':'Ürün görseli bulunamadı'}</span></div>
  <div class="reel-action-rail">${button(p,'save','Kaydet',state.favorites.includes(p.id))}${button(p,'comments','Yorumlar')}${button(p,'share','Paylaş')}${button(p,'detail','İncele')}</div>
  <div class="reel-info"><div class="reel-merchant">${store?`<button type="button" class="reel-store-chip" onclick="openProductStore(${p.id})"><span class="reel-store-avatar">${store.logo&&safeHttpsUrl(store.logo)?`<img src="${escHTML(safeHttpsUrl(store.logo))}" alt="">`:escHTML((p.store||'P').slice(0,1))}</span><span>${escHTML(p.store||store.name)}</span><span aria-hidden="true">›</span></button>`:`<span class="reel-store-text">${escHTML(p.store||'Mağaza')}</span>`}<span class="reel-stock">${p.stock>0?'Stokta':'Stokta yok'}</span></div><h2>${escHTML(p.title)}</h2><p class="reel-description">${escHTML((p.description||p.cat||'').slice(0,200))}</p><div class="reel-purchase-row"><div class="reel-price">${fmt(p.price)}</div><button type="button" class="reel-buy" data-a="buy" onclick="addToCart(${p.id},this)">Sepete Ekle</button></div><button type="button" class="reel-more" onclick="openDetail(${p.id})">Ürünü incele →</button></div></article></section>`;
 }).join('')||`<div class="reel-empty"><span>✦</span><h2>${reelTab==='trending'?'Henüz doğrulanmış popüler ürün yok.':reelTab==='sale'?'Doğrulanmış indirim kampanyası bulunmuyor.':'Bu akışta stokta ürün bulunamadı.'}</h2><button type="button" class="btn-primary" onclick="setPersonalTab('you')">Kataloğa dön</button></div>`;
 const idx=reset?0:items.findIndex(p=>String(p.id)===prior);activeReelIdx=Math.max(0,idx);feed.scrollTop=activeReelIdx*feed.clientHeight;reelUserPaused=false;handleReelsScroll();
 for(const v of feed.querySelectorAll('video')){v.addEventListener('error',()=>{v.dataset.failed='true';v.pause();v.muted=true;v.hidden=true;v.removeAttribute('src');const frame=v.closest('.reel-visual-frame');frame.querySelector('.reel-media-label').textContent=frame.querySelector('.reel-photo')?'Ürün fotoğrafı':'Ürün görseli bulunamadı';if(v.closest('.reel-slide').getAttribute('aria-current')==='true')syncReelMediaButtons(null)},{once:true});for(const event of ['play','pause','volumechange','ended'])v.addEventListener(event,()=>{if(currentView==='reels'&&v.closest('.reel-slide')?.getAttribute('aria-current')==='true'&&v.dataset.failed!=='true')syncReelMediaButtons(v)})}
}
function reelAction(id,action){const p=P5(id);if(!p)return;if(action==='detail')openDetail(id);else if(action==='comments')openSourceComments(id);else if(action==='share')shareProduct(id);else if(action==='save')toggleFav(id).then(()=>{for(const b of feed.querySelectorAll('[data-id="'+id+'"] button[data-a="save"]')){const saved=state.favorites.includes(id);b.classList.toggle('on',saved);b.setAttribute('aria-pressed',String(saved))}})}
function syncReelMediaButtons(video){if(video&&(currentView!=='reels'||!video.isConnected||video.hidden||video.dataset.failed==='true'||video.closest('.reel-slide')?.getAttribute('aria-current')!=='true'))video=null;const motion=$('rxMotionBtn'),audio=$('rxAudioBtn');if(motion){motion.hidden=!video;if(video){motion.textContent=video.paused?'▶':'⏸';motion.setAttribute('aria-pressed',String(!video.paused))}}if(audio){audio.hidden=!video;if(video){audio.textContent=video.muted?'🔇':'🔊';audio.setAttribute('aria-label',video.muted?'Sesi aç':'Sesi kapat');audio.setAttribute('aria-pressed',String(!video.muted))}}}
function pauseReelMedia(){if(feed)for(const video of feed.querySelectorAll('video')){video.pause();video.muted=true;delete video.dataset.activated}syncReelMediaButtons(null)}
function updateActiveReelVideo(slide){const active=slide?.querySelector('video[data-src]:not([data-failed=true])');for(const v of feed.querySelectorAll('video'))if(v!==active){v.pause();v.muted=true;delete v.dataset.activated}syncReelMediaButtons(active);if(!active)return;if(!active.hasAttribute('src')){active.defaultMuted=true;active.muted=true;active.src=active.dataset.src}active.hidden=false;const auto=!reelUserPaused&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&currentView==='reels';if(auto&&active.paused&&active.dataset.activated!=='true'){active.dataset.activated='true';active.muted=true;active.play().catch(()=>{if(active.closest('.reel-slide')?.getAttribute('aria-current')==='true')syncReelMediaButtons(active)})}syncReelMediaButtons(active)}
function handleReelsScroll(){if(!feed||!feed.clientHeight)return;const slides=[...feed.querySelectorAll('.reel-slide')],previous=activeReelIdx;activeReelIdx=Math.min(Math.max(0,slides.length-1),Math.round(feed.scrollTop/feed.clientHeight));if(previous!==activeReelIdx)reelUserPaused=false;slides.forEach((slide,i)=>slide.setAttribute('aria-current',String(i===activeReelIdx)));$('personalCount').textContent=slides.length?(activeReelIdx+1)+'/'+slides.length:'0';if(currentView==='reels')updateActiveReelVideo(slides[activeReelIdx])}
function scrollReelBy(dir){if(!feed)return;const total=feed.querySelectorAll('.reel-slide').length;if(!total)return;const index=Math.max(0,Math.min(total-1,Math.round(feed.scrollTop/feed.clientHeight)+dir));feed.scrollTo({top:index*feed.clientHeight,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})}
function rxClose(){closeSourceComments();pauseReelMedia();$('rx').classList.remove('open')}
function enterReels(){if(currentView!=='reels'&&!restoringDiscovery){reelsReturnState=discoverySnapshot();history.pushState({popitryReels:true,origin:reelsReturnState,internal:true,scroll:0,tab:reelTab},'','#sana-ozel')}showView('reels');rxOpen(true);$('rx').querySelector('[aria-label=Kapat]').focus({preventScroll:true})}
function restoreReels(h={}){reelsReturnState=h?.origin||reelsReturnState||{view:'home'};if(['you','sale','trending'].includes(h?.tab))reelTab=h.tab;showView('reels');syncReelTabs();rxOpen(true);feed.scrollTop=Math.max(0,Number(h?.scroll)||0);handleReelsScroll();if(!history.state?.popitryReels)history.replaceState({popitryReels:true,origin:{view:'home'},internal:false,tab:reelTab,scroll:0},'','#sana-ozel')}
function closeReelsView(){const h=history.state||{};if(h.popitryReels&&h.internal){history.back();return}const snapshot=reelsReturnState||{view:'home'};reelsReturnState=null;restoreDiscoveryView(snapshot)}
function syncReelTabs(){document.querySelectorAll('[data-personal-tab]').forEach(b=>{b.classList.toggle('on',b.dataset.personalTab===reelTab);b.setAttribute('aria-pressed',String(b.dataset.personalTab===reelTab))})}
function setPersonalTab(tab){if(!['you','sale','trending'].includes(tab))return;reelTab=tab;syncReelTabs();if(history.state?.popitryReels)history.replaceState({...history.state,tab,scroll:0},'','#sana-ozel');feed.scrollTop=0;rxOpen(true)}
function toggleSourceMotion(){const v=feed.querySelector('.reel-slide[aria-current=true] video:not([data-failed=true])');if(!v)return;if(v.paused){reelUserPaused=false;v.dataset.activated='true';v.play().catch(()=>syncReelMediaButtons(v))}else{reelUserPaused=true;v.pause()}syncReelMediaButtons(v)}
function toggleReelAudio(){const v=feed.querySelector('.reel-slide[aria-current=true] video:not([data-failed=true])');if(!v)return;v.muted=!v.muted;syncReelMediaButtons(v)}
function bindNaturalReels(){
 feed.addEventListener('scroll',()=>{if(reelFramePending)return;reelFramePending=true;requestAnimationFrame(()=>{reelFramePending=false;handleReelsScroll();if(currentView==='reels'&&history.state?.popitryReels)history.replaceState({...history.state,scroll:feed.scrollTop,tab:reelTab},'','#sana-ozel')})},{passive:true});
 feed.addEventListener('wheel',e=>{if(e.ctrlKey||Math.abs(e.deltaX)>Math.abs(e.deltaY)||e.target.closest('video'))return;e.preventDefault();reelWheelDelta+=e.deltaY;const now=Date.now();if(Math.abs(reelWheelDelta)>42&&now-reelWheelAt>300){scrollReelBy(reelWheelDelta>0?1:-1);reelWheelAt=now;reelWheelDelta=0}},{passive:false});
 feed.addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp','PageDown','PageUp'].includes(e.key)&&!e.target.closest('video')){e.preventDefault();scrollReelBy(['ArrowDown','PageDown'].includes(e.key)?1:-1)}});
}
function closeSourceComments(){const sheet=$('sheet');if(!sheet)return;if(sheet.open)sheet.close();sheet.remove();reelCommentFocus?.focus({preventScroll:true});reelCommentFocus=null}
async function openSourceComments(id){const p=P5(id);if(!p)return;closeSourceComments();reelCommentFocus=document.activeElement;const sheet=document.createElement('dialog');sheet.id='sheet';sheet.setAttribute('aria-label','Ürün yorumları');sheet.innerHTML='<div class="reel-comments-head"><h3>Yorumlar</h3><button type="button" onclick="closeSourceComments()">Kapat</button></div><p class="reel-comment-product">'+escHTML(p.title)+'</p><div class="reel-comments-list"><p role="status">Yükleniyor…</p></div><button type="button" class="reel-comment-write" onclick="openDetail('+id+');document.getElementById(\'revInput\').focus()">Ürünü değerlendir</button>';$('rx').append(sheet);sheet.addEventListener('cancel',e=>{e.preventDefault();closeSourceComments()});sheet.showModal();try{const data=await request('reviews/product/'+encodeURIComponent(p.realId));if(!sheet.isConnected)return;const rows=Array.isArray(data)?data:data.data||[];const list=document.createElement('div');list.innerHTML=rows.map(r=>'<article><b>'+escHTML(r.user_name||r.userName||'Kullanıcı')+'</b><p>'+escHTML(r.comment||r.title||'')+'</p></article>').join('')||empty('Henüz doğrulanmış yorum yok.');sheet.querySelector('[role=status]').replaceWith(list)}catch{if(sheet.isConnected)sheet.querySelector('[role=status]').textContent='Yorumlar alınamadı.'}}
function toggleSourceStoreFilters(){$('view-store').classList.toggle('filt')}
function cycleSourceStoreSort(){const modes=['featured','low','high'],select=$('storeSort');select.value=modes[(modes.indexOf(select.value)+1)%modes.length];$('sourceStoreSort').textContent=select.value==='low'?'Artan fiyat':select.value==='high'?'Azalan fiyat':'Sırala';filterStoreProds(currentStoreFilter)}
function changeSourceQuantity(delta){changeDetailQty(delta)}
function buySourceQuantity(){addDetailToCart()}
function setPersonalMode(mode){const grid=mode==='grid';$('personalGrid').hidden=!grid;$('personalReels').hidden=grid;document.querySelectorAll('[data-personal-mode]').forEach(b=>b.classList.toggle('active',b.dataset.personalMode===mode));if(!grid)handleReelsScroll()}
let aiOverlayContext=null,aiReturnState=null;
function aiClose(){$('ai2').classList.remove('open');if(history.state?.popitryProductAi)history.replaceState(null,'',location.pathname+location.search);aiOverlayContext=null;aiReturnState=null}
function updateAiContext(){
 const p=aiOverlayContext&&productFromServer(aiOverlayContext),card=$('aiContextCard');card.hidden=!p;$('ai2').classList.toggle('ai-context-active',!!p);
 $('aix').textContent=p?'← Ürüne dön':'←';$('aix').setAttribute('aria-label',p?'Ürüne dön':'AI sohbetini kapat');$('aiHeaderSub').textContent=p?'Ürün bağlamı · Sorular bu ürüne bağlı':'Ürün keşfi ve katalog asistanı';
 $('aiInput').placeholder=p?'Bu ürün hakkında sor…':'Bir ürün, hediye veya bütçe';if(!p){$('aiContextImage').removeAttribute('src');return}
 $('aiContextName').textContent=p.title;$('aiContextPrice').textContent=fmt(p.price);const image=p.images?.[0]||safeHttpsUrl(p.img);$('aiContextImage').hidden=!image;if(image)$('aiContextImage').src=image;
}
function openProductAi(id){
 const p=P5(id);if(!p)return toast('Ürün bilgisi bulunamadı.');
 aiReturnState={id:p.realId,variant:selectedVariant,quantity:qty,scroll:window.scrollY};aiOverlayContext=p.realId;
 history.pushState({popitryProductAi:true},'','#ai/product/'+encodeURIComponent(p.realId));
 rxClose();showView('ai');updateAiContext();renderChat(p.realId);refreshAiReadiness();$('aiInput').focus({preventScroll:true});
}
function restoreProductAi(){
 const snapshot=aiReturnState;aiReturnState=null;aiOverlayContext=null;if(!snapshot){go('home');return}
 const p=productFromServer(snapshot.id);if(!p){go('home');toast('Ürün artık katalogda bulunmuyor.');return}
 openDetail(p.id);if(p.variants[snapshot.variant]&&Number(p.variants[snapshot.variant].stock)>0)selectVariant(snapshot.variant);qty=Math.max(1,Math.min(snapshot.quantity,p.stock,variantFor(p)?.stock??Infinity,99));drawBar();window.scrollTo({top:snapshot.scroll,behavior:'instant'});$('detAskAi').focus({preventScroll:true});
}
function closeAiOverlay(){if(aiReturnState){if(history.state?.popitryProductAi){history.back();return}restoreProductAi();return}go('home')}
function clearOverlayChat(){clearChat(aiOverlayContext)}
function bindAiHistory(){window.addEventListener('popstate',()=>{if(currentView==='ai'&&aiReturnState&&!history.state?.popitryProductAi)restoreProductAi()})}
let aiReadiness={status:'unknown',checkedAt:0,code:null},aiReadinessRequest=null;
const AI_FAILURE_COPY=Object.freeze({
 AI_METHOD:'AI isteği desteklenmiyor.',AI_ORIGIN:'AI isteğinin kaynağı geçersiz.',AI_CONTENT_TYPE:'AI isteği geçersiz.',
 AI_ENVIRONMENT:'AI bu ortamda kullanılamıyor.',AI_MODEL_BINDING:'AI sağlayıcı bağlantısı yapılandırılmamış.',AI_RATE_BINDING:'AI kullanım güvenliği yapılandırılmamış.',
 AI_AUTH_REQUIRED:'AI için yeniden giriş yap.',AI_AUTH_ROLE:'AI müşteri oturumu gerektirir.',AI_INPUT:'AI mesajı veya ürün bilgisi geçersiz.',AI_INPUT_LIMIT:'AI mesajı çok uzun.',
 AI_PROFILE:'Müşteri oturumu şu anda doğrulanamıyor.',AI_PROFILE_TIMEOUT:'Müşteri oturumu zamanında doğrulanamadı.',AI_PROFILE_NETWORK:'Müşteri oturumu sunucusuna ulaşılamadı.',AI_PROFILE_HTTP:'Müşteri oturumu sunucusu şu anda yanıt veremiyor.',AI_PROFILE_REDIRECT:'Müşteri oturumu bağlantısı doğrulanamadı.',AI_PROFILE_CONTRACT:'Müşteri oturumu yanıtı doğrulanamadı.',AI_RATE_UNAVAILABLE:'AI kullanım sınırı şu anda doğrulanamıyor.',AI_RATE_LIMIT:'AI kullanım sınırına ulaşıldı. Biraz sonra tekrar dene.',
 AI_SETTINGS:'Mağaza ayarları şu anda okunamıyor.',AI_MAINTENANCE:'Mağaza bakımda.',AI_CATALOG:'Ürün kataloğu şu anda okunamıyor.',AI_PRODUCT_MISSING:'Ürün artık satışta değil.',
 AI_BUDGET:'Bütçeyi örneğin 1.000,50 TL altı şeklinde yaz.',AI_MODEL_QUOTA:'Günlük ücretsiz AI kotası doldu. Katalog araması kullanılabilir.',AI_MODEL_ACCESS:'AI modeli hesap için şu anda erişilebilir değil.',AI_MODEL_CAPACITY:'AI sağlayıcısı şu anda yoğun. Biraz sonra tekrar dene.',AI_MODEL_TIMEOUT:'AI sağlayıcısı zamanında yanıt vermedi.',AI_MODEL_ERROR:'AI sağlayıcısı şu anda yanıt veremiyor.',AI_MODEL_RESPONSE:'AI sağlayıcısından anlaşılır bir yanıt alınamadı.',AI_TRANSPORT:'AI bağlantısı şu anda tamamlanamadı.'
});
function aiFailureCode(value,fallback='AI_TRANSPORT'){return typeof value==='string'&&Object.hasOwn(AI_FAILURE_COPY,value)?value:fallback}
function aiFailureText(code){const safe=aiFailureCode(code);return AI_FAILURE_COPY[safe]+' ('+safe+')'}

function parseAiReadiness(data){return data?.success===true&&data.source==='workers-ai'&&data.inferenceVerified===false&&data.requiresAuthentication===true&&['configured','unavailable'].includes(data.status)?data.status:'unknown'}
function aiStatusCopy(status,hasToken,waiting,checking,failure,answered){
 if(checking)return 'AI bağlantısı kontrol ediliyor…';if(waiting)return 'Yanıt hazırlanıyor';if(status==='unavailable')return 'AI kullanılamıyor · Katalog araması açık';if(!hasToken)return status==='configured'?'AI yapılandırıldı · Giriş gerekli':'AI bağlantısı henüz doğrulanmadı · Giriş gerekli';if(failure)return 'AI yanıtı alınamadı';if(answered)return 'AI yanıtı · Ürün bilgilerini katalogdan doğrula';
 if(status==='configured')return 'AI yapılandırıldı · Mesaj yaz';
 return hasToken?'AI bağlantısı henüz doğrulanmadı':'AI bağlantısı henüz doğrulanmadı · Giriş gerekli';
}
function repaintAiReadiness(){if(currentView==='ai')renderChat(aiOverlayContext);else if(currentView==='detail'){const p=P5(activeDetailId);if(p)renderChat(p.realId)}}
async function refreshAiReadiness(force=false){
 if(preview||maintenanceNotice){aiReadiness={status:'unavailable',checkedAt:Date.now()};repaintAiReadiness();return aiReadiness.status}
 if(aiReadinessRequest)return aiReadinessRequest;
 if(!force&&Date.now()-aiReadiness.checkedAt<30000)return aiReadiness.status;
 aiReadinessRequest=(async()=>{let status='unknown',code=null;try{const response=await fetch(new URL('/api/ai/status',location.origin),{method:'GET',credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000)});if(response.ok){const data=await response.json();status=parseAiReadiness(data);if(status==='unavailable')code=aiFailureCode(data.code,'AI_ENVIRONMENT')}}catch{}aiReadiness={status,checkedAt:Date.now(),code};aiReadinessRequest=null;repaintAiReadiness();return status})();
 return aiReadinessRequest;
}
function openAiCatalogueSearch(productId,query=''){
 const p=productId?productFromServer(productId):null;const q=p?(p.cat||p.sub||p.title):String(query||chatInputFor(productId)?.value||'');
 // Return from contextual AI to the genuine product before opening the single
 // canonical search screen. Back then returns to the same product/selection.
 if(p&&overlayFor(productId)&&aiReturnState)restoreProductAi();
 else if(currentView==='ai')aiClose();
 runSmartSearch(q);
}
const conversations=new Map(), pendingChats=new Set(), checkingChats=new Set(), chatFailures=new Map();
function chatKey(productId){return productId?'product:'+productId:'general'}
function messagesFor(productId){const key=chatKey(productId);if(!conversations.has(key))conversations.set(key,[]);return conversations.get(key)}
function overlayFor(productId){return currentView==='ai'&&(aiOverlayContext||null)===(productId||null)}
function chatInputFor(productId){return overlayFor(productId)||!productId?$('aiInput'):$('detAiInput')}
function resetAllChats(){conversations.clear();pendingChats.clear();checkingChats.clear();chatFailures.clear();for(const id of ['aiInput','detAiInput'])if($(id))$(id).value='';if(log){if(currentView==='ai')renderChat(aiOverlayContext);else{renderChat(null);const p=P5(activeDetailId);if(p)renderChat(p.realId)}}}
function renderChat(productId){
 const over=overlayFor(productId),key=chatKey(productId),product=productId?productFromServer(productId):null,target=over||!productId?log:$('detAiLog');
 if(!target||(!productId&&currentView==='ai'&&aiOverlayContext))return;if(productId&&!over&&P5(activeDetailId)?.realId!==productId)return;
 const rows=messagesFor(productId);target.replaceChildren();if(over){$('ai2').dataset.hasMessages=String(rows.length>0);$('ai2').dataset.hasFailure=String(chatFailures.has(key));$('ainew').hidden=!rows.length&&!chatFailures.has(key);}
 if(!rows.length){if(over&&!product){
  const welcome=document.createElement('div');welcome.className='ai-welcome ai-reference-start';welcome.innerHTML='<h2>Bugün ne arıyorsun?</h2><p>Aklındaki ürünü veya bütçeni yaz, Popi senin için en iyisini seçsin.</p>';
  const shortcuts=document.createElement('div');shortcuts.className='ai-quick-actions ai-reference-pills';const icons={"headphones":"<path d=\"M4 13a8 8 0 0 1 16 0\"/><rect x=\"3\" y=\"12\" width=\"4\" height=\"7\" rx=\"2\"/><rect x=\"17\" y=\"12\" width=\"4\" height=\"7\" rx=\"2\"/>","gift":"<rect x=\"3\" y=\"8\" width=\"18\" height=\"4\" rx=\"1\"/><path d=\"M5 12v9h14v-9M12 8v13M12 8c-4 0-6-1-6-3 0-3 5-2 6 3Zm0 0c4 0 6-1 6-3 0-3-5-2-6 3Z\"/>","coffee":"<path d=\"M4 7h13v9a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4ZM17 9h2a3 3 0 1 1 0 6h-2M7 2v2M11 2v2M15 2v2\"/>","shoes":"<path d=\"M7 3c-2 0-3 2-3 5s1 5 2 5c2 0 3-3 3-6S8 3 7 3Zm-1 12c-1 0-2 1-2 3s1 3 2 3 2-1 2-3-1-3-2-3ZM17 7c-2 0-3 2-3 5s1 5 2 5c2 0 3-3 3-6s-1-4-2-4Zm-1 12c-1 0-2 1-2 2s1 2 2 2 2-1 2-2-1-2-2-2Z\"/>"};
  for(const [icon,title] of [['headphones','Kablosuz kulaklık'],['gift','Minimalist hediye'],['coffee','Kahve makinesi'],['shoes','Günlük ayakkabı']]){
   const button=document.createElement('button');button.type='button';button.innerHTML='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+icons[icon]+'</svg><span>'+title+'</span>';
   button.onclick=()=>{if(!token||aiReadiness.status==='unavailable')openAiCatalogueSearch(null,title);else ask(title,null)};shortcuts.append(button);
  }welcome.append(shortcuts);target.append(welcome);
 }else if(over){const welcome=document.createElement('div');welcome.className='ai-welcome ai-reference-context-welcome';welcome.innerHTML='<h2>Bu ürün hakkında sor.</h2><p></p>';const unavailable=aiReadiness.status==='unavailable';welcome.querySelector('p').textContent=unavailable?'AI şu anda kullanılamıyor; gerçek katalogdan alternatiflere bakabilirsin.':'Özelliklerini, fiyatını ve alternatiflerini keşfet.';target.append(welcome);const shortcuts=document.createElement('div');shortcuts.className='ai-quick-actions ai-reference-pills';const options=unavailable?[['Ürün bilgileri',()=>closeAiOverlay()],['Katalog alternatifleri',()=>openAiCatalogueSearch(productId)]]:[['Ürünü tanı',()=>ask('Bu ürünün doğrulanmış özellikleri neler?',productId)],['Fiyat ve alternatifler',()=>ask('Bu ürünün fiyatı ve alternatifleri nasıl?',productId)]];for(const [title,action] of options){const button=document.createElement('button');button.type='button';button.textContent=title;button.onclick=action;shortcuts.append(button)}target.append(shortcuts);
 }else{const welcome=document.createElement('div');welcome.className='bubble ai';welcome.textContent=product?'Bu ürün hakkında merak ettiğini yaz.':'Ne arıyorsun? Bütçeni ve tercihlerini yaz.';target.append(welcome)}}
 for(const row of rows){const el=document.createElement('div');el.className=over?(row.role==='user'?'me':'bot'):'bubble '+(row.role==='user'?'user':'ai');el.textContent=row.content;target.append(el);
  if(!over&&productId&&row.productIds?.length){const cards=document.createElement('div');cards.className='chat-products';cards.innerHTML=row.productIds.map(id=>productFromServer(id)).filter(Boolean).map(p=>cardHTML(p)).join('');target.append(cards)}}
 const waiting=pendingChats.has(key);if(waiting){const el=document.createElement('div');el.className=(over?'bot':'bubble ai')+' thinking';el.setAttribute('role','status');el.textContent='AI yanıt hazırlıyor…';target.append(el)}
 const failure=chatFailures.get(key),checking=checkingChats.has(key);if(failure){const el=document.createElement('div');el.className='chat-error';el.setAttribute('role','alert');el.textContent=failure;target.append(el);{const fallback=document.createElement('button');fallback.type='button';fallback.className='chip ai-catalog-fallback';fallback.textContent='Katalogda ara · AI değil';fallback.onclick=()=>openAiCatalogueSearch(productId);target.append(fallback)}}
 const composer=over||!productId?$('generalAiForm'):$('detAiForm');if(composer)composer.querySelector('button[type=submit]').disabled=waiting||checking;
 const status=over||!productId?$('aiStatus'):$('detAiStatus');const login=status?.nextElementSibling;if(login)login.hidden=!!token||(over&&(!failure||aiReadiness.status==='unavailable'));if(status)status.textContent=over&&!product&&!token&&!waiting&&!checking&&!failure&&aiReadiness.status==='configured'?'Gerçek katalog açık · AI yanıtı için giriş gerekli':aiStatusCopy(aiReadiness.status,!!token,waiting,checking,failure,rows.some(x=>x.role==='assistant'));
 if(over||!productId){const latest=rows.filter(x=>x.role==='assistant').at(-1);renderAiBoard((latest?.productIds||[]).map(id=>productFromServer(id)).filter(Boolean))}
 target.scrollTop=target.scrollHeight;if(over){if(rows.length||failure)$('ailog').scrollTop=$('ailog').scrollHeight;else $('ailog').scrollTop=0;}
}
function clearChat(productId){const key=chatKey(productId);if(pendingChats.has(key)||checkingChats.has(key))return;conversations.delete(key);chatFailures.delete(key);renderChat(productId)}
async function ask(q,productId=null){
 const message=String(q||'').trim().slice(0,2000);if(!message)return;
 const key=chatKey(productId);if(pendingChats.has(key)||checkingChats.has(key))return;
 if(!token){const draft=chatInputFor(productId);if(draft)draft.value=message;chatFailures.set(key,aiReadiness.status==='unavailable'?'AI şu anda kullanılamıyor; katalogda misafir olarak arayabilirsin.':'AI yanıtı için istersen giriş yap; katalogda misafir olarak arayabilirsin.');renderChat(productId);return}
 if(preview||maintenanceNotice){chatFailures.set(key,'AI bu ortamda kullanılamaz.');renderChat(productId);return}
 const session=token;checkingChats.add(key);chatFailures.delete(key);renderChat(productId);let ready;try{ready=await refreshAiReadiness(aiReadiness.status!=='configured')}finally{checkingChats.delete(key)}if(token!==session)return;
 if(ready!=='configured'){const draft=chatInputFor(productId);if(draft&&!draft.value)draft.value=message;chatFailures.set(key,aiFailureText(aiReadiness.code||'AI_TRANSPORT')+' Gerçek katalogda arama yapabilirsin.');renderChat(productId);return}
 const conversation=messagesFor(productId),history=conversation.slice(-8).map(({role,content})=>({role,content}));
 conversation.push({role:'user',content:message});pendingChats.add(key);chatFailures.delete(key);
 const input=chatInputFor(productId);if(input)input.value='';renderChat(productId);
 try{
  const response=await fetch(new URL('/api/ai/chat',location.origin),{method:'POST',headers:{Authorization:'Bearer '+session,'Content-Type':'application/json'},credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(60000),body:JSON.stringify({message,productId,history})});
  let data;try{data=await response.json()}catch{throw Error('AI_TRANSPORT')}
  if(!response.ok||data?.success!==true)throw Error(aiFailureCode(data?.code,response.status===401?'AI_AUTH_REQUIRED':'AI_TRANSPORT'));
  if(data.source!=='workers-ai'||typeof data.answer!=='string'||!Array.isArray(data.productIds))throw Error('AI_MODEL_RESPONSE');
  if(token!==session||conversations.get(key)!==conversation)return;
  conversation.push({role:'assistant',content:data.answer.slice(0,4000),productIds:[...new Set(data.productIds)].filter(id=>productFromServer(id)?.stock>0).slice(0,6)});
 }catch(err){if(token===session&&conversations.get(key)===conversation){conversation.pop();chatFailures.set(key,aiFailureText(err?.message));if(input&&input.isConnected&&(!productId||P5(activeDetailId)?.realId===productId||overlayFor(productId))&&!input.value)input.value=message}}
 finally{if(token===session&&conversations.get(key)===conversation){pendingChats.delete(key);renderChat(productId)}}
}
function hello(){renderChat(null)}
function sendAiPrompt(q){if(currentView==='ai')return ask(q,aiOverlayContext);go('ai');return ask(q,null)}
function loginForChat(productId){const fromOverlay=overlayFor(productId),input=chatInputFor(productId),draft=input?.value||'',p=productId?productFromServer(productId):null;requireAuth(()=>{if(p){openDetail(p.id);if(fromOverlay){openProductAi(p.id);$('aiInput').value=draft}else{$('detAiInput').value=draft;$('detAiInput').focus()}}else{go('ai');$('aiInput').value=draft}},{explicit:true})}
function renderAiBoard(items){
 $('aiRecommendations').dataset.empty=String(!items.length);$('ai2').dataset.hasRecommendations=String(!!items.length);aiSelection=items.map(p=>p.id);const direct=items.filter(p=>p.stock>0&&!p.variants.length),bundle=$('aiBundle');bundle.disabled=!direct.length;bundle.textContent=direct.length===items.length?'Tümünü Sepete Ekle':direct.length?'Seçeneksizleri Sepete Ekle':'Ürünlerde Seçenek Seç';$('aiBoard').innerHTML=items.map(p=>cardHTML(p)).join('')||empty('Önerilen ürünler burada görünecek.');
 $('aiMatchBadge').hidden=!items.length;$('aiMatchBadge').textContent=items.length+' ürün';$('aiSaveLabel').textContent='';$('aiSaveLabel').hidden=true;$('aiTotal').textContent='Toplam '+fmt(items.reduce((n,p)=>n+p.price,0));
 $('aiPriceSummary').hidden=!items.length;$('aiSelectionTotal').hidden=!items.length;
}
function parseCatalogBudget(q){
 // Accept Turkish grouping and decimal comma only; a bare model number is not a budget.
 const amount='([+-]?[0-9][0-9.,]*)',currency='(?:tl|try|₺)',limit='(?:alti(?:nda)?|altinda|kadar)';
 const patterns=[
  new RegExp('(?:en fazla|maksimum|butce(?:m)?)[\\s:]*₺?\\s*'+amount+'\\s*(?:'+currency+')?','i'),
  new RegExp("₺?\\s*"+amount+"\\s*(?:"+currency+")?\\s*(?:['’]?(?:ye|ya)\\s+)?"+limit+"\\b","i"),
  new RegExp('(?:₺\\s*'+amount+'|'+amount+'\\s*'+currency+'\\b)','i')
 ];
 const hit=patterns.map(pattern=>q.match(pattern)).find(Boolean);
 if(!hit)return {max:Infinity,query:q,invalidBudget:false};
 const raw=hit[1]||hit[2];
 if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(raw))return {max:0,query:q,invalidBudget:true};
 const max=Number(raw.replace(/\./g,'').replace(',','.'));
 if(!Number.isFinite(max)||max<0)return {max:0,query:q,invalidBudget:true};
 return {max,query:q.replace(hit[0],' '),invalidBudget:false};
}
function catalogTokens(values){
 return values.flatMap(value=>Array.isArray(value)?catalogTokens(value):typeof value==='string'||typeof value==='number'?norm(value).split(/[^\p{L}\p{N}]+/u).filter(Boolean):[]);
}
function searchCatalogPrompt(products,input){
 const {max,query,invalidBudget}=parseCatalogBudget(norm(input));
 if(invalidBudget)return {items:[],invalidBudget:true};
 const cheaper=/\b(?:daha uygun|en ucuz|ucuz|uygun fiyatli)\b/.test(query);
 const stop=new Set(['oner','oneri','bana','icin','bir','goster','bul','urun','urunler','urunleri','daha','uygun','ucuz','en','fiyatli','hazirla','tonlarinda','renk','rengi','renkli','isterim','istiyorum','alti','altinda','kadar']);
 const words=catalogTokens([query]).filter(w=>!stop.has(w));
 const colors=new Set(['bej','siyah','beyaz','gri','kirmizi','mavi','yesil','sari','pembe','mor','turuncu','kahverengi','lacivert','krem']);
 const audio=new Set(['ses','kulaklik','hoparlor','soundbar','mikrofon']);
 const matches=(haystack,word)=>haystack.some(token=>token===word||(word.length>=4&&!/^\d+$/.test(word)&&token.startsWith(word)));
 const result=products.filter(p=>{
  if(!Number.isFinite(p.price)||p.price<0||!(p.stock>0)||p.price>max)return false;
  const productWords=catalogTokens([p.title,p.cat,p.sub,p.tags]);
  const colorWords=catalogTokens([p.title,p.attributes?.color,p.attributes?.colors,p.variants?.map(v=>v?.color)]);
  const allWords=[...productWords,...colorWords,...catalogTokens([p.store,p.attributes?.brand,p.sku])];
  return words.every(word=>colors.has(word)?matches(colorWords,word):word==='ses'?productWords.some(token=>audio.has(token)):matches(allWords,word));
 });
 if(cheaper)result.sort((a,b)=>a.price-b.price);
 return {items:result.slice(0,4),invalidBudget:false,max};
}
let galleryIndex=0;
function renderGallery(p){
 const images=p.images||[];galleryIndex=0;const many=images.length>1;$('detGalleryNav').closest('.detail-gallery').dataset.many=String(many);
 $('detGalleryNav').innerHTML=images.map((src,i)=>`<button type="button" aria-label="Görsel ${i+1}" data-image-index="${i}" onclick="selectGallery(${i})"><img alt="" src="${escHTML(src)}" loading="lazy"></button>`).join('');
 $('detGalleryDots').innerHTML=images.map((_,i)=>`<button type="button" aria-label="${i+1}. fotoğrafı göster" data-image-index="${i}" onclick="selectGallery(${i})"><span aria-hidden="true"></span></button>`).join('');
 $('detGalleryNav').hidden=!many;$('detGalleryDots').hidden=!many;$('detZoom').hidden=!images.length;const video=supportedReelVideo(p.video);$('detVideo').hidden=!video;if(video)$('detVideo').href=video;else $('detVideo').removeAttribute('href');
 $('detGalleryBadge').hidden=true;$('detGalleryBadge').textContent='';
 selectGallery(0)
}
function selectGallery(index){
 const p=P5(activeDetailId),images=p?.images||[];galleryIndex=Math.max(0,Math.min(index,images.length-1));const img=$('detImg');img.hidden=!images.length;img.alt=p?.title||'Ürün';if(images.length)img.src=images[galleryIndex];else img.removeAttribute('src');
 $('detailNoImage').hidden=!!images.length;$('detGalleryCount').hidden=!images.length;$('detGalleryCount').textContent=images.length?(galleryIndex+1)+' / '+images.length:'';for(const [id,disabled] of [['detGalleryPrev',galleryIndex===0],['detGalleryNext',galleryIndex>=images.length-1]]){$(id).hidden=images.length<2;$(id).disabled=disabled}document.querySelectorAll('[data-image-index]').forEach(b=>{b.classList.toggle('active',Number(b.dataset.imageIndex)===galleryIndex);b.setAttribute('aria-pressed',String(Number(b.dataset.imageIndex)===galleryIndex))});
}
let spinIndex=0,spinFocus=null,spinDrag=null;
function renderMediaCapabilities(p){
 const spin=p.spin360,ar=p.arModel,link=$('detArLink');let nativeAr=false;try{nativeAr=link.relList.supports('ar')}catch{}
 $('det360Btn').disabled=!spin;const arReady=!!(ar&&p.img&&nativeAr);link.hidden=!arReady;$('detArUnavailable').hidden=arReady;
 link.replaceChildren();link.removeAttribute('href');if(arReady){link.href=ar.url;const img=document.createElement('img');img.src=p.img;img.alt='';img.width=20;img.height=20;const label=document.createElement('span');label.textContent='AR ile ortamında gör';link.append(img,label)}
 const spinPreview=$('detSpinPreview');spinPreview.hidden=!spin;if(spin){spinPreview.src=spin.frames[0];spinPreview.alt=p.title+' · 360° görünüm'}else{spinPreview.removeAttribute('src');spinPreview.alt=''}
 $('detSpinStatus').textContent=spin?'Doğrulanmış '+spin.frames.length+' görsel karesi.':'Bu ürün için doğrulanmış 360° görseli yüklenmemiş.';
 $('detArStatus').textContent=arReady?'Cihazının yerel AR görüntüleyicisi açılır.':ar?'AR modeli mevcut; bu cihazda yerel AR desteği doğrulanamadı.':'Bu ürün için AR modeli yüklenmemiş. Kamera erişimi istenmez.';
 $('detMediaStatus').textContent=!spin&&!ar?'Bu ürün için doğrulanmış 360° veya AR medyası yüklenmemiş.':ar&&!arReady?'AR modeli var; bu tarayıcıda doğrulanmış yerel AR desteği bulunamadı.':spin&&!ar?'360° görsel mevcut; AR modeli yüklenmemiş.':'Doğrulanmış ürün medyası. AR yalnızca seçtiğinde cihazının yerel görüntüleyicisini açar.';
}
function selectSpin(index){const p=P5(activeDetailId),frames=p?.spin360?.frames||[];if(!frames.length)return;spinIndex=(Math.floor(index)%frames.length+frames.length)%frames.length;$('spinImage').src=frames[spinIndex];$('spinRange').value=spinIndex;$('spinCount').textContent=(spinIndex+1)+' / '+frames.length;$('spinStatus').hidden=true}
function stepSpin(delta){selectSpin(spinIndex+delta)}
function openSpinViewer(){const p=P5(activeDetailId),dialog=$('spinViewer');if(!p?.spin360||dialog.open)return;spinFocus=document.activeElement;spinIndex=0;$('spinTitle').textContent=p.title+' · 360°';$('spinImage').alt=p.title;$('spinRange').max=p.spin360.frames.length-1;selectSpin(0);document.body.classList.add('spin-open');dialog.showModal();dialog.querySelector('button').focus({preventScroll:true})}
function closeSpinViewer(){const d=$('spinViewer');if(d.open)d.close()}
function bindSpinViewer(){const d=$('spinViewer'),img=$('spinImage');d.addEventListener('close',()=>{document.body.classList.remove('spin-open');spinFocus?.focus({preventScroll:true});spinFocus=null;spinDrag=null;img.removeAttribute('src')});d.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();stepSpin(e.key==='ArrowRight'?1:-1)}});img.addEventListener('dragstart',e=>e.preventDefault());img.addEventListener('pointerdown',e=>{spinDrag={x:e.clientX,index:spinIndex};img.setPointerCapture?.(e.pointerId)});img.addEventListener('pointermove',e=>{if(spinDrag)selectSpin(spinDrag.index+Math.round((e.clientX-spinDrag.x)/12))});for(const event of ['pointerup','pointercancel'])img.addEventListener(event,()=>spinDrag=null);img.addEventListener('error',()=>{if(d.open){$('spinStatus').hidden=false;$('spinStatus').textContent='Bu doğrulanmış görsel karesi yüklenemedi. Başka bir kare seç.'}})}
let galleryReturnFocus=null,galleryBackPending=false;
function updateGalleryZoom(){const p=P5(activeDetailId),images=p?.images||[];if(!images.length)return;const img=$('galleryZoomImg');img.src=images[galleryIndex];img.alt=p.title;$('galleryZoomTitle').textContent=p.title;$('galleryZoomCount').textContent=(galleryIndex+1)+' / '+images.length;$('galleryPrev').disabled=galleryIndex===0;$('galleryNext').disabled=galleryIndex>=images.length-1;$('galleryPrev').hidden=images.length<2;$('galleryNext').hidden=images.length<2}
function openGallery(){const p=P5(activeDetailId),src=p?.images?.[galleryIndex],dialog=$('galleryZoom');if(!src||dialog.open||galleryBackPending)return;galleryReturnFocus=document.activeElement;updateGalleryZoom();history.pushState({...history.state,popitryGallery:true},'');document.body.classList.add('gallery-open');dialog.showModal();$('galleryCloseBtn').focus({preventScroll:true})}
function finishGallery(){document.body.classList.remove('gallery-open');galleryReturnFocus?.focus({preventScroll:true});galleryReturnFocus=null}
function closeGallery(){const dialog=$('galleryZoom');if(!dialog.open)return;dialog.close();finishGallery();if(history.state?.popitryGallery&&!galleryBackPending){galleryBackPending=true;history.back()}}
function stepGallery(dir){selectGallery(galleryIndex+dir);updateGalleryZoom()}
function bindGallery(){
 const dialog=$('galleryZoom');dialog.addEventListener('cancel',e=>{e.preventDefault();closeGallery()});
 dialog.addEventListener('close',finishGallery);
 dialog.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();stepGallery(e.key==='ArrowRight'?1:-1)}});
 window.addEventListener('popstate',()=>{galleryBackPending=false;if(dialog.open&&!history.state?.popitryGallery){dialog.close();finishGallery()}});
}
function setupOriginalViews(){
 $('detailPhotoActions').append($('detFavBtn'));bindGallery();bindSpinViewer();bindAiHistory();bindSearchFilters();bindDiscoveryHistory();
 const home=$('view-home'),grid=$('homeProducts'),mood=grid.previousElementSibling,heading=mood.previousElementSibling;
 // Preserve desktop storefront and explicit Mercury order; the reference
 // mobile feed is the default only for an unconfigured store.
 heading.id='featuredHeading';mood.id='featuredMood';heading.classList.add('hf-hide');mood.classList.add('hf-hide');$('homeCats').previousElementSibling.id='homeCatHeading';
 grid.insertAdjacentHTML('afterend','<div id="mw" class="mw" aria-label="Mağaza kısayolları" hidden></div>');
 home.insertAdjacentHTML('beforeend','<div id="widgetSection" hidden><div class="sec-head"><h2>Keşfet</h2></div><div id="hf"></div></div>');
 const title=$('storeHeroTitle');title.setAttribute('role','button');title.tabIndex=0;title.title='Mağaza seç';title.onclick=openStorePicker;title.onkeydown=e=>{if(e.key==='Enter')openStorePicker()};
 $('dx').classList.add('box');
 bar=document.createElement('div');bar.id='barQuantity';$('detAddBtn').parentElement.before(bar);
 feed=$('reelsTrack');bindNaturalReels();ai2=$('ai2');log=$('aiChatLog');
 hello();$('generalAiForm').addEventListener('submit',e=>{e.preventDefault();ask($('aiInput').value,aiOverlayContext)});
 $('detAiForm').addEventListener('submit',e=>{e.preventDefault();const p=P5(activeDetailId);if(p)ask($('detAiInput').value,p.realId)});
 for(const id of ['aiInput','detAiInput'])$(id).addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();e.currentTarget.form.requestSubmit()}});
 $('searchInput').addEventListener('input',()=>{if($('searchStatus').dataset.kind==='ok')$('searchStatus').hidden=true;find($('searchInput').value.trim());updateSearchHistory()});$('homeSearch').addEventListener('focus',()=>{if(currentView==='home')runSmartSearch($('homeSearch').value)});$('searchInput').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();runSmartSearch(e.currentTarget.value)}});
 const bp=matchMedia('(max-width:900px)');bp.addEventListener('change',()=>{if(catalogAt)renderBanners()});
 document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openSpotlight()}if(e.key==='Escape'){const separateModal=!!document.querySelector('#quickViewModal.open,#compareModal.open,#checkoutModal.open,#checkoutModal[open],#receiptModal.open,#galleryZoom[open],#spinViewer[open],#searchFilters[open],#sheet[open]');closeQuickView();closeCompareModal();closeCheckoutModal();closeSpotlight();$('receiptModal').classList.remove('open');$('notifPop').classList.remove('open');if(currentView==='ai'&&!separateModal)closeAiOverlay();else if(currentView==='reels'&&!separateModal)closeReelsView()}});
 document.addEventListener('click',e=>{if($('notifPop').classList.contains('open')&&!$('notifPop').contains(e.target)&&!e.target.closest('#notifTrigger'))$('notifPop').classList.remove('open')});
 window.addEventListener('scroll',()=>{const h=document.documentElement.scrollHeight-innerHeight;$('scrollProg').style.width=(h>0?Math.min(100,scrollY/h*100):0)+'%'},{passive:true});
 $('dealLiveTimer').textContent='Doğrulanmış kampanya yok';$('dealCountKpi').textContent='0';$('couponQuickPill').textContent='Kupon kodu';
}
function openStorePicker(){
 $('storePickerPanel').hidden=false;$('storePickerList').innerHTML=state.stores.map((s,i)=>`<div class="surface"><strong>${escHTML(s.name)}</strong><p>${escHTML(s.description||'')}</p><button class="btn-primary btn-sm" onclick="selectStore(${i})">Mağazayı aç</button> <button class="btn-secondary btn-sm" data-follow-index="${i}" onclick="changeStoreFollow(${i})">${privateRead.follows&&isFollowing(s.id)?'Takipten çıkar':'Takip et'}</button><div class="ios-row-sub" data-follow-count="${i}">${Number.isSafeInteger(state.followerCounts[s.id])?state.followerCounts[s.id]+' takipçi':'Takipçi sayısı yükleniyor…'}</div></div>`).join('')||empty('Yayımlanmış mağaza yok.');state.stores.forEach(s=>loadFollowerCount(s.id));
}
function writeStoreLink(store){const ref=store?.slug||store?.id,marker=history.state?.popitrySearchStore||history.state?.popitryReelStore?{...history.state,storeId:store.id}:null;if(ref)history.replaceState(marker,'','#store/'+encodeURIComponent(ref))}
function openProductStore(id){const p=P5(id),index=state.stores.findIndex(s=>s.id===p?.storeId);if(index<0)return toast('Bu ürünün yayımlanmış mağazası bulunamadı.');selectStore(index)}
function selectStore(index){if(!state.stores[index])return;const target=state.stores[index],fromSearch=!restoringDiscovery&&currentView==='search'&&history.state?.popitrySearch,fromReels=!restoringDiscovery&&currentView==='reels'&&history.state?.popitryReels;if(fromReels)history.replaceState({...history.state,scroll:feed.scrollTop,tab:reelTab},'','#sana-ozel');if(fromSearch||fromReels)history.pushState({storeId:target.id,...(fromSearch?{popitrySearchStore:true}:{popitryReelStore:true})},'','#store/'+encodeURIComponent(target.slug||target.id));state.store=target;$('storePickerPanel').hidden=true;currentStoreFilter='all';$('storeSearchInput').value='';$('storeSort').value='featured';syncStoreUI();showView('store');writeStoreLink(state.store);loadFollowerCount(state.store.id)}
function readPreview(data){
 if(!data||data.type!=='popitry-preview-settings'||!data.homeHeader||typeof data.homeHeader!=='object')return null;
 const h=data.homeHeader,raw=data.theme||{},header={},theme={};
 for(const k of ['brandName','searchPlaceholder','webAnnouncementText','webLogoUrl','webFaviconUrl'])if(typeof h[k]==='string')header[k]=h[k].slice(0,500);
 for(const k of ['showFavorites','showNotifications','showCart','showHero','showFeaturedProducts','showCategories','showRecentProducts','useCmsHeroImageLink'])if(typeof h[k]==='boolean')header[k]=h[k];
 for(const k of ['heroProductId','heroSideProductId'])if(validHeroProductId(h[k]))header[k]=h[k];
 for(const [k,limit] of [['featuredProductIds',8],['homeCategoryIds',6]])if(Array.isArray(h[k]))header[k]=sanitizeCatalogIds(h[k],limit);
 if(Array.isArray(h.webWidgetOrder))header.webWidgetOrder=h.webWidgetOrder.filter(x=>typeof x==='string').slice(0,13);
 for(const k of ['primaryColor','secondaryColor','accentColor'])if(/^#[0-9a-f]{6}$/i.test(raw[k]||''))theme[k]=raw[k];
 for(const k of ['buttonRadius','cardRadius'])if(typeof raw[k]==='number'&&raw[k]>=0&&raw[k]<=80)theme[k]=raw[k];
 if(typeof raw.darkModeEnabled==='boolean')theme.darkModeEnabled=raw.darkModeEnabled;
 if(['Inter','Poppins','Roboto','Arial','System','system-ui'].includes(raw.fontFamily))theme.fontFamily=raw.fontFamily;
 return {homeHeader:header,theme};
}
if(preview){window.addEventListener('message',e=>{if(!previewOrigins.has(e.origin)||e.source!==window.parent)return;const patch=readPreview(e.data);if(!patch)return;previewPatch=patch;if(catalogAt){try{mapSettings(baseSettings);renderPublic();showView('home')}catch(err){toast(err.message)}}});for(const origin of previewOrigins)window.parent.postMessage({type:'popitry-preview-ready'},origin)}
(async function boot(){
 try{const directLink=location.hash,directState=history.state;setupOriginalViews();await catalog(true,true);renderPublic();renderAccount();renderNotifs();showView('home');await firstPaint;$('nojs').remove();document.body.classList.remove('static');if(['#magazam','#profile'].includes(directLink))openAccountOverview();const link=directLink.match(/^#product\/(.+)$/);if(link){let realId;try{realId=decodeURIComponent(link[1])}catch{realId=''}const p=productFromServer(realId);if(p)openDetail(p.id);else toast('Ürün satışta değil.')} if(directLink==='#search'){if(directState?.popitrySearch)history.replaceState(directState,'',directLink);restoreSearch(directState?.query||'',directState)}if(directLink==='#sana-ozel'){if(directState?.popitryReels)history.replaceState(directState,'',directLink);restoreReels(directState)}const storeLink=directLink.match(/^#store\/(.+)$/);if(storeLink){let ref;try{ref=decodeURIComponent(storeLink[1])}catch{}const i=state.stores.findIndex(s=>s.slug===ref||s.id===ref);if(i>=0)selectStore(i);else toast('Yayımlanmış mağaza bulunamadı.')} }
 catch(err){if(maintenanceNotice)return;await firstPaint;const loading=$('nojs');if(loading){loading.textContent=err.message||'Mağaza yüklenemedi.';const retry=document.createElement('button');retry.className='btn-primary';retry.textContent='Tekrar dene';retry.onclick=()=>location.reload();loading.append(retry)}}
})();


// Re-read published settings when the customer returns from the admin, without interrupting checkout.
let publishedHomeRequest=null,lastPublishedHomeAttempt=-Infinity;
function markPublishedHomeSettings(stale){
 document.body.dataset.publishedSettingsStatus=stale?'stale':'current';
 let status=$('mercurySettingsStatus');
 if(stale&&!status){status=document.createElement('small');status.id='mercurySettingsStatus';status.setAttribute('role','status');status.textContent='Son doğrulanan görünüm gösteriliyor; yeni ayarlar kontrol edilecek.';$('mercuryAnnouncement')?.after(status)}
 if(status)status.hidden=!stale;
}
function refreshPublishedHome(){
 if(publishedHomeRequest)return publishedHomeRequest;
 if(preview||!catalogAt||document.hidden||document.body.classList.contains('static')||currentView!=='home'||busy||document.querySelector('dialog[open]'))return;
 if(Date.now()-lastPublishedHomeAttempt<5000)return;
 lastPublishedHomeAttempt=Date.now();
 publishedHomeRequest=(async()=>{
  try{
   const response=await request('settings/public');
   if(!response.data||typeof response.data!=='object'||Array.isArray(response.data))throw Error('Ayarlar doğrulanamadı.');
   if(JSON.stringify(response.data)!==JSON.stringify(baseSettings)){
    mapSettings(response.data);
    if(!maintenanceNotice&&currentView==='home')renderPublic();
   }
   markPublishedHomeSettings(false);
  }catch{if(!maintenanceNotice)markPublishedHomeSettings(true)}
  finally{publishedHomeRequest=null}
 })();
 return publishedHomeRequest;
}
window.addEventListener('storage',event=>{if(!token&&!preview&&catalogAt&&(event.key===GUEST_FAVORITES_KEY||event.key===null)){refreshGuestFavorites(true);renderPublic();if(currentView==='profile')renderAccount();if(currentView==='detail')$('detFavBtn').setAttribute('aria-pressed',String(state.favorites.includes(activeDetailId)))}});
document.addEventListener('visibilitychange',refreshPublishedHome);
window.addEventListener('focus',refreshPublishedHome);
window.addEventListener('hashchange',()=>{if(document.body.classList.contains('static'))return;if(['#magazam','#profile'].includes(location.hash))openAccountOverview();else restorePublicHash(location.hash)});
if(!preview)setInterval(refreshPublishedHome,60000);
