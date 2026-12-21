import { useEffect, useRef, useState } from 'react'
import { parseSetting, type Criterion, type InvestmentReport, type Plan } from '../investmentContract'
import type { SplitLanguage } from '../splitContract'
import type { RangeAnswer, RangeQuery, NeedsMount } from './QuoteRanges'
import { invalidQuote, invalidRanges, type Ranges, type Freight } from '../quoteInputs'
import OutletQuotes, { type QuoteQuery, type QuoteAnswer } from './OutletQuotes'
import './secondaryOutlet.css'

type Stream = 'cake' | 'liquid'
type Inputs = { stream: Stream; destination: string; treatment: string; source: string; capacity: string; price: string }
type Flow = { generated: number; primary: number; secondary: number; unserved: number; pvAdjustment: number }
type Screen = Flow & Pick<Plan, 'share' | 'feasible' | 'violations' | Criterion> & { wasFeasible: boolean }
type Ledger = Flow & { year: number; charge: number; adjustment: number }
export type Answer = Pick<InvestmentReport, 'firstYear' | 'endYear' | 'winners' | 'settings' | 'id' | 'revision' | 'basis' | 'recovery'> & {
  focus: number; outlet: Inputs; before: InvestmentReport['winners']; plans: Screen[]; years: Ledger[]
}
export type SecondaryQuery = (report: InvestmentReport, focus: number, lang: SplitLanguage, outlet: Inputs) => Promise<Answer>
type Props = { report: InvestmentReport; focus: number; lang: SplitLanguage; busy: boolean; compare: SecondaryQuery; quotes: QuoteQuery; ranges: RangeQuery; needs: NeedsMount
  reason: (v: Plan['violations'][number]) => string; names: Record<Criterion, string> }
const initial: Inputs = { stream: 'cake', destination: '', treatment: '', source: '', capacity: '', price: '' }
const fields = ['destination', 'treatment', 'source', 'capacity', 'price'] as const
const criteria: Criterion[] = ['base', 'stress', 'regret']
const words = (lang: SplitLanguage) => (en: string, tr: string, de: string) => ({ en, tr, de })[lang]
function invalid(raw: Inputs, primary: string) {
  return fields.find(key => {
    const v = raw[key].trim()
    if (key === 'price') return !parseSetting('digestate', v, 1e6)
    if (key === 'capacity') {
      const n = parseSetting('cakeLimit', v, 1e9)
      return !n || Math.round(Number(n) * 1e6) + Math.round(Number(primary) * 1e6) > 1e15
    }
    return !v || v.length > 100 || /[\p{C}\p{Zl}\p{Zp}]|[^\S ]/u.test(v)
  })
}

// Read only the assumptions. No monetary value, annual mass or ranking travels back to the solver.
async function recipe(file: File, report: InvestmentReport, focus: number): Promise<{ outlet: Inputs; freight?: Freight; ranges?: Ranges }> {
  if (!file.size || file.size > 1024 * 1024) throw Error('file')
  const record = JSON.parse(await file.text())
  const sensitivity = record?.schema === 'oe-outlet-ranges/1'
  const saved = sensitivity ? record.quotes : record
  const paired = saved?.schema === 'oe-outlet-quotes/1'
  const r = paired ? saved.delivered : saved
  if (paired && (!saved.freight || Object.keys(saved.freight).length !== 4 || invalidQuote(saved.freight))) throw Error('tariff')
  if (sensitivity && (!paired || invalidRanges(record.ranges, saved.freight))) throw Error('ranges')
  if (r?.schema !== 'oe-secondary-outlet/1' || r.focus !== focus || r.id !== report.id ||
    r.revision !== report.revision || r.basis !== report.basis || r.recovery !== report.recovery || !r.settings ||
    Object.keys(r.settings).length !== Object.keys(report.settings).length ||
    !Object.entries(report.settings).every(([k, v]) => r.settings[k] === v)) throw Error('context')
  const a = r.outlet
  if (!a || !['liquid', 'cake'].includes(a.stream) || Object.keys(a).length !== 6 ||
    !fields.every(k => typeof a[k] === 'string' && a[k].trim() === a[k]) ||
    invalid(a, report.settings[a.stream === 'cake' ? 'cakeLimit' : 'liquidLimit']) ||
    a.capacity.includes(',') || a.price.includes(',')) throw Error('inputs')
  return { outlet: a, freight: paired ? saved.freight : undefined, ranges: sensitivity ? record.ranges : undefined }
}

function save(result: Answer | QuoteAnswer | RangeAnswer) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }))
  a.download = 'ranges' in result ? 'OpenEnviro_Quote_Ranges.json' : 'delivered' in result ? 'OpenEnviro_Quotes.json' : 'OpenEnviro_Outlet.json'
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

export default function SecondaryOutlet(props: Props) {
  const t = words(props.lang)
  const [opened, open] = useState(false)
  return <details id="so-panel" onToggle={e => { if (e.currentTarget.open) open(true) }}>
    <summary>{t('Compare a second digestate outlet', 'Çürütme ürünü için ikinci tesisi karşılaştır', 'Zweite Abnahme für Gärreste vergleichen')}</summary>
    {opened && <Worksheet {...props}/>}
  </details>
}

function Worksheet(props: Props) {
  const { lang, report, focus, busy, compare } = props
  const t = words(lang)
  const [raw, edit] = useState(initial)
  const [limits, setLimits] = useState<Ranges>()
  const [tariff, seed] = useState<Freight>()
  const [problem, warn] = useState('')
  const [restored, mark] = useState(false)
  const [result, show] = useState<Answer>()
  const [pending, wait] = useState(false)
  const nonce = useRef(0)
  useEffect(() => () => { nonce.current++ }, [])
  const labels = {
    destination: t('Receiving facility', 'Alıcı tesis', 'Zielanlage'),
    treatment: t('Treatment method', 'İşlem yöntemi', 'Behandlung'),
    source: t('Source and date', 'Kaynak ve tarih', 'Quelle und Datum'),
    capacity: t('Extra wet t/year', 'Ek kapasite · yaş t/yıl', 'Zusatzmenge · t Frischmasse/Jahr'),
    price: t('With haulage', 'Nakliye dahil', 'Inkl. Transport') + ' · €/t',
  }
  const origin = report.settings[raw.stream === 'cake' ? 'cakeLimit' : 'liquidLimit']
  const local = (v: string) => lang === 'en' ? v : v.replace('.', ',')
  function reset(next: Inputs) {
    setLimits(undefined)
    seed(undefined)
    nonce.current++
    edit(next)
    mark(false)
    wait(false)
    show(undefined)
    warn('')
  }
  async function calculate(file?: File) {
    if (busy || pending) return
    reset(raw)
    const task = nonce.current
    const bad = !file && invalid(raw, origin)
    if (bad) {
      warn(bad)
      document.getElementById('so-' + bad)?.focus()
      return
    }
    wait(true)
    try {
      if (file) {
        const { outlet: restored, freight, ranges } = await recipe(file, report, focus)
        if (task !== nonce.current) return
        edit({ ...restored, capacity: local(restored.capacity), price: local(restored.price) })
        setLimits(ranges)
        seed(freight)
        mark(true)
      } else {
        const answer = await compare(report, focus, lang, {
          stream: raw.stream, destination: raw.destination.trim(), treatment: raw.treatment.trim(), source: raw.source.trim(),
          capacity: raw.capacity.trim().replace(',', '.'), price: raw.price.trim().replace(',', '.'),
        })
        if (task !== nonce.current) return
        if (restored) { seed(tariff); setLimits(limits) }
        show(answer)
      }
    } catch {
      if (task === nonce.current) warn(file ? 'file' : 'request')
    } finally {
      if (task === nonce.current) wait(false)
    }
  }
  return <>
    <p id="so-help">{t('Only overflow goes to the second facility. Its price replaces the original fee on these tonnes.',
      'İkinci tesis yalnızca ilk tesisin kapasitesini aşan miktarı alır. Bu tonlar için yeni fiyat eski ücretin yerini alır.',
      'Nur der Überschuss geht an die zweite Anlage. Für diese Menge ersetzt der neue Preis den bisherigen Satz.')}</p>
    <form noValidate onSubmit={e => { e.preventDefault(); void calculate() }}>
      <div className="so-form">
        <label>{t('Stream', 'Ürün', 'Stoffstrom')}
          <select id="so-stream" aria-describedby="so-limit" value={raw.stream} onChange={e => reset({ ...initial, stream: e.target.value as Stream })}>
            <option value="cake">{t('Dewatered cake', 'Susuzlaştırılmış katı ürün', 'Entwässerter Feststoff')}</option>
            <option value="liquid">{t('Liquid fraction', 'Sıvı ürün', 'Flüssigphase')}</option>
          </select>
        </label>
        {fields.map(k => {
          const numeric = k === 'capacity' || k === 'price'
          return <label key={k}>{labels[k]}
            <input id={'so-' + k} autoComplete="off" required maxLength={numeric ? 20 : 100} inputMode={numeric ? 'decimal' : 'text'}
              value={raw[k]} aria-invalid={problem === k} aria-describedby={problem === k ? 'so-error' : numeric ? 'so-limit' : 'so-help'}
              onChange={e => reset({ ...raw, [k]: e.target.value })}/>
          </label>
        })}
      </div>
      <p id="so-limit">{t('First facility', 'İlk tesis', 'Erste Anlage')} · {local(origin)} {t('wet t/year', 'yaş t/yıl', 't Frischmasse/Jahr')} · {local(report.settings.digestate)} €/t · {t('Real EUR', 'Sabit avro', 'Reale Euro')} {report.firstYear}</p>
      <div className="iv-actions">
        <button id="so-run" type="submit" disabled={busy || pending}>{t('Compare five plans', 'Beş planı karşılaştır', 'Fünf Pläne vergleichen')}</button>
        <button id="so-clear" type="button" onClick={() => reset(initial)}>{t('Clear', 'Temizle', 'Leeren')}</button>
        <label>{t('Reopen inputs', 'Girdileri aç', 'Eingaben öffnen')} · JSON
          <input id="so-restore" type="file" accept=".json" disabled={busy || pending} onChange={e => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void calculate(file)
          }}/>
        </label>
      </div>
      {problem && <p id="so-error" className="iv-caution" role="alert">{problem === 'file'
        ? t('Check the file, project copy, share and settings.', 'Dosyayı, proje kopyasını, payı ve ayarları kontrol et.', 'Datei, Projektkopie, Anteil und Eingaben prüfen.')
        : problem === 'request' ? t('Review the city and recalculate.', 'Şehir verisini kontrol edip yeniden hesapla.', 'Stadtdaten prüfen und neu berechnen.')
        : <>{labels[problem as keyof typeof labels]} · {problem === 'price' || problem === 'capacity'
          ? t('Use 0 or more and up to six decimals. Combined limit ≤ 10⁹ t/year, price ≤ 10⁶ €/t.',
            'Sıfır veya pozitif değer ve en fazla altı ondalık gir. Toplam sınır ≤ 10⁹ t/yıl, fiyat ≤ 10⁶ €/t.',
            'Ab 0 mit bis zu sechs Nachkommastellen. Gesamtgrenze ≤ 10⁹ t/Jahr, Preis ≤ 10⁶ €/t.')
          : t('Enter plain text, up to 100 characters.', 'En fazla 100 karakterlik bir açıklama gir.', 'Klartext mit bis zu 100 Zeichen eingeben.')}</>}</p>}
      <div role="status">{pending ? t('Checking…', 'Hesaplanıyor…', 'Prüfung läuft…') : restored
        ? t('Inputs only. Compare to recalculate.', 'Yalnızca girdiler yüklendi. Yeniden hesaplamak için karşılaştır.', 'Eingaben geladen. Zum Neuberechnen vergleichen.') : ''}</div>
    </form>
    {restored && limits && <p>{t('Check the outlet, then the quotes, then the ranges. Recalculate each step.',
      'Önce tesisi, sonra teklifleri, ardından aralıkları kontrol et. Her adımda yeniden hesapla.',
      'Erst Abnahme, dann Angebote, dann Spannen prüfen und jeweils neu berechnen.')}</p>}
    {restored && tariff && !limits && <p>{t('Recalculate the outlet, then review the separate fee inputs below.', 'Önce tesisi yeniden hesapla, ardından aşağıdaki ayrı ücretleri incele.', 'Zuerst die Abnahme neu berechnen, dann die Einzelpreise unten prüfen.')}</p>}
    {result && <>
      <Summary {...props} answer={result}/>
      <OutletQuotes delivered={result} lang={lang} labels={props.names} busy={busy}
        ranges={props.ranges} needs={props.needs} reason={props.reason} limits={limits} initial={tariff} calculate={props.quotes} download={save}/>
    </>}
    <p>{t('Local screening only. Facility, treatment and rates are unverified declarations. No changes to the city or municipal report.',
      'Yerel ön değerlendirme. Tesis, yöntem ve ücret beyana dayanır. Şehir ve belediye raporu değişmez.',
      'Lokale Vorprüfung mit ungeprüften Angaben zu Anlage, Verfahren und Preis. Stadt und Gemeindebericht bleiben unverändert.')}</p>
  </>
}

function Summary({ answer, lang, report, names, reason }: Props & { answer: Answer }) {
  const { focus, plans, years, outlet, before, winners } = answer
  const t = words(lang)
  const chosen = plans.find(plan => plan.share === focus)!
  const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 3 })
  const tiny = new Intl.NumberFormat(lang, { maximumSignificantDigits: 4 })
  const value = (n: number | null) => n === null ? '—' : (n !== 0 && Math.abs(n) < .001 ? tiny : number).format(n)
  const pct = (s: number | null) => s === null ? '—' : lang === 'tr' ? '%' + s : s + ' %'
  const status = (ok: boolean) => ok ? t('Eligible', 'Uygun', 'Zulässig') : t('Excluded', 'Elendi', 'Ausgeschlossen')
  const mass = {
    generated: t('Produced', 'Üretilen', 'Anfall'),
    primary: t('First facility', 'İlk tesis', 'Erste Anlage'),
    secondary: t('Second facility', 'İkinci tesis', 'Zweite Anlage'),
    unserved: t('Without outlet', 'Açıkta kalan', 'Ohne Abnahme'),
  }
  const period = answer.firstYear + '–' + answer.endYear
  const groups = ['primary', 'secondary', 'unserved'] as const
  const pv = t('Fee change · PV', 'Ücret farkı · bugünkü değer', 'Gebührenänderung · Barwert')
  const ledger = t('Annual allocation', 'Yıllık dağılım', 'Jährliche Aufteilung')
  const shares = t('Digestion share', 'Çürütme payı', 'Gäranteil')
  const ranked = t('Preferred share', 'Tercih edilen pay', 'Bevorzugter Anteil')
  const span = t('Before → after', 'Önce → sonra', 'Vorher → nachher')
  return <section id="so-result" data-focus={focus} aria-labelledby="so-heading">
    <div className="so-box">
      <div className="iv-tag">{period} · {shares} {pct(focus)} · {value(chosen.generated)} {t('wet t', 'yaş t', 't Frischmasse')}</div>
      <h3 id="so-heading" role="status">{outlet.destination} · {status(chosen.wasFeasible)} → {status(chosen.feasible)}</h3>
      <p>{outlet.treatment} · {outlet.source}</p>
      {chosen.generated > 0 && <svg aria-hidden="true" viewBox="0 0 100 1" preserveAspectRatio="none">
        {groups.map((key, i) => <rect key={key} className={'so-' + key} height="1"
          x={groups.slice(0, i).reduce((a, k) => a + chosen[k], 0) * 100 / chosen.generated}
          width={chosen[key] * 100 / chosen.generated}/>)}
      </svg>}
      <div className="so-amounts">{groups.map(k => <div key={k}>
        <i className={'so-' + k} aria-hidden="true"/>{mass[k]}<strong>{value(chosen[k])} t</strong>
      </div>)}</div>
      <p>{pv} · <strong>{value(chosen.pvAdjustment)} €</strong> · {value(Number(outlet.price))} − {value(Number(report.settings.digestate))} €/t</p>
    </div>
    {!chosen.feasible && <p className="iv-caution">{chosen.violations.map(reason).join(' / ')}. {t('Conditional flows only. No admissible cost.', 'Akışlar koşulludur. Plan için geçerli maliyet yok.', 'Nur bedingte Mengen. Kein zulässiger Kostenwert.')}</p>}
    <h4>{ranked} · {span}</h4>
    <div className="so-amounts">{criteria.map(k => <div key={k}>{names[k]}<strong>{pct(before[k])} → {pct(winners[k])}</strong></div>)}</div>
    <div className="iv-scroll" role="region" aria-label={shares} tabIndex={0}>
      <table id="so-plans">
        <caption>{period} · {t('Present costs', 'Bugünkü maliyetler', 'Barwerte')} · EUR {answer.firstYear}</caption>
        <thead><tr>{[shares, span, mass.secondary + ' · t', mass.unserved + ' · t', ...criteria.map(k => names[k] + ' · €')].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{plans.map(p => <tr key={p.share} data-share={p.share} data-feasible={p.feasible} data-was-feasible={p.wasFeasible} aria-current={p.share === focus}>
          <th scope="row">{pct(p.share)}</th>
          <td>{status(p.wasFeasible)} → {status(p.feasible)}</td>
          <td>{value(p.secondary)}</td><td>{value(p.unserved)}</td>
          {p.feasible ? criteria.map(k => <td key={k}>{value(p[k])}</td>) : <td className="iv-caution" colSpan={3}>{p.violations.map(reason).join(' / ')}</td>}
        </tr>)}</tbody>
      </table>
    </div>
    <details><summary>{ledger} · {pct(focus)}</summary>
      <div className="iv-scroll" role="region" aria-label={ledger} tabIndex={0}>
        <table id="so-years">
          <caption>{outlet.destination} · {t('Year-end fees', 'Yıl sonu ücretleri', 'Gebühren zum Jahresende')} · EUR {answer.firstYear}</caption>
          <thead><tr>{[t('Year', 'Yıl', 'Jahr'), ...Object.values(mass).map(h => h + ' · t'),
            t('Second fee', 'İkinci tesis bedeli', 'Zweite Gebühr') + ' · €', 'Δ €', pv + ' · €'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{years.map(row => <tr key={row.year} data-year={row.year}>
            <th scope="row">{row.year}</th>
            {(['generated', ...groups, 'charge', 'adjustment', 'pvAdjustment'] as const).map(k => <td key={k}>{value(row[k])}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
    </details>
    <div className="iv-actions"><button type="button" id="so-export" onClick={() => save(answer)}>
      {t('Save comparison', 'Karşılaştırmayı kaydet', 'Vergleich speichern')} · JSON
    </button><span>{t('Includes project ID, source and rates. Keep private.', 'Proje kimliği, kaynak ve ücretler dahildir. Gizli sakla.', 'Enthält Projektkennung, Quelle und Preise. Vertraulich aufbewahren.')}</span></div>
  </section>
}
