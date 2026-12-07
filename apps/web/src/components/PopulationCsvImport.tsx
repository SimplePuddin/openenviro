import PopulationXlsxImport from "./PopulationXlsxImport";
import { useId, useMemo, useRef, useState } from 'react';
import { createPopulationTemplate, type PopulationExampleId, type PopulationTemplateFormat } from '../../../../packages/core/src/populationTemplates';
import './PopulationCsvImport.css';
import { useOpenEnviroLanguage } from '../i18n/languageStore';
import { parsePopulationCsv, POPULATION_CSV_MAX_BYTES, PopulationCsvError, type PopulationCsvOptions, type PopulationCsvResult } from '../../../../packages/core/src/populationCsv';
import { decodePopulationCsv, populationCsvDraft, type PopulationCsvDraftFields } from '../../../../packages/core/src/populationCsvDraft';

type Props = { endYear: string; onCopy: (fields: PopulationCsvDraftFields) => void };
type Source = { name: string; text: string };
type ReadError = 'size' | 'extension' | 'read';
type Preview = { result: PopulationCsvResult; error: null } | { result: null; error: unknown };

export default function PopulationCsvImport({ endYear, onCopy }: Props) {
  const language = useOpenEnviroLanguage();
  const t = (en: string, tr: string, de: string) => language === 'tr' ? tr : language === 'de' ? de : en;
  const locale = t('en-US','tr-TR','de-DE');
  const id = useId();
  const revision = useRef(0);
  const [source, setSource] = useState<Source | null>(null);
  const [fileError, setFileError] = useState<ReadError | null>(null);
  const [loading, setLoading] = useState(false);
  const [delimiter, setDelimiter] = useState<PopulationCsvOptions['delimiter']>(',');
  const [numberFormat, setNumberFormat] = useState<PopulationCsvOptions['numberFormat']>('plain');
  const [copied, setCopied] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [example, setExample] = useState<PopulationExampleId>('sakarya');
  const [templateFormat, setTemplateFormat] = useState<PopulationTemplateFormat>('plain');
  const [downloadError, setDownloadError] = useState(false);
  const template = createPopulationTemplate(example, templateFormat);

  function loadExample() {
    ++revision.current; // Ignore any earlier asynchronous file read.
    setSource({name: template.filename, text: template.text});
    setDelimiter(template.options.delimiter); setNumberFormat(template.options.numberFormat);
    setCopied(false); setShowAll(false); setFileError(null); setLoading(false);
  }
  function downloadExample() {
    setDownloadError(false);
    let url: string | undefined;
    let link: HTMLAnchorElement | undefined;
    try {
      url = URL.createObjectURL(new Blob([template.text], {type:'text/csv;charset=utf-8'}));
      link = document.createElement('a');
      link.href = url; link.download = template.filename;
      document.body.appendChild(link); link.click();
    } catch { setDownloadError(true); }
    finally {
      link?.remove();
      if (url !== undefined) {
        const objectUrl = url;
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      }
    }
  }
  const preview = useMemo<Preview | null>(() => {
    if (!source) return null;
    try { return { result: parsePopulationCsv(source.text, { delimiter, numberFormat }), error: null }; }
    catch (error) { return { result: null, error }; }
  }, [source, delimiter, numberFormat]);
  const fields = preview?.result ? populationCsvDraft(preview.result, endYear) : null;

  async function selectFile(file: File | undefined) {
    const request = ++revision.current;
    setSource(null); setCopied(false); setShowAll(false); setFileError(null); setLoading(false);
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) { setFileError('extension'); return; }
    if (file.size > POPULATION_CSV_MAX_BYTES) { setFileError('size'); return; }
    setLoading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (request !== revision.current) return;
      setSource({ name: file.name, text: decodePopulationCsv(bytes) });
    } catch {
      if (request === revision.current) setFileError('read');
    } finally {
      if (request === revision.current) setLoading(false);
    }
  }
  function describeError(error: unknown) {
    if (!(error instanceof PopulationCsvError)) return t('Unable to parse CSV.','CSV okunamadı.','CSV konnte nicht gelesen werden.');
    const reason = {
      options: t('Invalid format options.','Geçersiz biçim seçenekleri.','Ungültige Formatoptionen.'),
      size: t('File exceeds 5 MiB.','Dosya 5 MiB sınırını aşıyor.','Datei überschreitet 5 MiB.'),
      syntax: t('Invalid CSV quoting.','Geçersiz CSV tırnak kullanımı.','Ungültige CSV-Anführungszeichen.'),
      header: t('Expected year and population headers.','year ve population başlıkları gerekli.','Spalten year und population erforderlich.'),
      columns: t('Expected two columns; check delimiter.','İki sütun gerekli; ayırıcıyı kontrol edin.','Zwei Spalten erwartet; Trennzeichen prüfen.'),
      'row-limit': t('Too many observations.','Çok fazla gözlem.','Zu viele Beobachtungen.'),
      year: t('Invalid observation year.','Geçersiz gözlem yılı.','Ungültiges Beobachtungsjahr.'),
      population: t('Invalid population; check number format.','Geçersiz nüfus; sayı biçimini kontrol edin.','Ungültige Bevölkerung; Zahlenformat prüfen.'),
      'duplicate-year': t('Duplicate observation year.','Tekrarlanan gözlem yılı.','Doppeltes Beobachtungsjahr.'),
      'minimum-rows': t('At least two observations are required.','En az iki gözlem gerekli.','Mindestens zwei Beobachtungen erforderlich.'),
    }[error.code];
    return error.line === null ? reason : `${t('Line','Satır','Zeile')} ${error.line}: ${reason}`;
  }
  const errorText = fileError === 'size' ? t('File exceeds 5 MiB.','Dosya 5 MiB sınırını aşıyor.','Datei überschreitet 5 MiB.')
    : fileError === 'extension' ? t('Choose a .csv file.','Bir .csv dosyası seçin.','Eine .csv-Datei auswählen.')
    : fileError === 'read' ? t('File unreadable or not valid UTF-8.','Dosya okunamıyor veya geçerli UTF-8 değil.','Datei nicht lesbar oder kein gültiges UTF-8.')
    : preview && !preview.result ? describeError(preview.error) : null;

  return <section className="formula-note population-csv-import" aria-labelledby={`${id}-title`}>
    <h3 id={`${id}-title`}>{t('Import historical population (CSV)','Tarihsel nüfusu içe aktar (CSV)','Historische Bevölkerung importieren (CSV)')}</h3>
    <p>{t('UTF-8 CSV, year and population columns, up to 5 MiB and 10,000 rows. Data stays on your device.','UTF-8 CSV, year ve population sütunları, en fazla 5 MiB ve 10.000 satır. Veriler cihazınızda kalır.','UTF-8-CSV, Spalten year und population, bis 5 MiB und 10.000 Zeilen. Daten bleiben auf Ihrem Gerät.')}</p>
    <div className="population-csv-templates" aria-labelledby={`${id}-templates-title`}>
      <h4 id={`${id}-templates-title`}>{t('CSV templates and examples','CSV şablonları ve örnekler','CSV-Vorlagen und Beispiele')}</h4>
      <div className="lab-grid">
        <div><label htmlFor={`${id}-example`}>{t('Example dataset','Örnek veri seti','Beispieldatensatz')}</label>
          <select id={`${id}-example`} value={example} onChange={event => { setExample(event.target.value as PopulationExampleId); setDownloadError(false); }}>
            <option value="sakarya">{t('Sakarya (project reference)','Sakarya (proje referansı)','Sakarya (Projektreferenz)')}</option>
            <option value="growth">{t('Growing city (synthetic)','Büyüyen şehir (sentetik)','Wachsende Stadt (synthetisch)')}</option>
            <option value="decline">{t('Declining city (synthetic)','Nüfusu azalan şehir (sentetik)','Schrumpfende Stadt (synthetisch)')}</option>
          </select></div>
        <div><label htmlFor={`${id}-template-format`}>{t('Template format','Şablon biçimi','Vorlagenformat')}</label>
          <select id={`${id}-template-format`} value={templateFormat} onChange={event => { setTemplateFormat(event.target.value as PopulationTemplateFormat); setDownloadError(false); }}>
            <option value="plain">{t('Standard (comma, digits only)','Standart (virgül, yalnız rakam)','Standard (Komma, nur Ziffern)')}</option>
            <option value="en">English (1,123,693)</option><option value="tr">Türkçe (1.123.693)</option><option value="de">Deutsch (1.123.693)</option>
          </select></div>
      </div>
      <p>{example === 'sakarya' ? t('Two project reference values; not an independently verified official dataset.','İki proje referans değeri; bağımsız doğrulanmış resmî veri seti değildir.','Zwei Projektreferenzwerte; kein unabhängig geprüfter amtlicher Datensatz.') : t('Fictional educational data, not measured city statistics.','Kurgusal eğitim verisi; ölçülmüş şehir istatistiği değildir.','Fiktive Lerndaten, keine gemessene Stadtstatistik.')}</p>
      <div className="lab-actions">
        <button type="button" onClick={downloadExample}>{t('Download CSV template','CSV şablonunu indir','CSV-Vorlage herunterladen')}</button>
        <button type="button" onClick={loadExample}>{t('Load example into preview','Örneği önizlemeye yükle','Beispiel in Vorschau laden')}</button>
      </div>
      {downloadError && <p className="error-message" role="alert">{t('Could not prepare download.','İndirme hazırlanamadı.','Download konnte nicht vorbereitet werden.')}</p>}
      <p>{t('Loading an example replaces only the CSV preview and format settings. It does not change your city or applied scenario.','Örnek yüklemek yalnızca CSV önizlemesini ve biçim ayarlarını değiştirir. Şehrinizi veya uygulanmış senaryonuzu değiştirmez.','Ein Beispiel ersetzt nur die CSV-Vorschau und Formatoptionen. Stadt und angewendetes Szenario bleiben unverändert.')}</p>
    </div>
    <label htmlFor={`${id}-file`}>{t('CSV file','CSV dosyası','CSV-Datei')}</label>
    <input id={`${id}-file`} type="file" accept=".csv,text/csv" onChange={event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = '';
      if (file) void selectFile(file);
    }} />
    <div className="lab-grid">
      <div><label htmlFor={`${id}-delimiter`}>{t('Delimiter','Ayırıcı','Trennzeichen')}</label>
        <select id={`${id}-delimiter`} value={delimiter} onChange={event => { setDelimiter(event.target.value === ';' ? ';' : ','); setCopied(false); }}>
          <option value=",">{t('Comma (,)','Virgül (,)','Komma (,)')}</option><option value=";">{t('Semicolon (;)','Noktalı virgül (;)','Semikolon (;)')}</option>
        </select></div>
      <div><label htmlFor={`${id}-numbers`}>{t('Number format','Sayı biçimi','Zahlenformat')}</label>
        <select id={`${id}-numbers`} value={numberFormat} onChange={event => { setNumberFormat(event.target.value as PopulationCsvOptions['numberFormat']); setCopied(false); }}>
          <option value="plain">{t('Digits only (1123693)','Yalnız rakam (1123693)','Nur Ziffern (1123693)')}</option>
          <option value="en">English (1,123,693)</option><option value="tr">Türkçe (1.123.693)</option><option value="de">Deutsch (1.123.693)</option>
        </select></div>
    </div>
    {loading && <p role="status">{t('Reading file…','Dosya okunuyor…','Datei wird gelesen…')}</p>}
    {source && <p>{source.name}</p>}
    {errorText && <p className="error-message" role="alert">{errorText}</p>}
    {preview?.result && fields && <>
      <p role="status">{preview.result.rows.length.toLocaleString(locale)} {t('valid observations','geçerli gözlem','gültige Beobachtungen')}</p>
      <div style={{overflowX:'auto',maxHeight:'20rem',overflowY:'auto'}}>
        <table><caption>{t('Historical observations (sorted)','Tarihsel gözlemler (sıralı)','Historische Beobachtungen (sortiert)')}</caption>
          <thead><tr><th scope="col">{t('Year','Yıl','Jahr')}</th><th scope="col">{t('Population (persons)','Nüfus (kişi)','Bevölkerung (Personen)')}</th></tr></thead>
          <tbody>{(showAll ? preview.result.rows : preview.result.rows.slice(0,10)).map(row => <tr key={row.year}><td>{row.year}</td><td>{row.population.toLocaleString(locale)}</td></tr>)}</tbody>
        </table>
      </div>
      {preview.result.rows.length > 10 && <button type="button" onClick={() => setShowAll(value => !value)}>{showAll ? t('Show first 10','İlk 10 satırı göster','Erste 10 anzeigen') : t('Show all observations','Tüm gözlemleri göster','Alle Beobachtungen anzeigen')}</button>}
      <p>{t('The existing projection uses only the first and last observations. Intermediate years remain available in this preview.','Mevcut tahmin ilk ve son gözlemi kullanır. Ara yıllar bu önizlemede korunur.','Die bestehende Prognose verwendet nur die erste und letzte Beobachtung. Zwischenjahre bleiben in dieser Vorschau erhalten.')}</p>
      <p>{t('Draft projection end year:','Taslak tahmin bitiş yılı:','Entwurfs-Prognoseendjahr:')} {fields.endYear}. {t('The existing horizon is retained when valid; otherwise a valid horizon no later than the requested or 35-year default is suggested.','Mevcut geçerli süre korunur; değilse istenen veya 35 yıllık varsayılan süreyi aşmayan geçerli bir bitiş önerilir.','Ein gültiger Zeitraum bleibt erhalten; andernfalls wird ein gültiges Ende spätestens zum gewünschten oder 35-jährigen Standard vorgeschlagen.')}</p>
      {Number(fields.endYear)<=Number(fields.baseYear)&&<p role="alert">{t('No valid future projection year for these observations. Revise the data before copying.','Bu gözlemler için geçerli gelecek tahmin yılı yok. Aktarmadan önce verileri düzelt.','Kein gültiges zukünftiges Prognosejahr. Daten vor dem Übernehmen prüfen.')}</p>}
      <div className="lab-actions"><button type="button" disabled={Number(fields.endYear)<=Number(fields.baseYear)} onClick={() => { onCopy(fields); setCopied(true); }}>{t('Copy endpoints to form','Uç noktaları forma aktar','Endpunkte ins Formular übernehmen')}</button></div>
      {copied && <p role="status">{t('Copied to draft. Review the fields and apply the scenario below.','Taslağa aktarıldı. Alanları kontrol edip aşağıda senaryoyu uygula.','In den Entwurf übernommen. Felder prüfen und Szenario unten anwenden.')}</p>}
    </>}
    {(source || loading || fileError) && <button type="button" onClick={() => { void selectFile(undefined); }}>{t('Clear CSV preview','CSV önizlemesini temizle','CSV-Vorschau löschen')}</button>}
    <PopulationXlsxImport endYear={endYear} onCopy={fields => { setCopied(false); onCopy(fields); }} />
    <p>{t('Previewing or clearing a file never changes the committed scenario.','Önizleme veya dosyayı temizleme uygulanmış senaryoyu değiştirmez.','Vorschau oder Löschen einer Datei ändert das angewendete Szenario nicht.')}</p>
  </section>;
}
