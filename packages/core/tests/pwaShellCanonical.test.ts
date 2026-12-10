import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm, link } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canonicalizeShellTextAssets, canonicalWorkerTemplate } from '../../../apps/web/build/canonicalShell.ts'
import { collectShell, renderWorker } from '../../../apps/web/build/pwaShell.ts'
const fixture = async (crlf=false) => {
  const root=await mkdtemp(join(tmpdir(),'oe-eol-'))
  for (const d of ['assets','icons','templates']) await mkdir(join(root,d))
  const text = (s:string) => crlf?s.replace(/\n/g,'\r\n'):s
  for (const [p,s] of Object.entries({'index.html':text('<html>\n<body>Su · Wasser</body>\n</html>\n'),'manifest.webmanifest':text('{\n"name":"OpenEnviro"\n}\n'),'license.txt':text('Interim rights\nPrior MIT preserved\n'),'icons.svg':text('<svg>\n<symbol id="water"/>\n</svg>\n'),'assets/main.js':'app','icons/icon-192.png':'x','icons/icon-512.png':'y','favicon.svg':text('<svg>\n<!-- Ö -->\n</svg>\n'),'templates/population.csv':text('year,population\n2020,1000\n'),'templates/population.xlsx':'PK\r\n\u0000','assets/unrelated.txt':'unchanged\r\n'})) await writeFile(join(root,p),s)
  return root
}
const template='const SHELL = /*__OE_SHELL__*/null;\n// test\n'
test('LF and CRLF public assets produce byte-identical manifests and worker',async()=>{
  const a=await fixture(false),b=await fixture(true)
  try {await canonicalizeShellTextAssets(a);await canonicalizeShellTextAssets(b)
    const ta=canonicalWorkerTemplate(template),tb=canonicalWorkerTemplate(template.replace(/\n/g,'\r\n'))
    const x=await collectShell(a,ta),y=await collectShell(b,tb);assert.deepEqual(x,y);assert.equal(renderWorker(ta,x),renderWorker(tb,y))
    for(const name of ['favicon.svg','templates/population.csv','index.html','icons.svg','manifest.webmanifest','license.txt']) assert.deepEqual(await readFile(join(a,name)),await readFile(join(b,name)))
  }finally{await rm(a,{recursive:true,force:true});await rm(b,{recursive:true,force:true})}
})
test('Canonicalization preserves every non-allowlisted byte and Unicode',async()=>{
  const root=await fixture(true);try{const binary=await readFile(join(root,'templates/population.xlsx'));const other=await readFile(join(root,'assets/unrelated.txt'))
    await canonicalizeShellTextAssets(root);assert.deepEqual(await readFile(join(root,'templates/population.xlsx')),binary);assert.deepEqual(await readFile(join(root,'assets/unrelated.txt')),other)
    assert.equal(await readFile(join(root,'favicon.svg'),'utf8'),'<svg>\n<!-- Ö -->\n</svg>\n')
  }finally{await rm(root,{recursive:true,force:true})}
})
test('Canonicalization is idempotent',async()=>{const root=await fixture(true);try{await canonicalizeShellTextAssets(root);const a=await collectShell(root,template);await canonicalizeShellTextAssets(root);assert.deepEqual(await collectShell(root,template),a)}finally{await rm(root,{recursive:true,force:true})}})
test('Changed CSV semantics still change shell version',async()=>{const root=await fixture(true);try{await canonicalizeShellTextAssets(root);const a=await collectShell(root,template);await writeFile(join(root,'templates/population.csv'),'year,population\r\n2020,1001\r\n');await canonicalizeShellTextAssets(root);assert.notEqual((await collectShell(root,template)).version,a.version)}finally{await rm(root,{recursive:true,force:true})}})
test('Invalid UTF-8 in second asset leaves first asset unchanged',async()=>{const root=await fixture(true);try{const before=await readFile(join(root,'favicon.svg'));await writeFile(join(root,'templates/population.csv'),new Uint8Array([255,254]));await assert.rejects(canonicalizeShellTextAssets(root),/Invalid UTF-8/);assert.deepEqual(await readFile(join(root,'favicon.svg')),before)}finally{await rm(root,{recursive:true,force:true})}})
test('Missing copied template stops the build',async()=>{const root=await fixture(true);try{await rm(join(root,'templates/population.csv'));await assert.rejects(canonicalizeShellTextAssets(root))}finally{await rm(root,{recursive:true,force:true})}})
test('Hard-linked template is not rewritten',async()=>{const root=await fixture(true);try{const original=join(root,'templates/population.csv');await link(original,join(root,'duplicate.csv'));await assert.rejects(canonicalizeShellTextAssets(root),/Unsafe text asset/)}finally{await rm(root,{recursive:true,force:true})}})
test('Worker canonicalization preserves meaningful edits and lone CR',()=>{assert.equal(canonicalWorkerTemplate('a\r\nb\rc'), 'a\nb\rc');assert.notEqual(canonicalWorkerTemplate(template),canonicalWorkerTemplate(template+'// changed'))})
test('Late emitted HTML and copied sprite and web manifest retain every semantic byte after EOL normalization',async()=>{
  const dist=await fixture(false)
  try{
    const {openenviroPwa}=await import('../../../apps/web/build/openenviroPwa.ts')
    const hook=openenviroPwa().transformIndexHtml
    if(!hook||typeof hook==='function'||!('handler' in hook))throw Error('Missing early HTML hook')
    assert.equal(hook.order,'pre');assert.equal(Reflect.apply(hook.handler,undefined,['<html>\r\n</html>\r\n']),'<html>\n</html>\n')
    assert.equal(Reflect.apply(hook.handler,undefined,['a\rb\r\nc']),'a\rb\nc')
    const names=['index.html','icons.svg','manifest.webmanifest','license.txt'],expected=new Map<string,Buffer>()
    for(const name of names){const bytes=await readFile(join(dist,name));expected.set(name,bytes);await writeFile(join(dist,name),bytes.toString('utf8').replace(/\n/g,'\r\n'))}
    await canonicalizeShellTextAssets(dist)
    for(const name of names)assert.deepEqual(await readFile(join(dist,name)),expected.get(name))
    const before=await collectShell(dist,template)
    await writeFile(join(dist,'index.html'),'<html>\r\n<body>Changed semantic content</body>\r\n</html>\r\n')
    await canonicalizeShellTextAssets(dist);assert.notEqual((await collectShell(dist,template)).version,before.version)
  }finally{await rm(dist,{recursive:true,force:true})}
})
test('Actual build plugin canonicalizes copies before hashing and rendering',async()=>{
  const dist=await fixture(true),root=await mkdtemp(join(tmpdir(),'oe-plugin-'))
  try {await mkdir(join(root,'build'));await writeFile(join(root,'build/openenviro-sw.txt'),template.replace(/\n/g,'\r\n'))
    const {openenviroPwa}=await import('../../../apps/web/build/openenviroPwa.ts')
    const plugin=openenviroPwa();const configured=plugin.configResolved,close=plugin.closeBundle
    assert.equal(typeof configured,'function');assert.equal(typeof close,'function')
    if(typeof configured!=='function'||typeof close!=='function')throw Error('Missing build hooks')
    await Reflect.apply(configured,undefined,[{root,build:{outDir:dist,write:true}}]);await Reflect.apply(close,undefined,[])
    const shell=JSON.parse(await readFile(join(dist,'openenviro-shell.json'),'utf8'))
    assert.deepEqual(shell,await collectShell(dist,template));assert.equal(await readFile(join(dist,'sw.js'),'utf8'),renderWorker(template,shell))
    assert.equal((await readFile(join(dist,'templates/population.csv'),'utf8')).includes('\r\n'),false)
  }finally{await rm(dist,{recursive:true,force:true});await rm(root,{recursive:true,force:true})}
})
