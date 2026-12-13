/** Execute the built page's actual module and solver against a small DOM fixture.
 * This checks state/events, not browser rendering, accessibility, or download IO.
 * Actual Chromium tasks and independent downloaded-file replay remain mandatory.
 */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createContext,SourceTextModule,runInContext} from 'node:vm';
import {webcrypto,createHash} from 'node:crypto';
const [filename,...extra]=process.argv.slice(2);
assert.ok(filename&&!extra.length,'Usage: node --experimental-vm-modules tools/studios/verify_connected_state.mjs HTML');
const html=await readFile(filename,'utf8');
assert.ok(Buffer.byteLength(html)<=1048576);
const imports=JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
const script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
const staticNodes=new Map(),captured=new Map(),urls=new Map();
let serial=0;
function matches(e,selector){
 if(selector.startsWith('.'))return e.className.split(/\s+/).includes(selector.slice(1));
 if(selector==='[data-t]')return e.dataset.t!==undefined;
 const dest=selector.match(/^\[data-dest="(\d+)"\]$/);if(dest)return e.dataset.dest===dest[1];
 assert.match(selector,/^[a-z]+$/,'Unsupported fixture selector');return e.tagName===selector.toUpperCase();
}
class Element {
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.style={};this.handlers=new Map();this.hidden=false;this.disabled=false;this.id='';this.className='';this._text='';this._value='';this.files=[];this.checked=false;}
 set textContent(v){this._text=String(v);this.children=[];}
 get textContent(){return this._text+this.children.map(e=>e.textContent).join('');}
 append(...children){for(const e of children){assert.ok(e instanceof Element);e.parent=this;this.children.push(e);}}
 replaceChildren(...children){this.children=[];this._text='';this.append(...children);}
 get firstChild(){return this.children[0];}get lastChild(){return this.children.at(-1);}
 get options(){return this.children.filter(e=>e.tagName==='OPTION');}
 set value(v){v=String(v);this._value=this.tagName==='SELECT'&&this.options.length&&!this.options.some(o=>o.value===v)?'':v;}
 get value(){return this._value;}
 addEventListener(type,fn){this.handlers.set(type,[...(this.handlers.get(type)??[]),fn]);}
 async fire(type){for(const fn of this.handlers.get(type)??[])await fn({target:this});}
 click(){assert.ok(!this.disabled,'Disabled fixture control: '+this.id);if(this.tagName==='INPUT'&&this.type==='checkbox'){this.checked=!this.checked;return this.fire('change');}if(this.tagName==='A'){assert.ok(urls.has(this.href));captured.set(this.download,urls.get(this.href));}return this.fire('click');}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(e=>e!==this);}
 *descendants(){for(const e of this.children){yield e;yield*e.descendants();}}
 querySelectorAll(s){const parts=s.split(',');return [...this.descendants()].filter(e=>parts.some(p=>matches(e,p)));}
 querySelector(s){return this.querySelectorAll(s)[0]??null;}
}
// Static IDs and attributes come from the exact HTML. Dynamic children come
// from its actual event handlers. This fixture intentionally does not model CSS.
const body=html.split('<body>')[1].split('<script type="module">')[0];
for(const m of body.matchAll(/<([a-z][a-z0-9]*)\b([^<>]*)>/gi)){
 const id=m[2].match(/\bid="([^"]+)"/);if(!id)continue;
 const e=new Element(m[1]);e.id=id[1];e.hidden=/\bhidden(?:\s|$)/.test(m[2]);e.disabled=/\bdisabled(?:\s|$)/.test(m[2]);const t=m[2].match(/\bdata-t="([^"]+)"/);if(t)e.dataset.t=t[1];assert.ok(!staticNodes.has(e.id),'Duplicate static id '+e.id);staticNodes.set(e.id,e);
}
const root=new Element('html');root.lang='en';const bodyNode=new Element('body');
function all(){return [...staticNodes.values()].flatMap(e=>[e,...e.descendants()]);}
function get(id){return all().find(e=>e.id===id)??null;}
const $=id=>{const e=get(id);assert.ok(e,'Missing fixture element '+id);return e;};$('lang').value='en';
const document={documentElement:root,body:bodyNode,createElement:tag=>new Element(tag),getElementById:get,querySelectorAll:s=>all().filter(e=>matches(e,s))};
const context=createContext({document,TextEncoder,TextDecoder,Uint8Array,crypto:webcrypto,atob,Blob,URL:{createObjectURL:blob=>{const u='fixture:'+ ++serial;urls.set(u,blob);return u;},revokeObjectURL:u=>urls.delete(u)},setTimeout:fn=>{fn();return 0;}});
// All cloned UI values are finite JSON contracts. Keep cloned objects in the
// module realm so the real solver's strict plain-object validation is retained.
runInContext('globalThis.structuredClone=value=>JSON.parse(JSON.stringify(value))',context);
const modules=new Map();for(const [key,uri] of Object.entries(imports)){assert.match(uri,/^data:text\/javascript;base64,[A-Za-z0-9+/=]+$/);modules.set(key,new SourceTextModule(Buffer.from(uri.split(',')[1],'base64').toString('utf8'),{context,identifier:key}));}
const page=new SourceTextModule(script,{context,identifier:'fixture:actual-page'});
await page.link(async key=>{assert.ok(modules.has(key),'Unknown module '+key);return modules.get(key);});await page.evaluate();
const names=[];const pass=s=>{names.push(s);console.log('CONNECTED STATE FIXTURE PASS:',s);};
const click=async id=>$(id).click();
const input=async(id,v)=>{const e=$(id);assert.ok(!e.disabled);e.value=v;assert.equal(e.value,v,'Fixture option missing '+id);await e.fire(e.tagName==='SELECT'?'change':'input');};
const choose=async(id,bytes)=>{const e=$(id);assert.ok(!e.disabled);e.files=[{size:bytes.length,arrayBuffer:async()=>Uint8Array.from(bytes).buffer}];await e.fire('change');e.files=[];};
const hidden=()=>$('networkResult').hidden&&$('networkSaveRouting').disabled&&$('networkSavePlan').disabled&&$('networkSaveReport').disabled;
const calculate=async()=>{await click('networkCalculate');assert.ok(!$('networkResult').hidden,$('networkStatus').textContent);return JSON.parse($('networkRaw').textContent);};
const state=()=>({sectionHidden:$('networkSection').hidden,editorHidden:$('networkEditor').hidden,noticeHidden:$('networkNotice').hidden,notice:$('networkNotice').textContent});
assert.equal(root.dataset.ready,'true');assert.ok($('networkSection').hidden&&$('networkEditor').hidden&&hidden());
await click('example');assert.ok(!$('calculate').disabled);assert.ok($('networkSection').hidden&&!$('networkNotice').hidden,JSON.stringify(state()));assert.match($('networkNotice').textContent,/calculate/i);assert.doesNotMatch($('networkNotice').textContent,/cleared/i);pass('First example requires primary calculation and shows truthful notice');
await click('calculate');assert.ok(!$('networkSection').hidden&&$('networkEditor').hidden&&!$('networkStart').disabled);await click('networkStart');assert.ok(!$('networkEditor').hidden&&$('networkNotice').hidden&&hidden());assert.equal($('network-entry-0').value,'');assert.equal($('network-0-0-capacity').value,'');assert.equal($('network-route-0-0').value,'');await click('networkCalculate');assert.ok(hidden());assert.match($('networkStatus').textContent,/Cannot/);pass('Blank editor refuses missing settings');
await input('network-entry-0','facility-1');await input('network-kind-0','ASSUMPTION');await input('network-citation-0','Synthetic state fixture');await input('network-0-0-capacity','6,5');await input('network-0-0-hours','10');await input('network-0-0-availability','100');await click('network-0-0-target-0-c0');await input('network-0-0-product-0-0','80');await input('network-0-0-product-0-1','0');await input('network-0-0-other-0','0');await input('network-0-0-other-1','0');for(const [j,k] of ['OTHER_BOUNDARY','UNRESOLVED','UNRESOLVED','DISPOSAL'].entries())await input('network-route-0-'+j,k);
let r=await calculate();assert.deepEqual([r.facilities[0].feed.wetMass,r.closure.byDisposition.DISPOSAL.wetMass,r.closure.byDisposition.OTHER_BOUNDARY.wetMass,r.closure.byDisposition.UNRESOLVED.wetMass,r.closure.terminal.wetMass],[65,54,36,10,100]);pass('Actual manual field handlers produce the hand oracle');
await click('networkAdd');assert.ok(hidden());await input('network-route-0-3','FACILITY:facility-2');assert.ok(!$('network-route-1-3').options.some(o=>o.value==='FACILITY:facility-1'));await click('network-remove-1');assert.equal($('network-route-0-3').value,'');await click('network-add-stage-0');await click('network-0-0-add-product');assert.equal($('networkFacilities').querySelectorAll('.network-product').length,5);assert.ok(hidden());pass('Structural edits clear stale outputs and removed targets');
await click('networkExample');r=await calculate();assert.deepEqual(r.facilities.map(f=>f.feed.wetMass),[65,29]);assert.deepEqual([r.closure.terminal.wetMass,r.closure.terminal.waterMass,r.closure.terminal.dryMass],[100,32,68]);await input('network-1-0-capacity','');assert.ok(hidden());await click('networkCalculate');assert.ok(hidden());await input('network-1-0-capacity','0');r=await calculate();assert.equal(r.facilities[1].capacityBypassWetMass,29);await input('network-1-0-capacity','1,45');r=await calculate();assert.equal(r.facilities[1].capacityBypassWetMass,14.5);pass('Example, explicit zero, comma input and missing-state recovery');
for(const id of ['networkSaveRouting','networkSavePlan','networkSaveReport'])await click(id);
const planBytes=new Uint8Array(await captured.get('openenviro-connected-material.plan.json').arrayBuffer());const actual=JSON.parse(await captured.get('openenviro-connected-material.report.json').text());assert.deepEqual(actual,r);
await click('networkStart');await choose('networkImport',planBytes);assert.ok(hidden());assert.deepEqual(await calculate(),actual);const bad=JSON.parse(new TextDecoder().decode(planBytes));bad.basis.archiveSha256='0'.repeat(64);await choose('networkImport',new TextEncoder().encode(JSON.stringify(bad)));assert.ok(hidden());assert.match($('networkStatus').textContent,/Cannot/);assert.deepEqual(await calculate(),actual);pass('Download handlers and exact import replay preserve valid draft on tampering');
await input('share-0-0','70');await input('share-0-1','30');assert.ok($('networkSection').hidden&&!$('networkNotice').hidden&&hidden());assert.match($('networkNotice').textContent,/cleared/i);const english=$('networkNotice').textContent;await input('lang','tr');assert.notEqual($('networkNotice').textContent,english);assert.ok(!$('networkNotice').hidden);await input('lang','de');assert.notEqual($('networkNotice').textContent,english);await input('lang','en');await click('calculate');await click('networkStart');assert.ok($('networkNotice').hidden);await choose('networkImport',planBytes);assert.ok(hidden());assert.match($('networkStatus').textContent,/Cannot/);pass('Primary edits clear dependent drafts and localize the reset notice');
await click('example');assert.ok($('networkSection').hidden&&$('networkEditor').hidden&&!$('networkNotice').hidden);await input('dest-kind-0','DISPOSAL');await click('calculate');assert.ok($('networkSection').hidden&&$('networkEditor').hidden&&!$('networkNotice').hidden&&$('networkStart').disabled&&hidden());assert.match($('networkNotice').textContent,/inlet/i);await click('example');await click('calculate');await click('networkStart');assert.ok(!$('networkSection').hidden&&$('networkNotice').hidden);pass('No-inlet primary routing is blocked with explicit recovery');
// Exercise the actual new study event handlers, not a second implementation.
const studyMetrics=()=>$('studyMetrics').children.map(e=>Number(e.children[1].textContent.split(' ')[0]));
await click('studyExample');assert.ok(!$('studyActive').hidden,$('studyStatus').textContent);assert.deepEqual(studyMetrics(),[24.5,34.5,41]);assert.match($('studyState').textContent,/Preview only/);
await input('studyStage','polish / secondary');await input('studyCapacity','2,9');await click('studyCompare');assert.ok(!$('studyComparison').hidden,$('studyStatus').textContent);assert.deepEqual(studyMetrics(),[24.5,34.5,41]);assert.match($('studyWarning').textContent,/increases disposal/);await click('studyApprove');assert.deepEqual(studyMetrics(),[10,44,46]);assert.match($('studyState').textContent,/Selected for this study only/);await click('studyUndo');assert.deepEqual(studyMetrics(),[24.5,34.5,41]);await click('studyRedo');assert.deepEqual(studyMetrics(),[10,44,46]);pass('Capacity study compares before explicit selection and supports undo and redo');
for(const id of ['Archive','Routing','Connected','Side'])await click('studySave'+id);
const studyFiles=await Promise.all(['study-source.openenviro','study-routing.plan.json','study-connected.plan.json','study-v1.json'].map(n=>captured.get(n).arrayBuffer().then(x=>new Uint8Array(x))));
assert.deepEqual(Buffer.from(studyFiles[0]),await readFile('data/material/material-analytic.openenviro'));assert.deepEqual(Buffer.from(studyFiles[1]),await readFile('data/material/routing-analytic.plan.json'));
function studyFileFixture(id,bytes){$('study'+id).files=[{size:bytes.length,arrayBuffer:async()=>Uint8Array.from(bytes).buffer}];}
for(const [j,id] of ['Archive','Routing','Connected','Side'].entries())studyFileFixture(id,studyFiles[j]);await click('studyOpen');assert.deepEqual(studyMetrics(),[10,44,46]);assert.match($('studyState').textContent,/Preview only/);studyFileFixture('Routing',new Uint8Array([123,125]));await click('studyOpen');assert.match($('studyStatus').textContent,/Study unchanged/);assert.deepEqual(studyMetrics(),[10,44,46]);pass('Study downloads preserve exact inputs and reopen without automatic approval');
await input('studyCapacity','1e-400');await click('studyCompare');assert.ok($('studyComparison').hidden);assert.match($('studyStatus').textContent,/Study unchanged/);assert.deepEqual(studyMetrics(),[10,44,46]);pass('Underflow is refused in the actual study input handler');
// Import byte-distinct plans with identical semantics into the original editor.
await click('example');await click('calculate');const routingRaw=Buffer.from((await readFile('data/material/routing-analytic.plan.json','utf8')).replace(/\r?\n/g,'\r\n')+'\r\n');await choose('planFile',routingRaw);await click('calculate');await click('downloadPlan');assert.deepEqual(Buffer.from(await captured.get('openenviro-material-routing.plan.json').arrayBuffer()),routingRaw);assert.ok($('networkExample').disabled);await click('networkStart');const connectedRawObject=JSON.parse(await readFile('data/material/connected-mrf-analytic.plan.json','utf8'));connectedRawObject.basis.routingPlanSha256=createHash('sha256').update(routingRaw).digest('hex');const connectedRaw=Buffer.from(JSON.stringify(connectedRawObject,null,2).replace(/\n/g,'\r\n')+'\r\n');await choose('networkImport',connectedRaw);await calculate();await click('networkSavePlan');assert.deepEqual(Buffer.from(await captured.get('openenviro-connected-material.plan.json').arrayBuffer()),connectedRaw);pass('Unedited external routing and connected plans retain their exact bytes');
console.log(JSON.stringify({status:'PASS',scope:'CONNECTED_WORKSPACE_DOM_FIXTURE_NOT_BROWSER',checks:names.length,checkNames:names,sha256:createHash('sha256').update(html).digest('hex'),bytes:Buffer.byteLength(html)}));
