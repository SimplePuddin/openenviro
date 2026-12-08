import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {municipalObservedRecord} from '../src/municipalObserved.ts'
import {municipalRecord,MUNICIPAL_SOURCE} from '../src/municipalReference.ts'

test('the browser record matches every shared structure independently extracted from the ODS',()=>{
 const extracted=JSON.parse(readFileSync(new URL('../../../data/municipal/defra-milton-keynes-2024-25.json',import.meta.url),'utf8')),r=municipalObservedRecord()
 for(const key of ['source','identity','household','nonHouseholdCollected','allLocalAuthorityCollected','allLocalAuthorityManaged','checks','unit','unitEvidence'] as const)assert.deepEqual(r[key],extracted[key],key)
 assert.equal(Object.keys(extracted.sourceCells).length,82)
})
test('published municipal record pins the original workbook bytes and content identity',()=>{
 const r=municipalObservedRecord(),bytes=readFileSync(new URL('../../../data/municipal/defra-la-regional-2024-25.ods',import.meta.url))
 assert.equal(bytes.length,2141218)
 assert.equal(createHash('sha256').update(bytes).digest('hex'),'81884b926434a1064f127b93aec466b9bb1017c892e5ddafb2f951dd8a36bf86')
 assert.equal(r.source.workbookBytes,bytes.length)
 assert.equal(r.source.workbookSha256,createHash('sha256').update(bytes).digest('hex'))
 assert.equal(r.source.contentXmlSha256,'5b93082b0e67b602d36a8406afd46f78e57af32967d7351bca8cf4632fac2f42')
 assert.equal(r.source.rawWorkbookVerified,true)
})
test('source provenance retains the period, unit, identity, publication and licence',()=>{
 const r=municipalObservedRecord()
 assert.equal(r.kind,'openenviro-municipal-observed');assert.equal(r.schemaVersion,1);assert.equal(r.status,'PUBLISHED_STATISTICS_WORKBOOK_VERIFIED');assert.equal(r.unit,'metric tonnes')
 assert.deepEqual(r.identity,{authority:'Milton Keynes Council',onsCode:'E06000042',authorityType:'Unitary',region:'South East',country:'England',financialYear:'2024-25',periodStart:'2024-04-01',periodEnd:'2025-03-31'})
 assert.equal(r.source.released,'2026-03-31');assert.equal(r.source.accessed,'2026-12-08');assert.equal(r.source.licence,'OGL-3.0');assert.equal(r.source.licenceExclusionsApply,true)
 assert.match(r.source.workbookUrl,/^https:\/\/assets\.publishing\.service\.gov\.uk\/media\/69c68a6578ca1aa5a63609c3\/LA_and_Regional_Spreadsheet_2024-25\.ods$/)
 assert.match(r.source.publicationUrl,/^https:\/\/www\.gov\.uk\//);assert.match(r.source.attribution,/Defra \(WasteDataFlow\).*Open Government Licence v3\.0/)
})
test('household Table 1 row retains every reported category and its source cell',()=>{
 const h=municipalObservedRecord().household
 assert.equal(h.scope,'HOUSEHOLD_EX_NI192');assert.equal(h.sheet,'Table_1');assert.equal(h.row,3582)
 assert.deepEqual(h.identityCells,{financialYear:'A3582',onsCode:'C3582',authority:'E3582'})
 assert.deepEqual(h.tonnes,{total:116098,recycled:73375,dryRecycled:35515,organicRecycled:37860,notRecycled:42723,regularNotRecycled:28362,civicNotRecycled:6622,otherNotRecycled:6320,estimatedRejects:1419,landfilled:null})
 assert.deepEqual(h.cells,{total:'H3582',recycled:'I3582',dryRecycled:'J3582',organicRecycled:'K3582',notRecycled:'L3582',regularNotRecycled:'M3582',civicNotRecycled:'N3582',otherNotRecycled:'O3582',estimatedRejects:'P3582'})
})
test('household subtotal relations preserve the original reported integer tonnes',()=>{
 const r=municipalObservedRecord(),h=r.household.tonnes,c=r.checks
 assert.equal(h.dryRecycled+h.organicRecycled,h.recycled)
 assert.equal(h.recycled+h.notRecycled,h.total)
 assert.equal(h.regularNotRecycled+h.civicNotRecycled+h.otherNotRecycled+h.estimatedRejects,h.notRecycled)
 assert.equal(c.householdRecyclingComponentsSumTonnes,73375);assert.equal(c.householdRecyclingComponentsMinusPublishedTonnes,0)
 assert.equal(c.householdCategoriesSumTonnes,116098);assert.equal(c.householdCategoriesMinusPublishedTotalTonnes,0)
 assert.equal(c.householdNotRecycledComponentsSumTonnes,42723);assert.equal(c.householdNotRecycledComponentsMinusPublishedTonnes,0)
})
test('household landfill stays unknown instead of borrowing the wider-scope 488 tonnes',()=>{
 const r=municipalObservedRecord()
 assert.equal(r.household.tonnes.landfilled,null)
 assert.equal(r.allLocalAuthorityManaged.tonnes.landfilled,488)
 assert.notEqual(r.household.scope as string,r.allLocalAuthorityManaged.scope as string)
 assert.notEqual(r.household.tonnes.notRecycled as number,r.allLocalAuthorityManaged.tonnes.landfilled as number)
 assert.ok(r.limits.some(s=>s.includes('488 tonnes')&&s.includes('latter scope only')))
})
test('a displayed unavailable dash overrides the workbook numeric zero for non-household rejects',()=>{
 const n=municipalObservedRecord().nonHouseholdCollected
 assert.equal(n.sheet,'Table_1');assert.equal(n.scope,'NON_HOUSEHOLD_COLLECTED')
 assert.deepEqual(n.tonnes,{total:6442,recycled:4606,notRecycled:1836,estimatedRejects:null})
 assert.deepEqual(n.cells,{total:'Q3582',recycled:'R3582',notRecycled:'S3582',estimatedRejects:'T3582'})
 assert.deepEqual(n.missing.estimatedRejects,{display:'-',storedValue:0,meaning:'Unavailable, not zero'})
})
test('household and non-household collection totals reproduce the wider collection denominator',()=>{
 const r=municipalObservedRecord(),c=r.allLocalAuthorityCollected
 assert.equal(r.household.tonnes.total+r.nonHouseholdCollected.tonnes.total,c.tonnes.total)
 assert.deepEqual(c.tonnes,{total:122540,recycled:77981,notRecycled:44560,estimatedRejects:1419})
 assert.deepEqual(c.cells,{total:'G3582',recycled:'U3582',notRecycled:'V3582',estimatedRejects:'W3582'})
 assert.equal(r.checks.collectionScopeTotalTonnes,122540);assert.equal(r.checks.collectionScopeTotalMinusPublishedTonnes,0)
})
test('all-waste collected categories retain their published one-tonne difference',()=>{
 const r=municipalObservedRecord(),c=r.allLocalAuthorityCollected.tonnes
 assert.equal(c.recycled+c.notRecycled,122541);assert.equal(c.total,122540)
 assert.equal(r.checks.allCollectedCategoriesSumTonnes,122541);assert.equal(r.checks.allCollectedCategoriesMinusPublishedTotalTonnes,1)
})
test('all-waste management Table 2 retains all categories and exact source cells',()=>{
 const m=municipalObservedRecord().allLocalAuthorityManaged
 assert.equal(m.scope,'ALL_LA_COLLECTED_INCLUDING_NON_HOUSEHOLD');assert.equal(m.sheet,'Table_2');assert.equal(m.row,1305)
 assert.deepEqual(m.identityCells,{financialYear:'A1305',onsCode:'D1305',authority:'F1305'})
 assert.deepEqual(m.tonnes,{landfilled:488,incinerationWithEnergyRecovery:42563,incinerationWithoutEnergyRecovery:12,recycledComposted:77981,other:1497,total:122540,intermediateInput:60941})
 assert.deepEqual(m.cells,{landfilled:'H1305',incinerationWithEnergyRecovery:'I1305',incinerationWithoutEnergyRecovery:'J1305',recycledComposted:'K1305',other:'L1305',total:'M1305',intermediateInput:'N1305'})
})
test('terminal categories preserve the one-tonne discrepancy without scaling or a balancing adjustment',()=>{
 const r=municipalObservedRecord(),m=r.allLocalAuthorityManaged.tonnes
 const sum=m.landfilled+m.incinerationWithEnergyRecovery+m.incinerationWithoutEnergyRecovery+m.recycledComposted+m.other
 assert.equal(sum,122541);assert.equal(r.checks.terminalCategorySumTonnes,sum)
 assert.equal(r.checks.terminalCategoriesMinusPublishedTotalTonnes,1)
 assert.equal(r.checks.balancingAdjustmentTonnes,0);assert.equal(m.total,122540);assert.equal(m.other,1497)
})
test('intermediate treatment input is retained separately and never added to terminal totals',()=>{
 const r=municipalObservedRecord()
 assert.equal(r.allLocalAuthorityManaged.tonnes.intermediateInput,60941)
 assert.equal(r.allLocalAuthorityManaged.intermediateIsAdditionalTerminalCategory,false)
 assert.equal(r.checks.intermediateInputExcludedFromTerminalSum,true)
 assert.equal(r.checks.terminalCategorySumTonnes,122541)
 assert.notEqual(r.checks.terminalCategorySumTonnes,183482)
 assert.ok(r.notes.some(n=>n.locator==='Table_2!A1373'&&n.meaning.includes('overlaps')))
})
test('source notes retain treatment estimates, overlapping pathways and the missing-value convention',()=>{
 const r=municipalObservedRecord()
 assert.ok(r.limits.some(s=>s.includes('not independent field measurements')&&s.includes('estimated')))
 assert.ok(r.notes.some(n=>n.locator==='Table_2!A1371'&&n.meaning.includes('moisture loss')))
 assert.ok(r.notes.some(n=>n.locator==='Notes!B25'&&n.meaning.includes('rejected')))
 assert.ok(r.notes.some(n=>n.locator==='Notes!B35'&&n.meaning.includes('not be interpreted as a numeric zero')))
 assert.equal(Object.hasOwn(r,'scenario'),false);assert.equal(Object.hasOwn(r,'engineFingerprint'),false)
})
test('published data never applies its tonnages to or mutates the original rounded-reference scenario',()=>{
 const before=JSON.stringify(municipalRecord()),r=municipalObservedRecord()
 assert.equal(r.household.tonnes.total,116098)
 assert.equal(JSON.stringify(municipalRecord()),before)
 assert.equal(MUNICIPAL_SOURCE.rawWorkbookVerified,false)
 assert.equal(municipalRecord().source.annualTotalTonnes,null)
 assert.equal(municipalRecord().scenario,null)
 assert.equal(municipalRecord({totalTonnes:100000,landfillShareOfNotRecycled:.1,density:.8,cover:.2,reserve:.2}).scenario!.landfill,3680)
})
test('the complete published snapshot is deeply immutable',()=>{
 const r=municipalObservedRecord()
 function check(value:unknown){if(value&&typeof value==='object'){assert.ok(Object.isFrozen(value));for(const child of Object.values(value))check(child)}}
 check(r)
 assert.throws(()=>Object.assign(r.household.tonnes,{landfilled:488}))
 assert.throws(()=>Object.assign(r.source,{workbookSha256:'changed'}))
 assert.throws(()=>Object.assign(r.allLocalAuthorityManaged.cells,{landfilled:'H999'}))
 assert.equal(municipalObservedRecord().household.tonnes.landfilled,null)
})
test('export is deterministic JSON without lost missing-value markers or nonfinite numbers',()=>{
 const r=municipalObservedRecord(),text=JSON.stringify(r)
 assert.deepEqual(JSON.parse(text),r);assert.equal(text,JSON.stringify(municipalObservedRecord()))
 assert.equal(JSON.parse(text).nonHouseholdCollected.tonnes.estimatedRejects,null)
 function check(value:unknown){if(typeof value==='number')assert.ok(Number.isFinite(value));else if(value&&typeof value==='object')for(const child of Object.values(value))check(child)}
 check(r)
})
