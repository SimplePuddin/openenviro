/** M12.04: immutable, versioned local scenario library. Stores inputs, never calculated results. */
import { parseCityScenario, type CityScenario } from './cityScenario.ts';
export const SCENARIO_LIBRARY_KEY = 'openenviro.city-scenarios.v1';
export const MAX_SAVED_SCENARIOS = 100;
export const MAX_SCENARIO_JSON_LENGTH = 2_000_000;
export type SavedScenario = { id: string; label: string; createdAt: string; updatedAt: string; scenario: CityScenario };
export type ScenarioLibrary = { schemaVersion: 1; records: SavedScenario[] };
export type ScenarioStorage = Pick<StorageLike, 'getItem' | 'setItem'>;
interface StorageLike { getItem(key: string): string | null; setItem(key: string, value: string): void }
export type LibrarySnapshot = { raw: string | null; library: ScenarioLibrary };
function record(value: unknown, keys: string[], label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${label} must be an object.`);
  const p = Object.getPrototypeOf(value);
  if (p !== Object.prototype && p !== null) throw new TypeError(`${label} must be a plain object.`);
  const r = value as Record<string, unknown>;
  if (Object.keys(r).length !== keys.length || keys.some(k => !Object.prototype.hasOwnProperty.call(r,k))) throw new TypeError(`${label} has missing or unknown fields.`);
  return r;
}
function idValue(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(value)) throw new RangeError('Invalid saved record ID.');
  return value;
}
function labelValue(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 120) throw new RangeError('Enter a library label of 1 to 120 characters.');
  return value.trim();
}
function timestamp(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) throw new RangeError('Invalid record timestamp.');
  return value;
}
function parseSaved(value: unknown): SavedScenario {
  const r=record(value,['id','label','createdAt','updatedAt','scenario'],'Saved scenario');
  const createdAt=timestamp(r.createdAt), updatedAt=timestamp(r.updatedAt);
  if(updatedAt<createdAt) throw new RangeError('Update date precedes creation date.');
  return {id:idValue(r.id),label:labelValue(r.label),createdAt,updatedAt,scenario:parseCityScenario(r.scenario)};
}
export function emptyScenarioLibrary(): ScenarioLibrary { return {schemaVersion:1,records:[]}; }
export function parseScenarioLibrary(value: unknown): ScenarioLibrary {
  const r=record(value,['schemaVersion','records'],'Scenario library');
  if(r.schemaVersion!==1) throw new RangeError('Unsupported scenario library version.');
  if(!Array.isArray(r.records)||r.records.length>MAX_SAVED_SCENARIOS) throw new RangeError(`Library supports up to ${MAX_SAVED_SCENARIOS} records.`);
  const records=r.records.map(parseSaved);
  if(new Set(records.map(s=>s.id)).size!==records.length) throw new RangeError('Duplicate saved record IDs.');
  return {schemaVersion:1,records};
}
function decode(text: string): unknown {
  if(typeof text!=='string'||text.length>MAX_SCENARIO_JSON_LENGTH) throw new RangeError('Scenario JSON exceeds the supported size.');
  try { return JSON.parse(text.replace(/^\uFEFF/,'')) as unknown; } catch { throw new SyntaxError('Invalid scenario JSON.'); }
}
export function decodeScenarioLibrary(text: string): ScenarioLibrary {return parseScenarioLibrary(decode(text));}
export function encodeScenarioLibrary(library: ScenarioLibrary): string {const text=JSON.stringify(parseScenarioLibrary(library),null,2); if(text.length>MAX_SCENARIO_JSON_LENGTH)throw new RangeError('Scenario library exceeds the supported size.');return text;}
export function exportCityScenario(scenario: CityScenario): string {return JSON.stringify(parseCityScenario(scenario),null,2);}
export function readScenarioLibrary(storage: ScenarioStorage): LibrarySnapshot {
  const raw=storage.getItem(SCENARIO_LIBRARY_KEY);
  return {raw,library:raw===null?emptyScenarioLibrary():decodeScenarioLibrary(raw)};
}
/** Best-effort stale-tab detection; storage failure must leave the UI on the old snapshot. */
export function writeScenarioLibrary(storage: ScenarioStorage, previous: LibrarySnapshot, library: ScenarioLibrary): LibrarySnapshot {
  const raw=encodeScenarioLibrary(library);
  if(storage.getItem(SCENARIO_LIBRARY_KEY)!==previous.raw) throw new Error('Saved library changed in another tab. Refresh library before editing.');
  storage.setItem(SCENARIO_LIBRARY_KEY,raw);
  return {raw,library:decodeScenarioLibrary(raw)};
}
export function saveCityScenario(library: ScenarioLibrary, scenario: CityScenario, id: string, label: string, now: string): ScenarioLibrary {
  const l=parseScenarioLibrary(library), key=idValue(id);
  if(l.records.length>=MAX_SAVED_SCENARIOS) throw new RangeError('Scenario library is full. Export and remove an entry first.');
  if(l.records.some(r=>r.id===key)) throw new RangeError('Saved record ID already exists.');
  const at=timestamp(now);
  return {schemaVersion:1,records:[...l.records,parseSaved({id:key,label,createdAt:at,updatedAt:at,scenario})]};
}
function find(library: ScenarioLibrary,id: string): SavedScenario {
  const entry=library.records.find(r=>r.id===id);
  if(!entry) throw new RangeError('Saved scenario not found.');
  return entry;
}
export function loadSavedCityScenario(library: ScenarioLibrary,id: string): CityScenario {return parseCityScenario(find(parseScenarioLibrary(library),id).scenario);}
export function replaceSavedCityScenario(library: ScenarioLibrary,id: string,scenario: CityScenario,label: string,now: string): ScenarioLibrary {
  const l=parseScenarioLibrary(library), old=find(l,id);
  // Preserve creation date; tolerate wall clock corrections without reversing history.
  const updatedAt=[old.updatedAt,timestamp(now)].sort()[1];
  const next=parseSaved({...old,scenario,label,updatedAt});
  return {...l,records:l.records.map(r=>r.id===id?next:r)};
}
export function duplicateSavedCityScenario(library: ScenarioLibrary,sourceId: string,newId: string,label: string,now: string): ScenarioLibrary {
  return saveCityScenario(library,loadSavedCityScenario(library,sourceId),newId,label,now);
}
export function removeSavedCityScenario(library: ScenarioLibrary,id: string): ScenarioLibrary {
  const l=parseScenarioLibrary(library);find(l,id);return {...l,records:l.records.filter(r=>r.id!==id)};
}
/** Accept raw CityScenario JSON or a full library backup. Imports are copies, not overwrites. */
export function importCityScenarios(library: ScenarioLibrary,text: string,nextId:()=>string,now: string): ScenarioLibrary {
  const l=parseScenarioLibrary(library), value=decode(text);
  const incoming=value && typeof value==='object' && Object.prototype.hasOwnProperty.call(value,'records')
    ? parseScenarioLibrary(value).records.map(r=>({label:r.label,scenario:r.scenario}))
    : [(()=>{const scenario=parseCityScenario(value);return {label:scenario.name,scenario};})()];
  if(l.records.length+incoming.length>MAX_SAVED_SCENARIOS)throw new RangeError('Imported scenarios exceed library capacity. Nothing was imported.');
  // All validation occurs before storage is written; the caller persists the complete returned library once.
  return incoming.reduce((acc,r)=>saveCityScenario(acc,r.scenario,nextId(),r.label,now),l);
}
