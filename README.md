# Popitry+

**Canlı müşteri mağazası (Cloudflare Workers):** https://popitry-plus.popitrycompny.workers.dev/

Mercury Admin: https://popitry-mercur-admin.pages.dev/

Eski GitHub Pages adresi: https://popitrycompny-cpu.github.io/popitry-plus/ (tam sürüm eşitliği doğrulanmadı; kanonik adres Cloudflare).

Tek giriş dosyası `index.html`. Yayınlanmış mağaza ayarları, ürünler, kategoriler, mağazalar ve bannerlar Supabase popitry-commerce-api üzerinden okunur. Mercury ile aynı kaynak kullanılır. İkinci yönetim paneli veya yerel müşteri veritabanı yoktur.

Oturum bellekte tutulur. Sayfa yenilenirse yeniden giriş gerekir. Karşılaştırma ve son incelenenler bu oturuma aittir. Sepet, adresler, sipariş ve favoriler sunucudadır. Türkiye ve TRY için kapıda ödeme etkinliği API üzerinden kontrol edilir. Kart tahsilatı yapılmaz. İşlem yanıtı belirsizse sipariş geçmişini kontrol edin.

Test için Node ile `node --test storefront.test.mjs` çalıştırın. Katalog, filtre, varyant, oturum sınırı ve sepeti doğrulayın. Gerçek müşteri adına deneme siparişi oluşturmayın.

Cloudflare Workers kanonik mağazayı yayınlar. Geri alma için önceki Git sürümünü kullanın. Flutter, Mercury ve Supabase ayrı dağıtımlardır.


## İzole 28 Aralık geliştirmesi

Tek arama ekranı ürün, kategori ve mağaza sonuçlarını sunar. Orijinal üst/alt menü, inline CSS ve ikonlar korunur. Sana Özel, mevcut gerçek katalog + kullanıcı oturumundaki görüntüleme, favori ve sepet sinyallerini kullanır; popüler sekmesi sadece doğrulanmış teslim edilmiş satış kaynağını gösterir. Ürün detayında gerçek medya galerisi, büyütme, varyant stok kontrolü, açıklama, mağaza ve ürün içi AI sohbeti bulunur. Mağazam doğrudan mevcut Cloudflare satıcı uygulamasını açar; satıcı oturumu/yetkilendirmesi o uygulamaya aittir.

Cloudflare Worker `/api/ai/chat` aynı origin üzerindedir; mevcut commerce API'deki müşteri oturumu doğrulanır. Sağlayıcı, Cloudflare Workers AI Llama 3.3 70B'dir; herhangi bir model anahtarı frontend'e veya GitHub'a konmaz. Girdi/çıktı boyutları ve Cloudflare konum bazlı oran sınırı uygulanır. Model yalnızca kamuya açık katalog verisi ve kullanıcının sohbet içeriğiyle çalışır; ürün kartları gerçek katalog kimlikleri ve stok/bütçe üzerinden doğrulanır. Modelin metinsel çıkarımları hata içerebilir; ürün kartları ve satıcı bilgileri esas alınmalıdır. Sohbet, ürün başına ayrı tutularak oturum belleğinde saklanır, çıkışta silinir. Hesaplar arası kalıcı sohbet ve kanıtlanmamış kargo/garanti bilgisi desteklenmez. Sağlayıcıya ulaşılamazsa yeniden deneme mesajı gösterilir; yapay yanıt veya yerel demo katalog kullanılmaz.

### Yayın ve doğrulama
- `node --test storefront.test.mjs worker.test.mjs post-deployment-smoke.test.mjs`: arayüz sözleşmeleri + Worker sağlayıcı sınırı ve güvenlik testleri (izole model test double).
- `node --test public-smoke.mjs`: yalnızca mevcut üretim API'sine salt-okunur kontroller.
- `node responsive-smoke.cjs`: Playwright/Chromium bulunan ortamda gerçek kamuya açık katalog verisi + izole oturum/sepet/AI yanıtı testleri; gerçek müşteriye veya ödeme sistemine yazma yok.
- Cloudflare yapılandırması bu dalda hazırlanmıştır; üretim Worker'ını değiştirme/deploy etme bu dalın onayı ve gerçek model smoke testi sonrasına bırakılmalıdır. AI binding ve rate-limit namespace hesabın Cloudflare dashboard'ında doğrulanmalı; AI çağrıları kullanım ücretine tabi olabilir. Mevcut Worker'ın geri alma sürümünü kaydet, önizleme/staging üzerinde yetkili test müşteri oturumuyla gerçek model çağrısını doğrula, ardından kodu onaylı şekilde yayınla. GitHub Pages statik yayınında AI uç noktası çalışmaz; Cloudflare hedeflenir.

### Yayın kapsamı
Bu dal yalnızca kullanıcı tarafından onaylanan görsel düzenlemeleri içerir. Üretimdeki mevcut API yönlendirmesi, kimlik doğrulama, sepet/sipariş işlevleri ve AI Worker aynen korunur. #18 ayrı entegrasyon adayı, henüz gerçek staging oturum doğrulaması gerektiren güvenlik ve ortam ayırma geliştirmelerini taşır. Bu görsel dal yeni AI sağlayıcısını etkinleştirmez ve gerçek AI çağrısı yapmaz. Varsayılan keşif akışında sipariş/sepet widget'ları genel gezinme kısayollarıdır; kişisel tutarlar/siparişler mevcut oturum ekranında gösterilir. Mevcut özel widget yapılandırması değişmez.

### Referans ve görsel kapsam (28 Aralık)
- Önceki kabul edilen masaüstü referansı: `popitry_ak_ll_al_veri.html`, tam SHA-256 `7516d8e2197a5e18c34475679ca52a7c36d73e41ffd34482505c1d6b33e36481`; 59.250 karakterlik inline CSS SHA-256 `d09b971d989c707fe13fb3c0ed020498c0e1f713e88042d88762817ee5c539b9`. Aday bu inline CSS ve 28 SVG kaynak varlığını korur.
- En son gönderilen `popitry_yerel.zip` içindeki `popitry_yerel.html`, 513.995 byte, tam SHA-256 `eaf967b416fb9f00cde8099bd5905780e6b2a7eb462176d9257f733d39b0cf4f`; 123.217 karakterlik inline CSS SHA-256 `e05c5a075ac8d00e8846bf47734954f854256a52a4feb32b76821af275028586`, 42 SVG. Farklı kaynaktır; birebir piksel veya tüm SVG uyumu doğrulanmadı.
- Menüde Sana Özel, mevcut reel/ürün akışı yönlendirmelerini korur. Ana sayfa mobil mozaik ve kategori fotoğraf stili, gerçek katalogla ve okunabilir kompakt boyutlarla uyarlanır; açık Mercury widget sırası önceliklidir. Masaüstünde tüm gezinme amacı üst menüde bulunur; çifte sabit dock kaldırılır. Son ZIP'in tüm CSS kuralları (bazıları aynı seçiciyi çakışan biçimde tanımlar) aynen taşınmadı.
- Tek arama; ürün, mağaza, kategori ve AI yönlendirme gerçek uçlarla ayrılır. Son ZIP'in ayrı chat benzeri arama yerleşimi ve dekoratif/demo yanıtları aynen aktarılmadı. Ürün detayındaki 3D/kamera düğmeleri görünür fakat **devre dışı**: gerçek GLB/USDZ, cihaz uyumu ve güvenli kamera/AR altyapısı doğrulanmadı. Yerel demo modeller, sahte tahminler veya gerçek kamera açılması yoktur.
- Ürün fotoğrafı/marka uyuşmazlığı gerçek katalog verisi ve satıcının yetkili görsel güncellemesiyle düzeltilmeli; değiştirilmedi. Gerçek AI sağlayıcı, staging oturum, gerçek ödeme ve native Flutter düzenleyici bu adayda doğrulanmış sayılmaz.
- HTML'de CSS ve runtime için `?v=` öneki ilgili dosyanın SHA-256 ilk 12 karakteridir; içerik değişince yeniden hesaplanır. CI, HTML'deki tam referans ve gerçek varlık SHA eşleşmesini doğrular; yayın sonrası smoke sürümlü URL'leri okur. 

### Son ZIP görsel eşleme — kaynak-parite adayı
`popitry_yerel.zip` (28 Aralık yüklemesi, SHA-256 bilgileri yukarıda) dinamik olarak kaynak HTML'ye farklı nesillerde arayüzler ekler. Demoyu veya yerel sipariş/yorum/AI verisini taşımadan aşağıdaki görünür parçalar gerçek API'lerle eşlendi:
- Mobil üst vitrin: kaynak v4 `#car/#dots` arama alanının önünde üç gerçek stoklu ürün, güncel katalog fiyatı ve ürüne gitme, yatay kaydırma ve sayfa düğmeleri. Otomatik hareket yerine klavye/manuel kaydırma tercih edildi; azaltılmış hareket ayarına saygı gösterilir. Masaüstünde kaynak son CSS gibi hero-bento kullanılır ve küçük CTA korunur. Mevcut Mercury açık `showHero`, CMS opt-in veya kayıtlı widget sırası varsa mobil varsayılan vitrin bu seçimi geçersiz kılmaz.
- Masaüstü `#mw` kısayolları ve `#hf` görünümü: mağaza, favoriler, kuponlar, Sana Özel, sepet ve fırsat kısayolları gerçek ekranlara gider. Varsayılan mobil `#hf` mozaik/ikili/tall/rail ve kısayolları gerçek ürünlerden seçilir. Açık kayıtlı Mercury widget sırası, boş sıra ve kapatılan öne çıkan ayarı korunur; varsayılan görsel akışta özel müşteri bilgisi gösterilmez.
- Masaüstü 1320px kaynak genişliği, bütün ekranlara viewport boyutu ve Sana Özel'de görsel + ürün bilgi paneli düzeni; mobilde dar ekrana uygun, gerçek ürün işlemleri korunur.
- Kaynak mağaza hero, logo/kapak ve ürün grid/filtre düzeni: logo/kapak yalnızca gerçek yayımlanan mağaza verisinden, yoksa kaynak görsel yerleşiminde gerçek ürün fotoğrafları ve isim kısaltması. Ürün–mağaza ilişkisi doğrulanır; yanlış mağazaya yönlendirme yok. #store/slug doğrudan açılabilir; mağaza seçici ayrı ve ürün listesi korunur. Teslimat/memnuniyet bilgisi doğrulanmamışsa gösterilmez ('—'), takipçi/ürün sayıları gerçek kayıt/API.
- Ürün Büyüt: yerel tam ekran dialog, gerçek katalog görseli oranı korunarak `contain`, klavye sağ/sol, Escape ve geri/kapama, odak iadesi ve arka plan kaydırma kilidi. 3D/AR servis doğrulanana kadar açıkça devre dışıdır.
- Bu aday birebir ZIP piksel eşliği iddia etmez. En son ZIP 42 SVG, dekoratif demo/yanlış fiyat/yorum/sipariş örnekleri ve birbirini ezen CSS katmanları içerir; gereken görsel yapı seçici olarak eşlendi. Ayrı satıcı yönetim çalışma alanı, #18 oturum/AI izolasyonu ve Commerce finans testleri ayrı geliştirmelerdir.

## Exact-source replacement candidate (supersedes prior visual parity iterations)

This DRAFT is built from the user's latest uploaded `popitry_yerel.zip`, not the prior live HTML. The original file (513,995 bytes, SHA-256 `eaf967b416fb9f00cde8099bd5905780e6b2a7eb462176d9257f733d39b0cf4f`) contains one 123,217-character stylesheet (SHA-256 `e05c5a075ac8d00e8846bf47734954f854256a52a4feb32b76821af275028586`), 28 static SVGs and 42 SVG tags counting script templates. The entire stylesheet is retained byte-for-byte in `index.html`. Of the 28 static SVGs, 24 normalize to identical elements in the sanitized shell. Four original static elements belong to superseded v11 views (AI orb, fictitious price-analysis chart, old reel arrows); v11 search and reel action icons use the actual latest-source paths. The source ZIP and all three original script bodies are excluded from this public repository.

View contract:
- Home: original navigation, mobile `#car/.cs/#dots` before search, v8 `#hf` mosaic/duo/tall/rail, v5 desktop `#mw/.sq/.big`. Actual published products and conditional Mercury settings only; no made-up coupons, discounts, orders, ratings or private counters.
- Categories: v3 image-backed `.ct` selector and source responsive grid; actual category/product mapping, filters and sorting.
- Search: v11 `#view-find` visual hero inside the single real search route; actual product/category/store search, budget filter and empty results.
- AI: v11 `#ai2` full-screen chat, source controls and existing authenticated genuine provider calls; no local model or similarity claim. Quick view remains above the chat. Provider readiness and live inference are not inferred from fixtures.
- Sana Özel: v11 `#rx/.sl/.art/.pnl/.acts` fullscreen source structure, source action icons, verified catalogue prices/stock, safe real favorites/cart/detail routes and public review read. No fake AI match percentages, demo reactions or invented captions. Grid mode is retained internally, but authoritative source uses full-screen feed.
- Public store: v5 `.big/.fs` source header, actual store identity, filter/sort/follow and separate picker; exact product-to-store linkage and deep URL. The source's older store hero is retained as non-visible markup under source styling rather than replacing the original v5 visual page.
- Account: v5 `#ph/.pc/.seg/.st3`, session-derived name/counts only, real customer account panes. Mağazam opens existing real seller panel; separate #22 embedded seller staging is not claimed merged.
- Product: original source detail, real gallery/zoom/variant/cart/price observations/review/Q&A/specs and source v6 sticky purchase bar. 3D/AR buttons clearly unavailable unless a verified provider exists. No fabricated shipping, warranty or return guarantees. Cart, deals, favorites, checkout and all eleven primary views retain source layout and existing server actions.

The narrow `integration.css` bridges control visibility, honest data states, overlays, keyboard/focus and explicit Mercury theme settings only. Prior visual patch CSS is no longer used. Original source local/demo scripts were audited, not executed or copied to public source. This candidate must be reviewed with actual browser screenshots and accepted by the owner before publication. Authenticated writes and test AI responses are isolated fixtures, not live transactions or independent proof of provider readiness.

### Checkout review candidate (non-production)

The native payment sheet exposes only the existing server-verified COD path, a recalculated TRY amount, account address selection and standard shipping. Cards and digital wallets remain explicitly unavailable until a provider-hosted/tokenized flow and verified server callbacks are integrated; no card number, CVV, device wallet request, NFC read, or fake success is implemented. Accepting a physical contactless card is merchant-side POS functionality and is not a buyer-browser feature. The order payload remains exclusively cash_on_delivery; the app rechecks the cart, address, method, and amount before confirmation. Browser tests use isolated cart, address, and payment readiness fixtures; no order is submitted or live transaction created.
