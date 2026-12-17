import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {startStudio} from './studio_startup.mjs'

const first={transport:'websocket',status:'FAILED',message:'Timeout Chromium DevTools startup',
  spawnError:null,exitCode:null,signal:'SIGTERM',stderr:''}
const error=new Error('Chromium CDP startup failed; see browser-startup.json and browser-stderr.log: websocket: '+first.message)
const root=process.argv[2]
let index=0
async function simulate(platform,attempts,failure,want,again=false){
  const out=join(root,String(++index))
  await mkdir(out)
  const evidence=JSON.stringify({attempts})
  let count=0
  const open=async()=>{
    count++
    if(count===1&&failure){
      await writeFile(join(out,'browser-startup.json'),evidence)
      await writeFile(join(out,'browser-stderr.log'),'initial')
      throw failure
    }
    if(again)throw error
    return {connected:true}
  }
  const p=startStudio(open,out,platform)
  if((want===1&&failure)||again)await assert.rejects(p,err=>err===failure)
  else assert.deepEqual(await p,{connected:true})
  assert.equal(count,want)
  if(want===2){
    assert.equal(await readFile(join(out,'first-browser-startup.json'),'utf8'),evidence)
    assert.equal(await readFile(join(out,'first-browser-stderr.log'),'utf8'),'initial')
  }
}
await simulate('win32',[],null,1)
await simulate('win32',[first],error,2)
await simulate('win32',[first],error,2,true)
await simulate('linux',[first],error,1)
await simulate('win32',[first],new Error('nonlocal target'),1)
await simulate('win32',[first,first],error,1)
for(const patch of [{message:'WebSocket startup timeout'},{transport:'pipe'},{status:'CONNECTED'},
                    {spawnError:'EACCES'},{exitCode:1},{signal:null}]){
  await simulate('win32',[{...first,...patch}],error,1)
}
assert.equal(index,12)
console.log('12 startup policies verified')
