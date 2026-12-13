/** Browser entry uses exact source bytes, not report JSON or rebased identities. */
import {inspectIntake,previewIntake} from '../../packages/core/src/terminalIntake.ts';
import {inspectOwnedAd} from '../../packages/core/src/ownedAd.ts';
import {inspectOwnedCompost} from '../../packages/core/src/ownedCompost.ts';
import {inspectOwnedDisposal} from '../../packages/core/src/ownedDisposal.ts';
import {inspectOwnedResidue} from '../../packages/core/src/ownedResidue.ts';
import {residueTemplate,previewResiduePlan} from '../../packages/core/src/residueLedger.ts';
import {renderResidueWorkspace} from '../../packages/core/src/residueWorkspace.ts';
import {ownMaterialBytes,decodePlan} from '../../packages/core/src/materialRouting.ts';
export const SLOTS=['archive','routing','connected','intake','disposal','ad','compost'];
function snapshot(files,count){if(!Array.isArray(files)||files.length!==count)throw Error('Required source files missing');return files.map((x,i)=>ownMaterialBytes(x,i===0?1048576:524288));}
export async function intakeTemplate(files){return (await inspectIntake(...snapshot(files,3))).planTemplate;}
export async function destinations(files){const r=await previewIntake(...snapshot(files,4));return r.destinations.filter(x=>['AD','COMPOST','THERMAL','LANDFILL'].includes(x.kind)).map(x=>({id:x.id,kind:x.kind,wetTonnesPerDay:x.daily.wetMass}));}
export async function processTemplate(files,kind,id,landfillId){const f=snapshot(files,4);if(kind==='AD')return (await inspectOwnedAd(...f,id)).planTemplate;if(kind==='COMPOST')return (await inspectOwnedCompost(...f,id)).planTemplate;if(kind==='THERMAL')return (await inspectOwnedDisposal(...f,id,landfillId)).planTemplate;throw Error('Unsupported process template');}
export async function assembleProject(files,optionalPlan=null){const f=snapshot(files,7),raw=optionalPlan===null?null:ownMaterialBytes(optionalPlan,524288);const {context}=await inspectOwnedResidue(...f);const plan=raw===null?{...residueTemplate(context),source:'No-transfer comparison baseline; not a site approval.'}:decodePlan(raw);const preview=previewResiduePlan(context,plan);const html=renderResidueWorkspace(context,plan);if(new TextEncoder().encode(html).length>262144)throw Error('Generated workspace exceeds file bound');return {context,preview,html};}
