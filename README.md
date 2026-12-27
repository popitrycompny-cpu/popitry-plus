# Popitry+

Müşteri mağazası https://popitrycompny-cpu.github.io/popitry-plus/

Tek giriş dosyası `index.html`. Yayınlanmış mağaza ayarları, ürünler, kategoriler, mağazalar ve bannerlar Supabase popitry-commerce-api üzerinden okunur. Mercury ile aynı kaynak kullanılır. İkinci yönetim paneli veya yerel müşteri veritabanı yoktur.

Oturum bellekte tutulur. Sayfa yenilenirse yeniden giriş gerekir. Karşılaştırma ve son incelenenler bu oturuma aittir. Sepet, adresler, sipariş ve favoriler sunucudadır. Türkiye ve TRY için kapıda ödeme etkinliği API üzerinden kontrol edilir. Kart tahsilatı yapılmaz. İşlem yanıtı belirsizse sipariş geçmişini kontrol edin.

Test için Node ile `node --test storefront.test.mjs` çalıştırın. Katalog, filtre, varyant, oturum sınırı ve sepeti doğrulayın. Gerçek müşteri adına deneme siparişi oluşturmayın.

GitHub Pages ana daldaki HTML dosyasını yayınlar. Geri alma için önceki Git sürümünü kullanın. Flutter, Mercury ve Supabase ayrı dağıtımlardır.
