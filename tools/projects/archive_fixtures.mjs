/** Cross-language project vectors. Only explicit local output directories; no network. */
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {syntheticProjectDraft,blankProjectDraft,SYNTHETIC_PROFILES} from '../../packages/core/src/projectStarter.ts';
import {projectDocumentFromDraft,projectDocumentFromScenario,editProjectDocument,projectSource,replayProjectDocument} from '../../packages/core/src/projectDocument.ts';
import {sakaryaCityScenario} from '../../packages/core/src/cityScenario.ts';
import {encodeProjectArchive,inspectProjectArchive,projectReplaySnapshot} from '../../packages/core/src/projectArchive.ts';
import {projectJsonBytes,projectResultsAgree} from '../../packages/core/src/projectArchiveFormat.ts';
const [mode,directory]=process.argv.slice(2);if(!['generate','verify'].includes(mode)||!directory)throw Error('Use generate|verify DIRECTORY');
const folder=resolve(directory);
const boundaries=JSON.parse(await readFile(new URL('./project_boundary_cases.json',import.meta.url),'utf8'));
assert.equal(boundaries.urls.length,44);assert.equal(boundaries.titles.length,6);
for(const {url,accepted} of boundaries.urls){if(accepted)assert.equal(projectSource('user',{url}).url,url);else assert.throws(()=>projectSource('user',{url}));}
for(const {value,status} of boundaries.titles){const d=projectDocumentFromDraft(syntheticProjectDraft('medium','boundary'));d.title=value;assert.equal(replayProjectDocument(d).status,status);}
if(mode==='generate'){
 const docs=SYNTHETIC_PROFILES.map(p=>projectDocumentFromDraft(syntheticProjectDraft(p.id,'fixture-'+p.id)));
 docs.push(projectDocumentFromDraft(blankProjectDraft('fixture-missing')));
 docs.push(editProjectDocument(projectDocumentFromDraft(syntheticProjectDraft('medium','fixture-zero')),{baseWasteRate:0}));
 docs.push(editProjectDocument(projectDocumentFromDraft(syntheticProjectDraft('medium','fixture-invalid')),{startYear:2051}));
 const legacy=sakaryaCityScenario();legacy.projection.basePopulation+=.25;docs.push(projectDocumentFromScenario(legacy,'fixture-legacy'));
 const unicode=projectDocumentFromDraft(syntheticProjectDraft('small','fixture-unicode'));unicode.title=' Şehir – München 教学 😀 ';unicode.location.city='Örnek <script>literal</script>';docs.push(unicode);
 const published=projectDocumentFromDraft(syntheticProjectDraft('medium','fixture-published'));
 const source=projectSource('published',{id:'declaration',title:'User-declared example source',publisher:'Example data owner',url:'https://example.invalid/dataset',licence:'User-declared licence; not independently checked',period:'2030',geography:'Example only'});
 published.sources.push(source);published.parameters.basePopulation={value:250000,source:'published',sourceId:source.id};docs.push(published);
 const fractional=editProjectDocument(projectDocumentFromDraft(syntheticProjectDraft('small','fixture-fraction')),{basePopulation:50000.125});docs.push(fractional);
 const nel=projectDocumentFromDraft(syntheticProjectDraft('small','fixture-nel'));nel.title='\u0085';docs.push(nel);
 const bom=projectDocumentFromDraft(syntheticProjectDraft('small','fixture-feff'));bom.location.country='\ufeff';docs.push(bom);
 const urlPath=projectDocumentFromDraft(syntheticProjectDraft('small','fixture-url-path'));urlPath.sources[0].url='https://xn--bcher-kva.example/Öğretim/教学/😀';docs.push(urlPath);
 for(const doc of docs){await writeFile(join(folder,doc.id+'.json'),projectJsonBytes(doc));await writeFile(join(folder,doc.id+'.ts.openenviro'),await encodeProjectArchive(doc));}
 process.stdout.write(JSON.stringify({generated:docs.length,boundaryCases:50,ids:docs.map(d=>d.id)})+'\n');
}else{
 const files=(await readdir(folder)).filter(name=>name.endsWith('.python.openenviro')).sort();assert.ok(files.length>=15);
 for(const name of files){const py=await inspectProjectArchive(new Uint8Array(await readFile(join(folder,name))));const ts=await inspectProjectArchive(new Uint8Array(await readFile(join(folder,name.replace('.python.','.ts.')))));assert.deepEqual(py.document,ts.document);assert.ok(projectResultsAgree(projectReplaySnapshot(py.replay),projectReplaySnapshot(ts.replay)));}
 process.stdout.write(JSON.stringify({verified:files.length,boundaryCases:50,status:'PASS'})+'\n');
}
