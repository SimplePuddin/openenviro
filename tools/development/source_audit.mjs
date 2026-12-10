/** Source-level UX inventory. Findings are leads, not proof of rendered behavior. */
import assert from 'node:assert/strict'
import {readFile, readdir, writeFile} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {join,resolve,relative} from 'node:path'
import {pathToFileURL} from 'node:url'
import {parseArgs} from 'node:util'
const {values}=parseArgs({options:{root:{type:'string'},out:{type:'string'},tree:{type:'string'},typescript:{type:'string'}}})
assert.ok(values.root&&values.out&&/^[0-9a-f]{64}$/.test(values.tree||''),'root, out and tree required')
const root=resolve(values.root),out=resolve(values.out),src=join(root,'apps/web/src');assert.ok(!out.startsWith(root+'/')&&!out.startsWith(root+'\\')&&out!==root,'Output must be outside checkout')
assert.equal(execFileSync('git',['write-tree'],{cwd:root,encoding:'utf8'}).trim(),values.tree,'Source index identity differs')
execFileSync('git',['diff','--quiet'],{cwd:root});assert.equal(execFileSync('git',['ls-files','--others','--exclude-standard'],{cwd:root,encoding:'utf8'}).trim(),'','Unexpected untracked source')
const typescript=values.typescript||join(root,'apps/web/node_modules/typescript/lib/typescript.js'),ts=(await import(pathToFileURL(typescript).href)).default
const files=execFileSync('git',['ls-files','-z','--','apps/web/src'],{cwd:root}).toString('utf8').split('\0').filter(n=>n.endsWith('.tsx')||n.endsWith('.ts')).sort()
assert.ok(files.length>50&&files.length<1000,'Unexpected source scope')
const fields=[],legacy=[],components=[],prefills=[];const clean=s=>s.replace(/\s+/g,' ').trim().slice(0,180)
for(const path of files){
 assert.ok(path.startsWith('apps/web/src/')&&!path.includes('..'));const source=await readFile(join(root,path),'utf8');const ast=ts.createSourceFile(path,source,ts.ScriptTarget.Latest,true,path.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);assert.equal(ast.parseDiagnostics.length,0,'Parse error in '+path)
 const line=node=>ast.getLineAndCharacterOfPosition(node.getStart(ast)).line+1;
 function walk(node){
  if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){
   const tag=node.tagName.getText(ast),attrs=Object.fromEntries(node.attributes.properties.filter(ts.isJsxAttribute).map(x=>[x.name.getText(ast),x.initializer?.getText(ast)||'true']));
   if(['input','select','textarea','LocalizedNumberInput'].includes(tag)){
    const kind=tag==='LocalizedNumberInput'?'localized-decimal':attrs.type?.replace(/['"]/g,'')||tag;const numeric=tag==='LocalizedNumberInput'||['number','range','decimal','numeric'].includes(kind)||/decimal|numeric/.test(attrs.inputMode||'');
    fields.push({path,line:line(node),tag,kind,numeric,id:clean(attrs.id||''),hasAriaLabel:!!attrs['aria-label']||!!attrs['aria-labelledby'],hasDescription:!!attrs['aria-describedby']||!!attrs['aria-description'],hasExplicitMin:!!attrs.min,hasExplicitMax:!!attrs.max,controlled:!!attrs.value});
   }
   if(tag==='button'&&node.parent&&ts.isJsxElement(node.parent)){
    const children=node.parent.children.map(x=>x.getText(ast)).join(' ');if(/sakarya/i.test(children))legacy.push({path,line:line(node),kind:'button-label-source',text:clean(children)});
   }
   if(tag==='option'&&node.parent&&ts.isJsxElement(node.parent)){const children=node.parent.children.map(x=>x.getText(ast)).join(' ');if(/sakarya/i.test(children))legacy.push({path,line:line(node),kind:'option-label-source',text:clean(children)});}
   if(tag==='ExpertProvenance')components.push({path,line:line(node),kind:'section-provenance-component'});
  }
  if(ts.isCallExpression(node)&&node.expression.getText(ast)==='useState'&&node.arguments.length){const arg=node.arguments[0];if(ts.isStringLiteral(arg)&&/^[+-]?[0-9]+([.,][0-9]+)?$/.test(arg.text)||ts.isNumericLiteral(arg))prefills.push({path,line:line(node),kind:'literal-state-initializer'});}
  ts.forEachChild(node,walk)
 }
 walk(ast)
}
const result={schemaVersion:1,scope:'SOURCE_UX_INVENTORY',sourceTree:values.tree,typescriptVersion:ts.version,filesScanned:files.length,counts:{fieldSites:fields.length,numericSites:fields.filter(x=>x.numeric).length,localizedDecimalSites:fields.filter(x=>x.kind==='localized-decimal').length,legacyActionSites:legacy.length,sectionProvenanceSites:components.length,literalStateSites:prefills.length},fields,legacyActions:legacy,sectionProvenance:components,literalStateInitializers:prefills,limitations:['JSX source sites, not runtime field counts. Dynamic arrays may render many fields.','A missing explicit aria attribute does not prove an absent accessible label or help.','Literal state initializers include UI state and are not necessarily engineering defaults.','Historical references are not evidence of unsourced or active default values.']}
assert.ok(fields.length>0);await writeFile(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log('Source UX inventory:',JSON.stringify(result.counts))
