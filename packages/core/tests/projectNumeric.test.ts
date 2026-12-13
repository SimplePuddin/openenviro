import test from 'node:test'
import assert from 'node:assert/strict'
import {PROJECT_PARAMETER_KEYS,PROJECT_PARAMETERS,type ProjectParameter} from '../src/projectContracts.ts'
import {PROJECT_NUMERIC_BOUNDARY_VERSION,projectNumericDomain,projectNumericDraft,parseProjectNumeric,projectPercent} from '../src/projectNumeric.ts'
import {canonicalDecimalDraft,displayDecimalDraft} from '../src/localizedNumber.ts'
import {guidedNumber,guidedRawValue,changeGuidedNumber,newGuidedDraft,guidedPreview} from '../../../apps/web/src/guidedProject.ts'
import {projectDocumentFromDraft,editProjectDocument,parseProjectDocument} from '../src/projectSchema.ts'
import {syntheticProjectDraft} from '../src/projectStarter.ts'
import {replayKernelProject} from '../src/projectDependency.ts'
import {replayProjectDocument} from '../src/projectReplay.ts'
import {projectWorkspaceCopy} from '../../../apps/web/src/projectWorkspaceCopy.ts'
const parse=(key:ProjectParameter,text:string)=>parseProjectNumeric(key,text,'guided-new')
const valid=(value:number)=>({value,code:null})
const invalid={value:null,code:'INVALID'}
const missing={value:null,code:'MISSING'}
test('OE120 numeric v1 declares both population domains without altering legacy metadata',()=>{
 assert.equal(PROJECT_NUMERIC_BOUNDARY_VERSION,1)
 assert.deepEqual(projectNumericDomain('basePopulation','guided-new'),{minimum:0,maximum:Number.MAX_SAFE_INTEGER,integer:true})
 assert.deepEqual(projectNumericDomain('basePopulation','existing-project'),{minimum:0,maximum:Number.MAX_VALUE,integer:false})
 assert.equal(PROJECT_PARAMETERS.basePopulation.integer,true)
 for(const key of PROJECT_PARAMETER_KEYS.filter(k=>k!=='basePopulation'))assert.deepEqual(projectNumericDomain(key,'guided-new'),projectNumericDomain(key,'existing-project'))
})
test('OE120 numeric missing, explicit zero and negative zero are distinct',()=>{
 for(const key of PROJECT_PARAMETER_KEYS)for(const raw of ['',' ','\t'])assert.deepEqual(parse(key,raw),missing)
 for(const raw of ['0','-0','+0.000e-999999','0e99999'])assert.deepEqual(parse('recyclingFraction',raw),valid(0))
 assert.deepEqual(parse('baseWasteRate','0'),valid(0));assert.deepEqual(parse('baseYear','0'),invalid)
})
test('OE120 numeric percent scaling is lexical before binary64 conversion',()=>{
 for(const [raw,expected] of [['35',.35],['+0.01',.0001],['.5',.005],['1e2',1],['-100',-1],['-1.25e1',-.125]] as const)assert.deepEqual(parse('annualPopulationGrowth',raw),valid(expected))
 assert.deepEqual(parse('recyclingFraction','100.0001'),invalid)
 assert.deepEqual(parse('annualWasteRateGrowth','-100.01'),invalid)
})
test('OE120 numeric percentage bounds permit finite canonical values beyond finite display range',()=>{
 assert.equal(projectNumericDraft('annualPopulationGrowth',Number.MAX_VALUE),'1.7976931348623157e310')
 assert.deepEqual(parse('annualPopulationGrowth','1.7976931348623157e310'),valid(Number.MAX_VALUE))
 assert.deepEqual(parse('annualPopulationGrowth','1e310'),valid(1e308))
 for(const raw of ['1.8e310','1e311','1e999999'])assert.deepEqual(parse('annualPopulationGrowth',raw),invalid)
})
test('OE120 numeric underflow rejects erased nonzero but retains smallest representable fraction',()=>{
 for(const raw of ['5e-324','1e-322','-1e-322','1e-99999'])assert.deepEqual(parse('annualWasteRateGrowth',raw),invalid)
 assert.deepEqual(parse('recyclingFraction','5e-322'),valid(Number.MIN_VALUE))
 assert.deepEqual(parse('baseWasteRate','5e-324'),valid(Number.MIN_VALUE))
 assert.deepEqual(parse('baseWasteRate','1e-325'),invalid)
})
test('OE120 numeric strict grammar and length reject ambiguous drafts',()=>{
 for(const raw of ['NaN','Infinity','0x10','1,2','1.234,5','1,234.5','1 234.5','1e','1e-','1.','1e99999999999999999',' '.repeat(257),'1'.repeat(257)]){
  assert.deepEqual(parse('baseWasteRate',raw),invalid);assert.deepEqual(parse('annualPopulationGrowth',raw),invalid)
 }
})
test('OE120 numeric calendar, fractions and whole person domains reject out of range values',()=>{
 for(const [key,raw] of [['baseYear','10000'],['endYear','1.1'],['daysInYear','367'],['daysInYear','0'],['basePopulation','2.5'],['basePopulation','9007199254740992'],['baseWasteRate','-1'],['compostRejectFraction','101']] as [ProjectParameter,string][])assert.deepEqual(parse(key,raw),invalid)
 assert.deepEqual(parse('basePopulation','9007199254740991'),valid(Number.MAX_SAFE_INTEGER))
 assert.deepEqual(parseProjectNumeric('basePopulation','2.5','existing-project'),valid(2.5))
 assert.deepEqual(parseProjectNumeric('basePopulation','1e308','existing-project'),valid(1e308))
})
test('OE120 numeric display preserves intuitive decimal text and exact significant digits',()=>{
 for(const [value,text] of [[.35,'35'],[.55,'55'],[.01,'1'],[.001,'0.1'],[.30000000000000004,'30.000000000000004'],[0,'0'],[-1,'-100']] as const){assert.equal(projectNumericDraft('annualPopulationGrowth',value),text);assert.deepEqual(parse('annualPopulationGrowth',text),valid(value))}
 assert.equal(projectNumericDraft('baseYear',null),'');assert.throws(()=>projectNumericDraft('baseWasteRate',Infinity))
})
test('OE120 numeric 10000 deterministic binary64 samples round trip without display rounding',()=>{
 const buffer=new DataView(new ArrayBuffer(8));let seed=0x6a09e667;const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed}
 let checked=0
 while(checked<10000){buffer.setUint32(0,next());buffer.setUint32(4,next());const v=buffer.getFloat64(0);if(!Number.isFinite(v)||v<-1)continue;const raw=projectNumericDraft('annualPopulationGrowth',v);assert.deepEqual(parse('annualPopulationGrowth',raw),valid(v));checked++}
})
test('OE120 numeric all twelve parameter boundary values survive three locale round trips',()=>{
 for(const key of PROJECT_PARAMETER_KEYS){const spec=projectNumericDomain(key,'guided-new');for(const value of [spec.minimum,spec.maximum])for(const lang of ['en','tr','de']){const raw=projectNumericDraft(key,value);assert.deepEqual(parse(key,canonicalDecimalDraft(displayDecimalDraft(raw,lang),lang)),valid(value))}}
 assert.equal(projectPercent('basePopulation'),false);assert.equal(projectPercent('annualWasteRateGrowth'),true)
})
test('OE120 numeric guided field editing uses the shared exact conversion contract',()=>{
 const d=newGuidedDraft('numeric','medium');const value=.30000000000000004;const raw=guidedRawValue('recyclingFraction',value);assert.deepEqual(guidedNumber(changeGuidedNumber(d,'recyclingFraction',raw),'recyclingFraction'),valid(value))
 assert.equal(guidedPreview(changeGuidedNumber(d,'recyclingFraction','1e-324')).status,'INVALID')
 assert.equal(guidedPreview(changeGuidedNumber(d,'baseWasteRate','')).status,'MISSING')
})
test('OE120 numeric historical fractional population remains replayable with identical result',()=>{
 const base=projectDocumentFromDraft(syntheticProjectDraft('medium','numeric'));const doc=editProjectDocument(base,{basePopulation:250000.25});assert.equal(parseProjectDocument(doc).parameters.basePopulation.value,250000.25)
 assert.deepEqual(replayKernelProject(doc),replayProjectDocument(doc));assert.equal(replayKernelProject(doc).status,'READY')
})
test('OE120 numeric high precision edit retains independent daily mass and provenance',()=>{
 const d=newGuidedDraft('numeric','medium');const rate='1.2345678901234567';const preview=guidedPreview(changeGuidedNumber(d,'baseWasteRate',rate));assert.equal(preview.status,'READY');if(preview.status!=='READY')throw new Error('not ready')
 const p=preview.scenario.projection,years=preview.scenario.designYear-p.baseYear,expected=p.basePopulation*(1+p.annualPopulationGrowth)**years*Number(rate)*(1+(p.annualWasteRateGrowth??0))**years/1000
 assert.ok(Math.abs(preview.summary.dailyGenerated-expected)<=1e-10*Math.max(1,expected));assert.equal(p.baseWasteRate,Number(rate));assert.equal(d.original.parameters.baseWasteRate.source,'synthetic')
})
test('OE120 numeric contextual population help is present in all three languages',()=>{
 for(const locale of ['en','tr','de'] as const)assert.ok(projectWorkspaceCopy(locale).populationDomain.length>60)
})
