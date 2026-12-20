# APEX V2 • 12 teslimat grubunun yol haritasıyla karşılaştırması

Bu belge [PR42Y FIX1 kaynağındaki](https://github.com/SimplePuddin/openenviro/tree/d90dcef27a3e6f9126640ee265e61af84b9a23baf6bc47bd58be96cd2d2d9d57) planı 98 hedefle karşılaştırır. İlk sütundaki numaralar yalnızca bu listedeki sırayı gösterir. **P01–P12** [özgün iş paketleridir](APEX_V2.md#original-work-packages). Teslimat grupları birden fazla pakete katkı sağlayabilir. Özgün 140 iş kimliğini ve [sahiplik tablosunu](APEX_V2.md#technical-backlog-ownership) koru.

| Kapsam | Adet | Anlamı |
| --- | ---: | --- |
| Var | 91 | Hedef önceki planda yer alıyor. Son sütun hangi davranışın sınanacağını gösterir. |
| Genişlet | 4 | İlgili çalışma var. Eksik kullanıcı adımı veya sınama koşulu bu plana eklendi. |
| Yeni | 3 | Önceki planda bu talep için ayrı bir hedef bulunamadı. Kaynak sütunu en yakın ilişkili işi gösterir. |

Bu sınıflar belge kapsamını gösterir. Uygulama durumunu [yetenek envanterinden](APEX_V2.md), [geliştirme kuyruğundan](implementation-queue.json) ve ilgili sürümün [kabul kanıtlarından](handoff.md) doğrula. Tamamlanmış bir davranışı yalnızca kapsamı genişliyorsa değiştir.

## Büyük paketlerle ilerleme

[Kalıcı kural](../../AGENTS.md#large-deliveries) uyarınca bir kullanıcı görevini tamamlayan uyumlu işleri aynı teslimatta topla. Hesap, arayüz, dışa aktarım, yeniden açma, belgeler ve testleri birlikte planla. Kullanıcının mümkünse tek ZIP indirip tek Windows CMD komutu çalıştırması yeterli olsun. On iki grup, on iki zorunlu kurulum veya sabit yayın sırası anlamına gelmez.

- **Başlangıçta** ilgili satırları, güncel kaynak ve kabul kayıtlarını karşılaştır. Hedeflenen kullanıcı görevini, korunacak davranışları ve bağımlılıkları yaz.
- **Geliştirirken** bilimsel yöntem, mimari ve arayüz değişikliklerini ayrı inceleyip geri alabilecek şekilde düzenle. Arayüz, erişilebilirlik ve çevrimdışı çalışma kontrollerini her ilgili teslimata dahil et.
- **Bölmek gerekirse** birlikte doğrulanamayan veya geri alınamayan kısmı, bağımlılığı ya da dış onayı belirt. Ertelenen satırın kimliğini ve sonraki kabul adımını kaydet. Bağımsız çalışmaları sürdür.
- **Teslimde** kapsamı, ölçülen sonucu, sürüm kanıtını ve kalan sınırları bildir. Hızlı geliştirme testlerinin ardından tüm zorunlu kabul kontrollerini aynı aday için uygula. Başarısız kontrolü atlama.

Örneğin [PR42Z önerisinde](checkpoint.json) bir yan akışın arıtma hedefi ve maliyeti ele alınırken 01.07, 01.08, 08.07 ve 09.07 birlikte değerlendirilebilir. Alıcı kapasitesi değişince miktar, maliyet ve rapor aynı proje sürümünde güncellenmeli. Hedef belgesizse eksik miktar görünür kalmalı. Bu örnek yeni bir kabul veya yayın kararı oluşturmaz.

## Ek kapsam

- [01.05 · Balyalama, saflık ve ürün kalitesi](#grup-01) — genişletilmiş kapsam
- [03.08 · Kullanıcı tanımlı proses](#grup-03) — genişletilmiş kapsam
- [06.04 · Otomatik senaryo oluşturma](#grup-06) — genişletilmiş kapsam
- [06.06 · Alternatif tesis önerileri](#grup-06) — yeni hedef
- [08.05 · Görsel tesis bağlantıları](#grup-08) — genişletilmiş kapsam
- [08.06 · Sürükle-bırak akış düzenleyicisi](#grup-08) — yeni hedef
- [09.08 · Fizibilite ve akademik raporlar](#grup-09) — yeni hedef

## Dizin

| Grup | Başlık | APEX paketi | Hedef |
| --- | --- | --- | ---: |
| 01 | [Bütünleşik tesis ağı](#grup-01) | P03 | 8 |
| 02 | [Depolama, su ve gaz mühendisliği](#grup-02) | P04 | 8 |
| 03 | [Yaşam döngüsü analizi ve proses kütüphanesi](#grup-03) | P05 | 8 |
| 04 | [İleri finans ve yatırım](#grup-04) | P01 | 6 |
| 05 | [İleri optimizasyon ve belirsizlik](#grup-05) | P06 | 9 |
| 06 | [Yapay zekâ destekli mühendislik](#grup-06) | P07 | 9 |
| 07 | [Küresel veri, GIS ve lojistik](#grup-07) | P08 | 8 |
| 08 | [Profesyonel arayüz ve tek çalışma alanı](#grup-08) | P02 | 10 |
| 09 | [3B tasarım, görselleştirme ve raporlar](#grup-09) | P09 | 8 |
| 10 | [OpenEnviro Academy](#grup-10) | P10 | 7 |
| 11 | [APEX V2 bağımsız bilimsel doğrulama](#grup-11) | P11 | 8 |
| 12 | [Nihai ürün ve yayın](#grup-12) | P12 | 9 |

## Kaynak anahtarı

- E, F ve R kodları [teknik iş listesine](technical-backlog.md), A00–A11 [karşılaştırma programına](competitive-capability.md#programs-and-evidence) aittir. Grup kodu o bölümdeki işleri birlikte gösterir.
- [14 proses](competitive-capability.md#comparison-scope), [LandGEM belgeleri](../models/landgem-evidence.md), [Web ve Studio](PR42S_WORKSPACE.md), [çevrimdışı modüller](APEX_V2.md#optional-offline-modules) ve [kullanıcı pilotları](APEX_V2.md#pilot-protocol) için ayrıntılı kapsamı izle.
- [Yatırım](PR42V_INVESTMENT.md), [belediye raporu](PR42W_MUNICIPAL.md), [yerel asistan](PR42X_ASSISTANT.md) ve [kapasite karşılaştırması](PR42Y_LIMITS.md) mevcut örneklerdir. Genel asistan ve tüm sistemin optimizasyonu ayrı hedeflerdir.

## Grup 01

**Bütünleşik tesis ağı** · [P03](APEX_V2.md#original-work-packages)

| No | Hedef | Kapsam | Kaynak | Kabul ölçütü |
| --- | --- | --- | --- | --- |
| 01.01 | Tesisler arası ortak akış | Var | [E06.01](technical-backlog.md#e06) | Her çıkışı bir sonraki tesisin girişine miktar, bileşim, birim ve yıl ile bağla. Aynı akımı iki kez tahsis etmeyi reddet. |
| 01.02 | Geri dönüş ve yeniden işleme | Var | [A01](competitive-capability.md#programs-and-evidence), [P03](APEX_V2.md#original-work-packages) | Yakınsayan bir çevrimi kapat. Yakınsamayan örnekte sonucu durdur ve sorunlu bağlantıyı göster. |
| 01.03 | Malzeme karıştırma ve ayırma | Var | [A01](competitive-capability.md#programs-and-evidence), [E02.01](technical-backlog.md#e02) | İki girişi karıştırıp böl. Her bileşenin girişini ürünler, artıklar ve tanımlı kayıplarla uzlaştır. |
| 01.04 | Optik, manuel ve mekanik ayrıştırma | Var | [E02.02](technical-backlog.md#e02) | Elek, optik ayırıcı ve elle ayırma sırasını değiştir. Her kademenin verimini ve kapasite sınırını göster. |
| 01.05 | Balyalama, saflık ve ürün kalitesi | Genişlet | [E02.01](technical-backlog.md#e02), [E02.02](technical-backlog.md#e02) | Balya bazında saflığı ve kirliliği alıcı şartıyla karşılaştır. Reddedilen ürüne gelir yazma ve akıbetini izle. |
| 01.06 | Yakma, piroliz ve gazlaştırma | Var | [E04](technical-backlog.md#e04), [P03](APEX_V2.md#original-work-packages) | Üç ayrı modeli aynı yıllık besleme sınırında karşılaştır. Kimyasal enerji ile net elektrik üretimini ayır. |
| 01.07 | Kül, digestat, gaz ve diğer yan ürünler | Var | [E03.03](technical-backlog.md#e03), [E04.02](technical-backlog.md#e04), [P03](APEX_V2.md#original-work-packages) | Her çıkışın sonraki arıtma veya bertaraf hedefini, kapasitesini ve maliyet dayanağını göster. Belgesiz miktarı açık bırak. |
| 01.08 | Ortak kapasite, maliyet ve kütle dengesi | Var | [E06.01](technical-backlog.md#e06), [F08.01](technical-backlog.md#f08) | İki tesisin aynı alıcıyı kullandığı yılda toplam yükü denetle. Aşımı ve maliyeti gizlemeden göster. |

## Grup 02

**Depolama, su ve gaz mühendisliği** · [P04](APEX_V2.md#original-work-packages)

| No | Hedef | Kapsam | Kaynak | Kabul ölçütü |
| --- | --- | --- | --- | --- |
| 02.01 | Düzenli depolama hücreleri | Var | [E01.02](technical-backlog.md#e01), [P04](APEX_V2.md#original-work-packages) | Hücre açılışı, dolması ve kapanışında kullanılabilir hacmi ve aktif alanı yeniden hesapla. |
| 02.02 | Aylık su dengesi | Var | [E01.01](technical-backlog.md#e01), [P04](APEX_V2.md#original-work-packages) | Kuru ve yağışlı ayları sınayıp yağış, akış, buharlaşma, sızıntı ve stok değişimini uzlaştır. |
| 02.03 | Sızıntı suyu ve kirletici yükleri | Var | [E01.03](technical-backlog.md#e01), [E01.04](technical-backlog.md#e01) | Debi ve konsantrasyondan dönemsel yükleri doğrula. Arıtma kalıntılarını ayrı izle. |
| 02.04 | Drenaj, örtü ve geçirimsizlik | Var | [E05.01](technical-backlog.md#e05), [E05.02](technical-backlog.md#e05) | Katman alanlarını, drenajı ve örtünün tükettiği hacmi ilgili hücreyle bağla. |
| 02.05 | Gaz toplama, yakma, oksidasyon ve enerji | Var | [P04](APEX_V2.md#original-work-packages) | Üretilen metanı toplama, kaçak, oksidasyon ve kullanım yollarında bir kez say. Net enerjiyi ayrıca doğrula. |
| 02.06 | Kapatma ve sonrasındaki bakım | Var | [E05.02](technical-backlog.md#e05), [E05.03](technical-backlog.md#e05) | Kapanış yılından sonra izleme, gaz, su ve bakım giderlerini beyan edilen süre boyunca sürdür. |
| 02.07 | LandGEM 3.02 farkı | Var | [P04](APEX_V2.md#original-work-packages), [F12.02](technical-backlog.md#f12) | Özgün çalışma kitabının sürümünü, varsayımlarını ve birimlerini doğrula. Birden fazla k değeri için yıllık dizileri bağımsız hesapla. Kanıt eksikse farkı açık tut. |
| 02.08 | HELP ve WARM karşılaştırmaları | Var | [F12.02](technical-backlog.md#f12) | Su dengesi ve çevresel etki için ayrı referans örnekleri, sürümler ve önceden tanımlı toleranslar kullan. |

## Grup 03

**Yaşam döngüsü analizi ve proses kütüphanesi** · [P05](APEX_V2.md#original-work-packages)

| No | Hedef | Kapsam | Kaynak | Kabul ölçütü |
| --- | --- | --- | --- | --- |
| 03.01 | LCI ve LCIA | Var | [P05](APEX_V2.md#original-work-packages), [A02](competitive-capability.md#programs-and-evidence) | Envanter akışlarını uyumlu karakterizasyon faktörleriyle eşleştir. Eşleşmeyen akışları raporla. |
| 03.02 | Fonksiyonel birim ve sistem sınırları | Var | [P05](APEX_V2.md#original-work-packages) | Alternatifleri aynı hizmet, dönem ve sınırda karşılaştır. Tahsis ve kesme kurallarını kaydet. |
| 03.03 | Çevresel etki kategorileri | Var | [P05](APEX_V2.md#original-work-packages) | Her kategori için yöntem, sürüm, birim ve kapsama oranını göster. Eksik faktörü sıfır sayma. |
| 03.04 | Bölgesel ve zamana bağlı faktörler | Var | [A02](competitive-capability.md#programs-and-evidence) | Aynı envanterin sabit ve bölge-yıl bazlı faktörlerle verdiği farkı açıkla. |
| 03.05 | Arka plan veri tabanları ve haklar | Var | [P05](APEX_V2.md#original-work-packages), [F12.03](technical-backlog.md#f12) | Kaynak, sürüm, kullanım ve dağıtım iznini kaydet. İzni belirsiz veriyi paketleme. |
| 03.06 | Proses bazlı katkı analizi | Var | [P05](APEX_V2.md#original-work-packages) | Her kategori toplamını proses ve madde katkılarından yeniden üret. |
| 03.07 | 14 referans proses | Var | [P05](APEX_V2.md#original-work-packages), [A00](competitive-capability.md#programs-and-evidence) | Her SWOLF-Py prosesi için karşılık, sınır, izinli örnek ve açık eksik kaydet. Kanıtsız eşdeğerlik ileri sürme. |
| 03.08 | Kullanıcı tanımlı proses | Genişlet | [P05](APEX_V2.md#original-work-packages), [A01](competitive-capability.md#programs-and-evidence) | Kendi girdileri, çıktıları, birimleri ve koşullu rotalarıyla bir proses tanımla. Kaydet, yeniden aç ve dengesiz örneği reddet. |

## Grup 04

**İleri finans ve yatırım** · [P01](APEX_V2.md#original-work-packages)

| No | Hedef | Kapsam | Kaynak | Kabul ölçütü |
| --- | --- | --- | --- | --- |
| 04.01 | Fiyata bağlı işletme kararları | Var | [P01](APEX_V2.md#original-work-packages) | Fiyatı değiştirince işletme planının ve sıralamanın hangi koşulda değiştiğini göster. |
| 04.02 | Bölgesel fiyat ve piyasa koşulları | Var | [P01](APEX_V2.md#original-work-packages), [F08.01](technical-backlog.md#f08) | Fiyatın bölge, tarih, para birimi ve reel veya nominal temelini sakla. Farklı piyasaları ayrı değerlendir. |
| 04.03 | Yenileme ve tesis ömrü | Var | [F08.01](technical-backlog.md#f08), [A03](competitive-capability.md#programs-and-evidence) | Ekipman ömrüne göre yenileme yılını belirle. Yenileme ve bakım giderlerini ayrı hesapla. |
| 04.04 | Devreden çıkarma | Var | [A03](competitive-capability.md#programs-and-evidence), [P01](APEX_V2.md#original-work-packages) | Kapanış giderini, kalan değeri ve bakım yükümlülüğünü doğru yılda ve yalnız bir kez işle. |
| 04.05 | Çok yıllı kapasite yatırımları | Var | [A03](competitive-capability.md#programs-and-evidence), [F08.08](technical-backlog.md#f08) | Kademeli genişleme ile tek seferlik yatırımı aynı talep ve bütçede karşılaştır. |
| 04.06 | Tesis seçimi, işletme ve finansın ortak optimizasyonu | Var | [P01](APEX_V2.md#original-work-packages), [F08.08](technical-backlog.md#f08) | Tesis boyutu, yatırım yılı ve yıllık dağıtımı birlikte seç. CAPEX, OPEX, satış, NPV, IRR ve geri ödemeyi aynı nakit akışından doğrula. Tanımsız getiriyi işaretle. |

## Grup 05

**İleri optimizasyon ve belirsizlik** · [P06](APEX_V2.md#original-work-packages)

| No | Hedef | Kapsam | Kaynak | Kabul ölçütü |
| --- | --- | --- | --- | --- |
| 05.01 | Monte Carlo simülasyonları | Var | [F08.04](technical-backlog.md#f08), [F08.05](technical-backlog.md#f08) | Örnek sayısı, dağılım, sınırlar ve tohum ile örnekleri yeniden üret. Geçersiz örnekleri say. |
| 05.02 | Korelasyonlu değişkenler | Var | [F08.04](technical-backlog.md#f08) | Bağımlılık varsayımını kaydet. Geçersiz korelasyon girdisini reddet ve üretilen örneklerde ilişkiyi denetle. |
| 05.03 | P10, P50 ve P90 | Var | [F08.06](technical-backlog.md#f08) | Üç yüzdeliği örnek sayısı ve yakınsamayla birlikte göster. Güven aralığı olarak yorumlama. |
| 05.04 | Hassasiyet analizi | Var | [F08.06](technical-backlog.md#f08) | Kararı en çok etkileyen girdileri aralıklarıyla sırala. Fiyat değişiminde sıralamanın döndüğü eşiği doğrula. |
| 05.05 | Çok amaçlı optimizasyon | Var | [F08.08](technical-backlog.md#f08) | Bütçe ve alan kısıtları altında maliyet, emisyon ve geri kazanım hedeflerini birlikte değerlendir. |
| 05.06 | Pareto alternatifleri | Var | [F08.08](technical-backlog.md#f08) | Küçük bir örnekte tüm seçenekleri tarayıp baskın olmayan çözümleri doğrula. |
| 05.07 | Sağlam ve stokastik optimizasyon | Var | [A04](competitive-capability.md#programs-and-evidence), [F08.09](technical-backlog.md#f08) | Planları karar sırasında kullanılmayan senaryolarda sınayıp uygunluk ve ek maliyeti ölç. |
| 05.08 | Hedefe göre ters hesaplama | Var | [F08.07](technical-backlog.md#f08) | Bir hedefi sağlayan sınırlı girdi aralığını ara. Erişilemeyen hedefe çözüm üretme. |
| 05.09 | Belirsizlik altında karar desteği | Var | [P06](APEX_V2.md#original-work-packages), [F08.09](technical-backlog.md#f08) | Olasılıklar bilinmediğinde ağırlık uydurma. Her alternatifin riskini ve elenme nedenini göster. |

## Grup 06

**Yapay zekâ destekli mühendislik** · [P07](APEX_V2.md#original-work-packages)

| No | Hedef | Kapsam | Kaynak | Kabul ölçütü |
| --- | --- | --- | --- | --- |
| 06.01 | Doğal dille proje oluşturma | Var | [F06.11](technical-backlog.md#f06) | Nüfus ve süre içeren bir istekten düzenlenebilir proje taslağı üret. Onay öncesi projeyi değiştirme. |
| 06.02 | Eksik verileri sorma | Var | [F06.06](technical-backlog.md#f06), [F06.11](technical-backlog.md#f06) | Eksik miktar, birim, dönem ve kaynağı sor. Eksik değerle hesaplanamayan sonucu belirt. |
| 06.03 | Kaynak destekli açıklamalar | Var | [P07](APEX_V2.md#original-work-packages), [F06.12](technical-backlog.md#f06) | Her sayıyı araç çıktısına, yöntem açıklamasını erişilebilir kaynağa bağla. Sahte atıfları reddet. |
| 06.04 | Otomatik senaryo oluşturma | Genişlet | [P07](APEX_V2.md#original-work-packages), [F03.08](technical-backlog.md#f03) | Önerilen seçenekleri ayrı, yeniden hesaplanabilir taslaklara dönüştür. Ana projeden farklarını onaydan önce göster. |
| 06.05 | Hesap hataları ve tutarsızlıklar | Var | [F03.05](technical-backlog.md#f03), [F06.06](technical-backlog.md#f06) | Birim, veri ve denge tutarsızlıklarını hesap motorunun doğrulayıcısıyla saptayıp hatalı alana yönlendir. |
| 06.06 | Alternatif tesis önerileri | Yeni | [F08.08](technical-backlog.md#f08), [P07](APEX_V2.md#original-work-packages) | Asistan, doğrulanmış adaylar arasından kapasiteye uygun tesis bileşimleri önersin. Elenenleri gerekçeleriyle gösterip seçenek yoksa bunu açıklasın. |
| 06.07 | Yapay zekâ destekli rapor | Var | [F11.04](technical-backlog.md#f11), [P07](APEX_V2.md#original-work-packages) | Taslak metni hesap kayıtlarına bağla. Değişen proje sürümünde eski metni işaretle ve yeniden üret. |
| 06.08 | Gerçek LLM ve MCP bağlantısı | Var | [F06.05](technical-backlog.md#f06), [F06.10](technical-backlog.md#f06), [A08](competitive-capability.md#programs-and-evidence) | İzinli istemciyle gerçek araç çağrısını ve bağlantı kesildiğinde yerel çalışmayı sınayıp kanıtları ayır. |
| 06.09 | Onay, geri alma ve gizlilik | Var | [P07](APEX_V2.md#original-work-packages), [F03.07](technical-backlog.md#f03), [F06.08](technical-backlog.md#f06) | Gönderilecek veriyi önceden göster. Veri aktarımını ve proje değişikliğini ayrı onaylat. Eski öneriyi reddet ve uygulanan işlemi geri al. |

## Grup 07

**Küresel veri, GIS ve lojistik** · [P08](APEX_V2.md#original-work-packages)

| No | Hedef | Kapsam | Kaynak | Kabul ölçütü |
| --- | --- | --- | --- | --- |
| 07.01 | TÜİK, Eurostat, OECD ve Dünya Bankası | Var | [F09.01](technical-backlog.md#f09) | Her sağlayıcı için veri tanımı, dönem, lisans ve erişimi denetle. İzinli veriyi birim eşlemesinden sonra içe al. |
| 07.02 | Belediye ve bölge profilleri | Var | [F02.09](technical-backlog.md#f02), [P08](APEX_V2.md#original-work-packages) | Yerel ölçüm ile bölgesel tahmini ayır. Dil değişince veri kaynağı ve para birimi değişmesin. |
| 07.03 | Haritada tesis konumlandırma | Var | [F09.02](technical-backlog.md#f09), [F09.03](technical-backlog.md#f09) | Bir tesisi haritada konumlandır. Aynı projeyi haritasız da aç ve düzenle. |
| 07.04 | GeoJSON ve koordinatlar | Var | [F09.06](technical-backlog.md#f09) | Koordinat sistemini ve geometriyi doğrula. İçe ve dışa aktarımda konumu koru. |
| 07.05 | Tesis yeri uygunluğu | Var | [F09.05](technical-backlog.md#f09) | Eğim, koruma alanı ve tampon mesafelerini uygula. Eksik katmanda uygunluk iddiasını sınırla. |
| 07.06 | Gerçek yol ağıyla rota optimizasyonu | Var | [F09.04](technical-backlog.md#f09), [A06](competitive-capability.md#programs-and-evidence) | Erişimi kısıtlı yol ve yol kapanması örneklerinde rotayı yeniden hesapla. Ulaşılamayan noktayı göster. |
| 07.07 | Trafik, vardiya ve hizmet süreleri | Var | [F09.04](technical-backlog.md#f09), [P08](APEX_V2.md#original-work-packages) | Hizmet ve yol sürelerini birlikte denetle. Vardiyayı aşan rotayı işaretle. |
| 07.08 | Yakıt, maliyet ve emisyon | Var | [P08](APEX_V2.md#original-work-packages) | Rota değişikliğinin yakıt, yıllık maliyet ve emisyona etkisini filo hesabıyla uzlaştır. |

## Grup 08

**Profesyonel arayüz ve tek çalışma alanı** · [P02](APEX_V2.md#original-work-packages)

| No | Hedef | Kapsam | Kaynak | Kabul ölçütü |
| --- | --- | --- | --- | --- |
| 08.01 | Tüm modüller için ortak proje | Var | [F03.01](technical-backlog.md#f03), [P02](APEX_V2.md#original-work-packages) | Veriyi bir kez gir. Aynı proje ve revizyonda bağımlı sonuçları güncelle veya geçmiş olarak işaretle. |
| 08.02 | Başlangıç, proje ve uzman modları | Var | [F04.03](technical-backlog.md#f04) | Mod değiştirirken girilen değerleri, kaynağı ve taslağı koru. |
| 08.03 | Profesyonel tasarım sistemi | Var | [F11.01](technical-backlog.md#f11) | Ortak tipografi, boşluk, kontrast, odak ve hata durumlarını üç dilde ve dar ekranlarda denetle. |
| 08.04 | Anlaşılır navigasyon | Var | [F04.01](technical-backlog.md#f04), [F11.05](technical-backlog.md#f11) | İlk görevden tesise, sonuca ve kaynak girdiye klavyeyle ulaş. Kullanıcı sonraki adımı görebilsin. |
| 08.05 | Görsel tesis bağlantıları | Genişlet | [F11.02](technical-backlog.md#f11), [A01](competitive-capability.md#programs-and-evidence) | Her bağlantıda kaynak, hedef, akış yönü, yıl, miktar ve birimi göster. Eksik hedefi görünür kıl. |
| 08.06 | Sürükle-bırak akış düzenleyicisi | Yeni | [F03.06](technical-backlog.md#f03), [F04.10](technical-backlog.md#f04), [A01](competitive-capability.md#programs-and-evidence) | Bağlantıyı sürükleyerek veya klavyeyle kur, değiştir ve geri al. Uygunsuz bağlantıyı ve çift tahsisi kaydetmeden reddet. |
| 08.07 | Akıllı veri girişi | Var | [F04.04](technical-backlog.md#f04), [F04.05](technical-backlog.md#f04), [F04.07](technical-backlog.md#f04) | Gerekli alanları bağlama göre göster. Birim, kaynak ve sınır hatalarını veri kaybetmeden düzelt. |
| 08.08 | Web ve yerel Studio geçişi | Var | [P02](APEX_V2.md#original-work-packages), [PR42S](PR42S_WORKSPACE.md) | Tekrar giriş istemeden proje kimliğini, sürümü ve yılı doğrula. Geç gelen yanıt yeni düzenlemeyi ezmesin. |
| 08.09 | İsteğe bağlı çevrimdışı modüller | Var | [P02](APEX_V2.md#original-work-packages), [F09.10](technical-backlog.md#f09) | İzinli kurulum, çevrimdışı açılış, kesilen güncelleme, geri dönüş ve kaldırmayı proje verisini koruyarak sına. |
| 08.10 | Performans ve kapasite | Var | [F11.07](technical-backlog.md#f11), [A10](competitive-capability.md#programs-and-evidence) | Başlangıç, çevrimdışı toplam, katalog ve ek modülleri ayrı ölç. Önceden çalışan özellikleri koru. Bütçe değişikliğini gerekçe ve açık onaya bağla. |

## Grup 09

**3B tasarım, görselleştirme ve raporlar** · [P09](APEX_V2.md#original-work-packages)

| No | Hedef | Kapsam | Kaynak | Kabul ölçütü |
| --- | --- | --- | --- | --- |
| 09.01 | Arazi ve yükseklik modelleri | Var | [F09.07](technical-backlog.md#f09) | Çözünürlük, düşey referans ve eksik hücrelerin hacim hesabına etkisini raporla. |
| 09.02 | Üç boyutlu tesis ve depolama geometrileri | Var | [F09.08](technical-backlog.md#f09) | Tesis ve depolama hücresini aynı ölçekte göster. Hacmi bağımsız hesapla karşılaştır ve erişilebilir 2B görünüm sun. |
| 09.03 | Kesitler ve ölçekli çizimler | Var | [P09](APEX_V2.md#original-work-packages), [F09.08](technical-backlog.md#f09) | Bilinen boyuttaki kesitte eksen, birim ve çıktı ölçeğini doğrula. |
| 09.04 | DXF doğrulaması | Var | [F09.09](technical-backlog.md#f09) | Dosyayı bağımsız CAD okuyucuda aç. Katman, koordinat ve gerçek uzunluğu karşılaştır. |
| 09.05 | Etkileşimli Sankey diyagramları | Var | [P09](APEX_V2.md#original-work-packages), [F11.06](technical-backlog.md#f11) | Akıştan bileşenlerine ve kaynak veriye git. Klavyeyle erişilebilen eşdeğer tablo sun. |
| 09.06 | Enerji, su, karbon ve para akışları | Var | [F11.02](technical-backlog.md#f11) | Aynı yıl ve sistem sınırında kütleyle birlikte göster. Fiziksel karbonu iklim etkisinden ayır. |
| 09.07 | Tüm belediye sisteminin raporu | Var | [P09](APEX_V2.md#original-work-packages), [F11.04](technical-backlog.md#f11) | Toplamadan nihai bertarafa kadar yıllık hesapları aynı projeden üret. Eksik akış ve maliyetleri tüm çıktılarda koru. |
| 09.08 | Fizibilite ve akademik raporlar | Yeni | [F11.04](technical-backlog.md#f11), [P09](APEX_V2.md#original-work-packages) | Aynı çalışmadan iki şablon üret. Fizibilitede yatırım, kısıt ve riskleri, akademik raporda yöntem, kaynak, belirsizlik ve tekrarlama adımlarını göster. Ortak sayıları eşleştir. |

## Grup 10

**OpenEnviro Academy** · [P10](APEX_V2.md#original-work-packages)

| No | Hedef | Kapsam | Kaynak | Kabul ölçütü |
| --- | --- | --- | --- | --- |
| 10.01 | Çevrimdışı mühendislik dersleri | Var | [P10](APEX_V2.md#original-work-packages), [F10.01](technical-backlog.md#f10) | Ağ olmadan ders ara, örneği çalıştır ve kaydedilen ilerlemeyi aç. |
| 10.02 | Etkileşimli örnek projeler | Var | [F10.02](technical-backlog.md#f10), [F10.03](technical-backlog.md#f10) | Öğrenci varsayımı değiştirdiğinde hesabın ve açıklamanın nasıl değiştiğini göster. |
| 10.03 | Otomatik problem üretimi | Var | [F10.04](technical-backlog.md#f10) | Aynı tohumla aynı soruyu üret. Çözümsüz varyantları ele ve beklenen yanıtı bağımsız doğrula. |
| 10.04 | Öğrenci ilerleme takibi | Var | [F10.06](technical-backlog.md#f10) | Deneme geçmişini izinle taşı. Eski kaydı sessizce değiştirme ve silme seçeneği sun. |
| 10.05 | Birim hatası ve kavram yanılgısı | Var | [P10](APEX_V2.md#original-work-packages), [F10.03](technical-backlog.md#f10) | Aynı hatalı sayıya yol açan iki farklı yanlış için uygun ve ayrı geri bildirim üret. |
| 10.06 | Eğitmen araçları | Var | [F10.02](technical-backlog.md#f10), [F10.05](technical-backlog.md#f10) | Görev oluşturma ve öğrenci önizlemesini sına. Özel cevap anahtarlarını öğrenci paketinden ayır. |
| 10.07 | Öğrenci ve mühendis pilotları | Var | [F04.12](technical-backlog.md#f04), [P10](APEX_V2.md#original-work-packages), [A09](competitive-capability.md#programs-and-evidence) | İzinli iki grupta ilk denemeyi, yardımı, süreyi, hataları ve başarıyı ayrı kaydet. Otomatik testleri katılımcı sonucu sayma. |

## Grup 11

**APEX V2 bağımsız bilimsel doğrulama** · [P11](APEX_V2.md#original-work-packages)

| No | Hedef | Kapsam | Kaynak | Kabul ölçütü |
| --- | --- | --- | --- | --- |
| 11.01 | SWOLF-Py ve diğer yazılımlar | Var | [A00](competitive-capability.md#programs-and-evidence), [A11](competitive-capability.md#programs-and-evidence) | Aynı işlev, sürüm, sınır ve izinli girdilerle karşılaştır. Erişilemeyen örnekleri ayrı bildir. |
| 11.02 | Yayınlanmış örnekleri yeniden üretme | Var | [F12.02](technical-backlog.md#f12), [A11](competitive-capability.md#programs-and-evidence) | Önceden belirlenen toleranslarla referans çıktıları karşılaştır. Uyumsuz örnekleri de sakla. |
| 11.03 | Bağımsız araştırmacı değerlendirmesi | Var | [F12.04](technical-backlog.md#f12) | İzin, uzmanlık, sürüm, bağımsız yöntem ve itirazları kaydet. İç testi dış kabul sayma. |
| 11.04 | Gerçek saha verileri | Var | [F12.02](technical-backlog.md#f12) | İzinli saha ölçümlerini aynı yer, dönem ve birimde eşleştir. Sentetik veriyi ve eksik ölçümleri ayır. |
| 11.05 | Performans ve doğruluk | Var | [A10](competitive-capability.md#programs-and-evidence), [A11](competitive-capability.md#programs-and-evidence) | Eş donanım ve iş yükünde aynı doğruluk hedefiyle tekrarlı süre, bellek ve hata ölçümleri sun. |
| 11.06 | A00–A11 karşılaştırma programı | Var | [A00–A11](competitive-capability.md#programs-and-evidence) | Her program için kanıtı, kapsamı, karşılanmayan koşulları ve sonraki deneyi ayrı kaydet. |
| 11.07 | Bilimsel referans sorunları | Var | [F12.02](technical-backlog.md#f12), [F12.10](technical-backlog.md#f12) | Her farkın kaynağını ve sürüm etkisini incele. Çözülemeyen farkın sınırladığı iddiaları açıkça belirt. |
| 11.08 | Akademik yayın hazırlığı | Var | [F12.07](technical-backlog.md#f12) | Tekrarlanabilir deney, yöntem, olumsuz sonuç, katkı ve veri izinlerini derle. Gönderim kararı 12.08 kapsamındadır. |

## Grup 12

**Nihai ürün ve yayın** · [P12](APEX_V2.md#original-work-packages)

| No | Hedef | Kapsam | Kaynak | Kabul ölçütü |
| --- | --- | --- | --- | --- |
| 12.01 | Marka ve isim | Var | [R00.01](technical-backlog.md#r00), [R00.02](technical-backlog.md#r00) | Onaydan sonra ad, logo, adres ve paket kimliklerinin geçişini ayrı ayrı doğrula. |
| 12.02 | Lisans ve fikrî haklar | Var | [F12.03](technical-backlog.md#f12), [R00.04](technical-backlog.md#r00) | Önceki hakları ve atıfları koru. Yeni lisans ve dağıtım izinlerini belgeleyip onaya sun. |
| 12.03 | Eski projelerin güvenli taşınması | Var | [F05.05](technical-backlog.md#f05), [R00.03](technical-backlog.md#r00) | V1–V9 ve OE-CITY kayıtlarını özgün dosyayı koruyarak taşı. Hesap ve geçmişin yeniden üretimini doğrula. |
| 12.04 | Kurulum ve güncelleme | Var | [P12](APEX_V2.md#original-work-packages), [F12.09](technical-backlog.md#f12) | Temiz kurulum, yükseltme, kesinti ve önceki sürüme dönüşte kullanıcı verilerini karşılaştır. |
| 12.05 | Kullanıcı ve geliştirici belgeleri | Var | [F04.09](technical-backlog.md#f04), [F05.08](technical-backlog.md#f05) | Yeni kullanıcı örneği ile geliştirici API ve doğrulama örneğini temiz ortamda uygula. |
| 12.06 | Güvenlik ve bakım | Var | [F12.06](technical-backlog.md#f12), [P12](APEX_V2.md#original-work-packages) | Güvenlik bildirimi, bağımlılık denetimi, desteklenen sürümler ve bakım sürecini yayıma hazırla. |
| 12.07 | npm ve PyPI kararları | Var | [P12](APEX_V2.md#original-work-packages), [R00.04](technical-backlog.md#r00) | Her dağıtımı bağımsız kurup doğrula. Her kayıt deposu için ayrıca izin al. |
| 12.08 | DOI ve akademik yayın | Var | [F12.07](technical-backlog.md#f12), [F12.08](technical-backlog.md#f12) | Katkı ve sürüm bilgilerini kontrol et. Arşivleme, DOI ve dergi başvurusunu ayrı onay ve gerçek kayıtlarla izle. |
| 12.09 | Kararlı sürüm kabulü | Var | [F12.10](technical-backlog.md#f12), [P12](APEX_V2.md#original-work-packages) | Yazılım, bağımsız bilimsel kanıt, haklar ve kullanıcı pilotlarını ayrı denetle. Açık engelleri başarı olarak işaretleme. |
