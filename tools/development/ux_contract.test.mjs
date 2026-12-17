import test from 'node:test'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {readFileSync,readdirSync} from 'node:fs'
import {guidedTrialReadyExpression,PR29B_BROWSER_CHECK_COUNT} from '../guided_project_browser_checks.mjs'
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

// Keep the six accepted workspace checks and the new discovery check distinct.
// Static inventory only; the actual assertions must still run in Chromium.
const WORKSPACE_CHECKS = [
 'Fifteen workspace destinations exist exactly once and are reachable',
 'Localized online decision studio discovery opens a separate tab without changing project state',
 'Localized search, empty state, clear action and Enter navigation',
 'Mode-aware links, focus and independent input preservation',
 'Mobile menu disclosure, Escape, focus return, navigation and 44px targets',
 'No page horizontal overflow at five widths in all three languages',
 'Workspace visual evidence and production controls ready',
];
function verifyWorkspaceCheckInventory(source){
 const names=[...source.matchAll(/\bpass\('([^'\r\n]+)'\)/g)].map(match=>match[1]);
 assert.equal([...source.matchAll(/\bpass\s*\(/g)].length,names.length,'Workspace checks must have reviewable literal identities');
 assert.deepEqual(names,WORKSPACE_CHECKS,'Workspace browser check inventory changed');
 return names.length;
}
test('workspace keeps the six accepted check identities and the one OE-110 discovery check',()=>{
 const workspace=readFileSync(new URL('../workspace_browser_checks.mjs',import.meta.url),'utf8');
 assert.equal(verifyWorkspaceCheckInventory(workspace),7);
});
test('workspace inventory rejects missing, duplicate, replaced and unregistered checks',()=>{
 const workspace=readFileSync(new URL('../workspace_browser_checks.mjs',import.meta.url),'utf8');
 const marker=`pass('${WORKSPACE_CHECKS[1]}')`;
 assert.throws(()=>verifyWorkspaceCheckInventory(workspace.replace(marker,'')));
 assert.throws(()=>verifyWorkspaceCheckInventory(workspace.replace(marker,marker+';'+marker)));
 assert.throws(()=>verifyWorkspaceCheckInventory(workspace.replace(marker,"pass('Different check')")));
 assert.throws(()=>verifyWorkspaceCheckInventory(workspace+"\npass('Extra check')"));
});

// Fail early when a browser group adds checks but the release total is stale.
// This tests the count contract, not the browser behavior itself.
test('browser release total includes every declared additive group and the OE-110 discovery check',async()=>{
 const tools=new URL('../',import.meta.url);
 const guided=readFileSync(new URL('guided_project_browser_checks.mjs',tools),'utf8');
 assert.equal([...guided.matchAll(/\bpass\('PR29B /g)].length,5);
 assert.equal(PR29B_BROWSER_CHECK_COUNT,5);
 const release=readFileSync(new URL('verify_web_release.mjs',tools),'utf8');
 const formula=release.match(/assert\.equal\(passed,([A-Z0-9_+]+),/);
 assert.ok(formula,'Missing exact browser release count assertion');
 const terms=formula[1].split('+');
 const counts=new Map();
 for(const file of readdirSync(tools).filter(name=>name.endsWith('_browser_checks.mjs'))){
  const source=readFileSync(new URL(file,tools),'utf8');
  for(const [,name] of source.matchAll(/^export const (PR[0-9]+[A-Z]*_BROWSER_CHECK_COUNT)=/gm)){
   assert.ok(!counts.has(name),'Duplicate browser group: '+name);
   const count=(await import(new URL(file,tools)))[name];
   assert.ok(Number.isSafeInteger(count)&&count>0,'Invalid group count: '+name);
   counts.set(name,count);
  }
 }
 assert.deepEqual(terms.filter(term=>!/^\d+$/.test(term)).sort(),[...counts.keys()].sort(),'Missing or duplicate additive browser group');
 assert.ok(release.includes("verifyGuidedProjectOffline,PR29B_BROWSER_CHECK_COUNT} from './guided_project_browser_checks.mjs'"),'Guided count must be imported into the actual gate');
 const total=terms.reduce((sum,term)=>sum+(/^\d+$/.test(term)?Number(term):counts.get(term)),0);
 assert.equal(counts.get('PR35C_BROWSER_CHECK_COUNT'),1,'OE-110 discovery count must be explicitly declared');
 assert.equal(total,247+1,'All 247 accepted browser checks and the new OE-110 discovery check must run');
});

import {openAudit} from './audit_launch.mjs'
function ports(mode){
  let t=0,n=0
  const events=[]
  const missing=()=>Object.assign(Error('absent'),{code:'ENOENT'})
  const io={
    make:async()=>String(++n),
    start:(_,args)=>{
      events.push(args[0])
      return {pid:1,exitCode:mode==='exit'?1:null,signalCode:null,
        on(_,cb){if(mode==='spawn')cb(Error('spawn'))},
        kill(){this.signalCode='SIGTERM'}}
    },
    read:async()=>{
      if(mode==='denied')throw Object.assign(Error(mode),{code:'EACCES'})
      if(mode==='invalid')return '65536'
      if(n===1||mode==='both')throw missing()
      return '12589\r\n/ws'
    },
    wait:async ms=>{t+=ms},clock:()=>t,
    remove:async path=>{events.push('closed '+path)},warn:()=>events.push('warn')
  }
  return {events,run:()=>openAudit('fixture',[],io)}
}
test('audit only restarts an absent port before navigation with a new profile',async()=>{
  const f=ports('late')
  const browser=await f.run()
  assert.equal(browser.port,12589)
  assert.deepEqual(f.events,['--user-data-dir=1','closed 1','warn','--user-data-dir=2'])
  await browser.close()
  assert.equal(f.events.at(-1),'closed 2')
})
test('audit startup exhausts exactly two attempts on a persistent missing port',async()=>{
  const f=ports('both')
  await assert.rejects(f.run,/Timeout: browser launch/)
  assert.deepEqual(f.events,['--user-data-dir=1','closed 1','warn','--user-data-dir=2','closed 2'])
})
test('audit refuses to retry on browser exit, spawn error, unreadable or invalid port',async()=>{
  for(const mode of ['exit','spawn','denied','invalid']){
    const f=ports(mode)
    await assert.rejects(f.run)
    assert.deepEqual(f.events,['--user-data-dir=1','closed 1'])
  }
})
