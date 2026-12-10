import test from 'node:test'
import assert from 'node:assert/strict'
import { CITY_FIELD_GROUPS, CITY_IDENTITY_FIELDS, CITY_PARAMETER_KEYS, cityFieldUnit, cityIdentityState, cityNumberState, cityNumberValid, cityScheduleIssue, fieldDescriptionId, isInvalidField } from '../../../apps/web/src/cityFormPresentation.ts'
import { cityFormCopy } from '../../../apps/web/src/cityFormCopy.ts'
import { parameterFields, guidedUnitLabel } from '../../../apps/web/src/parameterFieldCopy.ts'
import { cityScenarioDraft } from '../src/cityWorkspace.ts'
import { sakaryaCityScenario } from '../src/cityScenario.ts'
import { PROJECT_PARAMETER_KEYS } from '../src/projectContracts.ts'

test('city form groups contain every existing parameter and identity exactly once',()=>{
 const keys=CITY_FIELD_GROUPS.flatMap(g=>[...g.keys])
 assert.equal(keys.length,12);assert.equal(new Set(keys).size,12)
 assert.deepEqual([...Object.values(CITY_PARAMETER_KEYS)].sort(),[...PROJECT_PARAMETER_KEYS].sort())
 assert.deepEqual([...CITY_IDENTITY_FIELDS],['name','city','country'])
 for(const key of keys)assert.ok(Object.hasOwn(CITY_PARAMETER_KEYS,key))
})
test('display units preserve fraction and percent boundaries',()=>{
 assert.equal(cityFieldUnit('growth'),'%/year');assert.equal(cityFieldUnit('wasteGrowth'),'%/year')
 assert.equal(cityFieldUnit('compost'),'%');assert.equal(cityFieldUnit('rejects'),'%')
 assert.equal(cityFieldUnit('baseWasteRate'),'kg/person/day');assert.equal(cityFieldUnit('days'),'day/year')
 assert.equal(cityFieldUnit('basePopulation'),'person');assert.equal(cityFieldUnit('startYear'),'year')
})
test('source states distinguish unchanged declarations from unapplied drafts',()=>{
 for(const source of ['synthetic','legacy','published','user'] as const){
   assert.equal(cityNumberState('baseWasteRate','1.2','1.2',source),source)
   assert.equal(cityNumberState('baseWasteRate','1.3','1.2',source),'draft')
   assert.equal(cityNumberState('baseWasteRate','','1.2',source),'missing')
   assert.equal(cityNumberState('baseWasteRate','-1','1.2',source),'invalid')
 }
 assert.equal(cityIdentityState('City','City'),'committed');assert.equal(cityIdentityState('New','City'),'draft')
 assert.equal(cityIdentityState(' ','City'),'missing');assert.equal(cityIdentityState('x'.repeat(121),'City'),'invalid')
})
test('validate existing city domain without imposing whole-person guided starter limits',()=>{
 for(const raw of ['0','0.5','250000','1e20'])assert.equal(cityNumberValid('basePopulation',raw),true,raw)
 for(const raw of ['','-1','1.234,5','0x10','NaN','Infinity','1e-999','1e999'])assert.equal(cityNumberValid('basePopulation',raw),false,raw)
 for(const raw of ['0','50','100'])assert.equal(cityNumberValid('recycling',raw),true,raw)
 for(const raw of ['-0.1','100.01','1e-323'])assert.equal(cityNumberValid('recycling',raw),false,raw)
 assert.equal(cityNumberValid('growth','-100'),true);assert.equal(cityNumberValid('growth','-100.001'),false)
 for(const raw of ['1','366'])assert.equal(cityNumberValid('days',raw),true,raw)
 for(const raw of ['0','365.5','367'])assert.equal(cityNumberValid('days',raw),false,raw)
})
test('the immutable historical reference remains compatible; year order and 200-year limit are separate checks',()=>{
 const d=cityScenarioDraft(sakaryaCityScenario())
 for(const key of CITY_FIELD_GROUPS.flatMap(g=>[...g.keys]))assert.equal(cityNumberValid(key,d[key]),true,key)
 assert.equal(cityScheduleIssue(d),null)
 assert.equal(cityScheduleIssue({...d,designYear:'1900'}),'order')
 assert.equal(cityScheduleIssue({...d,baseYear:'2032',startYear:'2031'}),'order')
 assert.equal(cityScheduleIssue({...d,baseYear:'2000',startYear:'2000',endYear:'2199',designYear:'2199'}),null)
 assert.equal(cityScheduleIssue({...d,baseYear:'2000',startYear:'2000',endYear:'2200',designYear:'2199'}),'horizon')
 assert.equal(cityScheduleIssue({...d,startYear:''}),null)
})
test('all 15 parameter explanations and all source states are localized; help relationships include actual state IDs',()=>{
 for(const lang of ['en','tr','de'] as const){
   const t=cityFormCopy(lang)
   for(const key of [...CITY_IDENTITY_FIELDS,...PROJECT_PARAMETER_KEYS])assert.ok(parameterFields[lang][key].every(s=>s.trim().length>0),lang+' '+key)
   for(const key of CITY_FIELD_GROUPS.flatMap(g=>[...g.keys]))assert.ok(guidedUnitLabel(lang,cityFieldUnit(key)))
   for(const status of ['missing','invalid','draft','committed','synthetic','user','legacy','published'] as const)assert.ok(t.states[status].trim())
 }
 assert.equal(fieldDescriptionId('city-growth','draft'),'city-growth-help city-growth-source')
 assert.equal(fieldDescriptionId('population'),'population-help')
 assert.equal(isInvalidField('missing'),true);assert.equal(isInvalidField('invalid'),true);assert.equal(isInvalidField('draft'),false)
})
