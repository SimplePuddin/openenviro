import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collectShell, renderWorker, safeShellPath } from '../../../apps/web/build/pwaShell.ts'
const template = 'const SHELL = /*__OE_SHELL__*/null;'
async function fixture() {
  const root=await mkdtemp(join(tmpdir(),'oe-shell-test-'))
  for (const d of ['assets','icons','templates']) await mkdir(join(root,d))
  for (const [path,content] of Object.entries({'index.html':'<html></html>','manifest.webmanifest':'{}','assets/index-a.js':'main','assets/academy-b.js':'lazy','assets/xlsx-c.js':'xlsx','icons/icon-192.png':'a','icons/icon-512.png':'b','templates/population.xlsx':'data'})) await writeFile(join(root,path),content)
  return root
}
for(const path of ['index.html','assets/index-7a.js','templates/population.xlsx','icons/icon-512.png']) test(`Safe build path ${path}`,()=>assert.ok(safeShellPath(path)))
for(const path of ['../private','/index.html','a/../b','a/./b','a\\b','https://x/a','a?b','a#b','%2e%2e/a','.secret','a/.hidden','']) test(`Unsafe build path ${path}`,()=>assert.equal(safeShellPath(path),false))
test('Shell includes lazy chunks and templates with deterministic hashes',async()=>{
  const root=await fixture();try{const a=await collectShell(root,template);assert.equal(a.entries.length,8);assert.deepEqual(a,await collectShell(root,template));assert.ok(a.entries.every(e=>/^[a-f0-9]{64}$/.test(e.sha256)));assert.ok(a.entries.some(e=>e.path==='assets/academy-b.js'));assert.ok(a.entries.some(e=>e.path==='templates/population.xlsx'))}finally{await rm(root,{recursive:true,force:true})}
})
test('Changing asset bytes changes the version',async()=>{const root=await fixture();try{const a=await collectShell(root,template);await writeFile(join(root,'assets/index-a.js'),'changed');assert.notEqual(a.version,(await collectShell(root,template)).version)}finally{await rm(root,{recursive:true,force:true})}})
test('Worker logic changes also change cache version',async()=>{const root=await fixture();try{assert.notEqual((await collectShell(root,template)).version,(await collectShell(root,template+'\n// revised')).version)}finally{await rm(root,{recursive:true,force:true})}})
test('Generated worker and manifest are excluded on rebuild',async()=>{const root=await fixture();try{const a=await collectShell(root,template);await writeFile(join(root,'sw.js'),'old');await writeFile(join(root,'openenviro-shell.json'),'old');assert.deepEqual(await collectShell(root,template),a)}finally{await rm(root,{recursive:true,force:true})}})
test('Missing index is rejected',async()=>{const root=await fixture();try{await rm(join(root,'index.html'));await assert.rejects(collectShell(root,template),/Missing offline file/)}finally{await rm(root,{recursive:true,force:true})}})
test('Missing application JS is rejected',async()=>{const root=await fixture();try{await rm(join(root,'assets'),{recursive:true});await assert.rejects(collectShell(root,template),/Missing application JavaScript/)}finally{await rm(root,{recursive:true,force:true})}})
test('Worker substitution is unique',()=>{const shell={version:'abc',entries:[]};assert.equal(renderWorker(template,shell),'const SHELL = ["abc",[]];');assert.throws(()=>renderWorker('no token',shell));assert.throws(()=>renderWorker(template+template,shell))})

test("Compact worker tuples preserve full digests and byte sizes",async()=>{const root=await fixture();try{const shell=await collectShell(root,template);const [version,rows]=JSON.parse(renderWorker(template,shell).slice("const SHELL = ".length,-1));assert.equal(version,shell.version);assert.deepEqual(rows.map(([path,digest,size]:[string,string,number])=>({path,sha256:Buffer.from(digest,"base64").toString("hex"),size})),shell.entries);assert.ok(rows.every((r:string[])=>r[1].length===44))}finally{await rm(root,{recursive:true,force:true})}})
