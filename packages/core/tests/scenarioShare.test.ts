import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sakaryaCityScenario} from '../src/cityScenario.ts'
import {encodeShareFragment,decodeShareFragment,makeShareURL,readShareText,isShareFragment,SHARE_PREFIX,SHARE_LIMIT} from '../../../apps/web/src/scenarioShare.ts'
const base='https://simplepuddin.github.io/openenviro/'
const original=sakaryaCityScenario()
const raw=(s:string)=>SHARE_PREFIX+Buffer.from(s).toString('base64url')
test('share roundtrip canonical applied inputs',()=>assert.deepEqual(decodeShareFragment(encodeShareFragment(original)),original))
test('link excludes query and old fragment',()=>{const u=new URL(makeShareURL(base+'?private=1#other',original));assert.equal(u.search,'');assert.equal(u.pathname,'/openenviro/');assert.deepEqual(readShareText(u.href,base),original)})
test('Unicode text and provenance roundtrip',()=>{const x={...original,name:'İzmir / Köln 🌱',provenance:{...original.provenance,note:'Örnek – ä ß 中文'}};assert.deepEqual(decodeShareFragment(encodeShareFragment(x)),x)})
test('input normalized and isolated',()=>{const x={...original,name:'  New city  '};const h=encodeShareFragment(x);x.name='changed';assert.equal(decodeShareFragment(h).name,'New city')})
test('maximum allowed note and names survive',()=>{const x={...original,name:'界'.repeat(120),city:{name:'ö'.repeat(120),country:'字'.repeat(120)},provenance:{...original.provenance,note:'é'.repeat(2000)}};assert.deepEqual(decodeShareFragment(encodeShareFragment(x)),x)})
test('explicit size budget rejects long UTF-8 link',()=>{const x={...original,name:'界'.repeat(120),city:{name:'界'.repeat(120),country:'界'.repeat(120)},provenance:{...original.provenance,note:'😀'.repeat(1000)}};assert.ok(encodeShareFragment(x).length<=SHARE_LIMIT);assert.throws(()=>decodeShareFragment(SHARE_PREFIX+'A'.repeat(SHARE_LIMIT)))})
for(const h of ['#scenario-manager','#oe-share-v2.abc',SHARE_PREFIX,SHARE_PREFIX+'a',SHARE_PREFIX+'abcd=',SHARE_PREFIX+'a/bc',SHARE_PREFIX+'a%20b',SHARE_PREFIX+'////',SHARE_PREFIX+'ab\ncd',SHARE_PREFIX+'_w',raw('not json'),raw('[]'),raw('null'),raw(JSON.stringify({...original,unknown:1})),raw(JSON.stringify({...original,schemaVersion:2})),raw(JSON.stringify({...original,projection:{...original.projection,recyclingFraction:2}})),raw(JSON.stringify(original,null,2)),raw(JSON.stringify(original).replace('"schemaVersion":1','"schemaVersion":1,"schemaVersion":1')),raw(JSON.stringify(original).replace('"name":"Sakarya 2031-2060"','"name":" Sakarya 2031-2060 "'))])test('reject malformed link '+h.slice(0,35),()=>assert.throws(()=>decodeShareFragment(h)))
for(const u of ['https://evil.example/openenviro/','https://simplepuddin.github.io/other/','http://simplepuddin.github.io/openenviro/','https://x@simplepuddin.github.io/openenviro/','https://simplepuddin.github.io/openenviro/?x=1','javascript:alert(1)','file:///openenviro/'])test('reject different URL '+u,()=>assert.throws(()=>readShareText(u+encodeShareFragment(original),base)))
test('accept raw fragment, surrounding paste whitespace',()=>assert.deepEqual(readShareText('  '+encodeShareFragment(original)+'  ',base),original))
test('reject huge pasted text before parsing',()=>assert.throws(()=>readShareText('x'.repeat(SHARE_LIMIT+2049),base)))
test('recognize share namespace only',()=>{assert.ok(isShareFragment(SHARE_PREFIX));assert.ok(!isShareFragment('#scenario-manager'))})
test('no library or output fields allowed',()=>assert.throws(()=>encodeShareFragment({...original,records:[],output:{}})))
test('refuse non HTTP origin',()=>assert.throws(()=>makeShareURL('file:///openenviro/',original)))
