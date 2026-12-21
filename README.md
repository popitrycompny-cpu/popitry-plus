# Popitry+ — Yeni Nesil Akıllı Alışveriş

Canlı web uygulaması (tek dosya, sıfır harici bağımlılık):
- **Canlı site (GitHub Pages):** https://popitrycompny-cpu.github.io/popitry-plus/
- **Cloudflare hazır yapılandırma:** `wrangler.jsonc` ve `.assetsignore`

## Çalışan Özellikler (İstemci Taraflı / `localStorage`)
- **Ürün detay & varyant seçimi:** Gerçek renk seçimi, stok kontrolü, dinamik mağaza bağlantısı, kalıcı Soru & Cevap, yıldızlı kullanıcı yorumları, paylaşım deep-link (`?product=<id>`).
- **Sepet & kuponlar:** Renk varyantı takibi, stok sınırı, sepeti temizleme, ₺1.500 üzeri ücretsiz aynı gün kargo, kuponlar (`POPITRY10`, `HOSGELDIN15`, `KARGO0`).
- **Satın alma & sipariş takibi:** Form doğrulamalı ödeme modalı (Test Kartı / Kapıda Ödeme / Havale-EFT), sipariş fişi modalı, stok düşme, iptalde stok iadesi, tekrar sepete ekleme ve test durum ilerletme.
- **Profil & bildirimler:** Düzenlenebilir profil/adres, gerçek sipariş/favori/alarm sayıları, dinamik bildirimler.
- **Satıcı modu (`Mağazam`):** Mağaza bilgisi düzenleme, ürün ekleme/düzenleme/silme (hazır görsel veya dosya yükleme), gelen sipariş ve gerçek ciro özeti.
- **Akıllı arama:** Bütçe algılama (ör. `3000 altı kulaklık`) ve anahtar kelime eşleşmesi.

## Önemli Not (Backend / Ödeme)
Bu sürüm **test ödeme modunda** çalışır: siparişler, ürünler ve yorumlar kullanıcının tarayıcısında (`localStorage`) saklanır; **gerçek kart çekimi yapılmaz**. Gerçek çok kullanıcılı veritabanı ve ödeme için Supabase + iyzico/PayTR/Stripe entegrasyonu gerekir.
