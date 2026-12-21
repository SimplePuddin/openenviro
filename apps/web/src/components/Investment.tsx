import { useEffect, useRef, useState } from 'react'
import type { SplitLanguage, SplitSite } from '../splitContract'
import type { CalculateInvestment, Criterion, InvestmentField, InvestmentReport, InvestmentSettings, Plan } from '../investmentContract'
import { example, limits, loadSettings, parseSetting } from '../investmentContract'
import ReportAssistant, { type Answer } from './ReportAssistant'
import Municipal, { type MunicipalApi } from './Municipal'
import './investment.css'
import SecondaryOutlet from './SecondaryOutlet'

type Props = { data: SplitSite; lang: SplitLanguage; calculate: CalculateInvestment; municipal: MunicipalApi }
type Edit = { field: InvestmentField; value: string }
type Trail = { past: Edit[]; future: Edit[]; last?: InvestmentField }
type Labels = Record<InvestmentField, [string, string]>
type Change = Edit & { trail: Trail; answer?: Answer }
type Mode = 'empty' | 'preset' | 'edited' | 'file' | 'verified'
type Row = [string, number, string?]
const words = (lang: SplitLanguage) => (en: string, tr: string, de: string) => ({ en, tr, de })[lang]
const inputId = (key: InvestmentField) => 'invest-' + (key === 'stress' ? 'stressCut' : key)

function download(report: InvestmentReport) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }))
  link.download = 'OpenEnviro_Investment.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export default function Investment({ data, lang, calculate, municipal }: Props) {
  const t = words(lang)
  const [raw, edit] = useState<Partial<InvestmentSettings>>({})
  const [mode, origin] = useState<Mode>('empty')
  // Only individual reviewed assumptions, scoped to this calculated draft. No saved studies or chat.
  const [trail, remember] = useState<Trail>({ past: [], future: [] })
  const [checked, validate] = useState(false)
  const [busy, wait] = useState(false)
  const [report, show] = useState<InvestmentReport>()
  const [error, fail] = useState('')
  const pending = useRef(0)
  const [restoredFocus, setFocus] = useState<number>()
  const bounds = limits(data)
  const keys = Object.keys(bounds) as InvestmentField[]
  const parsed = Object.fromEntries(keys.map(k => [k, parseSetting(k, raw[k] ?? '', bounds[k])]))
  const ready = keys.filter(k => parsed[k] !== null).length
  const annual = t('t/year', 't/yıl', 't/Jahr')
  const labels: Labels = {
    horizon: [t('Study length', 'İnceleme süresi', 'Zeitraum'), t('years', 'yıl', 'Jahre')],
    rate: [t('Real discount rate', 'Reel iskonto oranı', 'Realer Diskontsatz'), '%'],
    budget: [t('Investment budget', 'Yatırım bütçesi', 'Investitionsbudget'), '€'],
    capital: [t('Reactor investment', 'Reaktör yatırımı', 'Reaktorinvestition'), '€/m³'],
    power: [t('Electricity price', 'Elektrik fiyatı', 'Strompreis'), '€/kWh'],
    stress: [t('Export price drop', 'Elektrik satış fiyatında düşüş', 'Stromerlösrückgang'), '%'],
    fixed: [t('Digester fixed cost', 'Çürütücü sabit gideri', 'Fixkosten der Vergärung'), t('€/year', '€/yıl', '€/Jahr')],
    compostCost: [t('Composting', 'Kompostlama', 'Kompostierung'), '€/t'],
    adCost: [t('Digestion', 'Çürütme', 'Vergärung'), '€/t'],
    disposal: [t('Common disposal', 'Ortak bertaraf', 'Gemeinsame Entsorgung'), '€/t'],
    digestate: [t('Digestate treatment', 'Çürütme artığı işleme', 'Gärrestbehandlung'), '€/t'],
    sale: [t('Compost sold', 'Satılan kompost', 'Kompostverkauf'), '€/t'],
    capacity: [t('Digester intake', 'Çürütücü girişi', 'Gärzulauf'), t('t/day', 't/gün', 't/Tag')],
    reactor: [t('Working volume limit', 'Etkin hacim sınırı', 'Nutzvolumengrenze'), 'm³'],
    cakeLimit: [t('Cake receiver', 'Katı ürün alıcısı', 'Feststoffabnahme'), annual],
    liquidLimit: [t('Liquid receiver', 'Sıvı ürün alıcısı', 'Flüssigabnahme'), annual],
    sideLimit: [t('NH₃ + H₂S outlet', 'NH₃ + H₂S çıkışı', 'NH₃ + H₂S Abnahme'), annual],
    methaneCap: [t('Digester CH₄ emitted', 'Çürütücü CH₄ salımı', 'CH₄ aus Vergärung'), t('Nm³/year', 'Nm³/yıl', 'Nm³/Jahr')],
    conversion: [t('Eligible solids converted', 'Uygun katıların dönüşümü', 'Umsatz geeigneter Feststoffe'), '%'],
    capture: [t('Methane captured', 'Yakalanan metan', 'Erfasstes Methan'), '%'],
    chp: [t('Captured gas to CHP', 'Yakalanan gazdan kojenerasyona', 'Erfasstes Gas zum BHKW'), '%'],
    water: [t('Added water', 'Eklenen su', 'Zusatzwasser'), 't/t'],
    aux: [t('Auxiliary electricity', 'Yardımcı elektrik', 'Hilfsstrom'), 'kWh/t'],
  }
  const notes = {
    empty: t('Start with the synthetic example or fill in every field.', 'Sentetik örneği yükle veya tüm alanları doldur.', 'Synthetisches Beispiel laden oder alle Felder ausfüllen.'),
    preset: t('Synthetic assumptions loaded.', 'Sentetik varsayımlar yüklendi.', 'Synthetische Annahmen geladen.'),
    file: t('Settings restored. Calculate again.', 'Ayarlar alındı. Yeniden hesapla.', 'Einstellungen geladen. Neu berechnen.'),
    verified: t('Package verified. Recalculate to view the selected plan.', 'Paket doğrulandı. Seçilen planı görmek için yeniden hesapla.', 'Paket geprüft. Zur Anzeige der Variante neu berechnen.'),
    edited: t('Draft changed. Recalculate.', 'Taslak değişti. Yeniden hesapla.', 'Entwurf geändert. Neu berechnen.'),
  }
  const errors: Record<string, string> = {
    input: t('Check the marked values. Use up to six decimals without grouping.', 'İşaretli değerleri kontrol et. Binlik ayırıcı kullanmadan en çok altı ondalık basamak gir.', 'Markierte Werte prüfen. Bis zu sechs Nachkommastellen ohne Tausendertrennzeichen.'),
    package: t('This ZIP could not be reproduced. Check the original city and report version.', 'ZIP içeriği yeniden üretilemedi. Özgün şehri ve rapor sürümünü kontrol et.', 'ZIP nicht reproduzierbar. Ursprüngliche Stadt und Berichtsversion prüfen.'),
    record: t('Choose a valid investment report up to 4 MiB.', 'En çok 4 MiB boyutunda geçerli bir yatırım raporu seç.', 'Gültigen Investitionsbericht bis 4 MiB wählen.'),
    basis: t('Project inputs differ. Open the matching city first.', 'Proje girdileri farklı. Önce eşleşen şehri aç.', 'Projektdaten weichen ab. Zuerst das passende Projekt öffnen.'),
    conflict: t('Reopen the current project revision.', 'Güncel proje sürümünü yeniden aç.', 'Aktuellen Projektstand erneut öffnen.'),
    adWater: t('Insufficient reaction water. Check added water.', 'Reaksiyon suyu yetersiz. Ek suyu kontrol et.', 'Reaktionswasser reicht nicht aus. Zusatzwasser prüfen.'),
    adInventory: t('Check feed composition against the synthetic substrate.', 'Besleme bileşimini sentetik substratla karşılaştır.', 'Zusammensetzung mit Modellsubstrat abgleichen.'),
    adParity: t('Calculation engines disagree. Results withheld.', 'Hesap motorları uyuşmadığı için sonuç gösterilmiyor.', 'Abweichende Rechenergebnisse. Keine Ausgabe.'),
  }

  function invalidate() {
    show(undefined)
    remember({ past: [], future: [] })
    wait(false)
    fail('')
    return ++pending.current
  }

  function fill(settings: InvestmentSettings, source: Mode, focus?: number) {
    setFocus(focus)
    invalidate()
    edit(Object.fromEntries(keys.map(k => [k, lang === 'en' ? settings[k] : settings[k].replace('.', ',')])))
    origin(source)
    validate(false)
  }

  async function restore(file: File, archive = false) {
    const task = invalidate()
    wait(true)
    try {
      if (archive) {
        const saved = await municipal.read(file)
        if (task === pending.current) fill(saved.settings, 'verified', saved.focus)
        return
      }
      const settings = await loadSettings(file, data)
      if (task === pending.current) fill(settings, 'file')
    } catch (reason) {
      if (task !== pending.current) return
      fail(reason instanceof Error && reason.message === 'basis' ? 'basis' : archive ? 'package' : 'record')
      wait(false)
    }
  }

  function guide() {
    const k = keys.find(k => parsed[k] === null)
    const input = document.getElementById(k ? inputId(k) : 'invest-calculate')
    const more = input?.closest('details')
    if (more) more.open = true
    input?.focus()
  }

  async function run(change?: Change) {
    if (busy) return
    const task = change ? ++pending.current : invalidate()
    fail('')
    validate(true)
    const invalid = keys.find(k => parsed[k] === null)
    if (invalid) {
      fail('input')
      guide()
      return
    }
    wait(true)
    try {
      const settings = { ...parsed } as InvestmentSettings
      if (change) {
        if (!report || parseSetting(change.field, change.value, bounds[change.field]) !== change.value ||
          keys.some(k => report.settings[k] !== settings[k])) throw Error('conflict')
        settings[change.field] = change.value
      }
      const result = change?.answer ? await municipal.confirm(change.answer) : await calculate(settings)
      if (task !== pending.current) return
      if (result.schema !== 'oe-investment/1' || result.id !== data.id || result.revision !== data.revision ||
          result.basis !== data.basis || result.projectWritten !== false || result.scenario !== 'SYNTHETIC_SCREENING' ||
          result.endYear !== data.years[Number(parsed.horizon) - 1] || keys.some(k => result.settings[k] !== settings[k]) ||
          result.plans.length !== 5 || result.plans.some((p, i) => p.share !== i * 25 ||
            p.years.length !== Number(parsed.horizon) || p.years.some((y, j) => y.year !== data.years[j]))) throw Error('conflict')
      if (change) {
        if (result.recovery !== report?.recovery) throw Error('conflict')
        // Commit atomically only after the original solver returns the requested context.
        edit({ ...raw, [change.field]: change.value })
        origin('edited')
        remember({ ...change.trail, last: change.field })
      }
      show(result)
    } catch (reason) {
      if (task !== pending.current) return
      if (change) invalidate()
      fail(reason instanceof Error ? reason.message.split(':')[0] || 'failed' : 'failed')
    } finally {
      if (task === pending.current) wait(false)
    }
  }

  const field = (k: InvestmentField) => {
    const [label, unit] = labels[k]
    const invalid = checked && parsed[k] === null
    const id = inputId(k)
    return <div key={k}>
      <label htmlFor={id}>{label} <span>· {unit}</span></label>
      <input id={id} name={k} autoComplete="off" type="text" required maxLength={32} inputMode={k === 'horizon' ? 'numeric' : 'decimal'}
        aria-invalid={invalid} aria-describedby={id + '-help'} value={parsed[k] === null ? raw[k] ?? '' :
          lang === 'en' ? parsed[k] : parsed[k].replace('.', ',')} onChange={event => {
          invalidate()
          setFocus(undefined)
          origin('edited')
          edit({ ...raw, [k]: event.currentTarget.value })
        }}/>
      <small id={id + '-help'}>{invalid && t('Enter a value', 'Değer gir', 'Wert eingeben') + ' · '}{k === 'horizon' ? 1 : 0}–{bounds[k]}</small>
    </div>
  }
  const group = (first: number, end: number, heading: string, help: string) => <fieldset>
    <legend>{heading}</legend>
    <div className="iv-fields">{keys.slice(first, end).map(field)}</div>
    <p>{help}</p>
  </fieldset>
  return <section id="investment" lang={lang} aria-labelledby="invest-title">
    <div className="iv-tag">{data.gate} → <bdi>{data.receiver}</bdi> · {data.firstYear}–{data.lastYear} · {data.days} {t('operating days/year', 'işletme günü/yıl', 'Betriebstage/Jahr')}</div>
    <h2 id="invest-title">{t('Which investment fits the budget?', 'Hangi yatırım bütçeye uyuyor?', 'Welche Investition passt ins Budget?')}</h2>
    <p>{t('Test five digestion shares from 0% to 100%. The rest goes to compost. See what changes when electricity sales earn less.',
      'Çürütme payını %0 ile %100 arasında beş seçenekle karşılaştır. Kalan atık komposta gider. Elektrik satış fiyatı düştüğünde maliyetin nasıl değiştiğini gör.',
      'Fünf Anteile von 0 % bis 100 % für die Vergärung prüfen. Der Rest wird kompostiert. Wie verändern sinkende Stromerlöse die Kosten?')}</p>
    <small>{data.kind === 'synthetic' ? t('Synthetic feed', 'Sentetik besleme', 'Synthetischer Zulauf') :
      t('Declared feed', 'Beyan edilen besleme', 'Angegebener Zulauf')} · <bdi>{data.source}</bdi></small>
    {!report && !busy && <div className="iv-actions" id="ra-empty">
      <button type="button" id="ra-start" onClick={guide}>{t('Explain the decision', 'Kararı açıkla', 'Entscheidung erklären')}</button>
      <span>{t('Calculate a report for the approved city first. Go to the next required field.',
        'Önce onaylı şehir için raporu hesapla. Sıradaki gerekli alana git.',
        'Zuerst für die freigegebene Stadt rechnen. Zum nächsten Pflichtfeld springen.')}</span>
    </div>}
    <form noValidate onSubmit={e => { e.preventDefault(); void run() }}>
      <div className="iv-load">
        <button type="button" id="invest-preset" onClick={() => fill(example(data), 'preset')}>{t('Load synthetic example', 'Sentetik örneği yükle', 'Synthetisches Beispiel laden')}</button>
        <label htmlFor="invest-file">{t('Restore settings from JSON', 'Ayarları JSON ile yükle', 'Einstellungen aus JSON laden')}
          <input type="file" accept=".json,application/json" id="invest-file" aria-describedby="invest-file-help" onChange={e => {
            const file = e.currentTarget.files?.[0]
            e.currentTarget.value = ''
            if (file) void restore(file)
          }}/>
        </label>
        <label htmlFor="municipal-file">{t('Verify a report ZIP', 'Rapor ZIP’ini doğrula', 'Berichts-ZIP prüfen')}
          <input type="file" id="municipal-file" accept=".zip,application/zip" aria-describedby="municipal-help" onChange={e => {
            const file = e.currentTarget.files?.[0]
            e.currentTarget.value = ''
            if (file) void restore(file, true)
          }}/>
        </label>
      </div>
      <small id="municipal-help">{t('Open the matching project.oecity first. ZIP files up to 24 MiB are checked locally. Only settings and the selected share transfer.',
        'Önce eşleşen project.oecity dosyasını aç. En çok 24 MiB boyutundaki ZIP yerel olarak doğrulanır. Yalnız ayarlar ve seçilen pay alınır.',
        'Zuerst die passende project.oecity öffnen. ZIP bis 24 MiB lokal prüfen. Nur Einstellungen und Anteil werden übernommen.')}</small>
      <small id="invest-file-help">{t('Only settings from matching project inputs can be reused.', 'Yalnız proje girdileri eşleşen raporların ayarları alınır.', 'Nur Einstellungen mit passenden Projektdaten werden übernommen.')}</small>
      <div className="iv-row" id="invest-source" role="status" data-mode={mode}>
        <span>{report ? t('Calculated', 'Hesaplandı', 'Berechnet') + ' · r' + data.revision : notes[mode]}</span>
        <span>{ready} / {keys.length} {t('valid inputs', 'geçerli girdi', 'gültige Eingaben')}</span>
      </div>
      {group(0, 6, t('Budget and market', 'Bütçe ve piyasa', 'Budget und Markt'),
        t('Real euros of the first year. The price cut applies only to net electricity exports. Imports keep the original price.',
          'İlk yılın sabit avro değerleri kullanılır. Düşüş yalnızca net elektrik satışına uygulanır. Alış fiyatı değişmez.',
          'Reale Euro des ersten Jahres. Die Preissenkung betrifft nur den Nettostromverkauf. Der Bezugspreis bleibt gleich.'))}
      <details id="invest-advanced">
        <summary>{t('Operating costs, capacity and process settings', 'İşletme giderleri, kapasite ve süreç ayarları', 'Betriebskosten, Kapazität und Prozesswerte')}</summary>
        {group(6, 12, t('Operating costs and sales', 'İşletme giderleri ve satışlar', 'Betrieb und Verkauf'),
          t('Price each process per wet tonne of feed, including water, heat and side streams. Electricity and digestate are separate. Only compost sold earns revenue.',
            'Her süreci yaş besleme tonu başına fiyatla. Su, ısı ve yan akımlar dahildir. Elektrik ve çürütme artığı ayrıca hesaplanır. Yalnız satılan kompost gelir getirir.',
            'Kosten je Tonne feuchten Zulaufs inklusive Wasser, Wärme und Nebenströmen. Strom und Gärrest separat. Nur verkaufter Kompost erzielt Erlöse.'))}
        {group(12, 18, t('Limits and outlets', 'Sınırlar ve alıcılar', 'Grenzen und Abnahme'),
          t('Limit working volume, annual outlets and emitted dry methane from digestion. Missing capacity excludes a plan.',
            'Etkin hacmi, yıllık alım kapasitesini ve çürütmeden salınan kuru metanı sınırla. Kapasitesi yetersiz seçenekler elenir.',
            'Nutzvolumen, Jahresabnahme und trockene Methanemissionen der Vergärung begrenzen. Kapazitätslücken schließen eine Variante aus.'))}
        {group(18, 23, t('Digestion', 'Çürütme', 'Vergärung'),
          t('Water and electricity per wet tonne digested. Remaining captured gas goes to the flare. The synthetic substrate follows the compost and digestion study.',
            'Su ve elektrik değerleri çürütülen yaş ton başınadır. Yakalanan gazın kalanı meşaleye gider. Kompost ve çürütme çalışmasındaki sentetik bileşim kullanılır.',
            'Wasser und Strom je Tonne feuchten Gärzulaufs. Restliches erfasstes Gas geht zur Fackel. Modellsubstrat wie im Kompost- und Vergärungsvergleich.'))}
      </details>
      <div className="iv-actions">
        <button type="submit" id="invest-calculate" disabled={busy}>{busy ? t('Checking five plans…', 'Beş seçenek inceleniyor…', 'Fünf Varianten werden geprüft…') :
          t('Compare investments', 'Yatırımları karşılaştır', 'Investitionen vergleichen')}</button>
        <span>{t('Synthetic screening only. The approved project stays unchanged.', 'Sentetik ön inceleme. Onaylı proje değişmez.', 'Synthetische Vorprüfung. Das freigegebene Projekt bleibt unverändert.')}</span>
      </div>
      {error && <div id="invest-error" role="alert">{errors[error] ?? t('Calculation failed. Check the project and settings.', 'Hesaplanamadı. Projeyi ve ayarları kontrol et.', 'Berechnung fehlgeschlagen. Projekt und Eingaben prüfen.')}</div>}
    </form>
    {report && <Results labels={labels} lang={lang} report={report} focus={restoredFocus} municipal={municipal} trail={trail} change={run} busy={busy}/>}
  </section>
}

function Results({ labels, report, lang, focus, municipal, change, trail, busy }: {
  report: InvestmentReport; lang: SplitLanguage; focus?: number; municipal: MunicipalApi
  labels: Labels; change: (c: Change) => void; trail: Trail; busy: boolean
}) {
  const { winners, plans, firstYear, endYear, lastYear } = report
  const t = words(lang)
  const [share, choose] = useState(focus ?? winners.regret ?? 0)
  const [year, move] = useState(firstYear)
  const region = useRef<HTMLDivElement>(null)
  useEffect(() => {
    region.current?.focus({ preventScroll: true })
    region.current?.scrollIntoView({ block: 'start' })
  }, [])
  const { past, future } = trail
  const { settings } = report
  const context = JSON.stringify(settings)
  const current = (field: InvestmentField) => ({ field, value: settings[field] })
  const previous = past.at(-1)
  const nextEdit = future.at(-1)
  function jump(target: number, when?: number) {
    choose(target)
    if (when != null) move(when)
    requestAnimationFrame(() => {
      const selector = when == null ? '#invest-plans [data-share="' + target + '"] button' : '#invest-detail'
      const node = region.current?.querySelector<HTMLElement>(selector)
      node?.focus()
      node?.scrollIntoView({ block: 'center' })
    })
  }
  const selected = plans.find(p => p.share === share) ?? plans[0]
  const y = selected.years.find(row => row.year === year) ?? selected.years[0]
  const c = y.costs
  const valid = plans.filter(p => p.feasible)
  const [first, next] = [...valid].sort((a, b) => (a.regret ?? 0) - (b.regret ?? 0) || a.share - b.share)
  const maxRegret = Math.max(0, ...valid.map(p => p.regret ?? 0))
  const amount = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 })
  const small = new Intl.NumberFormat(lang, { maximumSignificantDigits: 4 })
  const format = (v: number) => (v && Math.abs(v) < .01 ? small : amount).format(v)
  const pct = (n: number) => lang === 'tr' ? '%' + n : n + ' %'
  const euro = (value: number | null) => value === null ? '—' : format(value) + ' €'
  const names: Record<Criterion, string> = {
    base: t('Base cost', 'Baz maliyet', 'Basiskosten'),
    stress: t('Lower export price', 'Düşük satış fiyatı', 'Niedrigerer Erlös'),
    regret: t('Worst extra cost', 'En yüksek ek maliyet', 'Höchste Mehrkosten'),
  }
  const criteria: Criterion[] = ['base', 'stress', 'regret']
  const initial = t('Upfront investment', 'İlk yatırım', 'Anfangsinvestition')
  const digestion = t('Digestion share', 'Çürütme payı', 'Gäranteil')
  const disposal = t('Common disposal', 'Ortak bertaraf', 'Gemeinsame Entsorgung')
  const sold = t('Compost sold', 'Satılan kompost', 'Verkaufter Kompost')
  const electric = t('Net electricity', 'Net elektrik', 'Nettostrom')
  const methane = t('CH₄ emitted by digester', 'Çürütücü CH₄ salımı', 'CH₄ aus Vergärung')
  const violated: Record<string, [string, string?]> = {
    budget: [t('Over budget', 'Bütçe aşımı', 'Budgetüberschreitung'), '€'],
    adCapacity: [t('Digester intake', 'Çürütücü girişi', 'Gärzulauf'), 't'],
    reactor: [t('Reactor volume', 'Reaktör hacmi', 'Reaktorvolumen'), 'm³'],
    cake: [t('Cake outlet', 'Katı ürün alıcısı', 'Feststoffabnahme'), 't'],
    liquid: [t('Liquid outlet', 'Sıvı ürün alıcısı', 'Flüssigabnahme'), 't'],
    side: [t('NH₃ + H₂S outlet', 'NH₃ + H₂S çıkışı', 'NH₃ + H₂S Abnahme'), 't'],
    methane: [methane, 'Nm³'],
    full: [t('Landfill full', 'Depolama hacmi doldu', 'Deponie voll'), 'm³'],
    reserve: [t('Reserve shortfall', 'Rezerv açığı', 'Fehlende Reserve'), 'm³'],
    unresolved: [t('No destination', 'Varış noktası eksik', 'Abnahme offen')],
    upstream: [t('Upstream limit', 'Üst süreç sınırı', 'Vorgelagerte Grenze')],
    compost: [t('Compost limit', 'Kompost sınırı', 'Kompostgrenze')],
  }
  const reason = (v: Plan['violations'][number]) => {
    const [label, unit] = violated[v.code] ?? [v.code]
    return [label, v.year, v.excess === null ? null : format(v.excess) + ' ' + (unit ?? '')].filter(Boolean).join(' · ')
  }
  const ledger = (label: string, rows: Row[]) => <div>
    <h4>{label}</h4>
    <dl>{rows.map(([name, n, unit = 't']) => <div key={name}><dt>{name}</dt><dd>{format(n)} {unit}</dd></div>)}</dl>
  </div>
  const blocked = t('Excluded', 'Elendi', 'Ausgeschlossen')
  const annual = t('Annual flows', 'Yıllık akışlar', 'Jahresströme')
  const total = t('Totals for the study period', 'İnceleme dönemi toplamları', 'Summen im Prüfzeitraum')
  const screen = t('Synthetic screening', 'Sentetik ön inceleme', 'Synthetische Vorprüfung')
  const period = firstYear + '–' + endYear
  return <div id="invest-results" ref={region} tabIndex={-1} role="region" aria-labelledby="invest-outcome">
    <div className="iv-row">
      <h3 id="invest-outcome">{t('Lowest-cost shares', 'En düşük maliyetli paylar', 'Kostengünstigste Anteile')} · {period}</h3>
      <span>{valid.length} / 5 {t('feasible', 'uygun', 'zulässig')}</span>
    </div>
    <div className="iv-winners">
      {criteria.map(k => {
        const best = valid.find(p => p.share === winners[k])
        return <div key={k} id={'invest-' + k} data-share={best?.share ?? 'none'}>
          <span>{names[k]}</span>
          <strong>{best ? pct(best.share) : '—'}</strong>
          <span>{best ? euro(best[k]) : t('No feasible plan', 'Uygun seçenek yok', 'Keine zulässige Variante')}</span>
        </div>
      })}
    </div>
    {first?.regret != null && next?.regret != null && <p className="iv-gap">
      <strong>{pct(first.share)} / {pct(next.share)} · {t('Gap in worst extra cost', 'En yüksek ek maliyet farkı', 'Abstand der maximalen Mehrkosten')} {euro(next.regret - first.regret)}.</strong>
      {' '}{t('Try a slightly different export price drop to test the ranking.',
        'Sıralamayı sınamak için elektrik satışındaki fiyat düşüşünü biraz değiştir.',
        'Den Strompreisrückgang leicht ändern und die Rangfolge erneut prüfen.')}
    </p>}
    {!valid.length && <p className="iv-caution" role="status">{t('All five plans violate a limit. Review the first affected years below.',
      'Beş seçenek de bir sınırı aşıyor. Aşağıda ilk ihlalin görüldüğü yılları incele.',
      'Alle fünf Varianten verletzen Grenzen. Die ersten betroffenen Jahre stehen unten.')}</p>}
    <p>{t('Shares show how much feed goes to digestion. The third choice limits the largest extra cost compared with the cheapest plan in each market. Ties go to the smaller share.',
      'Paylar çürütmeye ayrılan miktarı gösterir. Üçüncü seçim, her piyasadaki en ucuz seçeneğe göre oluşabilecek en yüksek ek maliyeti en aza indirir. Eşitlikte küçük pay seçilir.',
      'Die Anteile gelten für die Vergärung. Die dritte Wahl minimiert den größten Aufpreis gegenüber der günstigsten Variante im jeweiligen Markt. Bei Gleichstand zählt der kleinere Anteil.')}</p>
    <table id="invest-plans">
      <caption>{t('Select a share to inspect its annual flows', 'Yıllık akışları incelemek için bir pay seç', 'Anteil für die Jahresansicht auswählen')}</caption>
      <thead><tr>{[digestion, initial, ...criteria.map(k => names[k])].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{plans.map(p => <tr key={p.share} data-share={p.share} data-feasible={String(p.feasible)}
        data-flags={p.violations.map(v => v.code).join(' ')} data-base={p.base ?? 'none'} data-stress={p.stress ?? 'none'}
        data-regret={p.regret ?? 'none'} aria-current={p.share === share ? 'true' : undefined}>
        <th scope="row">
          <button type="button" aria-controls="invest-detail" aria-pressed={p.share === share}
            aria-label={digestion + ' ' + pct(p.share)} disabled={busy} onClick={() => choose(p.share)}>{pct(p.share)}</button>
          <span className="iv-print">{pct(p.share)}</span>
        </th>
        <td data-label={initial}>{euro(p.capex)}</td>
        {p.feasible ? criteria.map(k => <td key={k} data-label={names[k]} data-best={p.share === winners[k]}>
          {euro(p[k])}
          {k === 'regret' && maxRegret > 0 && <svg viewBox="0 0 100 3" aria-hidden="true" preserveAspectRatio="none">
            <rect width="100" height="3" fill="var(--iv-line)"/>
            <rect width={100 * (p.regret ?? 0) / maxRegret} height="3" fill="currentColor"/>
          </svg>}
        </td>) : <td colSpan={3} className="iv-caution"><strong>{blocked}</strong> · {p.violations.map(reason).join(' / ')}</td>}
      </tr>)}</tbody>
    </table>
    <p>{t('Real EUR', 'Sabit avro', 'Reale Euro')} {firstYear} · {t('Present costs include the investment. Bars compare worst extra costs from zero. Exclusions show the first breach and excess for each limit.',
      'Bugünkü maliyetlere yatırım dahildir. Çubuklar en yüksek ek maliyetleri sıfırdan başlayarak karşılaştırır. Elenenlerde her sınırın ilk aşımı ve miktarı gösterilir.',
      'Barwerte enthalten die Investition. Balken vergleichen maximale Mehrkosten ab null. Ausschlüsse nennen die erste Überschreitung je Grenze und ihren Umfang.')}</p>
    <ReportAssistant key={[context, share, year].join('/')} labels={labels} last={trail.last} report={report} lang={lang} focus={share} year={year}
      busy={busy} jump={jump} ask={question => municipal.ask(report, share, year, lang, question)}
      apply={answer => {
        const { context: c, preview } = answer
        if (preview && share === c.focus && year === c.year && c.lang === lang) {
          const update = 'stress' in preview ? { field: 'stress' as const, value: preview.stress } : preview
          change({ field: update.field, value: update.value, answer,
            trail: { past: [...past.slice(-19), current(update.field)], future: [] } })
        }
      }}
      undo={previous === undefined ? undefined : () => change({ ...previous,
        trail: { past: past.slice(0, -1), future: [...future, current(previous.field)] } })}
      redo={nextEdit === undefined ? undefined : () => change({ ...nextEdit,
        trail: { past: [...past, current(nextEdit.field)], future: future.slice(0, -1) } })}/>
    <SecondaryOutlet key={[report.recovery, context, share, lang].join('/')} report={report} focus={share} lang={lang}
      busy={busy} compare={municipal.secondary} quotes={municipal.quotes} ranges={municipal.ranges} needs={municipal.needs} reason={reason} names={names}/>
    <Municipal key={share + lang + context} focus={share} report={report} lang={lang} api={municipal}/>
    <details>
      <summary>{total} · {period}</summary>
      <div className="iv-scroll" role="region" aria-label={total} tabIndex={0}>
        <table>
          <thead><tr>{[digestion, t('Digested', 'Çürütülen', 'Vergoren') + ' · t', sold + ' · t', disposal + ' · t', electric + ' · kWh', methane + ' · Nm³']
            .map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{plans.map(p => <tr key={p.share}>
            <th scope="row">{pct(p.share)}{!p.feasible && ' · ' + blocked}</th>
            {[p.diverted, p.sold, p.common, p.netElectric, p.emitted].map((n, i) => <td key={i}>{format(n)}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <p>{t('Excluded plans show conditional flows. Negative electricity means imports. Methane covers digestion only.',
        'Elenen seçeneklerin akışları koşulludur. Eksi elektrik değeri alımı gösterir. Metan yalnız çürütmeyi kapsar.',
        'Ausgeschlossene Varianten zeigen bedingte Ströme. Negativer Strom steht für Bezug. Methan umfasst nur die Vergärung.')}</p>
    </details>
    <div id="invest-detail" tabIndex={-1} data-share={share} data-year={y.year}>
      <div className="iv-row">
        <h3 aria-live="polite">{digestion} · {pct(share)} · {y.year}</h3>
        <label htmlFor="invest-year">{t('Year', 'Yıl', 'Jahr')}
          <select disabled={busy} id="invest-year" value={y.year} onChange={event => move(Number(event.currentTarget.value))}>
            {selected.years.map(row => <option key={row.year} value={row.year}>{row.year}</option>)}
          </select>
        </label>
      </div>
      {!selected.feasible && <p className="iv-caution">{t('Conditional quantities only. No ranking.', 'Miktarlar koşulludur. Sıralamaya alınmadı.', 'Bedingte Mengen ohne Rangfolge.')} {selected.violations.map(reason).join(' / ')}</p>}
      <div className="iv-ledgers">
        {ledger(annual, [
          [t('Accepted feed', 'Kabul edilen besleme', 'Angenommene Menge'), y.accepted],
          [t('To digestion', 'Çürütmeye', 'Zur Vergärung'), y.diverted],
          [t('To composting', 'Kompostlamaya', 'Zur Kompostierung'), y.compost],
          [sold, y.sold], [t('Closing compost stock', 'Yıl sonu kompost stoku', 'Kompostendbestand'), y.closing],
          [disposal, y.common], [t('Remaining landfill volume', 'Kalan depolama hacmi', 'Deponierestvolumen'), y.remaining, 'm³'],
          [t('Required working volume', 'Gerekli etkin hacim', 'Benötigtes Nutzvolumen'), y.volume, 'm³'],
          [t('Cake', 'Katı ürün', 'Feststoff'), y.cake], [t('Liquid', 'Sıvı ürün', 'Flüssigkeit'), y.liquid],
          ['NH₃ + H₂S', y.side], [methane, y.emitted, 'Nm³'], [electric, y.netElectric, 'kWh'],
        ])}
        {c && ledger(t('Annual costs and receipts', 'Yıllık gider ve gelirler', 'Jahreskosten und Erlöse'), [
          [t('Fixed', 'Sabit gider', 'Fixkosten'), c.fixed, '€'],
          [t('Processing', 'İşleme', 'Verarbeitung'), c.processing, '€'],
          [disposal, c.disposal, '€'], [t('Digestate', 'Çürütme artığı', 'Gärrest'), c.digestate, '€'],
          [t('Compost revenue', 'Kompost geliri', 'Komposterlös'), c.sales, '€'],
          [t('Net power revenue', 'Net elektrik geliri', 'Nettostromerlös'), c.electric, '€'],
          [t('Reduced power revenue', 'Düşük fiyatta elektrik geliri', 'Erlös bei Preisrückgang'), c.stressElectric, '€'],
          [names.base, c.base, '€'], [t('Cost after price drop', 'Fiyat düşünce maliyet', 'Kosten nach Preisrückgang'), c.stress, '€'],
          [t('Discount factor', 'İskonto çarpanı', 'Abzinsungsfaktor'), c.factor, ''],
          [t('Base present cost', 'Baz maliyetin bugünkü değeri', 'Barwert der Basiskosten'), c.pvBase, '€'],
          [t('Present cost after drop', 'Düşüş sonrası bugünkü değer', 'Barwert nach Preisrückgang'), c.pvStress, '€'],
        ])}
      </div>
    </div>
    <p>{screen} · {t('Peak volume is funded upfront. Annual costs less receipts are discounted at year-end. No terminal stock credit, tax, financing or lifecycle assessment.',
      'En yüksek hacmin bedeli başta ödenir. Giderlerden gelirler düşülür ve sonuç yıl sonunda iskonto edilir. Dönem sonu stokuna değer verilmez. Vergi, finansman ve yaşam döngüsü kapsam dışıdır.',
      'Spitzenvolumen zu Beginn finanziert. Jahreskosten abzüglich Erlöse werden zum Jahresende abgezinst. Kein Restwert für Bestände, keine Steuern, Finanzierung oder Ökobilanz.')}</p>
    {endYear < lastYear && <p className="iv-caution">{endYear + 1}–{lastYear} · {t('Outside the study. Later capacity limits have not been checked.',
      'İnceleme dışı. Sonraki yılların kapasite sınırları denetlenmedi.', 'Außerhalb des Zeitraums. Spätere Kapazitätsgrenzen wurden nicht geprüft.')}</p>}
    <div className="iv-actions">
      <button id="invest-download" type="button" onClick={() => download(report)}>{t('Download all plans · JSON', 'Tüm seçenekleri indir · JSON', 'Alle Varianten laden · JSON')}</button>
      <span>{t('Save the base project separately to repeat the comparison.', 'Karşılaştırmayı tekrarlamak için temel projeyi ayrıca kaydet.', 'Basisprojekt für die Wiederholung separat speichern.')}</span>
    </div>
  </div>
}
