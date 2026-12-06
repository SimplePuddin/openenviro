import { useId, useMemo, useRef, useState } from 'react';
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

  return <section className="formula-note" aria-labelledby={`${id}-title`}>
    <h3 id={`${id}-title`}>{t('Import historical population (CSV)','Tarihsel nüfusu içe aktar (CSV)','Historische Bevölkerung importieren (CSV)')}</h3>
    <p>{t('UTF-8 CSV, year and population columns, up to 5 MiB and 10,000 rows. Data stays on your device.','UTF-8 CSV, year ve population sütunları, en fazla 5 MiB ve 10.000 satır. Veriler cihazınızda kalır.','UTF-8-CSV, Spalten year und population, bis 5 MiB und 10.000 Zeilen. Daten bleiben auf Ihrem Gerät.')}</p>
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
      <p>{t('Draft projection end year:','Taslak tahmin bitiş yılı:','Entwurfs-Prognoseendjahr:')} {fields.endYear}. {t('An invalid existing horizon is replaced in the draft by 35 years.','Mevcut süre geçersizse taslakta 35 yıl kullanılır.','Ein ungültiger Zeitraum wird im Entwurf durch 35 Jahre ersetzt.')}</p>
      <div className="lab-actions"><button type="button" onClick={() => { onCopy(fields); setCopied(true); }}>{t('Copy endpoints to form','Uç noktaları forma aktar','Endpunkte ins Formular übernehmen')}</button></div>
      {copied && <p role="status">{t('Copied to draft. Review the fields and apply the scenario below.','Taslağa aktarıldı. Alanları kontrol edip aşağıda senaryoyu uygula.','In den Entwurf übernommen. Felder prüfen und Szenario unten anwenden.')}</p>}
    </>}
    {(source || loading || fileError) && <button type="button" onClick={() => { void selectFile(undefined); }}>{t('Clear CSV preview','CSV önizlemesini temizle','CSV-Vorschau löschen')}</button>}
    <p>{t('Previewing or clearing a file never changes the committed scenario.','Önizleme veya dosyayı temizleme uygulanmış senaryoyu değiştirmez.','Vorschau oder Löschen einer Datei ändert das angewendete Szenario nicht.')}</p>
  </section>;
}
