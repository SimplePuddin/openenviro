import { useId, useRef, useState } from 'react';
import { useOpenEnviroLanguage } from '../i18n/languageStore';
import { populationCsvDraft, type PopulationCsvDraftFields } from '../../../../packages/core/src/populationCsvDraft';
import type { PopulationCsvResult } from '../../../../packages/core/src/populationCsv';
import type { openPopulationXlsx } from '../../../../packages/core/src/populationXlsx';

type Workbook = Awaited<ReturnType<typeof openPopulationXlsx>>;
type Props = { endYear: string; onCopy: (fields: PopulationCsvDraftFields) => void };
export default function PopulationXlsxImport({endYear,onCopy}:Props) {
  const language=useOpenEnviroLanguage();
  const t=(en:string,tr:string,de:string)=>language==='tr'?tr:language==='de'?de:en;
  const id=useId(), revision=useRef(0);
  const [workbook,setWorkbook]=useState<Workbook|null>(null);
  const [sheet,setSheet]=useState(''); const [filename,setFilename]=useState('');
  const [result,setResult]=useState<PopulationCsvResult|null>(null);
  const [error,setError]=useState(''); const [busy,setBusy]=useState(false);
  const [copied,setCopied]=useState(false); const [showAll,setShowAll]=useState(false);
  function clear(){++revision.current;setWorkbook(null);setSheet('');setFilename('');setResult(null);setError('');setBusy(false);setCopied(false);setShowAll(false);}
  async function selectFile(file:File){
    clear();const request=revision.current;
    setFilename(file.name);
    if(!/\.xlsx$/i.test(file.name)){setError('Expected .xlsx');return;}
    if(file.size>5*1024*1024){setError('File exceeds 5 MiB');return;}
    setBusy(true);
    try{
      const {openPopulationXlsx}=await import('../../../../packages/core/src/populationXlsx');
      const book=await openPopulationXlsx(new Uint8Array(await file.arrayBuffer()));
      if(request!==revision.current)return;
      setWorkbook(book);
    }catch(e){if(request===revision.current)setError(e instanceof Error?e.message:'Unreadable workbook');}
    finally{if(request===revision.current)setBusy(false);}
  }
  async function selectSheet(book:Workbook,selected:string){
    const request=++revision.current;setSheet(selected);setResult(null);setError('');setCopied(false);setShowAll(false);setBusy(false);
    if(!selected)return;setBusy(true);
    try{const parsed=await book.readSheet(selected);if(request===revision.current)setResult(parsed);}
    catch(e){if(request===revision.current)setError(e instanceof Error?e.message:'Unreadable worksheet');}
    finally{if(request===revision.current)setBusy(false);}
  }
  const fields=result?populationCsvDraft(result,endYear):null;
  const locale=t('en-US','tr-TR','de-DE');
  return <section className="formula-note" aria-labelledby={`${id}-title`}>
    <h4 id={`${id}-title`}>{t('Import historical population (Excel XLSX)','Tarihsel nüfusu içe aktar (Excel XLSX)','Historische Bevölkerung importieren (Excel XLSX)')}</h4>
    <p>{t('Use an ordinary .xlsx file (up to 5 MiB). Select a visible sheet with only year and population in columns A and B, with headers in the first nonempty row. Use literal integers, not formulas or dates.','En fazla 5 MiB boyutunda normal .xlsx dosyası kullanın. A ve B sütunlarında year ve population bulunan görünür bir sayfa seçin; başlıklar ilk dolu satırda olmalı. Formül ve tarih yerine tam sayı kullanın.','Normale .xlsx-Datei bis 5 MiB verwenden. Sichtbares Blatt mit year und population in Spalten A und B wählen; Überschriften in der ersten nichtleeren Zeile. Ganze Zahlen statt Formeln oder Datumswerten verwenden.')}</p>
    <p><a href={`${import.meta.env.BASE_URL}templates/population.xlsx`} download="population.xlsx">{t('Download XLSX example','XLSX örneğini indir','XLSX-Beispiel herunterladen')}</a> — {t('Two project reference observations, not independently verified official data.','İki proje referans gözlemi; bağımsız doğrulanmış resmî veri değildir.','Zwei Projektreferenzwerte, keine unabhängig geprüften amtlichen Daten.')}</p>
    <label htmlFor={`${id}-file`}>{t('Excel file','Excel dosyası','Excel-Datei')}</label>
    <input id={`${id}-file`} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void selectFile(file);}} />
    {filename&&<p>{filename}</p>}
    {workbook&&<div><label htmlFor={`${id}-sheet`}>{t('Worksheet','Çalışma sayfası','Arbeitsblatt')}</label>
      <select id={`${id}-sheet`} value={sheet} onChange={event=>void selectSheet(workbook,event.target.value)}>
        <option value="">{t('Select a worksheet','Çalışma sayfası seç','Arbeitsblatt wählen')}</option>
        {workbook.sheets.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
      </select></div>}
    {busy&&<p role="status">{t('Reading Excel file…','Excel dosyası okunuyor…','Excel-Datei wird gelesen…')}</p>}
    {error&&<p className="error-message" role="alert">{t('Excel import rejected','Excel aktarımı reddedildi','Excel-Import abgelehnt')}: {error}</p>}
    {result&&fields&&<>
      <p role="status">{result.rows.length.toLocaleString(locale)} {t('valid observations','geçerli gözlem','gültige Beobachtungen')}</p>
      <div style={{overflowX:'auto',maxHeight:'20rem',overflowY:'auto'}}><table>
        <caption>{t('Excel observations (sorted)','Excel gözlemleri (sıralı)','Excel-Beobachtungen (sortiert)')}</caption>
        <thead><tr><th scope="col">{t('Year','Yıl','Jahr')}</th><th scope="col">{t('Population (persons)','Nüfus (kişi)','Bevölkerung (Personen)')}</th></tr></thead>
        <tbody>{(showAll?result.rows:result.rows.slice(0,10)).map(r=><tr key={r.year}><td>{r.year}</td><td>{r.population.toLocaleString(locale)}</td></tr>)}</tbody>
      </table></div>
      {result.rows.length>10&&<button type="button" onClick={()=>setShowAll(v=>!v)}>{showAll?t('Show first 10','İlk 10 satırı göster','Erste 10 anzeigen'):t('Show all observations','Tüm gözlemleri göster','Alle Beobachtungen anzeigen')}</button>}
      <p>{t('The existing projection uses only the first and last observations. Intermediate years remain in the preview.','Mevcut tahmin ilk ve son gözlemi kullanır. Ara yıllar önizlemede kalır.','Die bestehende Prognose verwendet nur die erste und letzte Beobachtung. Zwischenjahre bleiben in der Vorschau.')}</p>
      <p>{t('Draft projection end year:','Taslak tahmin bitiş yılı:','Entwurfs-Prognoseendjahr:')} {fields.endYear}. {Number(fields.endYear)>Number(fields.baseYear)&&t('The existing horizon is retained when valid; otherwise a bounded valid year is suggested.','Mevcut geçerli süre korunur; değilse sınırlar içinde geçerli bir yıl önerilir.','Ein gültiger Zeitraum bleibt erhalten; andernfalls wird ein gültiges Jahr vorgeschlagen.')}</p>
      {Number(fields.endYear)<=Number(fields.baseYear)&&<p role="alert">{t('No valid future projection year for these observations. Revise the data before copying.','Bu gözlemler için geçerli gelecek tahmin yılı yok. Aktarmadan önce verileri düzelt.','Kein gültiges zukünftiges Prognosejahr. Daten vor dem Übernehmen prüfen.')}</p>}
      <div className="lab-actions"><button type="button" disabled={Number(fields.endYear)<=Number(fields.baseYear)} onClick={()=>{onCopy(fields);setCopied(true);}}>{t('Copy Excel endpoints to form','Excel uç noktalarını forma aktar','Excel-Endpunkte ins Formular übernehmen')}</button></div>
      {copied&&<p role="status">{t('Copied to draft. Review and apply the scenario below.','Taslağa aktarıldı. Aşağıda senaryoyu kontrol edip uygula.','In den Entwurf übernommen. Szenario unten prüfen und anwenden.')}</p>}
    </>}
    {(filename||busy)&&<button type="button" onClick={clear}>{t('Clear Excel preview','Excel önizlemesini temizle','Excel-Vorschau löschen')}</button>}
    <p>{t('Files stay on your device. No formula is evaluated; preview does not change the applied scenario.','Dosyalar cihazınızda kalır. Formüller çalıştırılmaz; önizleme uygulanmış senaryoyu değiştirmez.','Dateien bleiben auf Ihrem Gerät. Keine Formel wird ausgeführt; die Vorschau ändert das angewendete Szenario nicht.')}</p>
  </section>;
}
