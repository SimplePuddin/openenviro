/** Fail before dependency installation if frozen model source identities are stale. */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {MODEL_SOURCES,MODEL_FINGERPRINTS} from '../../packages/connect/src/identity.mjs';
import {digest} from '../../packages/connect/src/safety.mjs';
const core=new URL('../../packages/core/src/',import.meta.url);
const problems=[],verifiedFiles=new Set();
const tools=Object.keys(MODEL_SOURCES).sort();
if(!tools.length||JSON.stringify(tools)!==JSON.stringify(Object.keys(MODEL_FINGERPRINTS).sort()))problems.push('Source and fingerprint tool inventories differ');
for(const tool of tools){
  const sources=MODEL_SOURCES[tool];
  if(!Object.keys(sources).length)problems.push(`${tool}: empty source inventory`);
  for(const [name,expected] of Object.entries(sources)){
    const source=new URL(name,core);
    const actual=createHash('sha256').update(readFileSync(source,'utf8').replaceAll('\r\n','\n')).digest('hex');
    verifiedFiles.add(source.href);
    if(actual!==expected)problems.push(`${tool}: ${name}: expected ${expected}, computed ${actual}`);
  }
  const actual=digest(sources);
  if(MODEL_FINGERPRINTS[tool]!==actual)problems.push(`${tool}: expected ${MODEL_FINGERPRINTS[tool]}, computed ${actual}`);
}
if(problems.length){for(const problem of problems)console.error(problem);process.exitCode=1;}
else console.log(JSON.stringify({status:'PASS',scope:'CONNECT_FROZEN_MODEL_IDENTITIES',tools:tools.length,sourceFiles:verifiedFiles.size}));
