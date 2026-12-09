/** Facade tests run unchanged against source and installed Connect. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import {validCases,invalidCases} from '../../../tools/wte/wte_vectors.mjs';
import {calculateWasteToEnergy} from '../../core/src/wasteToEnergy.ts';
import {WTE_UNITS} from '../src/wteModels.mjs';
const facade=process.env.OE_CONNECT_PACKAGE_ROOT?pathToFileURL(join(process.env.OE_CONNECT_PACKAGE_ROOT,'dist/facade.mjs')):new URL('../src/facade.mjs',import.meta.url);
const {executeTool,listTools}=await import(facade.href),tool='calculate_waste_to_energy';
const definition=listTools().find(t=>t.name===tool),ajv=new Ajv2020({strict:true,allErrors:true,allowUnionTypes:true}),output=ajv.compile(definition.outputSchema);
function check(r){assert.ok(output(r),JSON.stringify(output.errors));}
function numericPaths(v,path='values'){if(typeof v==='number'||v===null)return v===null&&path==='values.auxiliaryFuel'?[]:[path];if(Array.isArray(v))return [...new Set(v.flatMap(x=>numericPaths(x,path+'[]')))];if(v&&typeof v==='object')return Object.entries(v).flatMap(([k,x])=>numericPaths(x,path+'.'+k));return [];}
for(const {id,input} of validCases())test(`WtE facade ${id} matches source, schema and every numerical unit`,async()=>{const before=structuredClone(input);const r=await executeTool(tool,input);assert.equal(r.status,'READY',JSON.stringify(r.issues));check(r);assert.deepEqual(input,before);assert.deepEqual(r.data.values,JSON.parse(JSON.stringify(calculateWasteToEnergy(input))));assert.deepEqual(r.data.units,WTE_UNITS);for(const path of numericPaths(r.data.values))assert.ok(Object.hasOwn(r.data.units,path),path);assert.match(r.model.fingerprint,/^sha256:[a-f0-9]{64}$/);assert.equal(r.data.scientificStatus,'CONCEPTUAL_COMPLETE_OXIDATION');});
for(const {id,input} of invalidCases())test(`WtE facade fails closed: ${id}`,async()=>{const r=await executeTool(tool,input);check(r);assert.ok(['INVALID','MISSING_INPUT'].includes(r.status),JSON.stringify(r));assert.equal(r.data,null);});
test('WtE input has no optional implicit scientific settings',async()=>{const r=await executeTool(tool,{});assert.equal(r.status,'MISSING_INPUT');assert.equal(r.data,null);assert.equal(r.issues.length,definition.inputSchema.required.length);});
test('WtE output schema rejects removed, renamed, nonfinite and spurious fields',async()=>{const r=await executeTool(tool,validCases()[0].input);for(const mutate of [x=>delete x.data.values.energy.netElectricKwhPerDay,x=>x.data.values.energy.annualKwh=1,x=>x.data.units['values.energy.netElectricKwhPerDay']='kWh/year',x=>x.data.values.throughput.processedWetKgPerDay='12',x=>x.data.values.energy.netElectricKwhPerDay=Infinity]){const x=structuredClone(r);mutate(x);assert.equal(output(x),false);}});
test('WtE parameter explanation gives schema, not guessed defaults',async()=>{const r=await executeTool('explain_parameter',{parameter:tool+'.capacityKgPerHour',locale:'tr'});assert.equal(r.status,'READY');assert.equal(r.data.suggestedValue,null);assert.equal(r.data.specification.type,'number');});
