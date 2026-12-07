/** Replay a local A04 JSON snapshot with the pinned screening engine.
 * Numerical consistency is not independent scientific or field validation.
 */
import assert from 'node:assert/strict';
import {readFile, stat} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {analyzeGasSensitivity, sensitivityJson} from '../../apps/web/src/gasSensitivity.ts';

function compare(a,b,path='$') {
  if(typeof a==='number'&&typeof b==='number') {
    assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=Math.max(1e-10,Math.max(Math.abs(a),Math.abs(b))*1e-12),`Numeric mismatch at ${path}`);
  } else if(a!==null&&b!==null&&typeof a==='object'&&typeof b==='object') {
    assert.equal(Array.isArray(a),Array.isArray(b),`Type mismatch at ${path}`);
    const keys=Object.keys(a).sort();assert.deepEqual(keys,Object.keys(b).sort(),`Key mismatch at ${path}`);
    for(const key of keys)compare(a[key],b[key],`${path}.${key}`);
  } else assert.equal(a,b,`Value mismatch at ${path}`);
}
export function replaySensitivity(snapshot) {
  assert.ok(snapshot&&typeof snapshot==='object'&&snapshot.schema==='openenviro-gas-sensitivity-v1','Unknown snapshot format');
  const {input,report}=snapshot;
  assert.ok(input&&report&&Array.isArray(input.waste)&&input.waste.length>=1&&input.waste.length<=200&&Array.isArray(input.materials)&&input.materials.length>=1&&input.materials.length<=256,'Snapshot outside replay limits');
  const actual=analyzeGasSensitivity(input,report.year,report.metric,report.percent);
  const expected=JSON.parse(sensitivityJson(input,actual));
  compare(snapshot,expected);
  return actual;
}
export async function replayFile(filename) {
  const s=await stat(filename);assert.ok(s.isFile()&&s.size>0&&s.size<=2*1024*1024,'Snapshot must be a local JSON file up to 2 MiB');
  const bytes=await readFile(filename);assert.ok(bytes.length<=2*1024*1024,'Snapshot too large');
  return replaySensitivity(JSON.parse(bytes.toString('utf8')));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{assert.equal(process.argv.length,3,'Usage: node tools/science/replay_sensitivity.mjs snapshot.json');const r=await replayFile(process.argv[2]);console.log(`SENSITIVITY REPLAY PASS: ${r.metric}, year ${r.year}, ${r.rows.length} perturbations; software consistency only.`)}catch(e){console.error('SENSITIVITY REPLAY STOP:',e.message);process.exitCode=1}
}
