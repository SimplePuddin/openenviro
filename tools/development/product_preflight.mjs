/** Static preflight uses exactly the same product asset contract as the browser. */
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {checkProductAssets, PRODUCT_BUDGETS} from '../product_assets.mjs'

const dist=process.argv[2]
if(!dist||process.argv.length!==3)throw Error('Usage: node product_preflight.mjs DIST (index JSON on stdin)')
const chunks=[]
for await(const chunk of process.stdin)chunks.push(chunk)
const index=JSON.parse(Buffer.concat(chunks).toString('utf8'))
const shell=JSON.parse(await readFile(join(dist,'openenviro-shell.json'),'utf8'))
// Python check_shell has already verified all manifest bytes and paths; the full browser gate remains required.
const files=new Map()
for(const p of [...shell.entries.map(e=>e.path),'openenviro-shell.json','sw.js']){
  if(!/^(?:[A-Za-z0-9_@.+-]+\/)*[A-Za-z0-9_@.+-]+$/.test(p)||p.split('/').some(s=>s.startsWith('.')))throw Error('Unsafe asset path')
  files.set(p,await readFile(join(dist,p)))
}
const metrics=checkProductAssets(index,files)
const warningKeys=Object.keys(PRODUCT_BUDGETS).filter(k=>metrics[k]>=PRODUCT_BUDGETS[k]*0.9)
console.log(JSON.stringify({metrics,budgets:PRODUCT_BUDGETS,warningKeys}))
