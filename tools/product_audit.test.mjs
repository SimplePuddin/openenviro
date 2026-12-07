import test from 'node:test';import assert from 'node:assert/strict';import {inspectAX,inspectResult} from './product_audit.mjs'
const node=(role,name,ignored=false)=>({role:{value:role},name:{value:name},ignored,backendDOMNodeId:123})
const nodes=[node('button','Save'),node('link','Open')]
const expected={lang:'tr',theme:'light',width:390,page:'all'}
const base={lang:'tr',theme:'light',rootTitle:true,visibleMain:1,visibleH1:1,forms:2,viewport:390,scroll:390,duplicateIds:[],brokenLabels:[],brokenReferences:[],unnamedFormControls:[]}
test('visible accessible controls have names',()=>assert.deepEqual(inspectAX(nodes),[]))
test('unnamed interactive role is detected',()=>assert.equal(inspectAX([node('slider','')]).length,1))
test('hidden AX nodes are not counted',()=>assert.deepEqual(inspectAX([node('textbox','',true)]),[]))
test('static unnamed text is not a control',()=>assert.deepEqual(inspectAX([node('StaticText','')]),[]))
test('whitespace name is rejected',()=>assert.equal(inspectAX([node('searchbox','  ')]).length,1))
test('valid audit result passes',()=>assert.equal(inspectResult(base,nodes,expected),true))
for(const key of ['duplicateIds','brokenLabels','brokenReferences','unnamedFormControls'])test('reject '+key,()=>assert.throws(()=>inspectResult({...base,[key]:['bad']},nodes,expected),/semantic audit/))
test('reject missing document landmark',()=>assert.throws(()=>inspectResult({...base,visibleMain:0},nodes,expected),/landmarks/))
test('reject page overflow',()=>assert.throws(()=>inspectResult({...base,scroll:400},nodes,expected),/overflow/))
test('reject unnamed AX control',()=>assert.throws(()=>inspectResult(base,[...nodes,node('button','')],expected),/semantic audit/))
test('reject absent accessible tree',()=>assert.throws(()=>inspectResult(base,[],expected),/empty AX/))
