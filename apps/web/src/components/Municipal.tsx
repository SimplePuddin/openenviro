import { useEffect, useRef, useState } from 'react'
import type { Answer } from './ReportAssistant'
import type { InvestmentReport, InvestmentSettings } from '../investmentContract'
import type { SplitLanguage } from '../splitContract'

import type { SecondaryQuery } from './SecondaryOutlet'
import type { NeedsMount, RangeQuery } from './QuoteRanges'
import type { QuoteQuery } from './OutletQuotes'

type Kind = 'html' | 'xlsx' | 'csv' | 'zip'
export interface MunicipalApi {
  needs: NeedsMount
  ranges: RangeQuery
  quotes: QuoteQuery
  secondary: SecondaryQuery
  ask: (report: InvestmentReport, focus: number, year: number, lang: SplitLanguage, question: string) => Promise<Answer>
  confirm: (answer: Answer) => Promise<InvestmentReport>
  save: (settings: InvestmentSettings, focus: number, lang: SplitLanguage, kind: Kind, consent: boolean) => Promise<Blob>
  read: (file: File) => Promise<{settings: InvestmentSettings; focus: number; signature: string}>
}
type Props = { report: InvestmentReport; focus: number; lang: SplitLanguage; api: MunicipalApi }

export default function Municipal({ report, focus, lang, api }: Props) {
  const t = (en: string, tr: string, de: string) => ({ en, tr, de })[lang]
  const [consent, allow] = useState(false)
  const [busy, pending] = useState(false)
  const [message, status] = useState('')
  const [failure, fail] = useState(false)
  const generation = useRef(0)
  useEffect(() => () => { generation.current++ }, [])
  const share = lang === 'tr' ? '%' + focus : focus + ' %'
  const actions = [
    ['html', t('Report · HTML', 'Rapor · HTML', 'Bericht · HTML')],
    ['xlsx', 'Excel · XLSX'],
    ['csv', t('Annual data · CSV', 'Yıllık veriler · CSV', 'Jahresdaten · CSV')],
  ] as const
  async function exportFile(kind: Kind) {
    const task = ++generation.current
    pending(true)
    fail(false)
    status(t('Recalculating all five alternatives…', 'Beş seçenek yeniden hesaplanıyor…', 'Alle fünf Varianten werden neu berechnet…'))
    try {
      const bytes = await api.save(report.settings, focus, lang, kind, kind === 'zip' && consent)
      if (task !== generation.current) return
      const link = document.createElement('a')
      link.href = URL.createObjectURL(bytes)
      link.download = 'OpenEnviro_Municipal.' + kind
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      status(t('Download started', 'İndirme başladı', 'Download gestartet') + ' · ' + kind.toUpperCase())
    } catch {
      if (task === generation.current) {
        fail(true)
        status('')
      }
    } finally {
      if (task === generation.current) pending(false)
    }
  }
  return <section id="municipal-actions" data-focus={focus} aria-labelledby="municipal-title">
    <div className="iv-row">
      <h3 id="municipal-title">{t('Municipal report', 'Belediye raporu', 'Kommunaler Bericht')}</h3>
      <span>{t('Digestion', 'Çürütme', 'Vergärung')} {share} · {report.firstYear}–{report.endYear}</span>
    </div>
    <p>{t('Compare all five plans and trace the selected share through each year. For PDF, open the HTML report and choose Print → Save as PDF.',
      'Beş seçeneği karşılaştır ve seçtiğin payın yıllık hesabını incele. PDF için HTML raporunu açıp Yazdır → PDF olarak kaydet seçeneğini kullan.',
      'Alle fünf Varianten vergleichen und den gewählten Anteil jährlich prüfen. Für PDF den HTML-Bericht öffnen und Drucken → Als PDF speichern wählen.')}</p>
    <div className="iv-actions">{actions.map(([kind, label]) =>
      <button type="button" id={'municipal-' + kind} key={kind} disabled={busy} onClick={() => void exportFile(kind)}>{label}</button>)}</div>
    <small>{t('Reports can contain project text. Review them before sharing.',
      'Raporlar proje metinleri içerebilir. Paylaşmadan önce içeriği incele.',
      'Berichte können Projekttexte enthalten. Vor Weitergabe prüfen.')}</small>
    <div className="mr-private">
      <label><input type="checkbox" id="municipal-consent" checked={consent} disabled={busy}
        onChange={e => allow(e.currentTarget.checked)}/>
        {t('Include the city and its private history in a ZIP with the settings and reports.',
          'Ayarlar ve raporlarla birlikte şehri ve özel proje geçmişini ZIP’e ekle.',
          'Stadt und privaten Projektverlauf mit Einstellungen und Berichten ins ZIP aufnehmen.')}</label>
      <button type="button" id="municipal-zip" disabled={busy || !consent}
        onClick={() => void exportFile('zip')}>{t('Reproduction package · ZIP', 'Tekrar hesaplama paketi · ZIP', 'Prüfpaket · ZIP')}</button>
    </div>
    <small id="municipal-status" role="status">{message}</small>
    {failure && <p role="alert" id="municipal-error">{t('Export failed. Reopen the current project and recalculate.',
      'Rapor oluşturulamadı. Güncel projeyi açıp yeniden hesapla.', 'Export fehlgeschlagen. Aktuelles Projekt öffnen und neu berechnen.')}</p>}
  </section>
}
