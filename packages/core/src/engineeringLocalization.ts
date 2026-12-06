/** Presentation-only engineering messages. Never pass scenario names, IDs or arbitrary user text. */
const messages = new Map<string, readonly [string, string]>([
  ['Manual L0 exceeds the selected Buswell sample potential on an assumed common gas-volume basis. Review composition and volume conditions.', ['Manuel L0, ortak bir gaz hacmi esası varsayımı altında seçilen Buswell numunesinin potansiyelini aşıyor. Bileşimi ve hacim koşullarını gözden geçirin.', 'Der manuelle L0-Wert überschreitet das Potenzial der ausgewählten Buswell-Probe bei angenommener gemeinsamer Gasvolumenbasis. Zusammensetzung und Volumenbedingungen prüfen.']],
  ['Collection period does not overlap the modeled years.', ['Gaz toplama dönemi modellenen yıllarla örtüşmüyor.', 'Der Gaserfassungszeitraum überschneidet sich nicht mit den modellierten Jahren.']],
  ['No post-closure years included; the last accepted cohort has not yet contributed to LandGEM generation.', ['Kapanış sonrası yıllar dahil edilmedi; son kabul edilen atık grubu henüz LandGEM gaz üretimine katkıda bulunmadı.', 'Es sind keine Jahre nach der Stilllegung enthalten; die zuletzt angenommene Abfallkohorte hat noch nicht zur LandGEM-Gasbildung beigetragen.']],
  ['No theoretical CH4/CO2 yield; the FOD output is zero.', ['Teorik CH4/CO2 verimi yok; FOD modelinin çıktısı sıfırdır.', 'Kein theoretischer CH4/CO2-Ertrag; die FOD-Modellausgabe ist null.']],
  ['The annual waste schedule uses a nonstandard represented-day count; gas flow conversion still uses a nominal 8760-hour year.', ['Yıllık atık çizelgesinde standart dışı bir gün sayısı kullanılıyor; gaz debisi dönüşümünde hâlâ 8760 saatlik nominal yıl esas alınıyor.', 'Der jährliche Abfallplan verwendet eine nicht standardmäßige Anzahl berücksichtigter Tage; die Umrechnung des Gasvolumenstroms verwendet weiterhin ein nominelles Jahr mit 8760 Stunden.']],
  ['Compost rejects are a fraction of allocated incoming wet MSW, not of the conditioned mixture or final compost.', ['Kompost eleme artıkları, ayrılan yaş belediye katı atığının bir oranıdır; şartlandırılmış karışımın veya nihai kompostun oranı değildir.', 'Kompostierungsreste beziehen sich auf einen Anteil des zugewiesenen feuchten Siedlungsabfalls, nicht auf die konditionierte Mischung oder den fertigen Kompost.']],
  ['Fixed reference landfill capacity is insufficient. Gas estimates use planned waste intake, not actual feasible acceptance.', ['Sabit referans düzenli depolama kapasitesi yetersiz. Gaz tahminlerinde fiilen kabul edilebilecek miktar değil, planlanan atık girişi kullanılır.', 'Die Kapazität der festen Referenzdeponie reicht nicht aus. Die Gasschätzung verwendet die geplante Abfallannahme, nicht die tatsächlich mögliche Annahmemenge.']],
  ['Fixed reference landfill fits the waste but does not meet the target reserve.', ['Sabit referans depolama sahası atığı alabilecek kapasitede, ancak hedef kapasite rezervini karşılamıyor.', 'Die feste Referenzdeponie kann den Abfall aufnehmen, erfüllt aber nicht die angestrebte Kapazitätsreserve.']],
  ['Different city identifiers: absolute values reflect city scale as well as management choices.', ['Şehir kimlikleri farklı: mutlak değerler yönetim tercihlerinin yanı sıra şehir ölçeğini de yansıtır.', 'Unterschiedliche Stadtkennungen: Absolute Werte spiegeln neben den Managemententscheidungen auch die Stadtgröße wider.']],
  ['Design years differ. Daily metrics are shown but their deltas are withheld.', ['Tasarım yılları farklı. Günlük göstergeler gösterilir, ancak farkları hesaplanmış bir karşılaştırma olarak sunulmaz.', 'Die Bemessungsjahre unterscheiden sich. Tageskennzahlen werden angezeigt, ihre Differenzen jedoch nicht ausgewiesen.']],
  ['Operating periods or represented days differ. Operating-period and gas deltas are withheld.', ['İşletme dönemleri veya esas alınan gün sayıları farklı. İşletme dönemi ve gaz göstergelerinin farkları sunulmaz.', 'Betriebszeiträume oder berücksichtigte Tage unterscheiden sich. Differenzen für Betriebszeitraum und Gas werden nicht ausgewiesen.']],
  ['Climate benefit is relative to each scenario’s own no-collection baseline; it is not a ranking of whole-system climate performance.', ['İklim faydası, her senaryonun kendi gaz toplamasız referansına göredir; tüm sistemin iklim performansını sıralamaz.', 'Der Klimanutzen bezieht sich auf das jeweilige Referenzszenario ohne Gaserfassung; er ist keine Rangfolge der Klimaleistung des Gesamtsystems.']],
  ['The 50-year post-closure gas horizon exceeds year 9999.', ['Kapanış sonrası 50 yıllık gaz tahmin dönemi 9999 yılını aşıyor.', 'Der Gasprognosezeitraum von 50 Jahren nach Stilllegung überschreitet das Jahr 9999.']],
  ['Unknown potential source', ['Bilinmeyen potansiyel kaynağı', 'Unbekannte Potenzialquelle']],
  ['Provide 1 to 200 consecutive annual waste rows', ['1 ile 200 arasında ardışık yıllık atık satırı girin', '1 bis 200 aufeinanderfolgende Jahresabfallzeilen angeben']],
  ['Post-closure years must be an integer from 0 to 200', ['Kapanış sonrası yıl sayısı 0 ile 200 arasında bir tam sayı olmalıdır', 'Die Anzahl der Jahre nach Stilllegung muss eine ganze Zahl von 0 bis 200 sein']],
  ['Additional emissions must be finite and non-negative', ['Ek emisyonlar sonlu ve negatif olmayan değerler olmalıdır', 'Zusätzliche Emissionen müssen endlich und nicht negativ sein']],
  ['Provide a positive representative wet sample mass', ['Pozitif bir temsili yaş numune kütlesi girin', 'Eine positive repräsentative Feuchtprobenmasse angeben']],
  ['CO2-only Buswell yield cannot be represented by a methane-based FOD model', ['Yalnızca CO2 üreten Buswell verimi, metan esaslı FOD modeliyle temsil edilemez', 'Ein reiner CO2-Ertrag nach Buswell kann durch ein methanbasiertes FOD-Modell nicht dargestellt werden']],
  ['Invalid gas scenario.', ['Geçersiz gaz senaryosu.', 'Ungültiges Gasszenario.']],
  ['Collected methane', ['Toplanan metan', 'Erfasstes Methan']],
  ['Uncollected methane', ['Toplanmayan metan', 'Nicht erfasstes Methan']],
  ['Engine feed', ['Motor girişi', 'Motorzulauf']],
  ['Flare feed', ['Meşale girişi', 'Fackelzulauf']],
  ['Oxidation', ['Oksidasyon', 'Oxidation']],
  ['Fugitive', ['Kaçak metan', 'Diffuses Methan']],
  ['Destroyed in engine or flare', ['Motor veya meşalede giderilen metan', 'In Motor oder Fackel zerstörtes Methan']],
  ['Cover oxidation', ['Örtü tabakasında oksidasyon', 'Oxidation in der Abdeckung']],
  ['Atmospheric methane', ['Atmosfere salınan metan', 'Atmosphärisches Methan']],
  ['No generation', ['Üretim yok', 'Keine Gasbildung']],
  ['Selected GWP', ['Seçilen GWP', 'Gewähltes GWP']],
  ['AR6 corrected 2025 GWP100', ['AR6 düzeltilmiş 2025 GWP100', 'AR6 korrigiert 2025 GWP100']],
  ['AR6 corrected 2025 GWP20', ['AR6 düzeltilmiş 2025 GWP20', 'AR6 korrigiert 2025 GWP20']],
  ['No avoided energy emissions', ['Enerji ikamesiyle önlenen emisyon yok', 'Keine vermiedenen Emissionen durch Energiesubstitution']],
  ['Year', ['Yıl', 'Jahr']],
  ['Accepted (t)', ['Kabul edilen atık (t)', 'Angenommener Abfall (t)']],
  ['CH₄ generated (m³)', ['Üretilen CH₄ (m³)', 'Gebildetes CH₄ (m³)']],
  ['CH₄ collected (m³)', ['Toplanan CH₄ (m³)', 'Erfasstes CH₄ (m³)']],
  ['CH₄ emitted (t)', ['Salınan CH₄ (t)', 'Emittiertes CH₄ (t)']],
  ['Net electricity (MWh)', ['Net elektrik (MWh)', 'Nettostrom (MWh)']],
  ['Useful heat (MWh)', ['Faydalı ısı (MWh)', 'Nutzwärme (MWh)']],
  ['Net climate benefit (tCO₂e)', ['Net iklim faydası (tCO₂e)', 'Netto-Klimanutzen (tCO₂e)']],
]);

// Only two documented wrappers are allowed, in a fixed order. Unknown details stay literal.
const sides = [
  ['Baseline: ', 'Referans: ', 'Referenz: '],
  ['Alternative: ', 'Alternatif: ', 'Alternative: '],
] as const;
const gas = ['Gas results unavailable: ', 'Gaz sonuçları mevcut değil: ', 'Gasergebnisse nicht verfügbar: '] as const;

/** Accepts already resolved UI languages; other values fall back to unchanged English. */
export function localizeEngineeringMessage(language: unknown, value: string): string {
  if (language !== 'tr' && language !== 'de') return value;
  const index = language === 'tr' ? 0 : 1;
  // Preserve whitespace around messages, including unknown messages.
  let remaining = value.trim();
  if (!remaining) return value;
  const start = value.indexOf(remaining);
  const end = start + remaining.length;
  let prefix = '';
  for (const side of sides) {
    if (remaining.startsWith(side[0])) {
      prefix += side[index + 1];
      remaining = remaining.slice(side[0].length);
      break;
    }
  }
  if (remaining.startsWith(gas[0])) {
    prefix += gas[index + 1];
    remaining = remaining.slice(gas[0].length);
  }
  const translated = messages.get(remaining)?.[index] ?? remaining;
  return value.slice(0, start) + prefix + translated + value.slice(end);
}

/** A fresh list for coverage checks; callers cannot modify the catalog. */
export function engineeringMessageKeys(): string[] {
  return Array.from(messages.keys());
}
