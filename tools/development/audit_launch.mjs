/** Recover once from an absent DevToolsActivePort before a test or navigation can start. */
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'

const live=child=>child.exitCode===null&&child.signalCode===null
export async function openAudit(executable,flags,io={}) {
  const {make=mkdtemp,start=spawn,read=readFile,remove=rm,wait=delay,clock=Date.now,warn=console.warn}=io
  for(let attempt=1;attempt<=2;attempt++){
    const dir=await make(join(tmpdir(),'oe-ux-'))
    let child,error
    const close=async()=>{
      if(child?.pid&&live(child)){
        child.kill()
        const deadline=clock()+2000
        while(live(child)&&clock()<deadline)await wait(50)
        if(live(child))throw Error('Could not confirm browser shutdown')
      }
      await remove(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})
    }
    try{
      child=start(executable,['--user-data-dir='+dir,...flags],{stdio:'ignore',windowsHide:true})
      child.on('error',e=>{error=e})
      const end=clock()+20000
      while(true){
        if(error)throw error
        if(!live(child))throw Error('Browser exited before DevTools startup: '+(child.exitCode??child.signalCode))
        try{
          const raw=await read(join(dir,'DevToolsActivePort'),'utf8')
          const first=raw.split(/\r?\n/)[0]
          if(!/^[1-9][0-9]{0,4}$/.test(first)||Number(first)>65535)throw Error('Invalid DevTools port')
          return {port:Number(first),close}
        }catch(e){
          if(e.code!=='ENOENT')throw e
          if(clock()>=end){
            if(error||!live(child)||attempt===2)throw error??Error('Timeout: browser launch: '+e.message)
            break
          }
        }
        await wait(100)
      }
    }catch(e){await close();throw e}
    await close()
    warn('DevToolsActivePort missing for 20 s before any tests. Retrying with one clean profile.')
  }
}
