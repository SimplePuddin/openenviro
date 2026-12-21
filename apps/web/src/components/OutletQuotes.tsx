import { useEffect, useRef, useState } from 'react'
import type { Criterion, Plan } from '../investmentContract'
import type { SplitLanguage } from '../splitContract'
import QuoteRanges, { type RangeAnswer, type RangeQuery, type NeedsMount } from './QuoteRanges'
import { type Ranges, emptyQuote, invalidQuote, quoteKeys, type Freight } from '../quoteInputs'
import type { Answer } from './SecondaryOutlet'
import './outletQuotes.css'

type Alternative = Pick<Plan, 'share' | 'feasible' | Criterion> & { pvDelta: number; tonneKm: number }
type Costs = { year: number; tonneKm: number; gateCharge: number; haulCharge: number; splitCharge: number; delta: number; pvDelta: number }
export type QuoteAnswer = {
  schema: 'oe-outlet-quotes/1'; delivered: Answer; freight: Freight; unitDelta: number; splitRate: number
  preferred: 'delivered' | 'split' | 'tie'; crossing: 'finite' | 'always-delivered' | 'always-split' | 'always-equal'
  breakEvenKm: number | null; plans: Alternative[]; years: Costs[]; winners: Answer['winners']
}
export type QuoteQuery = (delivered: Answer, lang: SplitLanguage, freight: Freight) => Promise<QuoteAnswer>
type Props = { delivered: Answer; lang: SplitLanguage; busy: boolean; calculate: QuoteQuery; initial?: Freight
  limits?: Ranges; ranges: RangeQuery; needs: NeedsMount; reason: (v: Plan['violations'][number]) => string
  download: (result: QuoteAnswer | RangeAnswer) => void; labels: Record<Criterion, string> }
const words = (lang: SplitLanguage) => (en: string, tr: string, de: string) => ({ en, tr, de })[lang]

export default function OutletQuotes(props: Props) {
  const { delivered, lang, initial, calculate, busy } = props
  const t = words(lang)
  const [limits, restore] = useState(props.limits)
  const [raw, set] = useState<Freight>(() => {
    if (!initial || lang === 'en') return initial ?? emptyQuote
    const decimal = (v: string) => v.replace('.', ',')
    return { ...initial, gate: decimal(initial.gate), rate: decimal(initial.rate), km: decimal(initial.km) }
  })
  const [error, reject] = useState<keyof Freight | 'request'>()
  const [answer, show] = useState<QuoteAnswer>()
  const [waiting, wait] = useState(false)
  const generation = useRef(0)
  useEffect(() => () => { generation.current++ }, [])
  const labels = {
    gate: t('Gate fee', 'Tesis kabul ücreti', 'Annahmegebühr') + ' · €/t',
    km: t('Loaded distance', 'Yüklü mesafe', 'Beladene Strecke') + ' · km',
    rate: t('Haulage', 'Taşıma', 'Transport') + ' · €/(t·km)',
    source: t('Tariff source and date', 'Tarife kaynağı ve tarih', 'Tarifquelle und Datum'),
  }
  function edit(next: Freight, keep = false) {
    if (!keep) restore(undefined)
    generation.current++
    wait(false)
    reject(undefined)
    show(undefined)
    set(next)
  }
  async function run() {
    if (waiting || busy) return
    const number = (s: string) => s.trim().replace(',', '.')
    const freight = { gate: number(raw.gate), km: number(raw.km), rate: number(raw.rate), source: raw.source.trim() }
    edit(raw, true)
    const key = invalidQuote(freight)
    if (key) {
      reject(key)
      document.getElementById('fq-' + key)?.focus()
      return
    }
    const ticket = generation.current
    wait(true)
    try {
      const result = await calculate(delivered, lang, freight)
      if (ticket === generation.current) show(result)
    } catch {
      if (ticket === generation.current) reject('request')
    } finally {
      if (ticket === generation.current) wait(false)
    }
  }
  return <details id="fq-panel">
    <summary>{t('Compare an itemised haulage quote', 'Kabul ve taşıma ücretlerini ayrı karşılaştır', 'Annahme und Transport getrennt vergleichen')}</summary>
    <div className="iv-tag">{delivered.outlet.destination} · {delivered.outlet.treatment} · EUR {delivered.firstYear}</div>
    <p id="fq-help">{t('For the same wet tonnes, compare the delivered price with a gate fee plus one loaded trip. Exclude empty returns.',
      'Aynı yaş tonaj için nakliye dahil fiyatı, tesis kabul ücreti ve tek yön yüklü taşıma toplamıyla karşılaştır. Boş dönüşü ekleme.',
      'Für dieselbe Frischmasse den Komplettpreis mit Annahme und einer beladenen Fahrt vergleichen. Keine Leerrückfahrt ansetzen.')}</p>
    <form noValidate onSubmit={e => { e.preventDefault(); void run() }}>
      <div className="fq-inputs">
        {quoteKeys.map(k => <label key={k}>{labels[k]}
          <input id={'fq-' + k} required autoComplete="off" inputMode={k === 'source' ? 'text' : 'decimal'}
            maxLength={k === 'source' ? 100 : 20} value={raw[k]} aria-invalid={error === k}
            aria-describedby={error === k ? 'fq-error' : 'fq-help'} onChange={e => edit({ ...raw, [k]: e.target.value })}/>
        </label>)}
      </div>
      <div className="iv-actions">
        <button id="fq-run" type="submit" disabled={busy || waiting}>{t('Compare quotes', 'Teklifleri karşılaştır', 'Angebote vergleichen')}</button>
        <button id="fq-clear" type="button" onClick={() => edit(emptyQuote)}>{t('Clear tariff', 'Tarifeyi temizle', 'Tarif löschen')}</button>
        <span role="status">{waiting ? t('Calculating…', 'Hesaplanıyor…', 'Berechnung läuft…') :
          t('Only one quote applies to each load.', 'Her yük için tek teklif kullanılır.', 'Pro Ladung gilt nur ein Angebot.')}</span>
      </div>
      {error && <p id="fq-error" className="iv-caution" role="alert">{error === 'request'
        ? t('Refresh the outlet comparison and try again.', 'Tesis karşılaştırmasını yenileyip tekrar dene.', 'Abnahme neu berechnen und erneut versuchen.')
        : error === 'source' ? t('Enter the tariff source and date in plain text.', 'Tarifenin kaynağını ve tarihi yaz.', 'Tarifquelle und Datum als Text angeben.')
          : <>{labels[error]} · {t('Enter zero or more with up to six decimals. Limits apply to distance, rate and total.',
            'Sıfır veya pozitif bir değer gir. En çok altı ondalık kullan. Mesafe, tarife ve toplam sınırlarını kontrol et.',
            'Ab null mit bis zu sechs Nachkommastellen. Grenzen für Strecke, Tarif und Summe beachten.')} ≤ 100 000 km · ≤ 1 000 000 €/(t·km) · ≤ 1 000 000 €/t</>}</p>}
    </form>
    {answer && <>
      <Comparison {...props} result={answer}/>
      <QuoteRanges quotes={answer} lang={lang} busy={busy} labels={props.labels} reason={props.reason}
        calculate={props.ranges} needs={props.needs} initial={limits} download={props.download}/>
    </>}
  </details>
}

function Comparison({ lang, labels, download, result }: Props & { result: QuoteAnswer }) {
  const t = words(lang)
  const { freight, delivered, plans, winners, preferred, crossing, years } = result
  const { focus, outlet, firstYear, endYear } = delivered
  const index = plans.findIndex(p => p.share === focus)
  const pick = plans[index]
  const load = delivered.plans[index].secondary
  const fmt = new Intl.NumberFormat(lang, { maximumFractionDigits: 3 })
  const fine = new Intl.NumberFormat(lang, { maximumSignificantDigits: 4 })
  const unit = new Intl.NumberFormat(lang, { maximumFractionDigits: 12 })
  const n = (v: number | null) => v === null ? '—' : (v && Math.abs(v) < .001 ? fine : fmt).format(v)
  const price = (v: number) => unit.format(v)
  const pct = (v: number | null) => v === null ? '—' : lang === 'tr' ? '%' + v : v + ' %'
  const a = t('Delivered', 'Nakliye dahil', 'Komplettpreis')
  const b = t('Gate + haulage', 'Kabul + taşıma', 'Annahme + Transport')
  const winner = { delivered: a, split: b, tie: t('Equal rates', 'Birim fiyatlar eşit', 'Gleicher Preis') }[preferred]
  const basis = t('Lower unit price', 'Daha düşük birim fiyat', 'Niedrigerer Preis')
  const equal = t('Break-even distance', 'Fiyatların eşitlendiği mesafe', 'Strecke bei Preisgleichheit')
  const crossings = {
    finite: equal + ' · ' + n(result.breakEvenKm) + ' km',
    'always-equal': t('Equal at every distance', 'Her mesafede eşit', 'Bei jeder Strecke gleich'),
    'always-delivered': t('Delivered is cheaper at every distance', 'Nakliye dahil fiyat her mesafede düşük', 'Komplettpreis immer günstiger'),
    'always-split': t('Separate charges are cheaper at every distance', 'Ayrı ücretler her mesafede düşük', 'Einzelpreise immer günstiger'),
  }
  const delta = t('Difference in present cost', 'Bugünkü maliyet farkı', 'Barwertdifferenz')
  const annual = t('Annual charges', 'Yıllık ücretler', 'Jahresgebühren')
  const blocked = t('Excluded', 'Elendi', 'Ausgeschlossen')
  const criteria: Criterion[] = ['base', 'stress', 'regret']
  const scale = Math.max(Number(outlet.price), result.splitRate)
  const bars = [Number(outlet.price), result.splitRate]
  const overall = delivered.firstYear + '–' + delivered.endYear
  return <section id="fq-result" data-focus={focus} data-preferred={preferred} data-crossing={crossing}>
    <div className="fq-compare">
      <div className="iv-tag">{pct(focus)} · {overall} · {outlet.destination}</div>
      <h3 role="status">{preferred === 'tie' ? winner : basis + ' · ' + winner}</h3>
      <div className="fq-bars">{bars.map((v, i) => <div key={i}>
        <span>{i ? b : a}</span><strong>{price(v)} €/t</strong>
        <svg aria-hidden="true" viewBox="0 0 100 4" preserveAspectRatio="none">
          <rect width={scale ? 100 * v / scale : 0} height="4"/>
        </svg>
        <small>{i ? price(Number(freight.gate)) + ' €/t + ' + price(Number(freight.km)) + ' km × ' +
          price(Number(freight.rate)) + ' €/(t·km)' : outlet.source}</small>
        {i === 1 && <small>{freight.source}</small>}
      </div>)}</div>
      <div className="fq-break">{crossings[crossing]}</div>
    </div>
    <p id="fq-sign">{b} − {a} · <strong>{price(result.unitDelta)} €/t</strong> · {t('A negative difference favors separate charges.', 'Negatif fark ayrı ücretlerin daha düşük olduğunu gösterir.', 'Negative Differenz bedeutet günstigere Einzelpreise.')}</p>
    {!pick.feasible && <p className="iv-caution">{t('Excluded plan. Conditional transfer amounts only. No ranked cost.',
      'Plan elendi. Aktarım miktarları koşulludur. Plan sıralamaya girmez.', 'Ausgeschlossener Plan. Nur bedingte Mengen, keine Wertung.')}</p>}
    {!load && <p className="iv-caution">{t('No transfer for this share. Neither quote adds a charge.', 'Bu payda aktarım yok. İki teklifte de ücret oluşmaz.', 'Keine Übergabe für diesen Anteil. Keine Gebühr bei beiden Angeboten.')}</p>}
    <div className="fq-summary">
      <div>{t('Transferred', 'Aktarılan', 'Übergeben')}<strong>{n(load)} t</strong></div>
      <div>{t('Loaded transport', 'Yüklü taşıma', 'Beladene Fahrt')}<strong>{n(pick.tonneKm)} t·km</strong></div>
      <div>{delta}<strong>{pick.feasible ? n(pick.pvDelta) + ' €' : '—'}</strong></div>
    </div>
    <h4>{t('Preferred share', 'Tercih edilen pay', 'Bevorzugter Anteil')} · {a} → {b}</h4>
    <div className="fq-summary">{criteria.map(k => <div key={k}>{labels[k]}<strong>{pct(delivered.winners[k])} → {pct(winners[k])}</strong></div>)}</div>
    <div className="iv-scroll" tabIndex={0} role="region" aria-label={delta}>
      <table id="fq-plans">
        <caption>{overall} · {t('Present costs', 'Bugünkü maliyetler', 'Barwerte')} · EUR {firstYear}</caption>
        <thead><tr>{[t('Share', 'Pay', 'Anteil'), 't·km', labels.base + ' · ' + a, labels.base + ' · ' + b,
          'Δ €', labels.stress + ' · ' + b, labels.regret + ' · ' + b].map(h => <th scope="col" key={h}>{h}</th>)}</tr></thead>
        <tbody>{plans.map((p, i) => <tr key={p.share} data-share={p.share} data-feasible={p.feasible} aria-current={p.share === focus}>
          <th scope="row">{pct(p.share)}</th><td>{n(p.tonneKm)}</td>
          {p.feasible ? <><td>{n(delivered.plans[i].base)}</td><td>{n(p.base)}</td><td>{n(p.pvDelta)}</td>
            <td>{n(p.stress)}</td><td>{n(p.regret)}</td></> : <td colSpan={5} className="iv-caution">{blocked}</td>}
        </tr>)}</tbody>
      </table>
    </div>
    <details>
      <summary>{annual} · {pct(focus)} · {firstYear}–{endYear}</summary>
      <div className="iv-scroll" tabIndex={0} role="region" aria-label={annual}>
        <table id="fq-years">
          <caption>{freight.source} · EUR {firstYear}</caption>
          <thead><tr>{[t('Year', 'Yıl', 'Jahr'), 't', 't·km', t('Gate', 'Kabul', 'Annahme'), t('Haulage', 'Nakliye', 'Transport'), b, 'Δ €', delta].map(h => <th scope="col" key={h}>{h}</th>)}</tr></thead>
          <tbody>{years.map((y, i) => <tr key={y.year} data-year={y.year}>
            <th scope="row">{y.year}</th><td>{n(delivered.years[i].secondary)}</td>
            {(['tonneKm', 'gateCharge', 'haulCharge', 'splitCharge', 'delta', 'pvDelta'] as const).map(k => <td key={k}>{n(y[k])}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
    </details>
    <div className="iv-actions">
      <button type="button" id="fq-export" onClick={() => download(result)}>{t('Save both quotes', 'İki teklifi kaydet', 'Beide Angebote speichern')} · JSON</button>
      <span>{t('Private assumptions. Reopen in the outlet form with the same study and share.',
        'Özel beyanlar içerir. Aynı çalışma ve pay için tesis formundan yeniden aç.', 'Private Annahmen. Im Abnahmeformular mit gleicher Studie und gleichem Anteil erneut öffnen.')}</span>
    </div>
  </section>
}
