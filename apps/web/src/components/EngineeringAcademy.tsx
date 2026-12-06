/* OE_PRESENTATION_V1 */
import { oeText, oeLocale, useOpenEnviroLanguage } from "../i18n/languageStore"
import { useEffect, useMemo, useState } from "react"
import type { ChangeEvent } from "react"
import { listAcademyMissions, getAcademyMission, getAcademyFeedback, type AcademyResult } from "../../../../packages/core/src/academyCatalog"
import {
  ACADEMY_PROGRESS_KEY, MAX_ACADEMY_ATTEMPTS, decodeAcademyProgress, encodeAcademyProgress,
  resetAcademyProgress, summarizeAcademyProgress, writeAcademyProgress,
  type AcademyProgress, type AcademyProgressStorage, type AcademyProgressSummary,
} from "../../../../packages/core/src/academyProgress"
import {
  createAcademySession, selectAcademyMission, editAcademyDecision, revealAcademyHint,
  applyAcademyExample, restartAcademyMission, loadAcademySessionStorage, submitAcademySession,
  type AcademySession,
} from "../../../../packages/core/src/academySession"
import "./engineeringAcademy.css"
import "../academyStudio.css"
import { academyText, missionStatus, missionFilter, historyFilter, matchesMission, filteredHistory, steppedDecision, type MissionFilter, type HistoryFilter } from "../academyStudio"

const missions = listAcademyMissions()
const browserStorage: AcademyProgressStorage = {
  getItem: key => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
}
const format = (value: number | null, digits = 3) => value === null ? "Unavailable" : value.toLocaleString(oeLocale(), { maximumFractionDigits: digits })
const unit = (value: string) => value === "m3" ? "m³" : value === "t CH4" ? "t CH₄" : value === "tCO2e" ? "tCO₂e" : value
const measure = (value: number | null, units: string) => value === null ? "Unavailable" : `${format(value)}${units ? ` ${unit(units)}` : ""}`
const message = (error: unknown) => error instanceof Error ? error.message : String(error)
const grades = { incomplete: "Mission incomplete", completed: "Mission completed", advanced: "Advanced solution", excellence: "Engineering excellence" }
const icons = ["01", "02", "03", "04", "05", "06"]

function Stars({ count }: { count: number }) {
  const t = academyText(useOpenEnviroLanguage())

  return <span className="oe-ac-stars" aria-label={`${count} ${t.stars}`}><span aria-hidden="true">{"★".repeat(count)}<span className="oe-ac-stars-empty">{"☆".repeat(3 - count)}</span></span></span>
}
function downloadBackup(progress: AcademyProgress) {
  const blob = new Blob([encodeAcademyProgress(progress)], { type: "application/json;charset=utf-8" })
  const url = URL.createObjectURL(blob), anchor = document.createElement("a")
  try { anchor.href = url; anchor.download = "openenviro-academy-progress.json"; document.body.appendChild(anchor); anchor.click() }
  finally { anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000) }
}
function Career({ summary }: { summary: AcademyProgressSummary }) {
  useOpenEnviroLanguage();

  return <div className="oe-ac-career">
    <div className="oe-ac-rank"><div className="oe-ac-level"><small>{oeText("LEVEL")}</small><strong>{summary.level}</strong></div><div><p className="oe-ac-kicker">{oeText("YOUR ENGINEERING CAREER")}</p><h3>{oeText(summary.rank)}</h3><p>{format(summary.xp, 0)} / {format(summary.maxXp, 0)}{oeText(" attainable XP")}</p><progress max={1} value={summary.levelProgress} aria-label={oeText("Progress to next level")}/><small>{summary.xpToNextLevel === 0 ? oeText("Highest career level reached") : `${summary.xpToNextLevel} XP to next level`}</small></div></div>
    <div className="oe-ac-stats">
      <div><small>{oeText("Missions completed")}</small><strong>{summary.completedMissions}/{summary.totalMissions}</strong></div>
      <div><small>{oeText("Earned stars")}</small><strong>{summary.totalStars}/{summary.maxStars}</strong></div>
      <div><small>{oeText("Achievements")}</small><strong>{summary.achievementsUnlocked}/{summary.achievements.length}</strong></div>
      <div><small>{oeText("Recorded attempts")}</small><strong>{summary.totalAttempts}</strong></div>
    </div>
  </div>
}
function Score({ result }: { result: AcademyResult }) {
  useOpenEnviroLanguage();

  return <div className={`oe-ac-score ${result.passed ? "oe-ac-pass" : "oe-ac-fail"}`} aria-live="polite">
    <div><small>{oeText("LIVE ENGINEERING SCORE")}</small><strong>{format(result.score, 2)}<span> / 100</span></strong></div>
    <div><Stars count={result.stars}/><h3>{oeText(grades[result.grade])}</h3><p>{result.metGoals}/{result.totalGoals}{oeText(" mandatory objectives met")}</p></div>
  </div>
}
export default function EngineeringAcademy() {
  const t = academyText(useOpenEnviroLanguage())
  const [query,setQuery] = useState("")
  const [filter,setFilter] = useState<MissionFilter>("all")
  const [historyMission,setHistoryMission] = useState("all")
  const [historyOutcome,setHistoryOutcome] = useState<HistoryFilter>("all")

  const [session, setSession] = useState(createAcademySession)
  const [storage, setStorage] = useState(() => loadAcademySessionStorage(browserStorage))
  const [stale, setStale] = useState(false)
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string; area: "mission" | "storage" } | null>(null)
  const [pending, setPending] = useState<AcademyProgress | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [reading, setReading] = useState(false)
  const [allHistory, setAllHistory] = useState(false)
  const mission = useMemo(() => getAcademyMission(session.selected), [session.selected])
  const draft = session.drafts[session.selected]
  const evaluation = useMemo(() => {
    try { return { ok: true as const, feedback: getAcademyFeedback(mission.id, draft.decisions, draft.visibleHintLevel) } }
    catch (error) { return { ok: false as const, error: message(error) } }
  }, [mission.id, draft.decisions, draft.visibleHintLevel])
  const snapshot = storage.status === "ready" ? storage.snapshot : null
  const summary = useMemo(() => snapshot === null ? null : summarizeAcademyProgress(snapshot.progress), [snapshot])
  const full = (summary?.totalAttempts ?? 0) >= MAX_ACADEMY_ATTEMPTS
  const writable = snapshot !== null && !stale
  const canSubmit = writable && !full && !reading && pending === null && !confirmReset
  useEffect(() => {
    function changed(event: StorageEvent) {
      if (event.key === ACADEMY_PROGRESS_KEY || event.key === null) { setStale(true); setPending(null); setConfirmReset(false) }
    }
    window.addEventListener("storage", changed)
    return () => window.removeEventListener("storage", changed)
  }, [])
  function transition(next: (previous: AcademySession) => AcademySession) {
    try { setSession(next(session)); setNotice(null) }
    catch (error) { setNotice({ kind: "error", text: message(error), area: "mission" }) }
  }
  function reload() {
    setStorage(loadAcademySessionStorage(browserStorage)); setStale(false); setNotice(null); setPending(null); setConfirmReset(false)
  }
  function submit() {
    if (!snapshot || !canSubmit || !evaluation.ok) return
    try {
      const saved = submitAcademySession(browserStorage, snapshot, session, new Date().toISOString())
      setStorage({ status: "ready", snapshot: saved.snapshot })
      setNotice({ kind: "success", area: "mission", text: `Attempt ${saved.snapshot.progress.attempts.length} saved: ${mission.title} · ${format(saved.result.score, 2)} points · ${saved.result.passed ? "completed" : "not completed"}.` })
    } catch (error) { setNotice({ kind: "error", area: "mission", text: `Attempt not saved. ${message(error)}` }) }
  }
  function exportProgress() {
    if (!snapshot) return
    try { downloadBackup(snapshot.progress); setNotice({ kind: "success", area: "storage", text: "Academy backup download requested." }) }
    catch (error) { setNotice({ kind: "error", area: "storage", text: `Backup failed. ${message(error)}` }) }
  }
  async function readBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ""
    if (!file || !writable || reading) return
    setReading(true); setPending(null); setConfirmReset(false); setNotice(null)
    try {
      if (file.size > 2_000_000) throw new Error("Backup file exceeds the 2 MB input limit.")
      setPending(decodeAcademyProgress(await file.text()))
    } catch (error) { setNotice({ kind: "error", area: "storage", text: `Backup rejected. ${message(error)}` }) }
    finally { setReading(false) }
  }
  function replaceProgress() {
    if (!snapshot || !pending || !writable || reading) return
    try {
      const next = writeAcademyProgress(browserStorage, snapshot, pending)
      setStorage({ status: "ready", snapshot: next }); setPending(null); setAllHistory(false)
      setNotice({ kind: "success", area: "storage", text: `Backup restored. ${next.progress.attempts.length} attempts loaded.` })
    } catch (error) { setNotice({ kind: "error", area: "storage", text: `Backup not restored. ${message(error)}` }) }
  }
  function resetProgress() {
    if (!snapshot || !confirmReset || !writable || reading) return
    try {
      const next = resetAcademyProgress(browserStorage, snapshot)
      setStorage({ status: "ready", snapshot: next }); setConfirmReset(false); setAllHistory(false)
      setNotice({ kind: "success", area: "storage", text: "Academy progress reset. City scenarios were not changed." })
    } catch (error) { setNotice({ kind: "error", area: "storage", text: `Progress not reset. ${message(error)}` }) }
  }
  const feedback = evaluation.ok ? evaluation.feedback : null
  const result = feedback?.result
  const catalog = missions.map((m,i) => ({m,i,record:summary?.missions.find(x=>x.missionId===m.id)}))
  const visible = catalog.filter(({m,record}) => matchesMission([m.title,m.description,m.difficulty,oeText(m.title),oeText(m.description),oeText(m.difficulty)],query,missionStatus(record),filter))
  const activeIndex = missions.findIndex(m=>m.id===mission.id)
  const matchingHistory = summary ? filteredHistory(summary.history,historyMission,historyOutcome) : []
  const history = allHistory ? matchingHistory : matchingHistory.slice(0,10)
  const choose = (id:string) => transition(s=>selectAcademyMission(s,id))
  return <section className="calculator oe-academy" id="engineering-academy" aria-labelledby="oe-academy-title">
    <div className="oe-ac-header"><div><p className="oe-ac-kicker">{oeText("OPENENVIRO / INTERACTIVE ENGINEERING ACADEMY")}</p><h2 id="oe-academy-title">{oeText("Learn. Design. Engineer.")}</h2><p>{oeText("Six engineering missions powered by the same calculation engines as the labs. Explore decisions, check constraints, and build your engineering career.")}</p></div><a href="#oe-ac-profile">{oeText("Career & history ↓")}</a></div>
    {summary ? <Career summary={summary}/> : <p className="oe-ac-warning" role="alert">{oeText("Saved Academy progress is unavailable: ")}{storage.status === "unavailable" ? storage.message : oeText("Unknown storage error")}{oeText(". You can practice, but submissions and destructive actions are blocked. Existing data is not overwritten.")}</p>}
    {stale && <p className="oe-ac-warning" role="status">{oeText("Academy storage changed in another tab. Displayed progress is the last loaded snapshot. Reload saved progress before submitting or changing records.")}</p>}
    <nav className="oe-ac-study-nav" aria-label={t.active}><a href="#oe-ac-catalog">{t.catalog}</a><a href="#oe-ac-mission">{t.workspace}</a><a href="#oe-ac-profile">{oeText("Career & history ↓")}</a></nav>
    <div className="oe-ac-section-head" id="oe-ac-catalog"><div><p className="oe-ac-kicker">{oeText("CHOOSE A MISSION")}</p><h3>{oeText("Challenge catalog")}</h3></div><small>{oeText("All six missions are available.")}</small></div>
    <div className="oe-ac-filter-bar">
      <div><label htmlFor="oe-ac-query">{t.search}</label><input id="oe-ac-query" type="search" value={query} maxLength={240} placeholder={t.hint} onChange={e=>setQuery(e.target.value)}/></div>
      <div><label htmlFor="oe-ac-filter">{t.filter}</label><select id="oe-ac-filter" value={filter} onChange={e=>setFilter(missionFilter(e.target.value))}><option value="all">{t.all}</option><option value="new">{t.new}</option><option value="practice">{t.practice}</option><option value="completed">{t.completed}</option></select></div>
      <button type="button" className="oe-ac-secondary" data-oe-ac-action="clear" disabled={!query&&filter==="all"} onClick={()=>{setQuery("");setFilter("all")}}>{t.clear}</button>
    </div>
    <p className="oe-ac-catalog-count" role="status" data-oe-ac-count><strong>{visible.length} / {missions.length}</strong> {t.matches}</p>
    {!visible.length&&<p className="oe-ac-empty">{t.noMatches}</p>}
    <div className="oe-ac-catalog">
      {visible.map(({m,i,record}) => { const status=missionStatus(record); return <button type="button" key={m.id} className="oe-ac-mission" data-oe-ac-mission={m.id} aria-pressed={m.id === mission.id} onClick={() => choose(m.id)}><span className="oe-ac-mission-number">{icons[i]} · {oeText(m.difficulty)}</span><strong>{oeText(m.title)}</strong><span>{oeText(m.description)}</span><span className="oe-ac-status" data-state={status}>{t[status]}</span><span className="oe-ac-mission-bottom">{record&&<Stars count={record.bestStars}/>}<small>{record?.bestScore!=null?`${t.best}: ${format(record.bestScore,2)}`:""}</small></span></button> })}
    </div>
    <div className="oe-ac-active-strip" data-oe-ac-active={mission.id}>
      <div><small>{t.active} · {activeIndex+1} / {missions.length}</small><strong>{oeText(mission.title)}</strong>{!visible.some(x=>x.m.id===mission.id)&&<p>{t.hidden}</p>}</div>
      <div className="oe-ac-actions"><button type="button" className="oe-ac-secondary" data-oe-ac-action="previous" disabled={activeIndex===0} onClick={()=>choose(missions[activeIndex-1].id)}>{t.previous}</button><button type="button" className="oe-ac-secondary" data-oe-ac-action="next" disabled={activeIndex===missions.length-1} onClick={()=>choose(missions[activeIndex+1].id)}>{t.next}</button></div>
    </div>
    <div className="oe-ac-workspace" id="oe-ac-mission">
      <div className="oe-ac-panel">
        <p className="oe-ac-kicker">{oeText("MISSION ")}{String(missions.findIndex(m => m.id === mission.id) + 1).padStart(2, "0")} / {oeText(mission.difficulty)}</p><h3>{oeText(mission.title)}</h3><p>{oeText(mission.description)}</p>
        <details><summary>{oeText("Engineering assumptions")}</summary><ul>{mission.assumptions.map(a => <li key={a}>{oeText(a)}</li>)}</ul></details>
        <h4>{oeText("Design decisions")}</h4>
        {mission.decisions.map(d => <div className="oe-ac-control" key={d.key}><label htmlFor={`oe-ac-${d.key}`}>{oeText(d.label)}<output htmlFor={`oe-ac-${d.key}`}>{measure(draft.decisions[d.key], d.unit)}</output></label><div className="oe-ac-precision"><button type="button" className="oe-ac-secondary" data-oe-ac-step="down" aria-label={`${t.decrease}: ${oeText(d.label)}`} disabled={steppedDecision(draft.decisions[d.key],d.min,d.max,d.step,-1)===draft.decisions[d.key]} onClick={()=>transition(s=>editAcademyDecision(s,d.key,steppedDecision(s.drafts[s.selected].decisions[d.key],d.min,d.max,d.step,-1)))}>−</button><input id={`oe-ac-${d.key}`} type="range" min={d.min} max={d.max} step={d.step} value={draft.decisions[d.key]} onChange={e => transition(s => editAcademyDecision(s, d.key, Number(e.target.value)))}/><button type="button" className="oe-ac-secondary" data-oe-ac-step="up" aria-label={`${t.increase}: ${oeText(d.label)}`} disabled={steppedDecision(draft.decisions[d.key],d.min,d.max,d.step,1)===draft.decisions[d.key]} onClick={()=>transition(s=>editAcademyDecision(s,d.key,steppedDecision(s.drafts[s.selected].decisions[d.key],d.min,d.max,d.step,1)))}>+</button></div><div className="oe-ac-range"><small>{measure(d.min, d.unit)}</small><small>{t.step}: {measure(d.step,d.unit)}</small><small>{measure(d.max, d.unit)}</small></div></div>)}
        <div className="oe-ac-actions"><button type="button" className="oe-ac-primary" data-oe-ac-action="submit" disabled={!canSubmit || !evaluation.ok} onClick={submit}>{oeText("Submit engineering solution")}</button><button type="button" className="oe-ac-secondary" data-oe-ac-action="restart" onClick={() => transition(restartAcademyMission)}>{oeText("Restart mission")}</button></div>
        <small>{oeText("Only Submit saves an attempt. Restart clears this mission's draft and hints, not recorded progress.")}</small>
        {full && <p className="oe-ac-warning">{oeText("History limit reached (")}{MAX_ACADEMY_ATTEMPTS}{oeText("). Export a backup before resetting progress. Practice remains available.")}</p>}
        {notice?.area === "mission" && <p className={notice.kind === "error" ? "oe-ac-warning" : "oe-ac-success"} role={notice.kind === "error" ? "alert" : "status"}>{notice.text}</p>}
      </div>
      <div className="oe-ac-panel">
        {result ? <><Score result={result}/><h4>{oeText("Mandatory objectives")}</h4><div className="oe-ac-goals">{result.goals.map(g => <article key={g.id} className={`oe-ac-goal ${g.status === "met" ? "oe-ac-goal-met" : ""}`}><div><strong>{oeText(g.label)}</strong><span>{g.status === "met" ? oeText("✓ Met") : g.status === "unavailable" ? oeText("Unavailable") : oeText("Not met")}</span></div><div><small>{oeText("Target: ")}{g.operator === "at-most" ? "≤" : "≥"} {measure(g.target, g.unit)}</small><strong>{measure(g.actual, g.unit)}</strong></div><p>{feedback?.goals.find(f => f.id === g.id)?.explanation ?? g.explanation}</p></article>)}</div>
          <details><summary>{oeText("Score breakdown & quality bonuses")}</summary><p>{oeText("Mandatory objectives: ")}{format(result.goals.reduce((s, g) => s + g.points, 0), 2)}{oeText(" / 60 points. Quality bonuses unlock only when all mandatory objectives are met.")}</p>{result.bonuses.map(b => <div className="oe-ac-line" key={b.id}><span>{oeText(b.label)}{!b.eligible && <small>{oeText(" · locked")}</small>}</span><strong>{format(b.points, 2)} / {b.maximumPoints}</strong></div>)}</details>
          <details><summary>{oeText("Engineering metrics")}</summary>{Object.entries(result.metrics).map(([key, metric]) => <div className="oe-ac-line" key={key}><span>{oeText(metric.label)}</span><strong>{measure(metric.value, metric.unit)}</strong></div>)}</details>
        </> : <p role="alert" className="oe-ac-warning">{oeText("Calculation failed: ")}{evaluation.ok ? oeText("Result unavailable") : evaluation.error}</p>}
      </div>
    </div>
    <div className="oe-ac-mentor oe-ac-panel"><p className="oe-ac-kicker">{oeText("ENGINEERING MENTOR")}</p><h3>{oeText("Understand your design")}</h3><p>{oeText("Reveal up to three levels of help. Hints are not penalized. Changing a decision hides previous explanations but remembers the highest hint level used for this draft.")}</p>
      {feedback?.hints.map(h => <article className="oe-ac-hint" key={h.level}><small>{oeText("HINT ")}{h.level} / {oeText(h.title)}</small><p>{oeText(h.message)}</p></article>)}
      {feedback?.workedExample && <div className="oe-ac-hint"><h4>{oeText("Verified example")}</h4>{mission.decisions.map(d => <div className="oe-ac-line" key={d.key}><span>{oeText(d.label)}</span><strong>{measure(feedback.workedExample!.decisions[d.key], d.unit)}</strong></div>)}<p>{format(feedback.workedExample.score, 2)}{oeText(" points · ")}{feedback.workedExample.metGoals}/{feedback.workedExample.totalGoals}{oeText(" objectives · ")}<Stars count={feedback.workedExample.stars}/></p><button type="button" className="oe-ac-secondary" data-oe-ac-action="example" onClick={() => transition(applyAcademyExample)}>{oeText("Try example solution")}</button></div>}
      <div className="oe-ac-actions"><button type="button" className="oe-ac-secondary" data-oe-ac-action="hint" disabled={draft.visibleHintLevel >= 3 || !evaluation.ok} onClick={() => transition(revealAcademyHint)}>{draft.visibleHintLevel >= 3 ? oeText("All hints revealed") : `Reveal hint ${draft.visibleHintLevel + 1}`}</button><small>{oeText("Highest hint level used: ")}{draft.hintLevel}/3</small></div>
    </div>
    <div id="oe-ac-profile" className="oe-ac-profile"><div className="oe-ac-section-head"><div><p className="oe-ac-kicker">{oeText("YOUR RECORD")}</p><h3>{oeText("Achievements & mission history")}</h3></div><small>{oeText("Stored on this browser profile only.")}</small></div>
      {summary && <><div className="oe-ac-achievements">{summary.achievements.map(a => <article className={a.unlocked ? "oe-ac-achievement oe-ac-unlocked" : "oe-ac-achievement"} key={a.id}><span className="oe-ac-achievement-mark" aria-hidden="true">{a.unlocked ? "★" : "◇"}</span><div><strong>{oeText(a.title)}</strong><p>{oeText(a.description)}</p><small>{a.unlocked ? `Unlocked at attempt ${a.unlockedAtAttempt}` : oeText("Locked")}</small></div></article>)}</div>
        <div className="oe-ac-panel"><h4>{oeText("Mission history")}</h4><p className="oe-ac-saved-note">{t.recorded}</p>
          <div className="oe-ac-filter-bar oe-ac-history-filter"><div><label htmlFor="oe-ac-history-mission">{t.historyMission}</label><select id="oe-ac-history-mission" value={historyMission} onChange={e=>{setHistoryMission(e.target.value);setAllHistory(false)}}><option value="all">{t.all}</option>{missions.map(m=><option key={m.id} value={m.id}>{oeText(m.title)}</option>)}</select></div><div><label htmlFor="oe-ac-history-outcome">{t.historyOutcome}</label><select id="oe-ac-history-outcome" value={historyOutcome} onChange={e=>{setHistoryOutcome(historyFilter(e.target.value));setAllHistory(false)}}><option value="all">{t.allAttempts}</option><option value="completed">{t.completed}</option><option value="incomplete">{t.incomplete}</option></select></div></div>
          <p role="status" className="oe-ac-catalog-count" data-oe-ac-history-count>{history.length} / {matchingHistory.length} · {t.attemptsShown}</p>{history.length === 0 ? <p>{summary.totalAttempts===0?oeText("No submissions yet. Choose a mission and submit your first solution."):t.noHistory}</p> : <><div className="oe-ac-history">{history.map(a => <details key={a.attemptNumber} data-oe-ac-attempt={a.attemptNumber}><summary><span>#{a.attemptNumber} · {oeText(missions.find(m => m.id === a.missionId)?.title)}</span><span>{format(a.score, 2)}{oeText(" pts · ")}{a.passed ? oeText("Completed") : oeText("Incomplete")} <Stars count={a.stars}/></span></summary><p>{new Date(a.submittedAt).toLocaleString(oeLocale())}{oeText(" · Highest hint level ")}{a.hintLevel}/3</p>{getAcademyMission(a.missionId).decisions.map(d => <div key={d.key} className="oe-ac-line"><span>{oeText(d.label)}</span><strong>{measure(a.decisions[d.key], d.unit)}</strong></div>)}</details>)}</div>{matchingHistory.length > 10 && <button type="button" className="oe-ac-secondary" onClick={() => setAllHistory(v => !v)}>{allHistory ? t.showLatest : t.showAll}</button>}</>}</div></>}
      <div className="oe-ac-panel"><h4>{oeText("Progress storage")}</h4><p>{oeText("Back up your Academy attempts as JSON. Restoring a backup replaces the Academy record; it never changes saved city scenarios. Local data can be cleared by browser settings.")}</p><div className="oe-ac-actions"><button type="button" className="oe-ac-secondary" data-oe-ac-action="reload" onClick={reload} disabled={reading}>{oeText("Reload saved progress")}</button><button type="button" className="oe-ac-secondary" data-oe-ac-action="backup" disabled={!snapshot} onClick={exportProgress}>{oeText("Export backup")}</button><button type="button" className="oe-ac-danger" data-oe-ac-action="reset-request" disabled={!writable || reading || pending !== null} onClick={() => setConfirmReset(true)}>{oeText("Reset progress…")}</button></div>
        <label className="oe-ac-file" htmlFor="oe-ac-backup">{oeText("Restore backup (JSON)")}</label><input id="oe-ac-backup" type="file" accept=".json,application/json" disabled={!writable || reading || confirmReset} onChange={readBackup}/>
        {reading && <p role="status">{oeText("Validating backup…")}</p>}
        {pending && <div className="oe-ac-warning"><p>{oeText("Replace the current Academy history with ")}{pending.attempts.length}{oeText(" attempts from this backup? Export the existing record first if you need it.")}</p><div className="oe-ac-actions"><button type="button" className="oe-ac-danger" data-oe-ac-action="restore" disabled={!writable} onClick={replaceProgress}>{oeText("Confirm replacement")}</button><button type="button" className="oe-ac-secondary" onClick={() => setPending(null)}>{oeText("Cancel")}</button></div></div>}
        {confirmReset && <div className="oe-ac-warning"><p>{oeText("Delete all recorded Academy attempts, stars, XP and achievements? This cannot be undone without a backup.")}</p><div className="oe-ac-actions"><button type="button" className="oe-ac-danger" data-oe-ac-action="reset-confirm" disabled={!writable} onClick={resetProgress}>{oeText("Confirm reset")}</button><button type="button" className="oe-ac-secondary" onClick={() => setConfirmReset(false)}>{oeText("Cancel")}</button></div></div>}
        {notice?.area === "storage" && <p role={notice.kind === "error" ? "alert" : "status"} className={notice.kind === "error" ? "oe-ac-warning" : "oe-ac-success"}>{notice.text}</p>}
      </div>
    </div>
    <p className="oe-ac-footnote">{oeText("Educational training limits and reference assumptions, not facility permits, professional certification, or an engineering design approval. Scores and progression are local learning records.")}</p>
  </section>
}
