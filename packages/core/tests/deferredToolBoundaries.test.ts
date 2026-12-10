import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync,statSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import ts from '../../../apps/web/node_modules/typescript/lib/typescript.js'

const root=fileURLToPath(new URL('../../../',import.meta.url))
const file=(path:string)=>resolve(root,path)
const app='apps/web/src/'
function inspect(path:string){
 const source=ts.createSourceFile(path,readFileSync(path,'utf8'),ts.ScriptTarget.Latest,true,path.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS)
 assert.equal(source.parseDiagnostics.length,0,path)
 return source
}
function follow(owner:string,specifier:string){
 if(!specifier.startsWith('.'))return null
 const target=resolve(dirname(owner),specifier)
 return [target,target+'.ts',target+'.tsx',target+'/index.ts',target+'/index.tsx'].find(x=>/\.tsx?$/.test(x)&&existsSync(x)&&statSync(x).isFile())??null
}
function eager(rootFile:string){
 const visited=new Set<string>(),queue=[rootFile]
 while(queue.length){
  const owner=queue.pop()!;if(visited.has(owner))continue;visited.add(owner)
  for(const s of inspect(owner).statements){
   if(ts.isImportDeclaration(s)&&s.importClause?.isTypeOnly)continue
   if(ts.isExportDeclaration(s)&&s.isTypeOnly)continue
   if((ts.isImportDeclaration(s)||ts.isExportDeclaration(s))&&s.moduleSpecifier&&ts.isStringLiteral(s.moduleSpecifier)){
    const next=follow(owner,s.moduleSpecifier.text);if(next)queue.push(next)
   }
  }
 }
 return visited
}
function importsOnDemand(path:string,target:string){
 let count=0
 const walk=(node:ts.Node)=>{if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword&&node.arguments.length===1&&ts.isStringLiteral(node.arguments[0])&&node.arguments[0].text===target)count++;ts.forEachChild(node,walk)}
 walk(inspect(file(path)));return count
}
test('advanced reports and sensitivity are genuine user-triggered module boundaries, not merely hidden startup DOM',()=>{
 const visited=eager(file(app+'main.tsx'))
 for(const name of ['GasLab','GasSensitivityDisclosure','DataExportPanel','DeferredToolDisclosure'])assert.ok(visited.has(file(app+'components/'+name+'.tsx')),name+' must be in the real eager graph')
 for(const name of ['components/GasSensitivityPanel.tsx','gasSensitivity.ts','components/EngineeringReportPanel.tsx'])assert.ok(!visited.has(file(app+name)),name+' must not enter eager graph')
 for(const name of ['engineeringReport.ts','engineeringReportPrint.ts'])assert.ok(!visited.has(file('packages/core/src/'+name)),name+' must not enter eager graph')
 assert.equal(importsOnDemand(app+'components/GasSensitivityDisclosure.tsx','./GasSensitivityPanel'),1)
 assert.equal(importsOnDemand(app+'components/DataExportPanel.tsx','./EngineeringReportPanel'),1)
})

test('gas input controls live in the eager shell, not in its deferred compute/result child',()=>{
 const shell=readFileSync(file(app+'components/GasSensitivityDisclosure.tsx'),'utf8')
 const panel=readFileSync(file(app+'components/GasSensitivityPanel.tsx'),'utf8')
 const disclosure=readFileSync(file(app+'components/DeferredToolDisclosure.tsx'),'utf8')
 for(const id of ['gas-sensitivity-metric','gas-sensitivity-range']){
  assert.ok(shell.includes(`id="${id}"`),id);assert.ok(!panel.includes(`id="${id}"`),id+' duplicated in deferred panel')
 }
 assert.ok(disclosure.indexOf('{leading}')<disclosure.indexOf('{Panel?<Panel'))
 assert.ok(shell.includes('leading={leading}')&&shell.includes('panelProps={{input,year,metric,percent}}'))
 assert.ok(panel.includes('analyzeGasSensitivity(input,year,metric,percent)'))
 assert.ok(panel.includes('id="gas-sensitivity-run"')&&!shell.includes('id="gas-sensitivity-run"'))
})
