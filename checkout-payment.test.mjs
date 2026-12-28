import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('./storefront-runtime.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('./index.html',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('./integration.css',import.meta.url),'utf8');
function getReadiness(){
 const start=source.indexOf('function checkoutPaymentReadiness('),end=source.indexOf('async function calculate()');
 assert.ok(start>=0&&start<end,'pure readiness contract missing');
 return vm.runInNewContext(source.slice(start,end)+'\ncheckoutPaymentReadiness');
}
const cod=(overrides={})=>({id:'cash_on_delivery',enabled:true,mode:'manual',status:'ready',maxOrderTotal:0,...overrides});
test('checkout amount and the one actual supported server payment method are required',()=>{
 const ready=getReadiness();
 assert.equal(ready([cod()],259900).ok,true);
 assert.equal(ready([cod({maxOrderTotal:500})],50000).ok,true);
 assert.equal(ready([cod({maxOrderTotal:500})],50001).ok,false);
 for(const methods of [null,[],[cod({enabled:false})],[cod({enabled:'true'})],[cod({status:'disabled_by_admin'})],[cod({mode:'config_required'})],[cod({maxOrderTotal:-1})],[cod({maxOrderTotal:'bogus'})],[cod({maxOrderTotal:null})],[cod(),cod()]])assert.equal(ready(methods,100).ok,false);
 for(const amount of [0,-1,100.5,NaN,Infinity,'100'])assert.equal(ready([cod()],amount).ok,false);
});
test('even an enabled card or wallet method in a new response does not create an unsupported checkout path',()=>{
 const ready=getReadiness();
 for(const id of ['stripe','iyzico','paytr','apple_pay','wallet','bank_transfer','nfc'])assert.equal(ready([{id,enabled:true,mode:'manual',status:'ready'}],100).ok,false);
 assert.match(source,/paymentMethod:'cash_on_delivery'/);
 assert.doesNotMatch(source,/ApplePaySession|PaymentRequest\(|NDEFReader/);
});
test('native, labelled checkout dialog never solicits raw card information or starts contactless payment',()=>{
 const sheet=html.slice(html.indexOf('<dialog id="checkoutModal"'),html.indexOf('</dialog>',html.indexOf('<dialog id="checkoutModal"'))+9);
 assert.match(sheet,/aria-labelledby="checkoutTitle"/);
 assert.match(sheet,/id="chkFinalTotal"/);
 assert.match(sheet,/id="checkoutConfirm"[^>]*disabled/);
 assert.match(sheet,/Kart numarası ile ödeme/);
 assert.match(sheet,/Apple Pay \/ dijital cüzdan/);
 assert.match(sheet,/Kartı yaklaştır/);
 assert.doesNotMatch(sheet,/<input\b|autocomplete="cc-|<form\b|<footer\b|https:\/\//i);
 assert.match(sheet,/şu anda|kullanılamıyor/i);
 assert.match(css,/#checkoutModal::backdrop/);
});

test('order path rechecks real quote and selected address, and sends only existing COD request after confirmation',async()=>{
 const fn=source.slice(source.indexOf('async function confirmCheckout(){'),source.indexOf('function setAccTab('));
 const exercise=async({fresh,answer=true,initialOpen=true,changeAddress=false}={})=>{
  const sent=[],shown=[],cartRows=[{productId:'fixture-product',quantity:1,color:'',size:''}];
  const bill={items:cartRows,sum:{sub:1000,shipping:200,tax:200,discount:0,total:1400},coupon:'',ok:true};
  const dialog={open:initialOpen},button={disabled:false};
  const ctx={quote:structuredClone(bill),selectedAddress:'fixture-address',state:{addresses:[{id:'fixture-address',countryCode:'TR'}]},$:(id)=>id==='checkoutModal'?dialog:button,requireAuth:()=>true,task:async cb=>{try{await cb()}catch(e){shown.push(e.message)}},
   calculate:async()=>{if(changeAddress)ctx.selectedAddress='different-address';return structuredClone(fresh??bill);},checkoutMoney:n=>String(n),confirm:text=>{shown.push(text);return answer},request:async(...args)=>{sent.push(args);return {order:{id:'fixture-order',orderNumber:'test-order'}}},coupon:'',syncCart:async()=>{},syncOrders:async()=>{},closeCheckoutModal:()=>{dialog.open=false},showView:()=>{},setAccTab:()=>{},toast:n=>shown.push(n),renderCart:()=>{}};
  const confirm=vm.runInNewContext(fn+'\nconfirmCheckout',ctx);await confirm();
  return {sent,shown,dialog};
 };
 const ok=await exercise();assert.equal(ok.sent.length,1);
 assert.equal(JSON.stringify(ok.sent[0]),JSON.stringify(['orders/create','POST',{items:[{productId:'fixture-product',quantity:1,color:'',size:''}],addressId:'fixture-address',countryCode:'TR',shippingMethod:'standard',currency:'TRY',paymentMethod:'cash_on_delivery',couponCode:''}]));
 assert.match(ok.shown[0],/kapıda ödemeli/);assert.equal(ok.dialog.open,false);
 for(const scenario of [{answer:false},{initialOpen:false},{changeAddress:true},{fresh:{ok:false}},{fresh:{ok:true,sum:{total:1500},items:[],coupon:''}}]){
  const result=await exercise(scenario);assert.equal(result.sent.length,0);
 }
});
test('payment amounts use exact minor units and consistently show two Turkish decimal places',()=>{
 const start=source.indexOf('function checkoutMoney('),end=source.indexOf('function checkoutPaymentReadiness(');
 assert.ok(start>=0&&start<end,'payment amount formatter missing');
 const money=vm.runInNewContext(source.slice(start,end)+'\ncheckoutMoney');
 assert.equal(money(153890),'₺1.538,90');
 assert.equal(money(0),'₺0,00');
 assert.equal(money(1),'₺0,01');
 assert.equal(money(NaN),'—');
});
