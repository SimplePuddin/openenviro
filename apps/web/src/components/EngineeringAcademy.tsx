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

const missions = listAcademyMissions()
const browserStorage: AcademyProgressStorage = {
  getItem: key => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
}
const format = (value: number | null, digits = 3) => value === null ? "Unavailable" : value.toLocaleString("en-US", { maximumFractionDigits: digits })
const unit = (value: string) => value === "m3" ? "m³" : value === "t CH4" ? "t CH₄" : value === "tCO2e" ? "tCO₂e" : value
const measure = (value: number | null, units: string) => value === null ? "Unavailable" : `${format(value)}${units ? ` ${unit(units)}` : ""}`
const message = (error: unknown) => error instanceof Error ? error.message : String(error)
const grades = { incomplete: "Mission incomplete", completed: "Mission completed", advanced: "Advanced solution", excellence: "Engineering excellence" }
const icons = ["01", "02", "03", "04", "05", "06"]

function Stars({ count }: { count: number }) {
  return <span className="oe-ac-stars" aria-label={`${count} of 3 stars`}><span aria-hidden="true">{"★".repeat(count)}<span className="oe-ac-stars-empty">{"☆".repeat(3 - count)}</span></span></span>
}
function downloadBackup(progress: AcademyProgress) {
  const blob = new Blob([encodeAcademyProgress(progress)], { type: "application/json;charset=utf-8" })
  const url = URL.createObjectURL(blob), anchor = document.createElement("a")
  try { anchor.href = url; anchor.download = "openenviro-academy-progress.json"; document.body.appendChild(anchor); anchor.click() }
  finally { anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000) }
}
function Career({ summary }: { summary: AcademyProgressSummary }) {
  return <div className="oe-ac-career">
    <div className="oe-ac-rank"><div className="oe-ac-level"><small>LEVEL</small><strong>{summary.level}</strong></div><div><p className="oe-ac-kicker">YOUR ENGINEERING CAREER</p><h3>{summary.rank}</h3><p>{format(summary.xp, 0)} / {format(summary.maxXp, 0)} attainable XP</p><progress max={1} value={summary.levelProgress} aria-label="Progress to next level"/><small>{summary.xpToNextLevel === 0 ? "Highest career level reached" : `${summary.xpToNextLevel} XP to next level`}</small></div></div>
    <div className="oe-ac-stats">
      <div><small>Missions completed</small><strong>{summary.completedMissions}/{summary.totalMissions}</strong></div>
      <div><small>Earned stars</small><strong>{summary.totalStars}/{summary.maxStars}</strong></div>
      <div><small>Achievements</small><strong>{summary.achievementsUnlocked}/{summary.achievements.length}</strong></div>
      <div><small>Recorded attempts</small><strong>{summary.totalAttempts}</strong></div>
    </div>
  </div>
}
function Score({ result }: { result: AcademyResult }) {
  return <div className={`oe-ac-score ${result.passed ? "oe-ac-pass" : "oe-ac-fail"}`} aria-live="polite">
    <div><small>LIVE ENGINEERING SCORE</small><strong>{format(result.score, 2)}<span> / 100</span></strong></div>
    <div><Stars count={result.stars}/><h3>{grades[result.grade]}</h3><p>{result.metGoals}/{result.totalGoals} mandatory objectives met</p></div>
  </div>
}
export default function EngineeringAcademy() {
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
  const history = summary ? (allHistory ? [...summary.history] : summary.history.slice(-10)).reverse() : []
  return <section className="calculator oe-academy" id="engineering-academy" aria-labelledby="oe-academy-title">
    <div className="oe-ac-header"><div><p className="oe-ac-kicker">OPENENVIRO / INTERACTIVE ENGINEERING ACADEMY</p><h2 id="oe-academy-title">Learn. Design. Engineer.</h2><p>Six engineering missions powered by the same calculation engines as the labs. Explore decisions, check constraints, and build your engineering career.</p></div><a href="#oe-ac-profile">Career &amp; history ↓</a></div>
    {summary ? <Career summary={summary}/> : <p className="oe-ac-warning" role="alert">Saved Academy progress is unavailable: {storage.status === "unavailable" ? storage.message : "Unknown storage error"}. You can practice, but submissions and destructive actions are blocked. Existing data is not overwritten.</p>}
    {stale && <p className="oe-ac-warning" role="status">Academy storage changed in another tab. Displayed progress is the last loaded snapshot. Reload saved progress before submitting or changing records.</p>}
    <div className="oe-ac-section-head"><div><p className="oe-ac-kicker">CHOOSE A MISSION</p><h3>Challenge catalog</h3></div><small>All six missions are available.</small></div>
    <div className="oe-ac-catalog">
      {missions.map((m, i) => { const record = summary?.missions.find(x => x.missionId === m.id); return <button type="button" key={m.id} className="oe-ac-mission" aria-pressed={m.id === mission.id} onClick={() => transition(s => selectAcademyMission(s, m.id))}><span className="oe-ac-mission-number">{icons[i]} · {m.difficulty}</span><strong>{m.title}</strong><span>{m.description}</span><span className="oe-ac-mission-bottom"><Stars count={record?.bestStars ?? 0}/><small>{summary === null ? "Progress unavailable" : record?.bestScore == null ? "Not attempted" : `Best: ${format(record.bestScore, 2)}`}</small></span></button> })}
    </div>
    <div className="oe-ac-workspace" id="oe-ac-mission">
      <div className="oe-ac-panel">
        <p className="oe-ac-kicker">MISSION {String(missions.findIndex(m => m.id === mission.id) + 1).padStart(2, "0")} / {mission.difficulty}</p><h3>{mission.title}</h3><p>{mission.description}</p>
        <details><summary>Engineering assumptions</summary><ul>{mission.assumptions.map(a => <li key={a}>{a}</li>)}</ul></details>
        <h4>Design decisions</h4>
        {mission.decisions.map(d => <div className="oe-ac-control" key={d.key}><label htmlFor={`oe-ac-${d.key}`}>{d.label}<output htmlFor={`oe-ac-${d.key}`}>{measure(draft.decisions[d.key], d.unit)}</output></label><input id={`oe-ac-${d.key}`} type="range" min={d.min} max={d.max} step={d.step} value={draft.decisions[d.key]} onChange={e => transition(s => editAcademyDecision(s, d.key, Number(e.target.value)))}/><div className="oe-ac-range"><small>{measure(d.min, d.unit)}</small><small>{measure(d.max, d.unit)}</small></div></div>)}
        <div className="oe-ac-actions"><button type="button" className="oe-ac-primary" disabled={!canSubmit || !evaluation.ok} onClick={submit}>Submit engineering solution</button><button type="button" className="oe-ac-secondary" onClick={() => transition(restartAcademyMission)}>Restart mission</button></div>
        <small>Only Submit saves an attempt. Restart clears this mission's draft and hints, not recorded progress.</small>
        {full && <p className="oe-ac-warning">History limit reached ({MAX_ACADEMY_ATTEMPTS}). Export a backup before resetting progress. Practice remains available.</p>}
        {notice?.area === "mission" && <p className={notice.kind === "error" ? "oe-ac-warning" : "oe-ac-success"} role={notice.kind === "error" ? "alert" : "status"}>{notice.text}</p>}
      </div>
      <div className="oe-ac-panel">
        {result ? <><Score result={result}/><h4>Mandatory objectives</h4><div className="oe-ac-goals">{result.goals.map(g => <article key={g.id} className={`oe-ac-goal ${g.status === "met" ? "oe-ac-goal-met" : ""}`}><div><strong>{g.label}</strong><span>{g.status === "met" ? "✓ Met" : g.status === "unavailable" ? "Unavailable" : "Not met"}</span></div><div><small>Target: {g.operator === "at-most" ? "≤" : "≥"} {measure(g.target, g.unit)}</small><strong>{measure(g.actual, g.unit)}</strong></div><p>{feedback?.goals.find(f => f.id === g.id)?.explanation ?? g.explanation}</p></article>)}</div>
          <details><summary>Score breakdown &amp; quality bonuses</summary><p>Mandatory objectives: {format(result.goals.reduce((s, g) => s + g.points, 0), 2)} / 60 points. Quality bonuses unlock only when all mandatory objectives are met.</p>{result.bonuses.map(b => <div className="oe-ac-line" key={b.id}><span>{b.label}{!b.eligible && <small> · locked</small>}</span><strong>{format(b.points, 2)} / {b.maximumPoints}</strong></div>)}</details>
          <details><summary>Engineering metrics</summary>{Object.entries(result.metrics).map(([key, metric]) => <div className="oe-ac-line" key={key}><span>{metric.label}</span><strong>{measure(metric.value, metric.unit)}</strong></div>)}</details>
        </> : <p role="alert" className="oe-ac-warning">Calculation failed: {evaluation.ok ? "Result unavailable" : evaluation.error}</p>}
      </div>
    </div>
    <div className="oe-ac-mentor oe-ac-panel"><p className="oe-ac-kicker">ENGINEERING MENTOR</p><h3>Understand your design</h3><p>Reveal up to three levels of help. Hints are not penalized. Changing a decision hides previous explanations but remembers the highest hint level used for this draft.</p>
      {feedback?.hints.map(h => <article className="oe-ac-hint" key={h.level}><small>HINT {h.level} / {h.title}</small><p>{h.message}</p></article>)}
      {feedback?.workedExample && <div className="oe-ac-hint"><h4>Verified example</h4>{mission.decisions.map(d => <div className="oe-ac-line" key={d.key}><span>{d.label}</span><strong>{measure(feedback.workedExample!.decisions[d.key], d.unit)}</strong></div>)}<p>{format(feedback.workedExample.score, 2)} points · {feedback.workedExample.metGoals}/{feedback.workedExample.totalGoals} objectives · <Stars count={feedback.workedExample.stars}/></p><button type="button" className="oe-ac-secondary" onClick={() => transition(applyAcademyExample)}>Try example solution</button></div>}
      <div className="oe-ac-actions"><button type="button" className="oe-ac-secondary" disabled={draft.visibleHintLevel >= 3 || !evaluation.ok} onClick={() => transition(revealAcademyHint)}>{draft.visibleHintLevel >= 3 ? "All hints revealed" : `Reveal hint ${draft.visibleHintLevel + 1}`}</button><small>Highest hint level used: {draft.hintLevel}/3</small></div>
    </div>
    <div id="oe-ac-profile" className="oe-ac-profile"><div className="oe-ac-section-head"><div><p className="oe-ac-kicker">YOUR RECORD</p><h3>Achievements &amp; mission history</h3></div><small>Stored on this browser profile only.</small></div>
      {summary && <><div className="oe-ac-achievements">{summary.achievements.map(a => <article className={a.unlocked ? "oe-ac-achievement oe-ac-unlocked" : "oe-ac-achievement"} key={a.id}><span className="oe-ac-achievement-mark" aria-hidden="true">{a.unlocked ? "★" : "◇"}</span><div><strong>{a.title}</strong><p>{a.description}</p><small>{a.unlocked ? `Unlocked at attempt ${a.unlockedAtAttempt}` : "Locked"}</small></div></article>)}</div>
        <div className="oe-ac-panel"><h4>Mission history</h4>{history.length === 0 ? <p>No submissions yet. Choose a mission and submit your first solution.</p> : <><div className="oe-ac-history">{history.map(a => <details key={a.attemptNumber}><summary><span>#{a.attemptNumber} · {missions.find(m => m.id === a.missionId)?.title}</span><span>{format(a.score, 2)} pts · {a.passed ? "Completed" : "Incomplete"} <Stars count={a.stars}/></span></summary><p>{new Date(a.submittedAt).toLocaleString()} · Highest hint level {a.hintLevel}/3</p>{getAcademyMission(a.missionId).decisions.map(d => <div key={d.key} className="oe-ac-line"><span>{d.label}</span><strong>{measure(a.decisions[d.key], d.unit)}</strong></div>)}</details>)}</div>{summary.totalAttempts > 10 && <button type="button" className="oe-ac-secondary" onClick={() => setAllHistory(v => !v)}>{allHistory ? "Show latest 10 attempts" : `Show all ${summary.totalAttempts} attempts`}</button>}</>}</div></>}
      <div className="oe-ac-panel"><h4>Progress storage</h4><p>Back up your Academy attempts as JSON. Restoring a backup replaces the Academy record; it never changes saved city scenarios. Local data can be cleared by browser settings.</p><div className="oe-ac-actions"><button type="button" className="oe-ac-secondary" onClick={reload} disabled={reading}>Reload saved progress</button><button type="button" className="oe-ac-secondary" disabled={!snapshot} onClick={exportProgress}>Export backup</button><button type="button" className="oe-ac-danger" disabled={!writable || reading || pending !== null} onClick={() => setConfirmReset(true)}>Reset progress…</button></div>
        <label className="oe-ac-file" htmlFor="oe-ac-backup">Restore backup (JSON)</label><input id="oe-ac-backup" type="file" accept=".json,application/json" disabled={!writable || reading || confirmReset} onChange={readBackup}/>
        {reading && <p role="status">Validating backup…</p>}
        {pending && <div className="oe-ac-warning"><p>Replace the current Academy history with {pending.attempts.length} attempts from this backup? Export the existing record first if you need it.</p><div className="oe-ac-actions"><button type="button" className="oe-ac-danger" disabled={!writable} onClick={replaceProgress}>Confirm replacement</button><button type="button" className="oe-ac-secondary" onClick={() => setPending(null)}>Cancel</button></div></div>}
        {confirmReset && <div className="oe-ac-warning"><p>Delete all recorded Academy attempts, stars, XP and achievements? This cannot be undone without a backup.</p><div className="oe-ac-actions"><button type="button" className="oe-ac-danger" disabled={!writable} onClick={resetProgress}>Confirm reset</button><button type="button" className="oe-ac-secondary" onClick={() => setConfirmReset(false)}>Cancel</button></div></div>}
        {notice?.area === "storage" && <p role={notice.kind === "error" ? "alert" : "status"} className={notice.kind === "error" ? "oe-ac-warning" : "oe-ac-success"}>{notice.text}</p>}
      </div>
    </div>
    <p className="oe-ac-footnote">Educational training limits and reference assumptions, not facility permits, professional certification, or an engineering design approval. Scores and progression are local learning records.</p>
  </section>
}
