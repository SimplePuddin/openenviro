/** Exercise the actual emitted modules without a Node API or a browser DOM. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import {createContext,SourceTextModule,runInContext,Script} from 'node:vm';
import {inspectOwnedResidue,previewOwnedResidue} from '../facility/owned_residue.mjs';
import {inspectIntake} from '../facility/terminal_intake.mjs';
import {inspectOwnedAd} from '../facility/owned_ad.mjs';
import {inspectOwnedCompost} from '../facility/owned_compost.mjs';
import {inspectOwnedDisposal} from '../facility/owned_disposal.mjs';
import {renderResidueWorkspace} from './residue_workspace.mjs';
const [path,...extra]=process.argv.slice(2);assert.ok(path&&!extra.length,'Usage: verify_owned_project_embedded.mjs HTML');
const html=readFileSync(path,'utf8'),map=JSON.parse(html.match(/<script type="importmap">([^\n]+?)<\/script>/)[1]).imports;
assert.ok(Buffer.byteLength(html)<=2*1024*1024);const context=createContext({TextEncoder,TextDecoder,crypto:webcrypto});const modules=new Map();
for(const [key,uri] of Object.entries(map)){assert.match(key,/^oe\/[A-Za-z][A-Za-z0-9]*$/);assert.match(uri,/^data:text\/javascript;base64,[A-Za-z0-9+/=]+$/);modules.set(key,new SourceTextModule(Buffer.from(uri.split(',')[1],'base64').toString('utf8'),{context,identifier:key}));}
const root=modules.get('oe/workbench');await root.link(spec=>{assert.ok(modules.has(spec));return modules.get(spec);});await root.evaluate();context.api=root.namespace;
const names=['material-analytic.openenviro','routing-analytic.plan.json','connected-mrf-analytic.plan.json','intake-analytic.plan.json','owned-disposal-analytic.plan.json','owned-ad-analytic.plan.json','owned-compost-analytic.plan.json','owned-residue-analytic.plan.json'];const f=names.map(n=>readFileSync(new URL('../../data/material/'+n,import.meta.url)));context.data=f.map(x=>Array.from(x));
const run=async expression=>JSON.parse(await runInContext(`(async()=>{const f=data.map(x=>Uint8Array.from(x));return JSON.stringify(await (${expression}));})()`,context,{timeout:20000}));const cases=[];const pass=n=>{cases.push(n);console.log('OWNED PROJECT EMBEDDED PASS:',n);};const plain=x=>JSON.parse(JSON.stringify(x));
const original=await inspectOwnedResidue(...f.slice(0,7)),expected=await previewOwnedResidue(...f);delete expected.residuePlanSha256;
context.reportBytes=Array.from(Buffer.from(JSON.stringify(expected)));
const result=await run('api.assembleProject(f.slice(0,7),f[7])');assert.deepEqual(result.context,plain(original.context));assert.deepEqual(result.preview,plain(expected));assert.equal(result.html,renderResidueWorkspace(original.context,JSON.parse(f[7])));pass('Exact seven source replay and byte-identical workspace');
const blank=await run('api.assembleProject(f.slice(0,7))');assert.equal(blank.preview.landfill.wetTonnesPerDay,34.5);assert.equal(blank.preview.annual,null);assert.equal(blank.preview.application,'NOT_APPLIED');pass('Blank alternative has no residue transfer or annual estimate');
assert.deepEqual(await run('api.intakeTemplate(f.slice(0,3))'),plain((await inspectIntake(...f.slice(0,3))).planTemplate));pass('Intake template has actual source identity');
const ds=await run('api.destinations(f.slice(0,4))');const ids=Object.fromEntries(ds.map(d=>[d.kind,d.id]));assert.equal(ds.length,4);context.ids=ids;
for(const [kind,fn] of [['AD',inspectOwnedAd],['COMPOST',inspectOwnedCompost],['THERMAL',inspectOwnedDisposal]]){const actual=await run(`api.processTemplate(f.slice(0,4),${JSON.stringify(kind)},ids[${JSON.stringify(kind)}],ids.LANDFILL)`),target=kind==='THERMAL'?[ids.THERMAL,ids.LANDFILL]:[ids[kind]];assert.deepEqual(actual,plain((await fn(...f.slice(0,4),...target)).planTemplate));pass(kind+' template equals exact CLI inspection');}
const variant=JSON.parse(f[4]);variant.landfill.availableAirspace=30000;const variantBytes=Buffer.from(JSON.stringify(variant)+'\n');const changed=f.slice(0,7);changed[4]=variantBytes;context.variant=Array.from(variantBytes);const alternate=await run('api.assembleProject([f[0],f[1],f[2],f[3],Uint8Array.from(variant),f[5],f[6]])');assert.deepEqual(alternate.context,plain((await inspectOwnedResidue(...changed)).context));assert.equal(alternate.context.landfill.availableAirspace,30000);assert.equal(alternate.preview.direct.wetTonnesPerDay,34.5);pass('User-specific changed disposal declaration replay');
for(const [name,expr] of [['Missing source','api.assembleProject(f.slice(0,6))'],['Swapped source','api.assembleProject([f[0],f[2],f[1],...f.slice(3,7)])'],['Stale residue plan','api.assembleProject([f[0],f[1],f[2],f[3],Uint8Array.from(variant),f[5],f[6]],f[7])'],['Report instead of plan','api.assembleProject([...f.slice(0,6),Uint8Array.from(reportBytes)])'],['Oversized file','api.assembleProject([new Uint8Array(1048577),...f.slice(1,7)])']]){await assert.rejects(run(expr));pass(name+' refused');}
const detached=await run('(async()=>{const p=api.assembleProject(f.slice(0,7),f[7]);f.forEach(x=>x.fill(0));return await p;})()');assert.deepEqual(detached.preview,result.preview);pass('All eight source buffers detached before asynchronous replay');
for(const m of result.html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Script(m[1]);assert.ok(!html.includes('data/material/material-analytic.openenviro'));pass('No embedded project data and generated residue scripts parse');
// Execute the emitted page module, not a copy of its handlers. This small DOM
// fixture checks event/state logic only; actual browser and download gates remain.
const nodes=new Map(),captured=new Map(),urls=new Map();let serial=0;
class Element {
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.hidden=false;this.disabled=false;this.id='';this.type='';this.files=[];this.handlers=new Map();this._value='';this._text='';}
 set value(v){this._value=String(v);if(this.type==='file'&&v==='')this.files=[];}
 get value(){return this._value;}
 set textContent(v){this._text=String(v);this.children=[];}
 get textContent(){return this._text+this.children.map(e=>e.textContent).join('');}
 append(...children){for(const e of children){e.parent=this;this.children.push(e);}}
 replaceChildren(...children){this.children=[];this._text='';this.append(...children);}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(e=>e!==this);}
 addEventListener(type,fn){this.handlers.set(type,[...(this.handlers.get(type)??[]),fn]);}
 async fire(type){for(const fn of this.handlers.get(type)??[])await fn({target:this});if(this['on'+type])await this['on'+type]({target:this});}
 click(){assert.ok(!this.disabled,'Disabled fixture control '+this.id);if(this.tagName==='A'){assert.ok(urls.has(this.href));captured.set(this.download,urls.get(this.href));return;}return this.fire('click');}
 *descendants(){for(const e of this.children){yield e;yield*e.descendants();}}
}
for(const m of html.split('<body>')[1].split('<script type="importmap">')[0].matchAll(/<([a-z][a-z0-9]*)\b([^<>]*)>/gi)){
 const id=m[2].match(/\bid="([^"]+)"/);if(!id)continue;const e=new Element(m[1]);e.id=id[1];e.type=m[2].match(/\btype="([^"]+)"/)?.[1]??'';e.hidden=/\bhidden(?:\s|$)/.test(m[2]);e.disabled=/\bdisabled(?:\s|$)/.test(m[2]);const t=m[2].match(/\bdata-t="([^"]+)"/);if(t)e.dataset.t=t[1];assert.ok(!nodes.has(e.id));nodes.set(e.id,e);
}
const all=()=>[...nodes.values()].flatMap(e=>[e,...e.descendants()]);const get=id=>all().find(e=>e.id===id)??null;const $=id=>{const e=get(id);assert.ok(e,'Missing fixture element '+id);return e;};const documentElement=new Element('html');$('lang').value='en';
Object.assign(context,{document:{documentElement,body:new Element('body'),createElement:tag=>new Element(tag),getElementById:get,querySelectorAll:selector=>{assert.ok(['[data-t]','[data-slot]'].includes(selector));return all().filter(e=>e.dataset[selector==='[data-t]'?'t':'slot']!==undefined);}},Blob,URL:{createObjectURL:blob=>{const u='fixture:'+ ++serial;urls.set(u,blob);return u;},revokeObjectURL:u=>urls.delete(u)},setTimeout:fn=>{fn();return 0;}});
const page=new SourceTextModule(html.match(/<script type="module">([\s\S]*?)<\/script>/)[1],{context,identifier:'fixture:own-project-page'});await page.link(key=>{assert.ok(modules.has(key));return modules.get(key);});await page.evaluate();
const slots=['archive','routing','connected','intake','disposal','ad','compost','residue'];const choose=async(id,bytes,read=async()=>Uint8Array.from(bytes).buffer)=>{const e=$(id);e.files=[{size:bytes.length,arrayBuffer:read}];e._value='fixture-file';await e.fire('change');};
const click=id=>$(id).click();const prepared=()=>!$('download').disabled&&!$('summary').hidden;const pending=()=>$('download').disabled&&$('summary').hidden;
assert.equal(documentElement.dataset.ready,'true');assert.ok($('remove-residue').disabled&&$('assemble').disabled&&pending());
for(let i=0;i<8;i++)await choose(slots[i],f[i]);await click('assemble');assert.ok(prepared(),$('error-detail').textContent);await click('download');assert.equal(await captured.get('OpenEnviro_My_Residue_Workspace.html').text(),result.html);
await choose('disposal',variantBytes);assert.ok(pending());await click('assemble');assert.ok(pending());assert.match($('status').textContent,/Cannot replay/);assert.equal($('residue').files.length,1);
const retained=slots.slice(0,7).map(id=>$(id).files[0]);await click('remove-residue');assert.ok(pending()&&$('remove-residue').disabled&&!$('assemble').disabled);assert.equal($('residue').files.length,0);for(const [i,id] of slots.slice(0,7).entries())assert.equal($(id).files[0],retained[i]);assert.match($('status').textContent,/Optional plan removed/);
await click('assemble');assert.ok(prepared(),$('error-detail').textContent);await click('download');assert.equal(await captured.get('OpenEnviro_My_Residue_Workspace.html').text(),alternate.html);pass('Explicit optional plan removal preserves seven sources and replays changed blank project');
// The old task may still be reading the optional file. Removing it invalidates
// its generation before it can publish success or an obsolete error.
let release;const deferred=new Promise(resolve=>{release=resolve;});await choose('disposal',f[4]);await choose('residue',f[7],()=>deferred);const inflight=click('assemble');assert.ok(pending());await click('remove-residue');release(Uint8Array.from(f[7]).buffer);await inflight;assert.ok(pending()&&$('remove-residue').disabled);assert.match($('status').textContent,/Optional plan removed/);await click('assemble');assert.ok(prepared(),$('error-detail').textContent);await click('download');assert.equal(await captured.get('OpenEnviro_My_Residue_Workspace.html').text(),blank.html);await click('clear');assert.ok($('assemble').disabled&&$('remove-residue').disabled&&pending());assert.ok(slots.every(id=>$(id).files.length===0));pass('Removing optional plan during replay discards late result');
console.log(JSON.stringify({status:'PASS',scope:'OWNED_PROJECT_EMBEDDED_ENGINE_NOT_BROWSER',checks:cases.length,checkNames:cases,bytes:Buffer.byteLength(html),modules:modules.size,htmlSha256:createHash('sha256').update(html).digest('hex')}));
