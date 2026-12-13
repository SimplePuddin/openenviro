import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {inspectRouting,previewRouting,encodePlan,decodePlan} from './material-routing.mjs';
import {previewConnected,inspectConnected} from '../facility/connected_material.mjs';
const read=n=>readFile(new URL('../../data/material/'+n,import.meta.url));
const a=await read('material-analytic.openenviro'),r=await read('routing-analytic.plan.json'),c=await read('connected-mrf-analytic.plan.json');
const sha=b=>createHash('sha256').update(b).digest('hex');
const utf=s=>new TextEncoder().encode(s);
const alternative=(capacity)=>{const p=decodePlan(c);p.facilities[1].stages[0].capacityTonnesPerHour=capacity;return encodePlan(p);};
test('Routing owns the archive and plan bytes at the API boundary',async()=>{
 const A=new Uint8Array(a),R=new Uint8Array(r),pending=previewRouting(A,R);A.fill(0);R.fill(0);
 const result=await pending;assert.equal(result.basis.archiveSha256,sha(a));assert.equal(result.planSha256,sha(r));
});
test('Connected replay owns all three inputs before asynchronous work',async()=>{
 const A=new Uint8Array(a),R=new Uint8Array(r),C=new Uint8Array(c),pending=previewConnected(A,R,C);A.fill(0);R.fill(0);C.fill(0);
 const result=await pending;assert.equal(result.connectedPlanSha256,sha(c));assert.equal(result.basis.routingPlanSha256,sha(r));
});
test('Connected and primary raw plan readers reject nonzero underflow, not quoted text',async()=>{
 const p=decodePlan(r);p.allocations[0].shares.push({destinationId:'unresolved',fraction:0});
 const text=new TextDecoder().decode(encodePlan(p));
 await assert.rejects(previewRouting(a,utf(text.replace(/(?<="fraction":)0(?=[,}])/,'-1e-400'))),/underflow/i);
 // Use an exact zero rather than a prefix of a decimal.
 const exactZero=/(?<="fraction":)0(?=[,}])/;
 assert.ok(exactZero.test(text));
 await assert.rejects(previewRouting(a,utf(text.replace(exactZero,'1e-400'))),/underflow/i);
 const conn=c.toString('utf8');assert.match(conn,/"fraction": 0[,\n]/);
 await assert.rejects(previewConnected(a,r,utf(conn.replace(/("fraction": )0(?=[,\n])/,'$1-1e-400'))),/underflow/i);
 const note=decodePlan(c);note.facilities[0].provenance.citation='Quoted number -1e-400; text only';
 assert.equal((await previewConnected(a,r,encodePlan(note))).status,'PREVIEW');
});

import {createConnectedSession} from './connected-session.mjs';
const make=(preview=previewConnected)=>createConnectedSession({previewConnected:preview,decodePlan,encodePlan});
const wet=r=>Object.values(r.closure.byDisposition).map(x=>x.wetMass);
const state0=async()=>{const s=make();await s.open(a,r,c);return s;};
test('Independent capacity oracle, explicit approval and reversible selection',async()=>{
 const s=await state0();const first=s.state();assert.equal(first.decision,'PREVIEW_ONLY');assert.deepEqual(wet(first.current),[34.5,41,24.5]);
 const p=await s.propose(alternative(2.9),first.head);assert.deepEqual(wet(p.pending.report),[44,46,10]);assert.deepEqual(wet(p.current),[34.5,41,24.5]);
 assert.deepEqual(Object.values(p.pending.difference.byDisposition).map(v=>v.wetMass),[9.5,5,-14.5]);
 for(const [actual,expected] of Object.values(p.pending.difference.byDisposition).map((v,i)=>[v.waterMass,[3.4,2.5,-5.9][i]]))assert.ok(Math.abs(actual-expected)<1e-9);
 const selected=s.approve(p.pending.id,p.head);assert.equal(selected.decision,'SELECTED');assert.equal(selected.current.application,'NOT_APPLIED');assert.deepEqual(wet(selected.current),[44,46,10]);
 assert.equal(selected.current.facilities[1].capacityBypassWetMass,0);assert.deepEqual(wet(s.undo(selected.head).current),[34.5,41,24.5]);assert.deepEqual(wet(s.redo(s.state().head).current),[44,46,10]);
 assert.equal(sha(s.exportFiles().archive),sha(a));assert.equal(sha(s.exportFiles().routing),sha(r));assert.throws(()=>s.approve(p.pending.id,p.head),/Stale/);
});
test('Exact external CRLF triple, exports own bytes and reopen is preview only',async()=>{
 const R=utf(r.toString('utf8').replaceAll('\n','\r\n')),C=decodePlan(c);C.basis.routingPlanSha256=sha(R);const raw=utf(JSON.stringify(C,null,3)+'\r\n');
 const s=make();await assert.rejects(s.open(a,R,c),/Stale/);await s.open(a,R,raw);const files=s.exportFiles();assert.equal(sha(files.routing),sha(R));assert.equal(sha(files.connected),sha(raw));
 files.routing.fill(0);files.connected.fill(0);assert.equal(sha(s.exportFiles().connected),sha(raw));
 const p=await s.propose(raw,s.state().head);s.approve(p.pending.id,p.head);const selected=s.exportFiles();const reopened=make();await reopened.open(selected.archive,selected.routing,selected.connected,selected.sidecar);assert.equal(reopened.state().decision,'PREVIEW_ONLY');assert.equal(reopened.state().studyId,s.state().studyId);assert.deepEqual(wet(reopened.state().current),wet(s.state().current));
});
test('Invalid second open or sidecar cannot replace accepted selection',async()=>{
 const s=await state0(),p=await s.propose(alternative(2.9),s.state().head);s.approve(p.pending.id,p.head);const before=s.exportFiles();
 await assert.rejects(s.open(a,c,r));const forged=decodePlan(before.sidecar);forged.inputs.connectedPlanSha256='0'.repeat(64);await assert.rejects(s.open(before.archive,before.routing,before.connected,encodePlan(forged)),/differs/);
 const extra=decodePlan(before.sidecar);extra.fake=1;await assert.rejects(s.open(before.archive,before.routing,before.connected,encodePlan(extra)),/Unexpected/);assert.deepEqual(s.exportFiles(),before);
});
test('Pending requests cannot commit after newer proposal, cancellation, or undo',async()=>{
 let release;let hold=false;const s=make(async(...args)=>{if(hold){hold=false;await new Promise(ok=>release=ok);}return previewConnected(...args);});await s.open(a,r,c);
 hold=true;const late=s.propose(alternative(2.9),s.state().head);const latest=await s.propose(alternative(0),s.state().head);release();await assert.rejects(late,/Stale/);assert.equal(s.state().pending.id,latest.pending.id);assert.deepEqual(wet(latest.pending.report),[25,36,39]);
 s.cancel();assert.throws(()=>s.approve(latest.pending.id,latest.head),/missing/);
 const p=await s.propose(alternative(4),s.state().head);s.approve(p.pending.id,p.head);assert.deepEqual(wet(s.state().current),[44,46,10]);
 hold=true;const inFlight=s.propose(alternative(0),s.state().head);s.undo(s.state().head);release();await assert.rejects(inFlight,/Stale/);assert.deepEqual(wet(s.state().current),[34.5,41,24.5]);
});
test('Returned reports are detached and invalid candidate preserves previous option',async()=>{
 const s=await state0(),out=s.state();out.current.closure.byDisposition.DISPOSAL.wetMass=999;assert.equal(s.state().current.closure.byDisposition.DISPOSAL.wetMass,34.5);
 const bad=decodePlan(c);bad.facilities[0].outputs.pop();await assert.rejects(s.propose(encodePlan(bad),s.state().head));assert.equal(s.state().pending,null);assert.deepEqual(wet(s.state().current),[34.5,41,24.5]);
});
