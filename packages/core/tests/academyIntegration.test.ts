/** M13.07: headless integration of catalog, mentor, session, persistence and city library.
 * The real browser UI is covered by docs/M13_ACADEMY_VALIDATION.md, not by these tests.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACADEMY_CATALOG_VERSION, createAcademyDraft, listAcademyMissions, getAcademyFeedback, evaluateAcademyMission, type AcademyMissionId, type AcademyDecisions } from '../src/academyCatalog.ts';
import { ACADEMY_PROGRESS_KEY, ACADEMY_MAX_XP, MAX_ACADEMY_ATTEMPTS, decodeAcademyProgress, encodeAcademyProgress, emptyAcademyProgress, readAcademyProgress, resetAcademyProgress, summarizeAcademyProgress, writeAcademyProgress, type AcademyProgressSnapshot, type AcademyProgressStorage } from '../src/academyProgress.ts';
import { createAcademySession, selectAcademyMission, editAcademyDecision, revealAcademyHint, applyAcademyExample, restartAcademyMission, loadAcademySessionStorage, submitAcademySession, type AcademySession } from '../src/academySession.ts';
import { SCENARIO_LIBRARY_KEY, readScenarioLibrary, writeScenarioLibrary, saveCityScenario, loadSavedCityScenario } from '../src/scenarioLibrary.ts';
import { sakaryaCityScenario } from '../src/cityScenario.ts';
import { applyCityScenario, createCityWorkspace, cityConnections, setCityWorkspaceMode } from '../src/cityWorkspace.ts';
import { createEngineeringExport, encodeEngineeringJson } from '../src/dataExport.ts';

const at = (i=0) => new Date(Date.UTC(2026,11,5,14,0,i)).toISOString();
const missions = listAcademyMissions();
const save: AcademyMissionId = 'save-the-city';
class SharedStorage implements AcademyProgressStorage {
  values = new Map<string,string>();
  writes: string[] = [];
  failWrite = false;
  failRead = false;
  getItem(key:string) { if(this.failRead) throw Error('storage blocked'); return this.values.get(key) ?? null; }
  setItem(key:string,value:string) { if(this.failWrite) throw Error('storage quota'); this.values.set(key,value); this.writes.push(key); }
}
function select(id:AcademyMissionId, session=createAcademySession()) { return selectAcademyMission(session,id); }
function decisions(session:AcademySession) { return session.drafts[session.selected].decisions; }
function enter(session:AcademySession, values:AcademyDecisions) {
  for(const [key,value] of Object.entries(values)) session=editAcademyDecision(session,key,value);
  return session;
}
function revealAll(session:AcademySession) { return revealAcademyHint(revealAcademyHint(revealAcademyHint(session))); }
function submit(storage:SharedStorage,session:AcademySession,i=0,previous=readAcademyProgress(storage)) { return submitAcademySession(storage,previous,session,at(i)); }
function summary(snapshot:AcademyProgressSnapshot) { return summarizeAcademyProgress(snapshot.progress); }
function reload(storage:SharedStorage) { const a=loadAcademySessionStorage(storage); if(a.status!=='ready') throw Error(a.message); return a.snapshot; }
function graduate(storage:SharedStorage) {
  let snapshot=readAcademyProgress(storage),session=createAcademySession();
  for(const [i,m] of missions.entries()) {
    session=enter(select(m.id,session),m.example);
    snapshot=submit(storage,session,i+2,snapshot).snapshot;
  }
  return snapshot;
}
function cityFixture(storage:SharedStorage) {
  const ref=sakaryaCityScenario();
  const custom={...ref, name:'Independent city alternative', city:{name:'Izmir',country:'Turkiye'}, projection:{...ref.projection,recyclingFraction:.65,compostFractionOfResidual:.7,compostRejectFraction:.1}};
  const original=readScenarioLibrary(storage);
  const library=saveCityScenario(saveCityScenario(original.library,ref,'ref','Reference',at()),custom,'custom','Alternative',at(1));
  const snapshot=writeScenarioLibrary(storage,original,library);
  const scenario=loadSavedCityScenario(snapshot.library,'custom');
  const workspace=setCityWorkspaceMode(createCityWorkspace(scenario),'connected');
  return {snapshot,scenario,workspace,connections:cityConnections(workspace),exportJson:encodeEngineeringJson(createEngineeringExport(scenario))};
}

for(const m of missions) {
  test(`${m.id}: unsuccessful submission, improvement and reload preserve the full history`,()=>{
    const st=new SharedStorage(),draft=select(m.id);
    const failed=submit(st,draft);
    assert.equal(failed.result.passed,false);
    assert.equal(summary(failed.snapshot).xp,0);
    const solved=enter(draft,m.example),passed=submit(st,solved,1,failed.snapshot);
    assert.deepEqual(passed.result,evaluateAcademyMission(m.id,m.example));
    const loaded=reload(st),s=summary(loaded);
    assert.deepEqual(loaded,passed.snapshot);
    assert.equal(s.totalAttempts,2);assert.equal(s.completedMissions,1);assert.equal(s.totalStars,3);
    assert.equal(s.xp,100+Math.floor(passed.result.score));
    assert.deepEqual(s.history.map(a=>a.passed),[false,true]);
    assert.deepEqual(s.history[1].decisions,m.example);
    assert.equal(s.missions.find(a=>a.missionId===m.id)?.bestAttemptNumber,2);
    assert.equal(s.achievements.find(a=>a.id==='first-engineer')?.unlockedAtAttempt,2);
  });
  test(`${m.id}: mentor example, manual replay and reload produce identical grades`,()=>{
    const st=new SharedStorage(),revealed=revealAll(select(m.id));
    const feedback=getAcademyFeedback(m.id,decisions(revealed),3),example=feedback.workedExample;
    assert.ok(example?.passed);
    const guided=applyAcademyExample(revealed);
    assert.deepEqual(decisions(guided),example.decisions);
    assert.equal(st.writes.length,0);
    const a=submit(st,guided),manual=enter(select(m.id),example.decisions),b=submit(st,manual,1,a.snapshot);
    assert.deepEqual(a.result,b.result);
    const s=summary(reload(st));
    assert.deepEqual(s.history.map(h=>h.hintLevel),[3,0]);
    assert.deepEqual(s.history.map(h=>h.score),[example.score,example.score]);
    assert.equal(s.xp,100+Math.floor(example.score));
    assert.equal(s.totalStars,example.stars);assert.equal(s.totalAttempts,2);
  });
  test(`${m.id}: switching and restarting drafts cannot change a committed attempt`,()=>{
    const st=new SharedStorage(),chosen=enter(select(m.id),m.example),saved=submit(st,chosen);
    const other=missions.find(x=>x.id!==m.id)!;
    let session=select(other.id,chosen);
    session=enter(session,other.example);session=revealAcademyHint(session);
    session=select(m.id,session);
    assert.deepEqual(decisions(session),m.example);
    session=restartAcademyMission(session);
    assert.deepEqual(decisions(session),createAcademyDraft(m.id));
    assert.deepEqual(decisions(select(other.id,session)),other.example);
    assert.equal(st.writes.length,1);
    assert.deepEqual(reload(st),saved.snapshot);
    assert.deepEqual(summary(reload(st)).history[0].decisions,m.example);
  });
}

test('Full Academy journey earns all 9 achievements, 18 stars and 1184 XP',()=>{
  const st=new SharedStorage();submit(st,select(save),0);submit(st,select(save),1);
  const completed=graduate(st),s=summary(reload(st));
  assert.deepEqual(reload(st),completed);assert.equal(s.totalAttempts,8);assert.equal(s.successfulAttempts,6);
  assert.equal(s.completedMissions,6);assert.equal(s.totalStars,18);assert.equal(s.achievementsUnlocked,9);
  assert.equal(s.xp,1184);assert.equal(s.xp,ACADEMY_MAX_XP);assert.equal(s.level,7);assert.equal(s.rank,'Academy Fellow');
  assert.equal(s.totalBestScore,584.09);assert.equal(s.xpToNextLevel,0);
  assert.equal(s.achievements.find(a=>a.id==='persistent-engineer')?.unlockedAtAttempt,3);
  assert.equal(s.achievements.find(a=>a.id==='academy-graduate')?.unlockedAtAttempt,8);
});
test('Replaying all six best solutions cannot increase the completed career XP or stars',()=>{
  const st=new SharedStorage(),a=summary(graduate(st)),b=summary(graduate(st));
  assert.equal(b.totalAttempts,12);assert.equal(b.successfulAttempts,12);
  assert.equal(b.xp,a.xp);assert.equal(b.totalStars,a.totalStars);assert.equal(b.totalBestScore,a.totalBestScore);
  assert.deepEqual(b.achievements,a.achievements);assert.equal(b.completedMissions,6);
});
test('Later failure remains in history without removing earned stars, XP or achievements',()=>{
  const st=new SharedStorage(),a=summary(graduate(st));submit(st,select(save),10);
  const b=summary(reload(st));assert.equal(b.totalAttempts,7);assert.equal(b.history[6].passed,false);
  assert.equal(b.xp,a.xp);assert.equal(b.totalStars,a.totalStars);assert.deepEqual(b.achievements,a.achievements);
});
test('Career progress is independent of the order of completed missions',()=>{
  const a=new SharedStorage(),b=new SharedStorage(),s=summary(graduate(a));
  for(const [i,m] of [...missions].reverse().entries())submit(b,enter(select(m.id),m.example),i);
  const t=summary(reload(b));for(const key of ['totalBestScore','totalStars','xp','level','rank','completedMissions','achievementsUnlocked'] as const)assert.equal(s[key],t[key]);
  assert.deepEqual(t.history.map(h=>h.missionId),[...missions].reverse().map(m=>m.id));
});
test('Personal best increases only by the score improvement, not another completion bonus',()=>{
  const st=new SharedStorage();const first=submit(st,enter(select(save),{recyclingPercent:50,compostingPercent:60}));
  const second=submit(st,enter(select(save),{recyclingPercent:55,compostingPercent:65}),1);
  assert.equal(first.result.passed,true);assert.equal(second.result.score,100);
  const a=summary(first.snapshot),b=summary(second.snapshot);
  assert.equal(a.xp,173);assert.equal(b.xp,200);assert.equal(b.xp-a.xp,27);assert.equal(b.totalStars,3);assert.equal(b.completedMissions,1);
});
test('Fresh browser profile restores a portable backup and reconstructs the identical career',()=>{
  const a=new SharedStorage(),b=new SharedStorage();submit(a,select(save));submit(a,select(save),1);
  const old=graduate(a),raw=encodeAcademyProgress(old.progress);
  const restored=writeAcademyProgress(b,reload(b),decodeAcademyProgress('\uFEFF'+raw));
  assert.deepEqual(restored.progress,old.progress);assert.deepEqual(summary(reload(b)),summary(old));
  assert.equal(reload(b).progress.catalogVersion,ACADEMY_CATALOG_VERSION);
  assert.doesNotMatch(raw,/"(?:score|xp|stars|passed|achievements)"/);
});
test('After reset, restore reconstructs all achievements and allows a new submission',()=>{
  const st=new SharedStorage();submit(st,select(save));submit(st,select(save),1);const completed=graduate(st),backup=encodeAcademyProgress(completed.progress);
  const cleared=resetAcademyProgress(st,completed);assert.equal(summary(cleared).xp,0);assert.equal(summary(cleared).achievementsUnlocked,0);
  const restored=writeAcademyProgress(st,cleared,decodeAcademyProgress(backup));assert.deepEqual(summary(restored),summary(completed));
  const replay=submit(st,enter(select(save),missions[0].example),20,restored);
  assert.equal(summary(replay.snapshot).totalAttempts,9);assert.equal(summary(replay.snapshot).xp,1184);
});
test('Rejected backup does not overwrite an existing completed career',()=>{
  const st=new SharedStorage(),old=graduate(st),raw=st.getItem(ACADEMY_PROGRESS_KEY),n=st.writes.length;
  const p=old.progress;
  for(const invalid of ['{bad',JSON.stringify({...p,catalogVersion:999}),JSON.stringify({...p,xp:1184}),JSON.stringify({...p,attempts:[...p.attempts,{...p.attempts[0],decisions:{recyclingPercent:99,compostingPercent:65}}]})]){
    assert.throws(()=>writeAcademyProgress(st,old,decodeAcademyProgress(invalid)));
    assert.equal(st.getItem(ACADEMY_PROGRESS_KEY),raw);assert.equal(st.writes.length,n);
  }
  assert.deepEqual(reload(st),old);
});
test('A backup opened before a competing submission cannot replace newer progress',()=>{
  const st=new SharedStorage(),a=graduate(st),pending=decodeAcademyProgress(encodeAcademyProgress(a.progress));
  const b=submit(st,select(save),20,a).snapshot;
  assert.throws(()=>writeAcademyProgress(st,a,pending),/another tab/);
  assert.deepEqual(reload(st),b);assert.equal(summary(b).totalAttempts,7);
});
test('Quota failure during a successful submission preserves career and permits retry',()=>{
  const st=new SharedStorage(),a=submit(st,select(save)).snapshot,chosen=enter(select(save),missions[0].example);
  st.failWrite=true;assert.throws(()=>submit(st,chosen,1,a),/storage quota/);st.failWrite=false;
  assert.deepEqual(reload(st),a);assert.equal(summary(a).xp,0);
  const b=submit(st,chosen,2,a).snapshot;assert.equal(summary(b).xp,200);assert.equal(summary(b).totalAttempts,2);
});
test('Quota failure during replacement or reset preserves the entire completed record',()=>{
  const st=new SharedStorage(),old=graduate(st);st.failWrite=true;
  assert.throws(()=>writeAcademyProgress(st,old,emptyAcademyProgress()),/storage quota/);
  assert.throws(()=>resetAcademyProgress(st,old),/storage quota/);st.failWrite=false;
  assert.deepEqual(reload(st),old);assert.equal(summary(old).xp,1184);
});
test('A full history remains readable and exportable but rejects submission 501',()=>{
  const st=new SharedStorage(),a=submit(st,enter(select(save),missions[0].example)).snapshot;
  const history={...a.progress,attempts:Array.from({length:MAX_ACADEMY_ATTEMPTS},(_,i)=>({...a.progress.attempts[0],submittedAt:at(i)}))};
  const full=writeAcademyProgress(st,a,history);assert.deepEqual(decodeAcademyProgress(encodeAcademyProgress(full.progress)),full.progress);
  assert.throws(()=>submit(st,select(save),501,full),/full/);
  const s=summary(reload(st));assert.equal(s.totalAttempts,500);assert.equal(s.xp,200);assert.equal(s.totalStars,3);
});
test('Academy practice and graduation preserve real city records, connected workspace and exported results',()=>{
  const st=new SharedStorage(),city=cityFixture(st);const before=JSON.stringify(city.workspace);
  const a=summary(graduate(st));assert.equal(a.completedMissions,6);
  assert.deepEqual(readScenarioLibrary(st),city.snapshot);assert.deepEqual(cityConnections(city.workspace),city.connections);assert.equal(JSON.stringify(city.workspace),before);
  const scenario=loadSavedCityScenario(readScenarioLibrary(st).library,'custom');assert.deepEqual(scenario,city.scenario);
  assert.equal(encodeEngineeringJson(createEngineeringExport(scenario)),city.exportJson);
  assert.deepEqual(st.writes.filter(k=>k===SCENARIO_LIBRARY_KEY),[SCENARIO_LIBRARY_KEY]);
});
test('Academy reset and backup restore do not alter real saved city scenarios',()=>{
  const st=new SharedStorage(),city=cityFixture(st),a=graduate(st);const backup=encodeAcademyProgress(a.progress);
  const b=resetAcademyProgress(st,a);assert.deepEqual(readScenarioLibrary(st),city.snapshot);
  writeAcademyProgress(st,b,decodeAcademyProgress(backup));assert.deepEqual(readScenarioLibrary(st),city.snapshot);
  assert.equal(encodeEngineeringJson(createEngineeringExport(loadSavedCityScenario(city.snapshot.library,'custom'))),city.exportJson);
});
test('City workspace changes and saving a third scenario do not change Academy records or mission assumptions',()=>{
  const st=new SharedStorage(),city=cityFixture(st),old=graduate(st),r=evaluateAcademyMission('circular-city',missions[5].example);
  const alternative={...city.scenario,projection:{...city.scenario.projection,basePopulation:800000,recyclingFraction:.1}};
  const workspace=applyCityScenario(city.workspace,alternative);
  assert.notDeepEqual(cityConnections(workspace),city.connections);
  writeScenarioLibrary(st,city.snapshot,saveCityScenario(city.snapshot.library,alternative,'third','Third',at(20)));
  assert.deepEqual(reload(st),old);assert.deepEqual(evaluateAcademyMission('circular-city',missions[5].example),r);
});
test('A city library update is not a stale Academy update and vice versa',()=>{
  const st=new SharedStorage(),city=cityFixture(st),old=reload(st);
  const savedCity=writeScenarioLibrary(st,city.snapshot,saveCityScenario(city.snapshot.library,city.scenario,'third','Third',at(20)));
  const a=submit(st,enter(select(save),missions[0].example),21,old).snapshot;
  assert.deepEqual(readScenarioLibrary(st),savedCity);assert.equal(summary(a).xp,200);
  const extra=saveCityScenario(savedCity.library,city.scenario,'fourth','Fourth',at(22));
  writeScenarioLibrary(st,savedCity,extra);assert.deepEqual(reload(st),a);
});
