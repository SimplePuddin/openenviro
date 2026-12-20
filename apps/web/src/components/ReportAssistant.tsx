import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { InvestmentField, InvestmentReport, InvestmentSettings } from '../investmentContract'
import type { SplitLanguage } from '../splitContract'
import './reportAssistant.css'

export type Answer = {
  schema: 'oe-report-answer/1'
  context: {
    id: string; revision: number; basis: string; recovery: string; settings: InvestmentSettings
    focus: number; year: number; lang: SplitLanguage
  }
  signature: string; kind: string; title: string; summary: string; note: string
  rows: { label: string; value: string; path: string; share?: number; year?: number }[]
  preview?: {
    signature: string; winner: number | null
    comparison: { label: string; before: string; after: string }[]
  } & ({ stress: string } | { field: InvestmentField; value: string })
}

const limits = ['capacity', 'reactor', 'cakeLimit', 'liquidLimit', 'sideLimit', 'methaneCap'] as const

type Props = {
  labels: Record<InvestmentField, [string, string]>; last?: InvestmentField
  lang: SplitLanguage; report: InvestmentReport; focus: number; year: number
  ask: (question: string) => Promise<Answer>
  jump: (share: number, year?: number) => void
  apply: (answer: Answer) => void
  undo?: () => void; redo?: () => void; busy: boolean
}

const words = (lang: SplitLanguage) => (en: string, tr: string, de: string) => ({ en, tr, de })[lang]
const pct = (lang: SplitLanguage, n: number | string) => lang === 'tr' ? '%' + n : n + ' %'

export default function ReportAssistant(props: Props) {
  const { lang, report, focus, year, undo, redo, busy } = props
  const t = words(lang)
  const input = useRef<HTMLInputElement>(null)
  const result = useRef<HTMLDivElement>(null)
  const [question, edit] = useState('')
  const [request, submit] = useState(0)
  const winner = report.winners.regret
  const { labels, last = 'stress' } = props
  const [field, choose] = useState<InvestmentField>('capacity')
  const [value, setValue] = useState('')
  const [label, unit] = labels[field]
  const local = (k: InvestmentField) => report.settings[k].replace('.', lang === 'en' ? '.' : ',')
  useEffect(() => {
    // Replaced approval controls lose focus. Leave focus on other active controls alone.
    if (document.activeElement === document.body) result.current?.focus()
  }, [])
  // Suggest a neighbouring price scenario. Only the Studio evaluates it.
  const cut = Number(report.settings.stress)
  const next = (cut + (cut > 99.9 ? -.1 : .1)).toLocaleString(lang, { maximumFractionDigits: 6 })
  const examples = [
    ['decision', t('Which plan wins?', 'Hangi seçenek önde?', 'Welche Variante gewinnt?')],
    ['constraint', t('Which limits apply?', 'Hangi sınırlar aşıldı?', 'Welche Grenzen gelten?')],
    ['capacity', t('Which capacity binds first?', 'İlk hangi kapasite sınırına ulaşılır?', 'Welche Kapazität bindet zuerst?')],
    ['annual', t('How much went to digestion?', 'Çürütmeye ne kadar gitti?', 'Wie viel ging zur Vergärung?')],
    ['source', t('What are the sources?', 'Kaynaklar neler?', 'Welche Quellen?')],
    ['preview', t('What if the export price drops by ' + next + '%?', 'Elektrik satış fiyatı %' + next + ' düşerse?',
      'Was, wenn der Stromverkaufspreis um ' + next + ' % fällt?')],
  ]
  function send(text: string) {
    if (!busy && text.trim()) {
      edit(text)
      submit(n => n + 1)
    }
  }
  function cancel() {
    submit(0)
    input.current?.focus()
  }
  return <section id="report-assistant" aria-labelledby="ra-title">
    <div className="iv-row">
      <h3 id="ra-title">{t('Explain the decision', 'Kararı açıkla', 'Entscheidung erklären')}</h3>
      <span>{t('Selected share', 'Seçili pay', 'Gewählter Anteil')} {pct(lang, focus)} · {year}</span>
    </div>
    {(undo || redo) && <div className="iv-row ra-history">
      <div role="status" tabIndex={-1} id="ra-result" ref={result}>
        {t('Recalculated', 'Yeniden hesaplandı', 'Neu berechnet')} ·{' '}
        {labels[last][0]} <strong>{local(last)} {labels[last][1]}</strong> ·{' '}
        {t('Lowest maximum extra cost', 'En düşük azami ek maliyet', 'Kleinste max. Mehrkosten')}{' '}
        <strong>{winner === null ? '—' : pct(lang, winner)}</strong>
      </div>
      <div className="ra-tools">
        {undo && <button type="button" disabled={busy} id="ra-undo" onClick={undo}>{t('Undo', 'Geri al', 'Rückgängig')}</button>}
        {redo && <button type="button" disabled={busy} id="ra-redo" onClick={redo}>{t('Redo', 'Yinele', 'Wiederholen')}</button>}
      </div>
    </div>}
    <div className="ra-tools">{examples.map(([kind, value]) =>
      <button type="button" key={kind} id={'ra-' + kind} disabled={busy} onClick={() => send(value)}>{value}</button>)}</div>
    <details id="ra-limits">
      <summary>{t('Compare a new limit', 'Yeni sınırı karşılaştır', 'Neue Grenze vergleichen')}</summary>
      <form className="ra-tools" onSubmit={e => {
        e.preventDefault()
        send(label + ' = ' + value.trim() + ' ' + unit + '?')
      }}>
        <label>{t('Limit', 'Sınır', 'Grenze')}
          <select id="ra-field" value={field} disabled={busy} onChange={e => {
            choose(e.target.value as InvestmentField)
            setValue('')
            submit(0)
          }}>{limits.map(k => <option key={k} value={k}>{labels[k][0]}</option>)}</select>
        </label>
        <label>{t('New value', 'Yeni değer', 'Neuer Wert')} · {unit}
          <input id="ra-value" inputMode="decimal" autoComplete="off" maxLength={20} value={value}
            placeholder={local(field)} disabled={busy} onChange={e => { setValue(e.target.value); submit(0) }}/>
        </label>
        <button type="submit" id="ra-compare" disabled={busy || !value.trim()}>{t('Compare', 'Karşılaştır', 'Vergleichen')}</button>
      </form>
    </details>
    <form onSubmit={e => { e.preventDefault(); send(question) }}>
      <label htmlFor="ra-question">{t('Ask about this report', 'Bu raporla ilgili soru sor', 'Frage zu diesem Bericht')}</label>
      <div className="ra-input">
        <input id="ra-question" ref={input} type="search" autoComplete="off" spellCheck={false} maxLength={240}
          aria-describedby="ra-help" value={question} disabled={busy}
          onChange={e => { edit(e.currentTarget.value); submit(0) }}/>
        <button type="submit" id="ra-ask" disabled={busy || !question.trim()}>{t('Ask', 'Sor', 'Fragen')}</button>
      </div>
      <small id="ra-help">{t('Local only. Questions stay out of reports.', 'Sorular yerelde işlenir ve rapora eklenmez.',
        'Nur lokal. Fragen erscheinen nicht im Bericht.')}</small>
    </form>
    {!!request && <Reply key={lang + request} {...props} question={question} cancel={cancel}/>}
  </section>
}

// A new submission or language remounts the reply. Editing unmounts it immediately.
function Reply({ ask, jump, apply, question, cancel, busy, lang }: Props & { question: string; cancel: () => void }) {
  const t = words(lang)
  const [answer, show] = useState<Answer | null>()
  const query = useEffectEvent((text: string) => ask(text))
  useEffect(() => {
    let current = true
    query(question).then(result => { if (current) show(result) }, () => { if (current) show(null) })
    return () => { current = false }
  }, [question])
  const preview = answer?.preview
  const first = answer?.rows.find(row => row.share != null)
  return <div id={answer ? 'ra-answer' : undefined} lang={lang} data-kind={answer?.kind} data-signature={answer?.signature}>
    <div role="status" aria-atomic="true">
      {answer === undefined && <p>{t('Checking the report…', 'Rapor inceleniyor…', 'Bericht wird geprüft…')}</p>}
      {answer && <><h4 id="ra-heading">{answer.title}</h4><p>{answer.summary}</p></>}
    </div>
    {answer === null && <p role="alert">{t('Check the project and recalculate.', 'Projeyi kontrol et ve yeniden hesapla.',
      'Projekt prüfen und neu berechnen.')}</p>}
    {preview && <table aria-labelledby="ra-heading">
      <thead><tr><th scope="col">{t('Scenario', 'Senaryo', 'Szenario')}</th>
        <th scope="col">{t('Current', 'Mevcut', 'Aktuell')}</th><th scope="col">{t('Preview', 'Önizleme', 'Vorschau')}</th></tr></thead>
      <tbody>{preview.comparison.map(row => <tr key={row.label}>
        <th scope="row">{row.label}</th><td>{row.before}</td><td>{row.after}</td>
      </tr>)}</tbody>
    </table>}
    {answer && <small>{answer.note}</small>}
    {answer && answer.rows.length > 0 && <details id="ra-evidence">
      <summary>{t('Inspect report rows', 'Rapor satırlarını incele', 'Berichtszeilen prüfen')} · {answer.rows.length}</summary>
      <ul>{answer.rows.map((row, i) => {
        const { share, year } = row
        return <li key={i}>
          <div><span>{row.label}</span> <strong>{row.value}</strong><code>{row.path}</code></div>
          {share != null && <button type="button" id={first === row ? 'ra-jump' : undefined}
            disabled={busy} onClick={() => jump(share, year)}>
            {t('View', 'Göster', 'Anzeigen')} · {pct(lang, share)}{year != null && ' · ' + year}
          </button>}
        </li>
      })}</ul>
      <small>{t('Report signature', 'Rapor imzası', 'Berichtssignatur')}</small>
      <code>{answer.signature}</code>
      {preview && <><small>{t('Preview', 'Önizleme', 'Vorschau')}</small><code>{preview.signature}</code></>}
    </details>}
    {preview && answer && <div className="iv-actions">
      <button type="button" id="ra-apply" disabled={busy} onClick={() => apply(answer)}>
        {t('Apply to draft and recalculate', 'Taslağa uygula ve yeniden hesapla', 'Im Entwurf übernehmen und neu berechnen')}
      </button>
      <button type="button" id="ra-cancel" disabled={busy} onClick={cancel}>{t('Cancel', 'İptal et', 'Abbrechen')}</button>
    </div>}
  </div>
}
