import test from 'node:test'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {guidedTrialReadyExpression} from '../guided_project_browser_checks.mjs'
import {summarize,assessWaste,auditStatus} from './ux_contract.mjs'
const ctrl={id:'x',kind:'number',numeric:true,label:'Mass (t)',described:true,ariaDescription:false,prefilled:true,disabled:false,width:100,height:44,inViewport:true,section:'Waste',sectionProvenanceMarker:true,invalid:false}
const raw=(controls,legacyActions=[])=>({controls,legacyActions,viewport:{width:390,height:800,documentWidth:390},title:'OpenEnviro',syntheticTextSignal:true})
test('complete control has no heuristic warnings',()=>assert.deepEqual(summarize(raw([ctrl])).warnings,[]))
test('missing programmatic help and source are separate signals',()=>{const r=summarize(raw([{...ctrl,described:false,sectionProvenanceMarker:false}]));assert.equal(r.counts.withoutHelp,1);assert.equal(r.counts.withoutProvenanceMarker,1);assert.equal(r.warnings.length,2)})
test('aria-description counts as help',()=>assert.equal(summarize(raw([{...ctrl,described:false,ariaDescription:true}])).counts.withoutHelp,0))
test('disabled controls excluded from editable numeric count',()=>assert.equal(summarize(raw([{...ctrl,disabled:true}])).counts.numeric,0))
test('legacy controls counted separately from those in viewport',()=>assert.equal(summarize(raw([], [{inViewport:false},{inViewport:true}])).counts.legacyInViewport,1))
test('no label and small control are independent observations',()=>assert.deepEqual(summarize(raw([{...ctrl,label:'',height:19}])).warnings.map(w=>w.code),['NO_EXPLICIT_LABEL_SIGNAL','SMALL_CONTROL_SIGNAL']))
test('expected results and decimal formatting',()=>{assert.equal(assessWaste('600.00 t/day','en').status,'PASS');assert.equal(assessWaste('625,00 t/day','tr').status,'PASS');assert.equal(assessWaste('625.00 t/day','tr').status,'FAIL');assert.equal(assessWaste('600.00 kg/day','en').status,'FAIL')})
test('fail closed on missing, duplicate or invalid task receipts',()=>{const t=['waste-en','waste-tr','reject-ambiguous'].map(id=>({id,status:'PASS'}));assert.equal(auditStatus(t,[],0),'PASS');assert.equal(auditStatus(t.slice(1),[],0),'FAIL');assert.equal(auditStatus([t[0],t[0],t[2]],[],0),'FAIL');assert.equal(auditStatus(t,[{}],0),'FAIL');assert.equal(auditStatus(t,[],1),'FAIL')})

// A React-owned result node can have cyclic properties. The exact CDP
// predicate must return a JSON-safe boolean, not the DOM object.
test('guided trial readiness predicates return serializable booleans for EN/TR/DE input',()=>{
 const result={dataset:{value:'80592'}};result.owner=result;
 for(const raw of ['35','42,5','42.5','40']){
  const evaluate=(input,node)=>runInNewContext(guidedTrialReadyExpression(raw),{document:{
   getElementById:id=>{assert.equal(id,'oe-guide-trial-share');return input},
   querySelector:selector=>{assert.equal(selector,'[data-oe-guided-trial-result="lifetime"]');return node}
  }});
  assert.equal(evaluate({value:raw},result),true);
  assert.equal(JSON.stringify(evaluate({value:raw},result)),'true');
  assert.equal(evaluate({value:raw},null),false);
  assert.equal(evaluate({value:'101'},result),false);
  assert.equal(evaluate(null,result),false);
 }
})
