/** Presentation-only helpers. Academy decisions, score and storage remain engine-owned. */
export type MissionStatus = 'unavailable' | 'new' | 'practice' | 'completed'
export type MissionFilter = 'all' | 'new' | 'practice' | 'completed'
export type HistoryFilter = 'all' | 'completed' | 'incomplete'
export type MissionProgress = { attempts: number; completed: boolean }
export function missionStatus(record: MissionProgress | undefined): MissionStatus {
  if (!record) return 'unavailable'
  return record.completed ? 'completed' : record.attempts > 0 ? 'practice' : 'new'
}
export function missionFilter(value: string): MissionFilter {
  return value === 'new' || value === 'practice' || value === 'completed' ? value : 'all'
}
export function historyFilter(value: string): HistoryFilter {
  return value === 'completed' || value === 'incomplete' ? value : 'all'
}
/** Match translated or canonical terms, including Turkish dotted/dotless I. */
export function academySearchKey(value: string): string {
  return value.normalize('NFKD').replace(/\p{M}/gu,'').replace(/[ıİ]/g,'i').replace(/ß/g,'ss').toLowerCase().trim().replace(/\s+/g,' ')
}
export function matchesMission(terms: readonly string[], query: string, status: MissionStatus, filter: MissionFilter): boolean {
  if (filter !== 'all' && status !== filter) return false
  const words = academySearchKey(query).split(' ').filter(Boolean)
  const haystack = academySearchKey(terms.join(' '))
  return words.every(word => haystack.includes(word))
}
export function filteredHistory<T extends { missionId: string; passed: boolean }>(history: readonly T[], mission: string, outcome: HistoryFilter): T[] {
  return history.filter(a => (mission === 'all' || a.missionId === mission) && (outcome === 'all' || a.passed === (outcome === 'completed'))).reverse()
}
/** The existing catalog uses an exact lattice; refuse invalid/out-of-range input instead of inventing values. */
export function steppedDecision(current: number, min: number, max: number, step: number, direction: -1 | 1): number {
  if (![current,min,max,step].every(Number.isFinite) || step <= 0 || min > max || current < min || current > max || !Number.isInteger((current-min)/step) || (direction !== -1 && direction !== 1)) return current
  const next = min + ((current-min)/step + direction)*step
  if (!Number.isFinite(next) || next < min || next > max || !Number.isInteger((next-min)/step)) return current
  return next
}
const copy = {
  en: { search:'Search missions', hint:'Title, topic or difficulty', filter:'Progress filter', all:'All missions', new:'Not attempted', practice:'In progress', completed:'Completed', unavailable:'Progress unavailable', clear:'Clear filters', noMatches:'No missions match. Clear the filters to see all six.', matches:'missions shown', active:'Active mission', hidden:'The active mission is outside these filters. Its draft is unchanged.', previous:'Previous mission', next:'Next mission', workspace:'Open active mission', catalog:'Back to mission catalog', increase:'Increase', decrease:'Decrease', step:'Step', historyMission:'Mission', historyOutcome:'Attempt result', allAttempts:'All attempts', incomplete:'Incomplete', noHistory:'No attempts match these filters.', attemptsShown:'attempts shown', showAll:'Show all matching attempts', showLatest:'Show latest 10 matching attempts', best:'Best', stars:'of 3 stars', recorded:'Saved progress only; practice changes do not submit an attempt.' },
  tr: { search:'Görev ara', hint:'Başlık, konu veya zorluk', filter:'İlerleme filtresi', all:'Tüm görevler', new:'Henüz denenmedi', practice:'Devam ediyor', completed:'Tamamlandı', unavailable:'İlerleme bilgisi yok', clear:'Filtreleri temizle', noMatches:'Eşleşen görev yok. Altı görevi görmek için filtreleri temizleyin.', matches:'görev gösteriliyor', active:'Etkin görev', hidden:'Etkin görev filtre dışında. Taslağı değişmedi.', previous:'Önceki görev', next:'Sonraki görev', workspace:'Etkin göreve git', catalog:'Görev kataloğuna dön', increase:'Artır', decrease:'Azalt', step:'Adım', historyMission:'Görev', historyOutcome:'Deneme sonucu', allAttempts:'Tüm denemeler', incomplete:'Tamamlanmadı', noHistory:'Filtreye uyan deneme yok.', attemptsShown:'deneme gösteriliyor', showAll:'Eşleşen tüm denemeleri göster', showLatest:'Son 10 eşleşen denemeyi göster', best:'En iyi', stars:'/ 3 yıldız', recorded:'Yalnızca kaydedilen ilerleme. Taslak değişiklikleri deneme kaydetmez.' },
  de: { search:'Missionen suchen', hint:'Titel, Thema oder Schwierigkeit', filter:'Fortschrittsfilter', all:'Alle Missionen', new:'Noch nicht versucht', practice:'In Bearbeitung', completed:'Abgeschlossen', unavailable:'Fortschritt nicht verfügbar', clear:'Filter zurücksetzen', noMatches:'Keine passenden Missionen. Filter zurücksetzen, um alle sechs anzuzeigen.', matches:'Missionen angezeigt', active:'Aktive Mission', hidden:'Die aktive Mission liegt außerhalb der Filter. Ihr Entwurf bleibt erhalten.', previous:'Vorherige Mission', next:'Nächste Mission', workspace:'Aktive Mission öffnen', catalog:'Zum Missionskatalog', increase:'Erhöhen', decrease:'Verringern', step:'Schritt', historyMission:'Mission', historyOutcome:'Versuchsergebnis', allAttempts:'Alle Versuche', incomplete:'Nicht abgeschlossen', noHistory:'Keine passenden Versuche.', attemptsShown:'Versuche angezeigt', showAll:'Alle passenden Versuche anzeigen', showLatest:'Letzte 10 passende Versuche anzeigen', best:'Bestwert', stars:'von 3 Sternen', recorded:'Nur gespeicherter Fortschritt. Entwurfsänderungen speichern keinen Versuch.' },
} as const
export function academyText(language: unknown) { return copy[language === 'tr' || language === 'de' ? language : 'en'] }
