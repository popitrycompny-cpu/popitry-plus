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

### Ortam ayrımı
Yalnızca kanonik Workers hostname üretim Commerce API'sine yönlenir; aday önizleme ve diğer hostname'ler mevcut ayrı Supabase staging API'sini kullanır. Bu adayın canlı önizleme dağıtımı/oturumu doğrulanmadı. Gerçek AI kullanımı, mevcut sağlayıcı ve kullanım kotası doğrulanıp açık onay verilene kadar varsayılan kapalıdır; `AI_ENABLED=true` yalnızca doğrulanmış ortam ayarıyla verilebilir. CI model ve özel işlemleri test fixture ile sınar; gerçek sağlayıcı çağrısı yapmaz.
