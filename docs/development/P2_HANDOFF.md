# P1.7 FINAL · P2 için tarihsel giriş sözleşmesi

Bu belge P1.7 teslimindeki sınırı gösterir. Güncel deneyler ve sonuçların sınırları [P2](P2.md) belgesindedir.

[Plan](../../ROADMAP.md) · [P1.7 FINAL](P1_7.md) · [Kapsam](V31_SCOPE.md) · [Bağımsız girdi okuyucusu](../../tools/science/studio/p2_intake.py)

## Mühendisin izleyeceği yol

Şehir projesinde tasarım yılına dön. Açık taslağı incele ve yalnız uygunsa onayla. Eski bir onayda girdiler değişmişse yeniden inceleme gerekir. **P2 girdilerini denetle** ile alıcı miktarlarını, boş kapasiteleri ve tarife toplamını gör. **P2 girdilerini indir** aynı onaylı şehir dosyasını verir. Dosya proje bilgilerini içerir. Oturum dışına gönderilmez. Tekrar açmak için **Tüm projeler** içindeki kurtarma seçeneğini kullan.

## Girdi ve ret kuralları

- Üretici CityDesk, taşıyıcı mevcut OE-CITY/8 veya OE-CITY/9 dosyasıdır. Başlık tüm geçmişin gerektirdiği en eski uyumlu okuyucuya göre seçilir. Eski biçimler Studio’da açılabilir. Tahsis eski tipse önce tesis ağına dönüştür, eksik türleri belirt ve onayla.
- Okuyucu arşiv bütünlüğünü ve bütün geçmişi denetler. Girdilerden tasarım yılını, bağımlı çalışmaları ve kapasiteyi yeniden hesaplar. Güncel revizyonun yalnız bir tahsisi vardır. Modül, ekran konumu, görünüm yılı, taslak, tahsis bileti ve hazır hesap sonucu aktarılmaz.
- Dosya özeti, şehir kimliği, revizyon, çalışma temeli ve yıl birlikte izlenir. Yalnız geçerli malzeme türü, kaynak, hedef, birim ve pozitif kütle kabul edilir. Yanlış takvim, eski çalışma, çevrim, tutarsız çıkış, değişmiş dosya veya kapasite ihlali işlemi durdurur. Bir dosyanın özeti imza veya bağımsız onay belgesi değildir.
- Python ve şehir motoru girdi ve son alıcı toplamlarını gram cinsinden karşılaştırır. kg/gün × çalışma günü × 1.000 veya t/yıl × 1.000.000 kullanılır. Alıcı bedeli önce gram × sent/ton olarak toplanır, yalnız toplam en yakın sente yuvarlanır. Şehir toplamı ve ara aktarmalar ikinci kez sayılmaz.
- Deneme girdisi 2031, 300 işletme günü, 550.000.000 g ve 2.330.000 senttir. Son alıcılarda kuru 300, organik 200, bakiye 50 t/yıl bulunur. Bunlar sentetik değerlerdir. P2 yalnız yeni girdilerden hesap yapar.

## İkinci teslimatın sırası

| Kimlikler | Sorumluluk | İlerleme koşulu |
| --- | --- | --- |
| 01.01–01.08 | Tesisler arası giriş, ürün, yan ürün, stok ve kapasite | Aynı yıl ve işletme takviminde ölçülmüş veya açıkça varsayılmış girdi, bağımsız kütle hesabı, çift sayımın reddi. |
| 02.01–02.06 | Saha geometrisi ve mühendislik sınırları | Her koordinat, kot, alan ve hacmin birimi ve kaynağı belirlenir. Eksik saha bilgisi görünür kalır. |
| 09.01–09.04 ve 09.06 | İlgili görselleştirme ve raporlama | Sayısal tablo ve diyagram aynı onaylı revizyonu yeniden üretir. |

Önce 01.01, 01.03 ve 01.08 için bu giriş örneğini yeniden çalıştır. Beyan edilen malzemeden proses verimi, nem, bileşen kökeni veya saha uygunluğu çıkarma. P2’nin 19 hedefi bu teslimatla kapanmaz. P1 hataları P1.7 FINAL üzerinde düzeltilir. P3–P7 planı ve 22 dış koşul korunur.
