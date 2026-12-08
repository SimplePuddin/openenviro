import {useOpenEnviroLanguage,oeLocale} from '../i18n/languageStore'
import {municipalObservedRecord} from '../../../../packages/core/src/municipalObserved'

export default function MunicipalObserved(){
 const lang=useOpenEnviroLanguage(),t=(en:string,tr:string,de:string)=>lang==='tr'?tr:lang==='de'?de:en
 const record=municipalObservedRecord(),h=record.household.tonnes,m=record.allLocalAuthorityManaged.tonnes,s=record.source
 const fmt=(v:number)=>v.toLocaleString(oeLocale(),{maximumFractionDigits:0})
 const value=(name:string,amount:number)=><td {...{[`data-oe-observed-${name}`]:amount}}>{fmt(amount)}</td>
 function download(){
  const url=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)+'\n'],{type:'application/json;charset=utf-8'})),a=document.createElement('a')
  try{a.href=url;a.download='openenviro-milton-keynes-observed-2024-25.json';document.body.append(a);a.click()}
  finally{a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000)}
 }
 return <section className="oe-municipal-observed" data-oe-municipal-observed="READY" aria-labelledby="oe-municipal-observed-heading">
  <h3 id="oe-municipal-observed-heading">{t('Published tonnes — original workbook verified','Yayımlanan tonajlar — özgün çalışma kitabı doğrulandı','Veröffentlichte Mengen — Originaltabelle geprüft')}</h3>
  <p>{t('Milton Keynes Council, financial year 2024/25. These two scopes have different totals. Reported statistics can include estimated downstream destinations; they are not independent site measurements.','Milton Keynes Council, 2024/25 mali yılı. Aşağıdaki iki kapsamın toplamları farklıdır. Yayımlanan istatistikler, sonraki işlem aşamaları için tahminler içerebilir; bağımsız saha ölçümü değildir.','Milton Keynes Council, Finanzjahr 2024/25. Die beiden Abgrenzungen haben unterschiedliche Gesamtmengen. Gemeldete Statistiken können geschätzte nachgelagerte Behandlungswege enthalten; sie sind keine unabhängigen Standortmessungen.')}</p>
  <div className="oe-municipal-observed-table">
   <table>
    <caption>{t('Household waste (ex-NI 192)','Evsel atık (ex-NI 192)','Haushaltsabfall (ex-NI 192)')}</caption>
    <thead><tr><th scope="col">{t('Published category','Yayımlanan kategori','Veröffentlichte Kategorie')}</th><th scope="col">t</th></tr></thead>
    <tbody>
     <tr><th scope="row">{t('Recycled, reused or composted','Geri dönüşüm, yeniden kullanım veya kompostlama','Recycelt, wiederverwendet oder kompostiert')}</th>{value('household-recycled',h.recycled)}</tr>
     <tr><th scope="row">{t('Of recycled: dry material','Geri dönüştürülenin kuru kısmı','Davon: Trockenfraktion')}</th>{value('household-dry',h.dryRecycled)}</tr>
     <tr><th scope="row">{t('Of recycled: organic material','Geri dönüştürülenin organik kısmı','Davon: organische Fraktion')}</th>{value('household-organic',h.organicRecycled)}</tr>
     <tr><th scope="row">{t('Not sent for recycling','Geri dönüşüme gönderilmeyen','Nicht dem Recycling zugeführt')}</th>{value('household-not-recycled',h.notRecycled)}</tr>
    </tbody>
    <tfoot><tr><th scope="row">{t('Published household total','Yayımlanan evsel atık toplamı','Veröffentlichte Haushaltsgesamtmenge')}</th>{value('household-total',h.total)}</tr></tfoot>
   </table>
  </div>
  <p data-oe-observed-household-landfill="UNKNOWN">{t('Household landfill tonnage: not supplied by these rows. The non-recycled household total must not be labelled landfill. Organic recycling is not finished compost.','Evsel atığın depolama tonajı: bu satırlarda verilmemiştir. Geri dönüştürülmeyen evsel atık toplamı depolama olarak adlandırılamaz. Organik geri dönüşüm nihai kompost değildir.','Deponierte Haushaltsmenge: in diesen Zeilen nicht angegeben. Nicht recycelter Haushaltsabfall darf nicht als Deponiemenge bezeichnet werden. Organisches Recycling ist kein fertiger Kompost.')}</p>
  <div className="oe-municipal-observed-table">
   <table>
    <caption>{t('Management of all local authority collected waste','Belediyenin topladığı tüm atığın yönetimi','Behandlung des gesamten kommunal gesammelten Abfalls')}</caption>
    <thead><tr><th scope="col">{t('Reported final category','Yayımlanan nihai kategori','Gemeldete Endkategorie')}</th><th scope="col">t</th></tr></thead>
    <tbody>
     <tr><th scope="row">{t('Landfilled','Depolanan','Deponiert')}</th>{value('all-landfill',m.landfilled)}</tr>
     <tr><th scope="row">{t('Incineration with energy recovery','Enerji geri kazanımlı yakma','Verbrennung mit Energierückgewinnung')}</th>{value('all-efw',m.incinerationWithEnergyRecovery)}</tr>
     <tr><th scope="row">{t('Incineration without energy recovery','Enerji geri kazanımsız yakma','Verbrennung ohne Energierückgewinnung')}</th>{value('all-incineration',m.incinerationWithoutEnergyRecovery)}</tr>
     <tr><th scope="row">{t('Recycled / composted, including reuse','Geri dönüşüm / kompostlama, yeniden kullanım dahil','Recycelt / kompostiert, einschließlich Wiederverwendung')}</th>{value('all-recycled',m.recycledComposted)}</tr>
     <tr><th scope="row">{t('Other, including process losses','Diğer, işlem kayıpları dahil','Sonstiges, einschließlich Prozessverluste')}</th>{value('all-other',m.other)}</tr>
    </tbody>
    <tfoot><tr><th scope="row">{t('Published all-waste total','Yayımlanan tüm atık toplamı','Veröffentlichte Gesamtmenge')}</th>{value('all-total',m.total)}</tr></tfoot>
   </table>
  </div>
  <p>{t('This wider scope includes non-household waste. Its landfill figure cannot be assigned to household waste alone.','Bu geniş kapsam evsel olmayan atıkları da içerir. Buradaki depolama miktarı yalnızca evsel atığa atanamaz.','Diese weitere Abgrenzung enthält auch Nicht-Haushaltsabfall. Ihre Deponiemenge kann nicht allein dem Haushaltsabfall zugeordnet werden.')}</p>
  <p>{t('Published category difference','Yayımlanan kategorilerin toplam farkı','Differenz der veröffentlichten Kategorien')}: <strong data-oe-observed-difference={record.checks.terminalCategoriesMinusPublishedTotalTonnes}>+{fmt(record.checks.terminalCategoriesMinusPublishedTotalTonnes)} t</strong>. {t('Category sum','Kategori toplamı','Kategoriensumme')}: <strong data-oe-observed-category-sum={record.checks.terminalCategorySumTonnes}>{fmt(record.checks.terminalCategorySumTonnes)} t</strong>. {t('Published whole-tonne values are retained; no balancing correction is applied.','Yayımlanan tam ton değerleri korunmuştur; toplamı eşitlemek için düzeltme yapılmamıştır.','Veröffentlichte Werte in ganzen Tonnen bleiben erhalten; es wird kein Ausgleich vorgenommen.')}</p>
  <p className="oe-municipal-observed-intermediate">{t('Input to intermediate plants — overlaps the final categories','Ara işlem tesislerine giren miktar — nihai kategorilerle örtüşür','Zufuhr zu Zwischenbehandlungen — überschneidet sich mit den Endkategorien')}: <strong data-oe-observed-intermediate={m.intermediateInput}>{fmt(m.intermediateInput)} t</strong>. {t('Do not add it to the total or the final categories.','Toplama veya nihai kategorilere eklenmez.','Nicht zur Gesamtmenge oder den Endkategorien addieren.')}</p>
  <details data-oe-municipal-observed-provenance>
   <summary>{t('Source and scope details','Kaynak ve kapsam ayrıntıları','Quellen- und Abgrenzungsdetails')}</summary>
   <p>{t('Period: 1 April 2024–31 March 2025. Defra release: 31 March 2026. Workbook checked: 8 December 2026.','Dönem: 1 Nisan 2024–31 Mart 2025. Defra yayını: 31 Mart 2026. Çalışma kitabı kontrolü: 8 Aralık 2026.','Zeitraum: 1. April 2024–31. März 2025. Defra-Veröffentlichung: 31. März 2026. Tabellenprüfung: 8. Dezember 2026.')}</p>
   <p>{t('Table 1 explicitly uses tonnes. Table 2 does not repeat the unit in its headers; tonnes are corroborated against matching totals and the official publication.','Tablo 1 birimi açıkça ton olarak verir. Tablo 2 başlıklarında birim tekrarlanmaz; ton birimi, eşleşen toplamlar ve resmî yayınla doğrulanmıştır.','Tabelle 1 nennt Tonnen ausdrücklich. Tabelle 2 wiederholt die Einheit nicht in den Überschriften; Tonnen werden anhand übereinstimmender Summen und der amtlichen Veröffentlichung bestätigt.')}</p>
   <p>{t('Authority code','Belediye kodu','Behördencode')}: {record.identity.onsCode}. Table_1: H3582–P3582; Table_2: H1305–N1305.</p>
   <p>{t('Non-household collection total','Toplanan evsel olmayan atık toplamı','Gesammelte Nicht-Haushaltsmenge')}: {fmt(record.nonHouseholdCollected.tonnes.total)} t. {t('The non-household rejects cell is a dash (unavailable), even though the file stores numeric zero. The JSON preserves this as null.','Evsel olmayan atığın ret hücresi tire işaretlidir (bilgi yok); dosyada sayısal sıfır saklansa da JSON bu değeri null olarak korur.','Die Zelle für Nicht-Haushaltsausschuss zeigt einen Strich (nicht verfügbar), obwohl die Datei eine numerische Null speichert. Im JSON bleibt dieser Wert null.')}</p>
   <p>{t('The downloaded record contains exact sheet and cell references, all reported categories, source notes and unchanged published totals. No capacity, gas or climate result is inferred.','İndirilen kayıt; tam sayfa ve hücre adreslerini, yayımlanan tüm kategorileri, kaynak notlarını ve değiştirilmemiş toplamları içerir. Kapasite, gaz veya iklim sonucu çıkarılmaz.','Der Download enthält genaue Blatt- und Zellbezüge, alle gemeldeten Kategorien, Quellenhinweise und unveränderte Summen. Daraus wird kein Kapazitäts-, Gas- oder Klimaergebnis abgeleitet.')}</p>
   <p>SHA-256: <code>{s.workbookSha256}</code></p>
   <p><a data-oe-municipal-observed-source href={s.publicationUrl} target="_blank" rel="noreferrer">{t('Official publication','Resmî yayın','Amtliche Veröffentlichung')}</a> · <a data-oe-municipal-observed-workbook href={s.workbookUrl} target="_blank" rel="noreferrer">{t('Original ODS workbook','Özgün ODS çalışma kitabı','Original-ODS-Datei')}</a> · <a href={s.licenceUrl} target="_blank" rel="noreferrer">Open Government Licence v3.0</a></p>
   <p>{s.attribution}</p>
  </details>
  <button type="button" data-oe-municipal-observed-download onClick={download}>{t('Download reported tonnes and sources (JSON)','Yayımlanan tonajları ve kaynakları indir (JSON)','Gemeldete Mengen und Quellen laden (JSON)')}</button>
 </section>
}
