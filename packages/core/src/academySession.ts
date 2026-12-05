/** M13.06: UI session transitions. Physical results and grades remain catalog-owned. */
import {createAcademyDraft,getAcademyMission,getAcademyFeedback,listAcademyMissions,validateAcademyDecisions,type AcademyMissionId,type AcademyDecisions} from './academyCatalog.ts';
import {recordAcademyAttempt,writeAcademyProgress,readAcademyProgress,type AcademyProgressSnapshot,type AcademyProgressStorage,type AcademyHintLevel} from './academyProgress.ts';

export type AcademyDraftState={decisions:AcademyDecisions;hintLevel:AcademyHintLevel;visibleHintLevel:AcademyHintLevel};
export type AcademySession={selected:AcademyMissionId;drafts:Record<AcademyMissionId,AcademyDraftState>};
function fresh(id:AcademyMissionId):AcademyDraftState{return {decisions:createAcademyDraft(id),hintLevel:0,visibleHintLevel:0};}
export function createAcademySession():AcademySession{
  return {selected:'save-the-city',drafts:Object.fromEntries(listAcademyMissions().map(m=>[m.id,fresh(m.id)])) as AcademySession['drafts']};
}
export function selectAcademyMission(session:AcademySession,id:string):AcademySession{
  return {...session,selected:getAcademyMission(id).id};
}
function replaceDraft(session:AcademySession,draft:AcademyDraftState):AcademySession{
  return {...session,drafts:{...session.drafts,[session.selected]:draft}};
}
export function editAcademyDecision(session:AcademySession,key:string,value:number):AcademySession{
  const d=session.drafts[session.selected];
  const decisions=validateAcademyDecisions(session.selected,{...d.decisions,[key]:value});
  return replaceDraft(session,{...d,decisions,visibleHintLevel:0});
}
export function revealAcademyHint(session:AcademySession):AcademySession{
  const d=session.drafts[session.selected];
  const visibleHintLevel=Math.min(3,d.visibleHintLevel+1) as AcademyHintLevel;
  return replaceDraft(session,{...d,visibleHintLevel,hintLevel:Math.max(d.hintLevel,visibleHintLevel) as AcademyHintLevel});
}
export function applyAcademyExample(session:AcademySession):AcademySession{
  const d=session.drafts[session.selected];
  if(d.visibleHintLevel!==3)throw new Error('Reveal the worked example first.');
  const example=getAcademyFeedback(session.selected,d.decisions,3).workedExample;
  if(!example?.passed)throw new Error('No passing worked example is available.');
  return replaceDraft(session,{decisions:validateAcademyDecisions(session.selected,example.decisions),hintLevel:3,visibleHintLevel:0});
}
export function restartAcademyMission(session:AcademySession):AcademySession{
  return replaceDraft(session,fresh(session.selected));
}
export type AcademySessionStorageState={status:'ready';snapshot:AcademyProgressSnapshot}|{status:'unavailable';message:string};
export function loadAcademySessionStorage(storage:AcademyProgressStorage):AcademySessionStorageState{
  try{return {status:'ready',snapshot:readAcademyProgress(storage)};}
  catch(error){return {status:'unavailable',message:error instanceof Error?error.message:String(error)};}
}
/** A submission is reported as saved only after the persistence operation succeeds. */
export function submitAcademySession(storage:AcademyProgressStorage,previous:AcademyProgressSnapshot,session:AcademySession,submittedAt:string){
  const draft=session.drafts[session.selected];
  const attempt=recordAcademyAttempt(previous.progress,session.selected,draft.decisions,submittedAt,draft.hintLevel);
  const snapshot=writeAcademyProgress(storage,previous,attempt.progress);
  return {snapshot,result:attempt.result};
}
