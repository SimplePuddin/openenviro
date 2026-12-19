import { useRef, useState } from 'react'
import { readDraft, readNumber, settingKeys, splitLimits, teachingCase } from '../splitContract'
import type { CalculateSplit, Setting, SplitLanguage, SplitReport, SplitSettings, SplitSite, SplitYear } from '../splitContract'
import './feedSplit.css'

type Props = { data: SplitSite; lang: SplitLanguage; calculate: CalculateSplit }
type Mode = 'empty' | 'preset' | 'edited' | 'file'
type Text = (en: string, tr: string, de: string) => string
type Line = [string, string, number, string?]

const localized = (lang: SplitLanguage): Text => (en, tr, de) => ({ en, tr, de })[lang]
function download(report: SplitReport) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }))
  link.download = 'OpenEnviro_Feed_Split.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export default function FeedSplit({ data, lang, calculate }: Props) {
  const [raw, edit] = useState<Partial<SplitSettings>>({})
  const [mode, origin] = useState<Mode>('empty')
  const [checked, check] = useState(false)
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [report, show] = useState<SplitReport>()
  const [chosen, choose] = useState(data.designYear)
  // A delayed file read or calculation must never replace a later draft.
  const request = useRef(0)
  const t = localized(lang)
  const decimal = new Intl.NumberFormat(lang).format
  const annual = t('t/year', 't/yıl', 't/Jahr')
  const daily = t('t/day', 't/gün', 't/Tag')
  const labels: Record<Setting, [string, string]> = {
    share: [t('To digestion', 'Çürütme payı', 'Zur Vergärung'), '%'],
    capacity: [t('Digester intake', 'Çürütücü girişi', 'Gärzulauf'), daily],
    reactor: [t('Working volume', 'Etkin hacim', 'Nutzvolumen'), 'm³'],
    cakeLimit: [t('Cake receiver', 'Katı ürün alıcısı', 'Feststoffabnahme'), annual],
    liquidLimit: [t('Liquid receiver', 'Sıvı ürün alıcısı', 'Flüssigabnahme'), annual],
    conversion: [t('Eligible solids converted', 'Uygun katıların dönüşümü', 'Umsatz geeigneter Feststoffe'), '%'],
    capture: [t('Methane captured', 'Yakalanan metan', 'Erfasstes Methan'), '%'],
    chp: [t('Captured gas to CHP', 'Yakalanan gazdan kojenerasyona', 'Erfasstes Gas zum BHKW'), '%'],
    water: [t('Added water', 'Eklenen su', 'Zusatzwasser'), 't/t'],
    aux: [t('Auxiliary power use', 'Yardımcı elektrik tüketimi', 'Strombedarf der Hilfsaggregate'), 'kWh/t'],
  }
  const status = {
    empty: t('Choose an example or enter all ten values.', 'Bir örnek seç veya on değerin tümünü gir.', 'Beispiel wählen oder alle zehn Werte eingeben.'),
    preset: t('Synthetic example loaded.', 'Sentetik örnek yüklendi.', 'Synthetisches Beispiel geladen.'),
    edited: t('Draft assumptions. Recalculate to see the effect.', 'Taslak varsayımlar. Etkiyi görmek için yeniden hesapla.', 'Annahmen im Entwurf. Für Ergebnisse neu berechnen.'),
    file: t('Only settings restored. Recalculate with this project.', 'Yalnız ayarlar alındı. Bu projeyle yeniden hesapla.', 'Nur Einstellungen geladen. Mit diesem Projekt neu berechnen.'),
  }
  const errors: Record<string, string> = {
    basis: t('This report uses different project inputs. Open the matching project first.', 'Rapor başka girdilerle hazırlanmış. Önce eşleşen projeyi aç.', 'Andere Projekteingaben. Zuerst das passende Projekt öffnen.'),
    record: t('Choose a valid feed split report up to 4 MiB.', 'En çok 4 MiB boyutunda geçerli bir besleme paylaşım raporu seç.', 'Gültigen Aufteilungsbericht bis 4 MiB wählen.'),
    conflict: t('Project revision changed. Reopen the project.', 'Proje sürümü değişti. Projeyi yeniden aç.', 'Projektstand geändert. Projekt erneut öffnen.'),
    input: t('Check the highlighted values.', 'İşaretlenen değerleri kontrol et.', 'Markierte Werte prüfen.'),
    adWater: t('Insufficient reaction water. Review water addition.', 'Reaksiyon suyu yetersiz. Ek su miktarını kontrol et.', 'Reaktionswasser reicht nicht aus. Zusatzwasser prüfen.'),
    adInventory: t('The feed cannot supply this synthetic substrate. Check biodegradable solids and elements.', 'Girdi bu sentetik bileşimi karşılamıyor. Biyobozunur katıları ve elementleri incele.', 'Der Zulauf reicht für dieses Modellsubstrat nicht aus. Abbaubare Stoffe und Elemente prüfen.'),
    adParity: t('The two calculation engines disagree. Results withheld.', 'İki hesap motorunun sonuçları uyuşmadı. Sonuçlar gösterilemedi.', 'Die Rechenmodelle weichen ab. Keine Ergebnisse freigegeben.'),
    adInput: t('Check the composition and operating limits of this feed.', 'Girdi bileşimini ve işletme sınırlarını denetle.', 'Zusammensetzung und Betriebsgrenzen prüfen.'),
  }

  function clear() {
    show(undefined)
    fail('')
    wait(false)
    return ++request.current
  }
  function fill(settings: SplitSettings, source: Mode) {
    clear()
    edit(Object.fromEntries(settingKeys.map(k => [k, lang === 'en' ? settings[k] : settings[k].replace('.', ',')])))
    origin(source)
    check(false)
  }
  async function restore(file: File) {
    const task = clear()
    wait(true)
    try {
      const draft = await readDraft(file, data.basis)
      if (task === request.current) fill(draft, 'file')
    } catch (reason) {
      if (task === request.current) {
        wait(false)
        fail(reason instanceof Error && reason.message === 'basis' ? 'basis' : 'record')
      }
    }
  }
  const values = Object.fromEntries(settingKeys.map(k => [k, readNumber(k, raw[k] ?? '')])) as Record<Setting, string | null>
  async function run() {
    const task = clear()
    check(true)
    const invalid = settingKeys.find(k => values[k] === null)
    if (invalid) {
      fail('input')
      document.getElementById('split-' + invalid)?.focus()
      return
    }
    wait(true)
    try {
      const result = await calculate(values as SplitSettings)
      if (task !== request.current) return
      if (result.schema !== 'oe-feed-split/1' || result.revision !== data.revision || result.id !== data.id ||
        result.basis !== data.basis || !result.years.length || result.years.length !== data.years.length ||
        result.years.some((row, i) => row.year !== data.years[i])) throw Error('conflict')
      show(result)
    } catch (reason) {
      if (task === request.current) fail(reason instanceof Error ? reason.message.split(':')[0] || 'invalidFeed' : 'invalidFeed')
    } finally {
      if (task === request.current) wait(false)
    }
  }
  const field = (k: Setting) => {
    const [label, unit] = labels[k]
    const invalid = checked && values[k] === null
    const hint = 'split-help-' + k
    return <div key={k}>
      <label htmlFor={'split-' + k}>{label} <span>· {unit}</span></label>
      <input id={'split-' + k} name={k} type="text" inputMode="decimal" autoComplete="off"
        value={raw[k] ?? ''} required maxLength={32} aria-describedby={hint} aria-invalid={invalid}
        onChange={event => {
          clear()
          edit({ ...raw, [k]: event.currentTarget.value })
          origin('edited')
        }}/>
      <small id={hint}>{invalid && t('Enter a number', 'Sayı gir', 'Zahl eingeben') + ' · '}0–{splitLimits[k]}</small>
    </div>
  }
  const year = report?.years.find(row => row.year === chosen) ?? report?.years[0]
  const source = data.kind === 'synthetic' ? t('Synthetic input', 'Sentetik girdi', 'Synthetischer Eingang')
    : t('Declared input', 'Beyan edilen girdi', 'Angegebener Eingang')
  return <section id="feed-split" lang={lang} aria-labelledby="split-title">
    <div className="fs-meta">{data.gate} → <bdi>{data.receiver}</bdi> · {data.firstYear}–{data.lastYear} · {data.days} {t('operating days/year', 'işletme günü/yıl', 'Betriebstage/Jahr')}</div>
    <h2 id="split-title">{t('Compost or digestion?', 'Kompost mu, çürütme mi?', 'Kompost oder Vergärung?')}</h2>
    <p>{source} · <bdi>{data.source}</bdi></p>
    <p>{t('Split accepted wet waste once. Anything above the daily digester limit stays with compost. The approved project stays unchanged.',
      'Kabul edilen yaş atığı bir kez paylaştır. Çürütücünün günlük sınırını aşan kısım komposta gider. Onaylı proje değişmez.',
      'Angenommene Feuchtmasse einmal aufteilen. Alles über der Tagesgrenze bleibt in der Kompostierung. Das Projekt bleibt unverändert.')}</p>
    <form noValidate onSubmit={e => { e.preventDefault(); void run() }}>
      <div className="fs-tools">
        <button type="button" id="split-preset" onClick={() => fill(teachingCase, 'preset')}>
          {t('Load synthetic example', 'Sentetik örneği yükle', 'Synthetisches Beispiel laden')}</button>
        <label htmlFor="split-file">{t('Restore settings from JSON', 'Ayarları JSON ile yükle', 'Einstellungen aus JSON laden')}
          <input type="file" id="split-file" accept=".json,application/json" onChange={e => {
            const file = e.currentTarget.files?.[0]
            e.currentTarget.value = ''
            if (file) void restore(file)
          }}/>
        </label>
      </div>
      <div id="split-source" role="status" data-mode={mode}>{report ? t('Calculated for this revision', 'Bu sürüm için hesaplandı', 'Für diesen Stand berechnet') + ' · r' + report.revision : status[mode]}</div>
      <fieldset>
        <legend>{t('Allocation and capacity', 'Paylaşım ve kapasite', 'Aufteilung und Kapazität')}</legend>
        <div className="fs-settings">{settingKeys.slice(0, 5).map(field)}</div>
      </fieldset>
      <fieldset>
        <legend>{t('Digestion assumptions', 'Çürütme varsayımları', 'Annahmen zur Vergärung')}</legend>
        <div className="fs-settings">{settingKeys.slice(5).map(field)}</div>
      </fieldset>
      <p>{t('Water and power per wet tonne digested. Remaining captured gas goes to the flare. Use up to six decimal places without grouping.',
        'Su ve elektrik değerleri çürütmeye giden yaş ton başınadır. Kalan yakalanmış gaz meşaleye gider. Binlik ayırıcı kullanmadan en çok altı ondalık basamak gir.',
        'Wasser und Strom je Tonne Feuchtmasse zur Vergärung. Restliches erfasstes Gas geht zur Fackel. Bis sechs Nachkommastellen ohne Tausendertrennzeichen.')}</p>
      <details id="split-assumptions">
        <summary>{t('Fixed synthetic assumptions', 'Sabit sentetik varsayımlar', 'Feste synthetische Annahmen')}</summary>
        <p>{t('Volatile solids are 80% of dry mass. Half are eligible. Check eligible mass against the biodegradable fraction and element supply.',
          'Uçucu katılar kuru kütlenin %80’i. Bunun yarısı dönüşüme uygun. Uygun kütle, biyobozunur pay ve mevcut elementlerle karşılaştırılır.',
          'Organische Trockenmasse beträgt 80 % der Trockenmasse. Davon ist die Hälfte geeignet. Abbaubarer Anteil und Elementvorräte begrenzen den Einsatz.')}</p>
        <p>C / H / O / N / S · 49 / 7 / 40 / {decimal(3.5)} / {decimal(0.5)} % · 25 d · 3 kg VS/m³/d · 1000 kg/m³ · {t('working fraction', 'etkin hacim payı', 'Nutzanteil')} 80 %</p>
        <p>20 → 35 °C · {decimal(4.18)} kJ/(kg·K) · {t('heat loss', 'ısı kaybı', 'Wärmeverlust')} 10 kWh/t · CH₄ {decimal(9.97)} kWh/Nm³</p>
        <p>{t('CHP / flare destruction', 'Kojenerasyon / meşale giderimi', 'Abbau im BHKW / in der Fackel')} 98 / 99 % ·
          {' '}{t('electrical / thermal efficiency', 'elektrik / ısı verimi', 'Strom- / Wärmewirkungsgrad')} 35 / 40 %</p>
        <p>{t('Retained NH₃ / H₂S', 'Tutulan NH₃ / H₂S', 'Zurückgehaltenes NH₃ / H₂S')} 90 / 80 % ·
          {' '}{t('solids / water / solutes in cake', 'keke geçen katı / su / çözünen payları', 'Anteil Feststoffe / Wasser / gelöste Stoffe im Kuchen')} 80 / 20 / 20 %</p>
      </details>
      <div className="fs-tools">
        <button type="submit" id="split-calculate" disabled={busy}>{busy ? t('Working…', 'İşleniyor…', 'In Arbeit…') :
          t('Compare both paths', 'İki yolu karşılaştır', 'Beide Wege vergleichen')}</button>
        <span>{t('Synthetic screening only. No earnings assumed.', 'Sentetik ön inceleme. Gelir varsayılmadı.', 'Synthetische Vorprüfung ohne Erlösannahme.')}</span>
      </div>
      {error && <div role="alert" id="split-error">{errors[error] ?? t('Unable to calculate. Review the feed and project.', 'Hesaplanamadı. Girdiyi ve projeyi incele.', 'Berechnung fehlgeschlagen. Zulauf und Projekt prüfen.')}</div>}
    </form>
    {report && year && <Results report={report} row={year} lang={lang} choose={choose}/>}
  </section>
}

function Results({ report, row: y, lang, choose }: {
  report: SplitReport; row: SplitYear; lang: SplitLanguage; choose: (year: number) => void
}) {
  const t = localized(lang)
  const regular = new Intl.NumberFormat(lang, { maximumFractionDigits: 3 })
  const small = new Intl.NumberFormat(lang, { maximumSignificantDigits: 3 })
  const fmt = (n: number) => (n && Math.abs(n) < .001 ? small : regular).format(n)
  const unit = (n: number, u: string) => fmt(n) + ' ' + u
  const metric = (key: string, label: string, amount: number, u = 't') =>
    <div key={key}><dt>{label}</dt><dd id={'split-' + key} data-value={amount}>{unit(amount, u)}</dd></div>
  const group = (label: string, rows: Line[]) =>
    <div><h3>{label}</h3><dl className="fs-lines">{rows.map(line => metric(...line))}</dl></div>
  const flags: Record<string, string> = {
    adCapacity: t('Excess returned to compost', 'Fazla girdi komposta yöneldi', 'Überschuss zur Kompostierung'),
    cake: t('Cake lacks a receiver', 'Katı ürün alıcısı yetersiz', 'Zu wenig Feststoffabnahme'),
    liquid: t('Liquid lacks a receiver', 'Sıvı ürün alıcısı yetersiz', 'Zu wenig Flüssigabnahme'),
    reactor: t('Reactor too small', 'Reaktör hacmi yetersiz', 'Reaktor zu klein'),
    full: t('Landfill full', 'Depolama sahası doldu', 'Deponie voll'),
    reserve: t('Landfill reserve shortfall', 'Depolama rezervi yetersiz', 'Deponiereserve unterschritten'),
    unresolved: t('Unassigned outputs', 'Hedefi belirsiz çıkış', 'Verbleib ungeklärt'),
    upstream: t('Upstream limit', 'Önceki aşamada sınır aşıldı', 'Vorgelagerter Engpass'),
    compost: t('Composting limit', 'Kompost sınırı aşıldı', 'Grenze der Kompostierung'),
  }
  const status = (row: SplitYear) => row.flags.length ? row.flags.map(k => flags[k] ?? k).join(' · ') :
    row.accepted === 0 ? t('No intake', 'Giriş yok', 'Kein Eingang') : t('Within model limits', 'Model sınırları içinde', 'Innerhalb der Modellgrenzen')
  const year = t('Year', 'Yıl', 'Jahr')
  const landfill = t('Landfill intake', 'Depolama sahası girişi', 'Deponiezugang')
  const compost = t('Compost feed', 'Kompost girdisi', 'Kompostzulauf')
  const digester = t('Digester feed', 'Çürütücü girdisi', 'Gärzulauf')
  const power = t('Net electricity', 'Net elektrik', 'Nettostrom')
  const first = (n: number | null) => n ?? t('none', 'yok', 'keine')
  const base = y.baseline, ad = y.ad
  const width = y.accepted ? y.diverted / y.accepted * 1000 : 0
  const comparison: [keyof typeof base, string, string][] = [
    ['product', t('Compost product', 'Kompost ürünü', 'Kompostprodukt'), 't'],
    ['sold', t('Collected by buyer', 'Alıcının teslim aldığı', 'Abgenommen'), 't'],
    ['blower', t('Blower electricity', 'Fan elektriği', 'Gebläsestrom'), 'kWh'],
    ['common', landfill, 't'],
    ['remaining', t('Volume left', 'Kalan hacim', 'Restvolumen'), 'm³'],
    ['unresolved', t('Unassigned in network', 'Ağda hedefsiz', 'Im Netz ohne Ziel'), 't'],
  ]
  return <div id="split-results" data-year={y.year}>
    <div className="fs-period">
      <div>
        <h2>{t('One feed, two paths', 'Tek girdi, iki yol', 'Ein Eingang, zwei Wege')}</h2>
        <p>{t('Synthetic annual flows. Negative margins indicate shortfalls.', 'Sentetik yıllık akışlar. Negatif marjlar kapasite açığını gösterir.', 'Synthetische Jahresmengen. Negative Reserven zeigen Fehlmengen.')}</p>
      </div>
      <label htmlFor="split-year">{year} · <strong>{y.year}</strong>
        <input id="split-year" type="range" min={report.years[0].year} max={report.years[report.years.length - 1].year}
          step="1" value={y.year} onChange={e => choose(Number(e.currentTarget.value))}/>
      </label>
    </div>
    <div aria-live="polite" aria-atomic="true">
      <div className="fs-path">
        <dl>
          {metric('feed', t('Accepted', 'Kabul edilen', 'Angenommen') + ' · ' + y.year, y.accepted)}
          {metric('ad', digester, y.diverted)}
          {metric('compost', compost, y.compost)}
        </dl>
        <svg viewBox="0 0 1000 16" preserveAspectRatio="none" aria-hidden="true">
          <rect width="1000" height="16" fill={y.accepted ? '#fac775' : '#537275'}/>
          <rect width={width} height="16" fill="#74dfbd"/>
        </svg>
        <dl>
          {metric('methane', t('Methane formed', 'Üretilen metan', 'Methanbildung'), ad.methane, 'Nm³')}
          {metric('digestate', t('Digestate', 'Çürütme artığı', 'Gärrest'), ad.digestate)}
          {metric('netElectric', power, y.netElectric, 'kWh')}
        </dl>
      </div>
      <div id="split-flags" data-flags={y.flags.join(' ')}><strong>{status(y)}</strong>
        {y.reactorMargin < 0 && <div>{t('These outputs require additional working volume.', 'Bu çıktılar için ek etkin reaktör hacmi gerekir.', 'Diese Ergebnisse erfordern zusätzliches Nutzvolumen.')} +{unit(-y.reactorMargin, 'm³')}</div>}
      </div>
    </div>
    <p>{t('First limit', 'İlk sınır', 'Erster Engpass')} · {first(report.firstLimit)} &nbsp; / &nbsp;
      {t('First digestate outlet shortfall', 'İlk çürütme artığı alıcı açığı', 'Erster Engpass bei der Gärrestabnahme')} · {first(report.firstShortfall)}</p>
    <p>{t('The electricity balance deducts digester auxiliaries and compost blowers only. A deficit requires imported power. Outputs depend on the stated capacity.',
      'Elektrik dengesinde yalnız çürütücü yardımcı tüketimi ve kompost fanları düşülür. Açık varsa dışarıdan elektrik gerekir. Sonuçlar belirtilen kapasiteye bağlıdır.',
      'Nur Eigenbedarf der Vergärung und Kompostgebläse werden abgezogen. Ein Defizit erfordert Strombezug. Ergebnisse gelten bedingt durch die angegebene Kapazität.')}</p>
    <div className="fs-pair">
      {group(t('From city to digester', 'Şehirden çürütücüye', 'Vom Stadtgebiet zum Fermenter'), [
        ['generated', t('City waste', 'Kent atığı', 'Stadtabfall'), y.generated],
        ['sorted', t('Sorting line', 'Ayırma hattı', 'Sortierlinie'), y.sorted],
        ['requested', t('Requested for digestion', 'Çürütmeye ayrılmak istenen', 'Für Vergärung vorgesehen'), y.requested],
        ['spill', t('Rerouted to compost', 'Komposta yönlendirilen', 'Zur Kompostierung umgeleitet'), y.spill],
        ['volume', t('Working volume needed', 'Gerekli etkin hacim', 'Erforderliches Nutzvolumen'), ad.volume, 'm³'],
        ['margin', t('Working volume margin', 'Etkin hacim marjı', 'Nutzvolumenreserve'), y.reactorMargin, 'm³'],
      ])}
      {group(t('Digestate destinations', 'Çürütme artığı nereye gider?', 'Verbleib des Gärrests'), [
        ['cake', t('Cake', 'Katı kek', 'Filterkuchen'), ad.cake],
        ['cakeSent', t('Cake taken offsite', 'Teslim edilen kek', 'Kuchen abgenommen'), y.cakeSent],
        ['cakeOpen', t('Unplaced cake', 'Alıcısı olmayan kek', 'Kuchen ohne Ziel'), y.cakeOpen],
        ['liquid', t('Liquid', 'Sıvı', 'Flüssigphase'), ad.liquid],
        ['liquidSent', t('Liquid taken offsite', 'Teslim edilen sıvı', 'Flüssigphase abgenommen'), y.liquidSent],
        ['liquidOpen', t('Unplaced liquid', 'Alıcısı olmayan sıvı', 'Flüssigphase ohne Ziel'), y.liquidOpen],
      ])}
    </div>
    <p>{t('Unplaced digestate needs a destination. It is excluded from landfill and sales.', 'Alıcısı olmayan çürütme artığı için bir hedef gerekir. Depolamaya ve satışa dahil edilmez.', 'Für verbleibenden Gärrest fehlt ein Ziel. Er zählt weder zur Deponie noch zum Verkauf.')}</p>
    <table id="split-comparison">
      <caption>{t('Same intake in both cases', 'İki durumda da aynı kabul', 'Gleiche Annahme in beiden Fällen')} · {y.year}</caption>
      <thead><tr><th scope="col">{t('Measure', 'Ölçüt', 'Größe')}</th>
        <th scope="col">{t('Compost only', 'Yalnız kompost', 'Nur Kompost')}</th>
        <th scope="col">{t('Split', 'Paylaşımlı', 'Aufgeteilt')}</th></tr></thead>
      <tbody>{comparison.map(([key, label, u]) =>
        <tr key={key} data-field={key}><th scope="row">{label} · {u}</th><td data-value={base[key]}>{fmt(base[key])}</td><td data-value={y[key]}>{fmt(y[key])}</td></tr>)}</tbody>
    </table>
    <p>{t('First year with a landfill volume deficit', 'Depolama hacminin yetersiz kaldığı ilk yıl', 'Erstes Jahr mit Deponievolumenmangel')} ·
      {' '}{t('Compost only', 'Yalnız kompost', 'Nur Kompost')} {first(report.baselineFirstFull)} / {t('Split', 'Paylaşımlı', 'Aufgeteilt')} {first(report.firstFull)}</p>
    <details id="split-ledgers">
      <summary>{t('Mass, gas and energy balances', 'Kütle, gaz ve enerji dengeleri', 'Massen-, Gas- und Energiebilanzen')} · {y.year}</summary>
      <div className="fs-pair">
        {group(t('Compost mass', 'Kompost kütlesi', 'Kompostmasse'), [
          ['compostFeed', compost, y.compost],
          ['addition', t('Added water', 'Eklenen su', 'Zusatzwasser'), y.addition],
          ['loss', t('Apparent dry loss', 'Görünür kuru madde kaybı', 'Scheinbarer Trockenverlust'), y.loss],
          ['removed', t('Water removed', 'Uzaklaştırılan su', 'Abgeführtes Wasser'), y.removed],
          ['screen', t('Screen rejects', 'Elek artığı', 'Siebrest'), y.screen],
          ['product', t('Compost product', 'Kompost ürünü', 'Kompostprodukt'), y.product],
        ])}
        {group(t('Compost storage and rejects', 'Kompost stoku ve artıklar', 'Kompostlager und Reste'), [
          ['opening', t('Opening stock', 'İlk stok', 'Anfangsbestand'), y.opening],
          ['sold', t('Collected', 'Teslim alınan', 'Abgenommen'), y.sold],
          ['closing', t('Closing stock', 'Son stok', 'Endbestand'), y.closing],
          ['overflow', t('Overflow', 'Stok fazlası', 'Überlauf'), y.overflow],
          ['returned', t('Rejects and excess to landfill', 'Depolamaya giden artık ve fazla', 'Reste und Überlauf zur Deponie'), y.returned],
          ['open', t('No destination', 'Hedefi belirsiz', 'Ohne Ziel'), y.open],
        ])}
        {group(t('Water and solids', 'Su ve katılar', 'Wasser und Feststoffe'), [
          ['dry', t('Dry solids', 'Kuru madde', 'Trockenmasse'), ad.dry],
          ['eligible', t('Eligible solids', 'Uygun katılar', 'Geeignete Feststoffe'), ad.eligible],
          ['converted', t('Converted solids', 'Dönüşen katılar', 'Umgesetzte Feststoffe'), ad.converted],
          ['waterIn', t('Feed water', 'Girdideki su', 'Wasser im Zulauf'), ad.waterIn],
          ['addedWater', t('Added water', 'Eklenen su', 'Zusatzwasser'), ad.addedWater],
          ['reactionWater', t('Reaction water', 'Reaksiyon suyu', 'Reaktionswasser'), ad.reactionWater],
          ['freeWater', t('Free water', 'Serbest su', 'Freies Wasser'), ad.freeWater],
          ['gasMass', 'CH₄ + CO₂', ad.gasMass],
          ['sideMass', t('Separate NH₃ + H₂S', 'Ayrı NH₃ + H₂S', 'Separates NH₃ + H₂S'), ad.sideMass],
        ])}
        {group(t('Dry gas at 0 °C and 101.325 kPa', 'Kuru gaz, 0 °C ve 101,325 kPa', 'Trockengas bei 0 °C und 101,325 kPa'), [
          ['co2', 'CO₂', ad.co2, 'Nm³'],
          ['captured', t('Captured CH₄', 'Yakalanan CH₄', 'Erfasstes CH₄'), ad.captured, 'Nm³'],
          ['chpGas', t('CH₄ to CHP', 'Kojenerasyona CH₄', 'CH₄ zum BHKW'), ad.chp, 'Nm³'],
          ['flare', t('CH₄ to flare', 'Meşaleye CH₄', 'CH₄ zur Fackel'), ad.flare, 'Nm³'],
          ['fugitive', t('Uncaptured CH₄', 'Yakalanmayan CH₄', 'Nicht erfasstes CH₄'), ad.fugitive, 'Nm³'],
          ['slip', t('CH₄ slip', 'Yanmayan CH₄', 'CH₄-Schlupf'), ad.slip, 'Nm³'],
          ['emitted', t('Total CH₄ emissions', 'Toplam CH₄ salımı', 'CH₄-Emissionen gesamt'), ad.emitted, 'Nm³'],
        ])}
        {group(t('Digester energy', 'Çürütücü enerjisi', 'Energie der Vergärung'), [
          ['grossElectric', t('Gross electricity', 'Brüt elektrik', 'Bruttostrom'), ad.grossElectric, 'kWh'],
          ['auxElectric', t('Auxiliary electricity', 'Yardımcı elektrik', 'Hilfsstrom'), ad.auxElectric, 'kWh'],
          ['adNet', t('Digester net', 'Çürütücü net elektriği', 'Nettostrom der Vergärung'), ad.netElectric, 'kWh'],
          ['grossHeat', t('Gross heat', 'Brüt ısı', 'Bruttowärme'), ad.grossHeat, 'kWh'],
          ['heatDemand', t('Heat demand', 'Isı ihtiyacı', 'Wärmebedarf'), ad.heatDemand, 'kWh'],
          ['netHeat', t('Net heat', 'Net ısı', 'Nettowärme'), ad.netHeat, 'kWh'],
        ])}
        {group(t('Other products and balance errors', 'Diğer ürünler ve denge farkları', 'Weitere Produkte und Bilanzabweichungen'), [
          ['received', t('Sorting product taken', 'Teslim alınan ayırma ürünü', 'Abgenommenes Sortierprodukt'), y.received],
          ['otherProducts', t('Other products', 'Diğer ürünler', 'Sonstige Produkte'), y.otherProducts],
          ['cityError', t('City mass', 'Kent kütlesi', 'Masse im Stadtsystem'), y.cityError],
          ['massError', t('Digester mass', 'Çürütücü kütlesi', 'Masse der Vergärung'), ad.massError],
          ['waterError', t('Water', 'Su', 'Wasser'), ad.waterError],
          ['methaneError', 'CH₄', ad.methaneError, 'Nm³'],
        ])}
      </div>
    </details>
    <details id="split-years">
      <summary>{t('All years', 'Tüm yıllar', 'Alle Jahre')} · {report.years.length}</summary>
      <div className="fs-scroll" role="region" tabIndex={0} aria-labelledby="split-caption">
        <table>
          <caption id="split-caption">{t('Annual wet mass and electricity', 'Yıllık yaş kütle ve elektrik', 'Jährliche Feuchtmasse und Strom')}</caption>
          <thead><tr>{[year, digester + ' (t)', compost + ' (t)', landfill + ' (t)', power + ' (kWh)', t('Constraints', 'Kısıtlar', 'Grenzen')]
            .map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{report.years.map(row => <tr key={row.year} aria-current={y.year === row.year ? 'true' : undefined}>
            <th scope="row">{row.year}</th>
            <td>{fmt(row.diverted)}</td><td>{fmt(row.compost)}</td><td>{fmt(row.common)}</td><td>{fmt(row.netElectric)}</td>
            <td>{status(row)}</td></tr>)}</tbody>
        </table>
      </div>
    </details>
    <div className="fs-tools">
      <button id="split-download" type="button" onClick={() => download(report)}>
        {t('Download all years · JSON', 'Tüm yılları indir · JSON', 'Alle Jahre laden · JSON')}</button>
      <span>{t('Save the project separately to reproduce the comparison.', 'Karşılaştırmayı tekrarlamak için projeyi ayrıca kaydet.', 'Für die Wiederholung das Projekt separat speichern.')}</span>
    </div>
  </div>
}
