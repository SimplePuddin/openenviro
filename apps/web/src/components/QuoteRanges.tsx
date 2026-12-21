import { useEffect, useRef, useState } from 'react'
import { invalidRanges, rangeKeys, type Ranges } from '../quoteInputs'
import type { Criterion, Plan } from '../investmentContract'
import type { SplitLanguage } from '../splitContract'
import type { QuoteAnswer } from './OutletQuotes'
import './quoteRanges.css'
import './outletNeeds.css'

type Axis = {
  low: QuoteAnswer['winners']
  high: QuoteAnswer['winners']
  switches: { criterion: Criterion; at: number; exact: string; before: number | null; atWinner: number; after: number | null }[]
}
export type RangeAnswer = {
  schema: 'oe-outlet-ranges/1'; quotes: QuoteAnswer; ranges: Ranges
  projectWritten: false; externalAcceptance: 'NOT_ASSERTED'
  discountedWetT: number; deltaMin: number | null; deltaMax: number | null
  preferred: 'delivered' | 'split' | 'tie' | 'mixed' | 'none' | 'excluded'
  touchesTie: boolean; splitMin: number; splitMax: number
  equalityMinKm: number | null; equalityMaxKm: number | null
  price: Axis; distance: Axis
}
export type RangeQuery = (quotes: QuoteAnswer, lang: SplitLanguage, ranges: Ranges) => Promise<RangeAnswer>
// The local Studio owns the read-only capacity tool. Its lifetime is bound
// to a single issued range result, including its approved project copy.
export type NeedsMount = (node: HTMLElement, result: RangeAnswer, lang: SplitLanguage,
  labels: Record<Criterion, string>, reason: (v: Plan['violations'][number]) => string) => () => void
type Props = {
  needs: NeedsMount
  quotes: QuoteAnswer; lang: SplitLanguage; labels: Record<Criterion, string>; busy: boolean
  calculate: RangeQuery; initial?: Ranges; download: (r: RangeAnswer) => void
  reason: (v: Plan['violations'][number]) => string
}

const words = (lang: SplitLanguage) => (en: string, tr: string, de: string) => ({ en, tr, de })[lang]
const blank = { priceMin: '', priceMax: '', kmMin: '', kmMax: '', source: '' }

export default function QuoteRanges(props: Props) {
  const { lang, quotes, busy, initial, needs, labels, reason } = props
  const t = words(lang)
  const [raw, set] = useState(() => {
    const copy = { ...(initial ?? blank) }
    if (lang !== 'en') for (const k of rangeKeys) if (k !== 'source') copy[k] = copy[k].replace('.', ',')
    return copy
  })
  const [error, reject] = useState<keyof Ranges | 'request'>()
  const [waiting, wait] = useState(false)
  const [result, show] = useState<RangeAnswer>()
  const tick = useRef(0)
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (result && host.current) return needs(host.current, result, lang, labels, reason)
  }, [result, needs, lang, labels, reason])
  useEffect(() => () => { tick.current++ }, [])
  function reset(next: Ranges) {
    tick.current++
    wait(false)
    show(undefined)
    reject(undefined)
    set(next)
  }
  async function run() {
    if (waiting || busy) return
    reset(raw)
    const ranges = { ...raw }
    for (const k of rangeKeys) ranges[k] = k === 'source' ? raw[k].trim() : raw[k].trim().replace(',', '.')
    const key = invalidRanges(ranges, quotes.freight)
    if (key) {
      reject(key)
      document.getElementById('qr-' + key)?.focus()
      return
    }
    wait(true)
    const token = tick.current
    try {
      const answer = await props.calculate(quotes, lang, ranges)
      if (token === tick.current) show(answer)
    } catch {
      if (token === tick.current) reject('request')
    } finally {
      if (token === tick.current) wait(false)
    }
  }
  const unit = t('Delivered price', 'Nakliye dahil fiyat', 'Komplettpreis')
  const distance = t('Loaded distance', 'Yüklü mesafe', 'Beladene Strecke')
  const names = {
    priceMin: unit + ' · min €/t', priceMax: unit + ' · max €/t',
    kmMin: distance + ' · min km', kmMax: distance + ' · max km',
    source: t('Source and date of ranges', 'Aralıkların kaynağı ve tarihi', 'Quelle und Datum der Spannen'),
  }
  return <details id="qr-panel">
    <summary>{t('When does the choice change?', 'Hangi fiyat ve mesafede tercih değişir?', 'Wann ändert sich die Wahl?')}</summary>
    <p id="qr-help">{t('Vary the delivered price and one-way distance independently. Keep the gate fee and haulage rate fixed.',
      'Nakliye dahil fiyatı ve tek yön mesafeyi bağımsız değiştir. Kabul ücreti ve taşıma tarifesi sabit kalır.',
      'Komplettpreis und einfache Strecke unabhängig variieren. Annahmegebühr und Frachtsatz bleiben gleich.')}</p>
    <form noValidate onSubmit={e => { e.preventDefault(); void run() }}>
      <div className="qr-fields">{rangeKeys.map(k => <label key={k}>{names[k]}
        <input id={'qr-' + k} required autoComplete="off" inputMode={k === 'source' ? 'text' : 'decimal'}
          maxLength={k === 'source' ? 100 : 20} value={raw[k]} aria-invalid={error === k}
          aria-describedby={error === k ? 'qr-error' : 'qr-help'} onChange={e => reset({ ...raw, [k]: e.target.value })}/>
      </label>)}</div>
      <div className="iv-actions">
        <button id="qr-run" type="submit" disabled={waiting || busy}>{t('Compare ranges', 'Aralıkları karşılaştır', 'Spannen vergleichen')}</button>
        <button id="qr-clear" type="button" onClick={() => reset(blank)}>{t('Clear', 'Temizle', 'Leeren')}</button>
        <span role="status">{waiting ? t('Calculating…', 'Hesaplanıyor…', 'Berechnung läuft…') :
          t('For one value, use equal limits.', 'Tek değer için iki sınırı eşit gir.', 'Für einen Festwert gleiche Grenzen eingeben.')}</span>
      </div>
      {error && <p className="iv-caution" id="qr-error" role="alert">{error === 'request'
        ? t('Refresh the quotes and retry.', 'Teklifleri yeniden hesapla.', 'Angebote neu berechnen.')
        : error === 'source' ? names.source + ' · ' + t('Required, up to 100 characters.', 'Zorunlu, en fazla 100 karakter.', 'Erforderlich, bis 100 Zeichen.')
          : <>{names[error]} · {t('Up to six decimals.', 'En fazla altı ondalık.', 'Bis sechs Nachkommastellen.')} 0 ≤ min ≤ max · ≤ 100 000 km · ≤ 1 000 000 €/t</>}</p>}
    </form>
    {result && <><Comparison {...props} answer={result}/><div ref={host}/></>}
  </details>
}

// The solver clips the equality locus to the requested price and km bounds.
// Map only those coordinates to the chart, including one-dimensional sweeps.
function Plot({ answer: r }: { answer: RangeAnswer }) {
  const { ranges: a, equalityMinKm: start, equalityMaxKm: end } = r
  const lo = Number(a.priceMin), hi = Number(a.priceMax), km = Number(a.kmMin), far = Number(a.kmMax)
  const point = lo === hi
  const flat = km === far || r.splitMin === r.splitMax
  if (start === null || end === null || (point && flat)) {
    return <div className={r.touchesTie ? 'qr-equal' : r.splitMax < lo ? 'qr-split' : 'qr-delivered'}/>
  }
  const x = (d: number) => 100 * (d - km) / (far - km)
  const y = (p: number) => 100 * (hi - p) / (hi - lo)
  const left = flat ? 0 : x(start)
  const right = flat ? 100 : x(end)
  const bottom = point || start !== km ? 100 : y(r.splitMin)
  const top = point || end !== far ? 0 : y(r.splitMax)
  return <svg viewBox="0 0 100 100" preserveAspectRatio="none">
    <rect width="100" height="100" className="qr-delivered"/>
    <polygon points={`0,0 0,${bottom} ${left},${bottom} ${right},${top} ${right},0`} className="qr-split"/>
    <line x1={left} y1={bottom} x2={right} y2={top} stroke="currentColor" strokeWidth="4" vectorEffect="non-scaling-stroke"/>
  </svg>
}

function Comparison({ answer: r, lang, labels, download, reason }: Props & { answer: RangeAnswer }) {
  const t = words(lang)
  const { delivered: d } = r.quotes
  const a = r.ranges
  const unit = t('Delivered', 'Nakliye dahil', 'Komplettpreis')
  const split = t('Gate + haulage', 'Kabul + taşıma', 'Annahme + Transport')
  const equal = t('Equal rates', 'Birim fiyatlar eşit', 'Gleicher Preis')
  const rate = t('Lower unit price', 'Daha düşük birim fiyat', 'Niedrigerer Preis')
  const title = {
    delivered: unit + ' · ' + t('never dearer', 'daha pahalı olmaz', 'nie teurer'),
    split: split + ' · ' + t('never dearer', 'daha pahalı olmaz', 'nie teurer'), tie: equal,
    mixed: t('Either quote can cost less', 'Daha ucuz teklif koşullara bağlı', 'Beide Angebote können günstiger sein'),
    none: t('No transfer for this share', 'Bu payda aktarım yok', 'Keine Übergabe bei diesem Anteil'),
    excluded: t('Selected plan excluded', 'Seçilen plan elendi', 'Gewählter Plan ausgeschlossen'),
  }[r.preferred]
  const price = new Intl.NumberFormat(lang, { maximumSignificantDigits: 13 })
  const money = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 })
  const n = (v: number | string) => price.format(Number(v))
  const eur = (v: number) => (Math.abs(v) < .01 ? n(v) : money.format(v)) + ' €'
  const pct = (v: number | null) => v === null ? '—' : lang === 'tr' ? '%' + v : v + ' %'
  const span = (x: number, y: number, fmt: (v: number) => string = n) => x === y ? fmt(x) : fmt(x) + ' … ' + fmt(y)
  const criteria: Criterion[] = ['base', 'stress', 'regret']
  const excluded = d.plans.filter(p => !p.feasible)
  return <section id="qr-result" data-preferred={r.preferred} data-tie={r.touchesTie} data-focus={d.focus}
    data-delta-min={r.deltaMin} data-delta-max={r.deltaMax}>
    <div className="iv-tag">{d.outlet.destination} · {pct(d.focus)} · {d.firstYear}–{d.endYear}</div>
    <h3 role="status">{title}</h3>
    <div className="qr-map">
      <figure id="qr-plot">
        <figcaption>{rate}</figcaption>
        <small>{unit} ↑ €/t · {t('Loaded distance', 'Yüklü mesafe', 'Beladene Strecke')} → km</small>
        <div className="qr-graph" aria-hidden="true">
          <div><span>{n(a.priceMax)}</span><span>€/t</span><span>{n(a.priceMin)}</span></div>
          <Plot answer={r}/>
          <div><span>{n(a.kmMin)}</span>km<span>{n(a.kmMax)}</span></div>
        </div>
        <div className="qr-legend"><span><i className="qr-delivered"/>{unit}</span><span><i className="qr-split"/>{split}</span></div>
      </figure>
      <div>
        <dl>
          <div><dt>{unit}</dt><dd>{span(Number(a.priceMin), Number(a.priceMax))} €/t</dd></div>
          <div><dt>{split}</dt><dd>{span(r.splitMin, r.splitMax)} €/t</dd></div>
          <div><dt>{equal}</dt><dd>{r.equalityMinKm === null || r.equalityMaxKm === null
            ? t('Outside range', 'Aralık dışında', 'Nicht im Bereich') : span(r.equalityMinKm, r.equalityMaxKm) + ' km'}</dd></div>
        </dl>
        <p>{t('Separate charges cost less when the delivered price exceeds the gate fee plus transport.',
          'Nakliye dahil fiyat, kabul ve taşıma toplamını aşarsa ayrı ücretler daha ucuzdur.',
          'Einzelpreise sind günstiger, wenn der Komplettpreis über der Summe aus Annahme und Transport liegt.')}</p>
      </div>
    </div>
    {r.deltaMin !== null && r.deltaMax !== null && <div className="qr-delta">
      <small>{t('Present cost difference', 'Bugünkü maliyet farkı', 'Barwertdifferenz')} · {split} − {unit} · EUR {d.firstYear}</small>
      <strong>{span(r.deltaMin, r.deltaMax, eur)}</strong>
      <small>{t('Discounted wet tonnes for pricing', 'Fiyat hesabı için iskonto edilmiş yaş tonaj',
        'Abgezinste Frischmasse zur Preisberechnung')} · {n(r.discountedWetT)} t</small>
      <small>{t('Negative values favor separate charges.', 'Negatif farkta ayrı ücretler daha ucuzdur.', 'Negative Werte sprechen für Einzelpreise.')}</small>
    </div>}
    <h4>{t('When does the leading share change?', 'Önde olan pay ne zaman değişir?', 'Wann wechselt der beste Anteil?')}</h4>
    <p>{t('The chart compares quotes. These thresholds show when the winning plan changes.',
      'Grafik teklifleri karşılaştırır. Bu eşikler en iyi planın ne zaman değiştiğini gösterir.',
      'Die Grafik vergleicht Angebote. Diese Schwellen zeigen den Wechsel des besten Plans.')}{' '}
      {t('Read from low to high. Ties favor the smaller share. Thresholds are rounded here.',
        'Alt sınırdan üst sınıra oku. Eşitlikte küçük pay öne geçer. Eşikler ekranda yuvarlanır.',
        'Von der unteren zur oberen Grenze lesen. Bei Gleichstand zählt der kleinere Anteil. Schwellen sind gerundet.')}</p>
    <div id="qr-switches">{excluded.length === d.plans.length ?
      <p className="iv-caution">{t('No eligible plan', 'Uygun plan yok', 'Kein zulässiger Plan')}</p> :
      (['price', 'distance'] as const).map(axis => {
        const { low, high, switches } = r[axis]
        const cost = axis === 'price'
        const suffix = cost ? ' €/t' : ' km'
        return <div key={axis}>
          <strong>{cost ? unit : split} · {cost ? span(+a.priceMin, +a.priceMax) : span(+a.kmMin, +a.kmMax)}{suffix}</strong>
          <dl>{criteria.map(k => {
            const cuts = switches.filter(c => c.criterion === k)
            return <div key={k}><dt>{labels[k]}</dt><dd>
              {pct(low[k])}{cuts.length > 0 && ' → ' + pct(high[k])}
              {cuts.map((c, i) => <small key={i} data-axis={axis} data-criterion={k}
                data-at={c.at} data-before={c.before} data-after={c.after} data-at-winner={c.atWinner}>
                {n(c.at)}{suffix} · {pct(c.before)} → <b>{pct(c.atWinner)}</b> → {pct(c.after)}
              </small>)}
            </dd></div>
          })}</dl>
          {!!switches.length && <small>{t('Before → at threshold → after', 'Önce → eşikte → sonra', 'Davor → an der Schwelle → danach')}</small>}
        </div>
      })}</div>
    <p>{t('Range source', 'Aralık kaynağı', 'Quelle der Spannen')} · {a.source}</p>
    <p>{t('First facility', 'İlk tesis', 'Erste Anlage')} · {n(d.outlet.stream === 'cake' ? d.settings.cakeLimit : d.settings.liquidLimit)}
      {' '}{t('wet t/year', 'yaş t/yıl', 't Frischmasse/Jahr')} · {t('Second facility', 'İkinci tesis', 'Zweite Anlage')} · {n(d.outlet.capacity)}
      {' '}{t('wet t/year', 'yaş t/yıl', 't Frischmasse/Jahr')}</p>
    {excluded.map(p => <small key={p.share} className="qr-blocked">{t('Excluded', 'Elendi', 'Ausgeschlossen')} · {pct(p.share)} · {p.violations.map(reason).join(' / ')}</small>)}
    <div className="iv-actions">
      <button id="qr-export" type="button" onClick={() => download(r)}>{t('Save ranges', 'Aralıkları kaydet', 'Spannen speichern')} · JSON</button>
      <span>{t('Private inputs. Reopen in the same study.', 'Özel girdiler içerir. Aynı çalışmada aç.', 'Private Eingaben. In derselben Studie öffnen.')}</span>
    </div>
  </section>
}
