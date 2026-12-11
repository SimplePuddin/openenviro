import test from 'node:test'
import assert from 'node:assert/strict'
import {newGuidedDraft,changeGuidedIdentity,changeGuidedNumber,guidedPreview,guidedProjectDraft,guidedRecyclingTrial,recyclingTrialExample,type GuidedDraft} from '../../../apps/web/src/guidedProject.ts'
import {guidedCopy} from '../../../apps/web/src/guidedProjectCopy.ts'
import {pageForFragment} from '../../../apps/web/src/focusedWorkspace.ts'
import {PROJECT_PARAMETER_KEYS} from '../src/projectContracts.ts'
import {canonicalDecimalDraft} from '../src/localizedNumber.ts'
const make=()=>newGuidedDraft('decision','medium')
const custom=()=>{
 let draft=newGuidedDraft('custom-decision')
 for(const key of ['name','city','country'] as const)draft=changeGuidedIdentity(draft,key,key)
 const fields={baseYear:'2030',basePopulation:'100000',annualPopulationGrowth:'0',startYear:'2031',endYear:'2035',designYear:'2035',baseWasteRate:'1.2',annualWasteRateGrowth:'0',recyclingFraction:'25',compostFractionOfResidual:'40',compostRejectFraction:'10',daysInYear:'365'}
 for(const key of PROJECT_PARAMETER_KEYS)draft=changeGuidedNumber(draft,key,fields[key])
 return draft
}
const close=(value:number,expected:number)=>assert.ok(Math.abs(value-expected)<=1e-10*Math.max(1,Math.abs(expected)),`${value} != ${expected}`)
const ready=(d:GuidedDraft,raw:string)=>{const result=guidedRecyclingTrial(d,raw);if(result.status!=='READY')throw Error('Expected valid comparison');return result}
// Independent arithmetic: 120 t/day, 365 days, five years, final landfill
// fraction = (1-recycling)*(1-compostFeedShare+compostFeedShare*rejectShare).
test('user scenario compares annual and lifetime landfill with independently calculated values',()=>{const d=custom(),before=JSON.stringify(d),r=ready(d,'35');close(r.annual,18220.8);close(r.lifetime,91104);close(r.annualDelta,-2803.2);close(r.lifetimeDelta,-14016);assert.equal(r.changed,true);assert.equal(JSON.stringify(d),before);const unchanged=guidedPreview(d);assert.equal(unchanged.status,'READY');if(unchanged.status!=='READY')throw Error('Draft changed');close(unchanged.summary.lifetimeLandfill,105120);assert.equal(r.draft.raw.recyclingFraction,'35')})
test('lower recycling share reports positive additional landfill, not a false saving',()=>{const r=ready(custom(),'0');close(r.annual,28032);close(r.annualDelta,7008);close(r.lifetimeDelta,35040)})
test('100 percent diversion is a mathematical comparison with zero landfill, not a feasibility claim',()=>{const r=ready(custom(),'100');assert.equal(r.lifetime,0);close(r.lifetimeDelta,-105120)})
test('unchanged share is not adoptable',()=>{const r=ready(make(),'35.0');assert.equal(r.changed,false);assert.equal(r.annualDelta,0);assert.equal(r.lifetimeDelta,0)})
test('only explicitly adopted recycling input becomes user-supplied',()=>{const d=make(),r=ready(d,'45');assert.deepEqual(Object.keys(r.draft.edited),['recyclingFraction']);const next=guidedProjectDraft(r.draft),before=guidedProjectDraft(d);assert.equal(next.parameters.recyclingFraction.source,'user');assert.equal(next.parameters.recyclingFraction.value,.45);for(const key of PROJECT_PARAMETER_KEYS)if(key!=='recyclingFraction')assert.deepEqual(next.parameters[key],before.parameters[key]);assert.deepEqual(next.name,before.name);assert.deepEqual(next.city,before.city);assert.equal(before.parameters.recyclingFraction.source,'synthetic')})
test('comparison uses the current draft, including subsequent changes to population and waste rate',()=>{const a=ready(custom(),'35'),d=changeGuidedNumber(custom(),'basePopulation','200000'),b=ready(d,'35');close(b.lifetime,a.lifetime*2);close(b.lifetimeDelta,a.lifetimeDelta*2)})
test('zero generation is valid, yields zero difference and does not imply an optimal target',()=>{const r=ready(changeGuidedNumber(custom(),'baseWasteRate','0'),'35');assert.equal(r.annual,0);assert.equal(r.lifetimeDelta,0);assert.equal(r.changed,true)})
test('unchanged other project inputs including reject share and horizon are retained',()=>{let d=changeGuidedNumber(custom(),'compostRejectFraction','100');d=changeGuidedNumber(d,'endYear','2033');d=changeGuidedNumber(d,'designYear','2033');const r=ready(d,'35');close(r.lifetime,120*.65*365*3);assert.equal(r.draft.raw.endYear,'2033')})
for(const raw of ['101','-1','NaN','Infinity','0x20','1.234,5','1e999','1e-999','5e-324','bad'])test('invalid comparison hides results and adoption: '+raw,()=>{assert.deepEqual(guidedRecyclingTrial(make(),raw),{status:'INVALID'})})
for(const raw of ['',' '])test('missing comparison hides results: '+JSON.stringify(raw),()=>{assert.deepEqual(guidedRecyclingTrial(make(),raw),{status:'MISSING'})})
test('invalid or incomplete baseline cannot create a trial',()=>{for(const draft of [newGuidedDraft('blank'),changeGuidedNumber(make(),'baseWasteRate','invalid'),changeGuidedNumber(make(),'endYear','2030')])assert.deepEqual(guidedRecyclingTrial(draft,'45'),{status:'INVALID'})})
test('explicit teaching example increments by ten percentage points, capped at 100',()=>{assert.equal(recyclingTrialExample(make()),'45');assert.equal(recyclingTrialExample(changeGuidedNumber(make(),'recyclingFraction','97')),'100');assert.equal(recyclingTrialExample(changeGuidedNumber(make(),'recyclingFraction','100')),'100');assert.equal(recyclingTrialExample(changeGuidedNumber(make(),'recyclingFraction','')),'')})
test('Turkish and German decimal entries yield the identical candidate',()=>{for(const lang of ['tr','de'])assert.deepEqual(ready(make(),canonicalDecimalDraft('42,5',lang)),ready(make(),'42.5'))})
test('localized beginner comparison exposes all labels and scope',()=>{for(const lang of ['en','tr','de'] as const){const t=guidedCopy(lang);for(const key of ['quickReview','reviewInputs','trialTitle','trialHelp','trialExample','trialShare','trialCurrent','trialAlternative','trialDifference','trialUse','trialDiscard'] as const)assert.ok(t[key].trim().length>0);assert.match(t.trialExample,/10/);assert.match(t.trialExample,/100/)}})
test('guided landing fragment is known during initial focused navigation',()=>assert.equal(pageForFragment('#oe-guided-start'),'scenario'))
