/** M13.05: local, versioned Academy attempt history and derived achievements.
 * Persist decisions, not grades. All scores are reconstructed by the current pinned catalog.
 * No React, browser globals, network, or modification of city workspace data.
 */
import {
  ACADEMY_CATALOG_VERSION, evaluateAcademyMission, listAcademyMissions,
  getAcademyMission, validateAcademyDecisions,
  type AcademyDecisions, type AcademyMissionId, type AcademyResult,
} from './academyCatalog.ts';

export const ACADEMY_PROGRESS_KEY = 'openenviro.academy-progress.v1';
export const MAX_ACADEMY_ATTEMPTS = 500;
export const MAX_ACADEMY_PROGRESS_JSON_LENGTH = 500_000;
export const ACADEMY_PROGRESS_VERSION = 1 as const;
// Exhaustively verified for catalog v1: floor(best scores) = 100+90+100+95+99+100.
// The nominal 600-point rubric is not fully attainable on every mission grid.
export const ACADEMY_MAX_XP = 1184;
export const ACADEMY_LEVEL_THRESHOLDS = [0,200,400,600,800,1000,1150] as const;
export type AcademyHintLevel = 0|1|2|3;
export type AcademyAttempt = {
  missionId: AcademyMissionId; decisions: AcademyDecisions;
  submittedAt: string; hintLevel: AcademyHintLevel;
};
export type AcademyProgress = {
  schemaVersion: typeof ACADEMY_PROGRESS_VERSION;
  catalogVersion: typeof ACADEMY_CATALOG_VERSION;
  attempts: AcademyAttempt[];
};
export type AcademyAttemptSummary = AcademyAttempt & {
  attemptNumber: number; score: number; stars: AcademyResult['stars']; passed: boolean;
  metGoals: number; totalGoals: number;
};
export type AcademyMissionProgress = {
  missionId: AcademyMissionId; title: string; attempts: number; failedAttempts: number;
  completed: boolean; bestScore: number|null; bestStars: AcademyResult['stars'];
  bestAttemptNumber: number|null; firstCompletedAt: string|null;
  lastAttemptAt: string|null; xp: number;
};
export type AcademyAchievementId = 'first-engineer'|'fleet-specialist'|'compost-master'|
  'landfill-architect'|'energy-engineer'|'circular-city-expert'|'perfect-solution'|
  'persistent-engineer'|'academy-graduate';
export type AcademyAchievement = {
  id: AcademyAchievementId; title: string; description: string;
  unlocked: boolean; unlockedAtAttempt: number|null;
};
export type AcademyProgressSummary = {
  totalAttempts: number; successfulAttempts: number; completedMissions: number; totalMissions: number;
  totalBestScore: number; maxScore: number; totalStars: number; maxStars: number;
  xp: number; maxXp: number; level: number; rank: string;
  levelProgress: number; xpToNextLevel: number; achievementsUnlocked: number;
  missions: AcademyMissionProgress[]; achievements: AcademyAchievement[]; history: AcademyAttemptSummary[];
};
export interface AcademyProgressStorage {
  getItem(key: string): string|null;
  setItem(key: string, value: string): void;
}
export type AcademyProgressSnapshot = {raw: string|null; progress: AcademyProgress};

function plainRecord(value:unknown, fields:readonly string[], label:string):Record<string,unknown> {
  if(value===null||typeof value!=='object'||Array.isArray(value)||
      ![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw new TypeError(`${label} must be a plain object.`);
  const r=value as Record<string,unknown>;
  if(Object.keys(r).length!==fields.length||fields.some(k=>!Object.prototype.hasOwnProperty.call(r,k)))
    throw new TypeError(`${label} has missing or unknown fields.`);
  return r;
}
function parseTimestamp(value:unknown):string {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)||
      !Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value)throw new RangeError('Invalid Academy submission timestamp.');
  return value;
}
function parseHintLevel(value:unknown):AcademyHintLevel {
  if(value!==0&&value!==1&&value!==2&&value!==3)throw new RangeError('Hint level must be 0, 1, 2 or 3.');
  return value;
}
function parseAttempt(value:unknown):AcademyAttempt {
  const r=plainRecord(value,['missionId','decisions','submittedAt','hintLevel'],'Academy attempt');
  if(typeof r.missionId!=='string')throw new TypeError('Mission ID must be a string.');
  const missionId=getAcademyMission(r.missionId).id;
  return {missionId,decisions:validateAcademyDecisions(missionId,r.decisions),submittedAt:parseTimestamp(r.submittedAt),hintLevel:parseHintLevel(r.hintLevel)};
}
export function emptyAcademyProgress():AcademyProgress {
  return {schemaVersion:ACADEMY_PROGRESS_VERSION,catalogVersion:ACADEMY_CATALOG_VERSION,attempts:[]};
}
export function parseAcademyProgress(value:unknown):AcademyProgress {
  const r=plainRecord(value,['schemaVersion','catalogVersion','attempts'],'Academy progress');
  if(r.schemaVersion!==ACADEMY_PROGRESS_VERSION)throw new RangeError('Unsupported Academy progress schema version.');
  if(r.catalogVersion!==ACADEMY_CATALOG_VERSION)throw new RangeError('Unsupported Academy catalog version. Migration is required.');
  if(!Array.isArray(r.attempts)||r.attempts.length>MAX_ACADEMY_ATTEMPTS)throw new RangeError(`Academy supports up to ${MAX_ACADEMY_ATTEMPTS} recorded attempts.`);
  // Array.from also visits holes, unlike Array.map.
  return {...emptyAcademyProgress(),attempts:Array.from(r.attempts,parseAttempt)};
}
export function recordAcademyAttempt(progress:AcademyProgress,missionId:string,decisions:unknown,submittedAt:string,hintLevel:AcademyHintLevel=0):{progress:AcademyProgress;result:AcademyResult} {
  const current=parseAcademyProgress(progress);
  if(current.attempts.length>=MAX_ACADEMY_ATTEMPTS)throw new RangeError('Academy history is full. Export a backup before resetting progress.');
  const attempt=parseAttempt({missionId,decisions,submittedAt,hintLevel});
  const result=evaluateAcademyMission(attempt.missionId,attempt.decisions);
  return {progress:{...current,attempts:[...current.attempts,attempt]},result};
}
const definitions:readonly {id:AcademyAchievementId;title:string;description:string}[]=[
  {id:'first-engineer',title:'First Engineer',description:'Complete any Academy mission.'},
  {id:'fleet-specialist',title:'Fleet Specialist',description:'Complete Optimize the Fleet.'},
  {id:'compost-master',title:'Compost Master',description:'Complete Master the Compost.'},
  {id:'landfill-architect',title:'Landfill Architect',description:'Complete Landfill Architect.'},
  {id:'energy-engineer',title:'Energy Engineer',description:'Complete Methane to Megawatts.'},
  {id:'circular-city-expert',title:'Circular City Expert',description:'Complete Circular City.'},
  {id:'perfect-solution',title:'Perfect Solution',description:'Earn exactly 100 points on any completed mission.'},
  {id:'persistent-engineer',title:'Persistent Engineer',description:'Complete a mission for the first time after at least two unsuccessful submissions of that mission.'},
  {id:'academy-graduate',title:'Academy Graduate',description:'Complete all six Academy missions.'},
];
const specialist:Partial<Record<AcademyMissionId,AcademyAchievementId>>={
  'optimize-the-fleet':'fleet-specialist','master-the-compost':'compost-master',
  'landfill-architect':'landfill-architect','methane-to-megawatts':'energy-engineer','circular-city':'circular-city-expert',
};
const ranks=['Engineering Student','Junior Designer','Systems Analyst','Environmental Designer','Simulation Specialist','Integrated Systems Engineer','Academy Fellow'] as const;

/** Reconstruct personal bests from submissions; duplicate decisions share one evaluation per call. */
export function summarizeAcademyProgress(progress:AcademyProgress):AcademyProgressSummary {
  const current=parseAcademyProgress(progress);
  const missions:AcademyMissionProgress[]=listAcademyMissions().map(m=>({
    missionId:m.id,title:m.title,attempts:0,failedAttempts:0,completed:false,bestScore:null,bestStars:0,
    bestAttemptNumber:null,firstCompletedAt:null,lastAttemptAt:null,xp:0,
  }));
  const byId=new Map(missions.map(m=>[m.missionId,m]));
  const unlocked=new Map<AcademyAchievementId,number>();
  const unlock=(id:AcademyAchievementId,n:number)=>{if(!unlocked.has(id))unlocked.set(id,n);};
  const cache=new Map<string,AcademyResult>();
  const history:AcademyAttemptSummary[]=[];
  let completedMissions=0,successfulAttempts=0;
  current.attempts.forEach((a,i)=>{
    const n=i+1,m=byId.get(a.missionId)!;
    const key=JSON.stringify([a.missionId,a.decisions]);
    let result=cache.get(key);
    if(!result){result=evaluateAcademyMission(a.missionId,a.decisions);cache.set(key,result);}
    m.attempts++;
    // Array order, not wall-clock time, defines submission order.
    m.lastAttemptAt=a.submittedAt;
    if(m.bestScore===null||result.score>m.bestScore){m.bestScore=result.score;m.bestAttemptNumber=n;}
    if(result.stars>m.bestStars)m.bestStars=result.stars;
    if(result.passed){
      successfulAttempts++;
      unlock('first-engineer',n);
      const id=specialist[a.missionId];if(id)unlock(id,n);
      if(result.score===100)unlock('perfect-solution',n);
      if(!m.completed){
        if(m.failedAttempts>=2)unlock('persistent-engineer',n);
        m.completed=true;m.firstCompletedAt=a.submittedAt;completedMissions++;
        if(completedMissions===missions.length)unlock('academy-graduate',n);
      }
      // Completion bonus + integer personal best on a passing solution. Never additive per attempt.
      m.xp=Math.max(m.xp,100+Math.floor(result.score));
    }else m.failedAttempts++;
    history.push({...a,attemptNumber:n,score:result.score,stars:result.stars,passed:result.passed,metGoals:result.metGoals,totalGoals:result.totalGoals});
  });
  const xp=missions.reduce((s,m)=>s+m.xp,0);
  const level=ACADEMY_LEVEL_THRESHOLDS.filter(t=>xp>=t).length;
  const threshold=ACADEMY_LEVEL_THRESHOLDS[level-1];
  const nextThreshold=ACADEMY_LEVEL_THRESHOLDS[level];
  const achievements:AcademyAchievement[]=definitions.map(d=>({...d,unlocked:unlocked.has(d.id),unlockedAtAttempt:unlocked.get(d.id)??null}));
  return {
    totalAttempts:history.length,successfulAttempts,completedMissions,totalMissions:missions.length,
    totalBestScore:Math.round(missions.reduce((s,m)=>s+(m.bestScore??0),0)*100)/100,maxScore:missions.length*100,
    totalStars:missions.reduce((s,m)=>s+m.bestStars,0),maxStars:missions.length*3,xp,maxXp:ACADEMY_MAX_XP,
    level,rank:ranks[level-1],levelProgress:nextThreshold===undefined?1:(xp-threshold)/(nextThreshold-threshold),
    xpToNextLevel:nextThreshold===undefined?0:nextThreshold-xp,
    achievementsUnlocked:unlocked.size,missions,achievements,history,
  };
}
export function encodeAcademyProgress(progress:AcademyProgress):string {
  const text=JSON.stringify(parseAcademyProgress(progress),null,2);
  if(text.length>MAX_ACADEMY_PROGRESS_JSON_LENGTH)throw new RangeError('Academy backup exceeds supported size.');
  return text;
}
export function decodeAcademyProgress(text:string):AcademyProgress {
  if(typeof text!=='string'||text.length>MAX_ACADEMY_PROGRESS_JSON_LENGTH)throw new RangeError('Academy JSON exceeds supported size.');
  let value:unknown;
  try{value=JSON.parse(text.replace(/^\uFEFF/,'')) as unknown;}catch{throw new SyntaxError('Invalid Academy progress JSON.');}
  return parseAcademyProgress(value);
}
export function readAcademyProgress(storage:AcademyProgressStorage):AcademyProgressSnapshot {
  const raw=storage.getItem(ACADEMY_PROGRESS_KEY);
  return {raw,progress:raw===null?emptyAcademyProgress():decodeAcademyProgress(raw)};
}
/** Best-effort stale-tab guard; localStorage has no compare-and-swap transaction. */
export function writeAcademyProgress(storage:AcademyProgressStorage,previous:AcademyProgressSnapshot,progress:AcademyProgress):AcademyProgressSnapshot {
  const next=parseAcademyProgress(progress),raw=encodeAcademyProgress(next);
  if(storage.getItem(ACADEMY_PROGRESS_KEY)!==previous.raw)throw new Error('Academy progress changed in another tab. Refresh before saving.');
  storage.setItem(ACADEMY_PROGRESS_KEY,raw);
  return {raw,progress:next};
}
/** Explicit destructive action for a UI confirmation flow; never automatically invoked on invalid storage. */
export function resetAcademyProgress(storage:AcademyProgressStorage,previous:AcademyProgressSnapshot):AcademyProgressSnapshot {
  return writeAcademyProgress(storage,previous,emptyAcademyProgress());
}
