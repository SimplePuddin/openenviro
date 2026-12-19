import { useState } from 'react'
import type { Impact, ImpactCase } from '../buyerContract'
import './BuyerImpact.css'

type Props = { data: Impact; lang: 'tr' | 'en' | 'de' }
type Amount = number | null
type Metric = { [K in keyof ImpactCase]: ImpactCase[K] extends Amount ? K : never }[keyof ImpactCase]
type Line = [Metric, string, string?]

/** Both scenarios use the same scale. Empty track is unused scale, never extra stock. */
function Split({ row, ceiling }: { row: ImpactCase; ceiling: number }) {
  const x = (value: number) => ceiling > 0 ? value / ceiling * 1000 : 0
  return <svg viewBox="0 0 1000 20" preserveAspectRatio="none" aria-hidden="true">
    <rect width="1000" height="20" className="oe-track" />
    <rect width={x(row.sold)} height="20" className="oe-sold" />
    <rect x={x(row.sold)} width={x(row.closing)} height="20" className="oe-closing" />
    <rect x={x(row.sold + row.closing)} width={x(row.overflow)} height="20" className="oe-overflow" />
  </svg>
}

export default function BuyerImpact({ data, lang }: Props) {
  // Only the display year is local. Scenario values and the approved history belong to Studio.
  const [chosen, choose] = useState<number>()
  const t = (en: string, tr: string, de: string) => ({ en, tr, de })[lang]
  const reference = data.years.find(r => r.year === data.designYear)
  const annual = data.years.find(r => r.year === chosen) ?? reference ?? data.years[0]
  if (!annual) return <p role="alert">{t('Annual results unavailable.', 'Yıllık sonuçlar alınamadı.', 'Keine Jahreswerte verfügbar.')}</p>
  const { before, after, year, change } = annual
  const fmt = new Intl.NumberFormat(lang, { maximumFractionDigits: 4 })
  const tiny = new Intl.NumberFormat(lang, { maximumSignificantDigits: 4 })
  const number = (v: number) => (v !== 0 && Math.abs(v) < 0.0001 ? tiny : fmt).format(v)
  const value = (v: Amount, unit = '', signed = false) => v === null ? '—' :
    (signed && v > 0 ? '+' : '') + number(v) + (unit ? ' ' + unit : '')
  const withBuyer = t('With buyer', 'Alıcılı', 'Mit Abnehmer')
  const without = t('No buyer', 'Alıcısız', 'Ohne Abnehmer')
  const yearLabel = t('Year', 'Yıl', 'Jahr')
  const changeLabel = t('Change', 'Fark', 'Differenz')
  const area = t('Land', 'Alan', 'Fläche')
  const landfill = t('Landfill', 'Bertaraf sahası', 'Deponie')
  const status: Record<string, string> = {
    over: t('Capacity exceeded', 'Kapasite aşıldı', 'Kapazität überschritten'),
    full: t('Landfill full', 'Bertaraf sahası dolu', 'Deponie voll'),
    unresolved: t('Unknown destination', 'Hedef belirsiz', 'Ziel ungeklärt'),
    empty: t('No flow', 'Akış yok', 'Kein Zufluss'),
    ok: t('Within limits', 'Sınırlar içinde', 'Innerhalb der Grenzen'),
  }
  const flags: Record<string, string> = {
    common: landfill, area, fan: t('Fan', 'Fan', 'Gebläse'), energy: t('Power', 'Elektrik', 'Strom'),
  }
  const sale: Record<string, string> = {
    quality: t('Quality criterion unmet', 'Kalite koşulu sağlanmadı', 'Qualitätskriterium nicht erfüllt'),
    closed: t('Outside contract period', 'Sözleşme dönemi dışında', 'Außerhalb der Vertragslaufzeit'),
    empty: t('No product available', 'Ürün yok', 'Kein Produkt verfügbar'),
    limit: t('Pickup limit reached', 'Alım sınırına ulaşıldı', 'Abnahmegrenze erreicht'),
    within: t('Within pickup limit', 'Alım sınırı içinde', 'Innerhalb der Abnahmegrenze'),
  }
  const scenarioState = (r: ImpactCase) => [
    status[r.status], ...r.flags.map(id => flags[id] ?? id),
    r.uncertain && r.status !== 'unresolved' ? status.unresolved : '',
    r.remaining < 0 && r.status !== 'full' ? status.full : '',
    r.designMargin < 0 && r.remaining >= 0 ? t('Reserve shortfall', 'Rezerv açığı', 'Reserve unterschritten') : '',
  ].filter(Boolean).join(' · ')
  const summary = (id: string, label: string, amount: Amount, signed = false) =>
    <div><dt>{label}</dt><dd id={'impact-' + id} data-value={amount ?? ''}>{value(amount, '€', signed)}</dd></div>
  const ledger = (id: string, caption: string, lines: Line[]) =>
    <table id={id}>
      <caption>{caption}</caption>
      <thead><tr><th scope="col">{t('Measure', 'Ölçüt', 'Größe')}</th>
        <th scope="col">{withBuyer}</th><th scope="col">{without}</th></tr></thead>
      <tbody>{lines.map(([k, label, unit]) =>
        <tr key={k} data-field={k}>
          <th scope="row">{['sold', 'closing', 'overflow'].includes(k) &&
            <i className={'oe-' + k} aria-hidden="true" />}{label}{unit && <span> · {unit}</span>}</th>
          {[before, after].map((r, i) => <td key={i} data-value={r[k] ?? ''}>{value(r[k])}</td>)}
        </tr>)}</tbody>
    </table>
  const max = Math.max(before.available, after.available)
  const feed = [
    [t('City waste', 'Kent atığı', 'Stadtabfall'), annual.generated],
    [t('Sorting line', 'Ayırma hattı', 'Sortierlinie') + ' ' + data.gate, annual.sorted],
    [data.receiver, before.feed],
    [t('Screened product', 'Elenmiş ürün', 'Gesiebtes Produkt'), before.product],
  ] as const
  const noCost = t('A dash means no cost estimate was issued. Flow and revenue figures are conditional.',
    'Çizgi, giderin hesaplanamadığını gösterir. Akış ve gelir değerleri koşulludur.',
    'Ein Strich bedeutet, dass keine Kostenschätzung vorliegt. Mengen und Erlöse sind bedingt.')
  return <section className="oe-impact" id="buyer-impact" lang={lang} aria-labelledby="impact-title">
    <div className="oe-period">
      <div>
        <div className="oe-basis">{data.synthetic ? t('Synthetic example', 'Sentetik örnek', 'Synthetisches Beispiel')
          : t('Declared scenario', 'Beyan edilen senaryo', 'Angegebenes Szenario')} · EUR {data.priceYear}</div>
        <h2 id="impact-title">{t('Annual cost of losing the buyer', 'Alıcı çekilirse yıllık maliyet', 'Jahreskosten bei Abnehmerausfall')}</h2>
      </div>
      <label htmlFor="impact-year">{yearLabel}
        <select id="impact-year" value={year} onChange={e => choose(Number(e.currentTarget.value))}>
          {data.years.map(y => <option key={y.year}>{y.year}</option>)}
        </select>
      </label>
    </div>
    <div className="oe-balances" aria-live="polite" aria-atomic="true">
      <dl>
        {summary('delta', t('Net cost change', 'Net maliyet farkı', 'Änderung der Nettokosten') + ' · ' + year, change, true)}
        {summary('before', withBuyer, before.net)}
        {summary('after', without, after.net)}
      </dl>
    </div>
    {change === null && <p className="oe-caution" role="status">{noCost}</p>}
    <dl className="oe-legs">
      {summary('lost', t('Lost revenue', 'Gelir kaybı', 'Entgangener Erlös'), annual.lostRevenue, true)}
      {summary('haul', t('Extra haulage', 'Ek taşıma', 'Mehrkosten Transport'), annual.extraHaul, true)}
      {summary('disposal', t('Extra disposal', 'Ek bertaraf', 'Mehrkosten Entsorgung'), annual.extraDisposal, true)}
    </dl>
    <div className="oe-feed">
      <h3>{t('Where does the material go?', 'Malzeme nereye gidiyor?', 'Wohin fließt das Material?')}</h3>
      <p>{t('Wet tonnes in the selected year. Follow one branch of the network.',
        'Seçilen yıldaki yaş tonaj. Ağın tek bir kolunu izle.',
        'Feuchtmasse im gewählten Jahr. Dargestellt ist ein Zweig des Netzes.')}</p>
      <ol>{feed.map(([name, mass], i) => <li key={i}><span>{name}</span>
        <strong data-value={mass}>{value(mass, 't')}</strong></li>)}</ol>
    </div>
    <div className="oe-columns">
      <div>
        <h3>{t('Product and storage', 'Ürün ve stok', 'Produkt und Lager')}</h3>
        <p>{t('Opening stock plus production', 'Başlangıç stoku ve üretim', 'Anfangsbestand plus Produktion')} · {year}</p>
        <div className="oe-bars" aria-hidden="true">
          {[before, after].map((row, i) => <div key={i}>
            <div><span>{i ? without : withBuyer}</span><b>{value(row.available, 't')}</b></div>
            <Split row={row} ceiling={max} />
          </div>)}
        </div>
        {ledger('impact-materials', t('Product balance', 'Ürün dengesi', 'Produktbilanz') + ' · t', [
          ['opening', t('Opening stock', 'İlk stok', 'Anfangsbestand')],
          ['product', t('Production', 'Üretim', 'Produktion')],
          ['available', t('Available', 'Mevcut ürün', 'Verfügbar')],
          ['sold', t('Collected', 'Teslim alınan', 'Abnahme')],
          ['closing', t('Closing stock', 'Son stok', 'Endbestand')],
          ['overflow', t('Overflow', 'Stok fazlası', 'Überlauf')],
        ])}
        <p>{t('Unsold product carries over up to the storage limit.', 'Satılmayan ürün stok sınırına kadar sonraki yıla devreder.',
          'Unverkauftes Produkt bleibt bis zur Lagergrenze im Bestand.')} {value(data.storage, 't')}</p>
      </div>
      <div>
        <h3>{t('Disposal and capacity', 'Bertaraf ve kapasite', 'Entsorgung und Kapazität')}</h3>
        <p>{t('Track both screening rejects and overflow.', 'Elek artığını ve stok fazlasını birlikte izle.',
          'Siebrest und Überlauf gemeinsam verfolgen.')}</p>
        <dl className="oe-states">
          {[before, after].map((r, i) => <div key={i} data-warning={r.status !== 'ok' || r.designMargin < 0}>
            <dt>{i ? without : withBuyer}</dt><dd>{scenarioState(r)}</dd></div>)}
        </dl>
        {ledger('impact-disposal-load', t('Annual disposal and remaining volume', 'Yıllık bertaraf ve kalan hacim', 'Jährliche Entsorgung und Restvolumen'), [
          ['screen', t('Screen rejects', 'Elek artığı', 'Siebrest'), 't'],
          ['returned', t('To landfill', 'Bertarafa dönen', 'Zur Deponie'), 't'],
          ['open', t('Unassigned', 'Hedefi belirsiz', 'Ohne Ziel'), 't'],
          ['common', t('All landfill inputs', 'Sahaya toplam giriş', 'Deponiezufuhr gesamt'), 't'],
          ['occupied', t('Volume used', 'Kullanılan hacim', 'Verbrauchtes Volumen'), 'm³'],
          ['remaining', t('Remaining', 'Kalan hacim', 'Restvolumen'), 'm³'],
        ])}
        <p>{t('A negative volume means a shortfall. Unassigned waste is excluded.',
          'Negatif hacim kapasite açığıdır. Hedefi belirsiz atık hacme dâhil değildir.',
          'Negatives Volumen zeigt ein Defizit. Mengen ohne Ziel sind ausgeschlossen.')}</p>
      </div>
    </div>
    <details id="impact-assumptions">
      <summary>{t('Buyer terms, costs and limits', 'Alıcı koşulları, maliyetler ve sınırlar', 'Abnahmebedingungen, Kosten und Grenzen')} · {year}</summary>
      <p>{data.buyer} · {value(data.capacity, t('t/yr', 't/yıl', 't/Jahr'))} · {value(data.price, '€/t')} · {sale[before.sale]}</p>
      {ledger('impact-closing', t('Network accounts', 'Ağ hesapları', 'Netzbilanz') + ' · EUR ' + data.priceYear, [
        ['revenue', t('Revenue', 'Satış geliri', 'Erlös'), '€'],
        ['waterCost', t('Added water', 'Ek su', 'Zusatzwasser'), '€'],
        ['haul', t('Return haulage', 'Dönüş nakliyesi', 'Rücktransport'), '€'],
        ['disposal', t('Return disposal', 'Geri dönen atığın bertarafı', 'Entsorgung des Rücklaufs'), '€'],
        ['total', t('Cost before sales', 'Satış öncesi gider', 'Kosten vor Verkauf'), '€'],
        ['net', t('Net cost', 'Net gider', 'Nettokosten'), '€'],
        ['margin', t('Spare landfill intake', 'Kalan yıllık kabul', 'Freie Deponieannahme'), 't'],
        ['designMargin', t('After reserve', 'Rezerv sonrası', 'Nach Reserve'), 'm³'],
        ['unresolved', t('Unassigned in network', 'Ağdaki belirsiz çıkış', 'Ohne Ziel im Netz'), 't'],
      ])}
      <p>{t('Buyer reference', 'Alıcılı referans', 'Referenz mit Abnehmer')} · r{data.referenceRevision} · {data.model}</p>
      <p>{t('Planning estimates only. Product quality and sales depend on the stated conditions.',
        'Ön değerlendirme. Ürün kalitesi ve satışlar girilen koşullara bağlıdır.',
        'Planungswerte. Qualität und Verkauf hängen von den genannten Bedingungen ab.')}</p>
    </details>
    <details id="impact-years">
      <summary>{t('Compare all years', 'Tüm yılları karşılaştır', 'Alle Jahre vergleichen')} · {data.years[0].year}–{data.years.at(-1)?.year}</summary>
      <div role="region" className="oe-years" aria-labelledby="impact-caption" tabIndex={0}>
        <table><caption id="impact-caption">{t('Annual net cost', 'Yıllık net gider', 'Jährliche Nettokosten')} · EUR {data.priceYear}</caption>
          <thead><tr>{[yearLabel, withBuyer, without, changeLabel, withBuyer + ' · ' + landfill, without + ' · ' + landfill]
            .map((label, i) => <th key={label} scope="col">{label}{i > 3 && ' (t)'}</th>)}</tr></thead>
          <tbody>{data.years.map(y => <tr key={y.year} aria-current={y.year === year ? 'true' : undefined}>
            <th scope="row">{y.year}</th><td>{value(y.before.net)}</td><td>{value(y.after.net)}</td><td>{value(y.change, '', true)}</td>
            <td>{value(y.before.common)}</td><td>{value(y.after.common)}</td></tr>)}</tbody>
        </table>
      </div>
      <p>{noCost}</p>
    </details>
  </section>
}
