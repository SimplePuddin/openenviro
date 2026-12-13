import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {initialDemoDraft,initialDemoScenario} from '../../../apps/web/src/initialProject.ts'
import {projectDocumentFromDraft,type ProjectDocument} from '../src/projectDocument.ts'
import {projectJsonBytes,projectSha256} from '../src/projectArchiveFormat.ts'
import {encodeProjectArchive} from '../src/projectArchive.ts'
import {inspectCityProposal} from '../src/cityProposal.ts'
import {createProjectOwner} from '../src/projectOwner.ts'
import {replayKernelProject} from '../src/projectDependency.ts'
const make=()=>createProjectOwner(initialDemoScenario(),projectDocumentFromDraft(initialDemoDraft()))
const payload=async(base:ProjectDocument,edits:unknown={baseWasteRate:'1.2'})=>({kind:'openenviro-city-proposal',schemaVersion:1,baseSha256:await projectSha256(projectJsonBytes(base)),edits})
const inspect=async(base:ProjectDocument,edits:unknown)=>inspectCityProposal(projectJsonBytes(await payload(base,edits)),base)

test('proposal preview changes only declared inputs and preserves active project identity and provenance',async()=>{
 const o=make(),before=o.read(),p=await inspect(before.document,{baseWasteRate:'1.2',recyclingFraction:'0.3'})
 assert.equal(o.read(),before);assert.deepEqual(p.base,before.document);assert.equal(p.document.id,before.document.id);assert.equal(p.document.revision,2);assert.equal(p.integrity,'PROPOSAL');assert.equal(p.resultStatus,'COMPUTED');assert.equal(p.replay.status,'READY')
 assert.equal(p.document.parameters.baseWasteRate.value,1.2);assert.equal(p.document.parameters.baseWasteRate.source,'user');assert.equal(p.document.parameters.recyclingFraction.value,.3)
 assert.deepEqual(p.document.parameters.basePopulation,before.document.parameters.basePopulation);assert.deepEqual(p.document.location,before.document.location);assert.equal(p.document.title,before.document.title);assert.equal(p.document.model.fingerprint,before.document.model.fingerprint)
})
test('proposal uses canonical fractions, exact decimal strings and finite fractional population',async()=>{
 const base=make().read().document,p=await inspect(base,{basePopulation:'250000.25',recyclingFraction:'0.30000000000000004',annualPopulationGrowth:'-0.02'})
 assert.equal(p.document.parameters.basePopulation.value,250000.25);assert.equal(p.document.parameters.recyclingFraction.value,.30000000000000004);assert.equal(p.document.parameters.annualPopulationGrowth.value,-.02)
})
test('proposal allows explicit physical zero rather than treating it as missing',async()=>{
 const base=make().read().document,p=await inspect(base,{baseWasteRate:'0'}),r=replayKernelProject(p.document)
 assert.equal(r.status,'READY');assert.equal(r.summary!.dailyGenerated,0);assert.equal(p.document.parameters.baseWasteRate.source,'user')
})
test('proposal checked replay matches independent daily and annual mass oracle before any approval',async()=>{
 const o=make(),before=o.read(),p=await inspect(before.document,{basePopulation:'500000',annualPopulationGrowth:'0',baseWasteRate:'1.2'}),r=replayKernelProject(p.document)
 assert.equal(r.status,'READY');assert.equal(r.summary!.dailyGenerated,600);assert.equal(r.summary!.annualGenerated,219000);assert.equal(o.read(),before)
})
test('proposal consent uses the existing exact owner commit and monotonic undo history',async()=>{
 const o=make(),before=o.read(),p=await inspect(before.document,{baseWasteRate:'1.2'}),r=replayKernelProject(p.document),pending=o.propose(before.revision,r.scenario!,{document:p.document})
 assert.equal(o.read(),before);assert.throws(()=>o.commit({...pending}));const next=o.commit(pending);assert.equal(next.document.id,before.document.id);assert.equal(next.document.parameters.baseWasteRate.value,1.2)
 assert.throws(()=>o.commit(pending));const undone=o.navigate('undo',next.revision);assert.equal(undone.document.parameters.baseWasteRate.value,before.document.parameters.baseWasteRate.value);assert.equal(undone.revision,3)
})
test('proposal refuses stale fingerprints even after undo returns to identical input values',async()=>{
 const o=make(),base=o.read().document,bytes=projectJsonBytes(await payload(base)),p=await inspectCityProposal(bytes,base),r=replayKernelProject(p.document)
 const next=o.commit(o.propose(1,r.scenario!,{document:p.document}));await assert.rejects(inspectCityProposal(bytes,next.document),/stale/)
 const back=o.navigate('undo',2);assert.deepEqual(back.document.parameters,base.parameters);await assert.rejects(inspectCityProposal(bytes,back.document),/stale/)
})
test('proposal cannot apply a reviewed candidate after a newer city commit',async()=>{
 const o=make(),base=o.read().document,p=await inspect(base,{baseWasteRate:'1.2'}),r=replayKernelProject(p.document),other=await inspect(base,{baseWasteRate:'1.3'}),next=o.commit(o.propose(1,replayKernelProject(other.document).scenario!,{document:other.document}))
 assert.throws(()=>o.propose(base.revision,r.scenario!,{document:p.document}),/changed/);assert.equal(o.read(),next)
})
test('proposal base identity covers metadata and source declarations, not only numerical inputs',async()=>{
 const base=make().read().document,bytes=projectJsonBytes(await payload(base))
 for(const next of [{...base,id:'other'},{...base,title:'Other'},{...base,sources:base.sources.map(s=>({...s,note:'Changed declaration'}))}])await assert.rejects(inspectCityProposal(bytes,next),/stale/)
})
test('proposal rejects unknown schema, kind, fields, absent or incorrect digest and nonobject payloads',async()=>{
 const base=make().read().document,p=await payload(base)
 for(const candidate of [null,[],{...p,schemaVersion:2},{...p,kind:'openenviro-project'},{...p,approved:true},{...p,baseSha256:'0'.repeat(64)},{kind:p.kind,schemaVersion:1,edits:p.edits},{...p,edits:null},{...p,edits:['1.2']}])await assert.rejects(inspectCityProposal(projectJsonBytes(candidate),base))
})
test('proposal rejects nonnumeric operations, unapproved parameter names, empty and unchanged edits',async()=>{
 const base=make().read().document
 for(const edits of [{},{title:'Other'},{baseWasteRate:1.2},{baseWasteRate:null},{baseWasteRate:true},{baseWasteRate:{value:'1.2',source:'published'}},{baseWasteRate:String(base.parameters.baseWasteRate.value)}])await assert.rejects(inspect(base,edits))
})
test('proposal rejects unsafe JSON keys and duplicates including escaped duplicates',async()=>{
 const base=make().read().document,p=await payload(base),prefix=JSON.stringify(p).split('"edits":')[0]+'"edits":'
 for(const edits of ['{"baseWasteRate":"1.2","baseWasteRate":"1.3"}','{"baseWasteRate":"1.2","baseWaste\\u0052ate":"1.3"}','{"__proto__":"1.2"}','{"constructor":"1.2"}'])await assert.rejects(inspectCityProposal(new TextEncoder().encode(prefix+edits+'}'),base),/unsafe or duplicate/)
})
test('proposal rejects malformed decimals, underflow to zero, nonfinite values and oversized strings',async()=>{
 const base=make().read().document
 for(const raw of ['',' ','1,2','1e','1e999','1e-999','NaN','Infinity','0x10','1'.repeat(257)])await assert.rejects(inspect(base,{baseWasteRate:raw}))
})
test('proposal parameter bounds are enforced by the existing project document contract',async()=>{
 const base=make().read().document
 for(const edits of [{baseWasteRate:'-1'},{recyclingFraction:'30'},{annualPopulationGrowth:'-1.1'},{daysInYear:'366.5'},{baseYear:'10000'}])await assert.rejects(inspect(base,edits))
})
test('proposal invalid cross-field schedule remains an unapplicable preview',async()=>{
 const base=make().read().document,p=await inspect(base,{designYear:'2000'}),r=p.replay;assert.equal(p.resultStatus,'NOT_READY');assert.equal(r.status,'INVALID');assert.equal(r.scenario,null);assert.equal(r.summary,null)
})
test('proposal checked replay refuses a lost-positive annual flow and cannot reach owner commit',async()=>{
 const o=make(),before=o.read(),p=await inspect(before.document,{baseWasteRate:'5e-324'}),r=p.replay;assert.equal(p.resultStatus,'NOT_READY');assert.equal(r.status,'INVALID');assert.equal(r.scenario,null);assert.equal(o.read(),before)
})
test('proposal size and strict UTF8 boundaries reject corrupted data without modifying inputs',async()=>{
 const base=make().read().document,before=structuredClone(base)
 for(const bytes of [new Uint8Array(8193),new Uint8Array([0xc3,0x28]),new TextEncoder().encode('{')])await assert.rejects(inspectCityProposal(bytes,base));assert.deepEqual(base,before)
})
test('proposal base comparison and changed values are detached from mutable input',async()=>{
 const base=structuredClone(make().read().document),bytes=projectJsonBytes(await payload(base)),promise=inspectCityProposal(bytes,base);base.title='Mutated';const p=await promise;assert.notEqual(p.base.title,base.title);assert.equal(p.document.title,p.base.title)
})
test('proposal producer consumes a real V1 archive and writes exclusive review-only files',async()=>{
 const folder=mkdtempSync(join(tmpdir(),'oe-city-proposal-'))
 try{
  const base=make().read().document,archive=join(folder,'base.openenviro'),edits=join(folder,'edits.json'),out=join(folder,'change.oeproposal')
  writeFileSync(archive,await encodeProjectArchive(base));writeFileSync(edits,JSON.stringify({baseWasteRate:'1.2'}))
  const run=()=>spawnSync(process.execPath,[...process.execArgv.filter(x=>x==='--experimental-strip-types'),'tools/projects/city_proposal.mjs',archive,edits,out],{cwd:process.cwd(),encoding:'utf8',timeout:30000})
  const first=run();assert.equal(first.status,0,first.stderr);assert.equal(JSON.parse(first.stdout).status,'PREVIEW_ONLY');const bytes=readFileSync(out),p=await inspectCityProposal(bytes,base);assert.equal(p.document.parameters.baseWasteRate.value,1.2);assert.notEqual(run().status,0);assert.deepEqual(readFileSync(out),bytes)
 }finally{rmSync(folder,{recursive:true,force:true})}
})
test('proposal producer never writes output for an invalid checked projection',async()=>{
 const folder=mkdtempSync(join(tmpdir(),'oe-city-proposal-invalid-'))
 try{
  const base=make().read().document,archive=join(folder,'base.openenviro'),edits=join(folder,'edits.json'),out=join(folder,'change.oeproposal')
  writeFileSync(archive,await encodeProjectArchive(base));writeFileSync(edits,JSON.stringify({baseWasteRate:'5e-324'}))
  const r=spawnSync(process.execPath,[...process.execArgv.filter(x=>x==='--experimental-strip-types'),'tools/projects/city_proposal.mjs',archive,edits,out],{cwd:process.cwd(),encoding:'utf8',timeout:30000});assert.notEqual(r.status,0);assert.throws(()=>readFileSync(out));assert.match(r.stderr,/valid live calculation/)
 }finally{rmSync(folder,{recursive:true,force:true})}
})
