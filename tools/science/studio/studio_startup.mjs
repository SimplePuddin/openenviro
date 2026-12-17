/** One fresh Windows profile only if DevTools never advertised a port.
 * The caller starts browser checks only after this function returns. */
import {readFile,rename} from 'node:fs/promises'
import {join} from 'node:path'
import {launchStudioBrowser as launch} from '../../studios/browser_transport.mjs'

const timeout='Timeout Chromium DevTools startup'
const message='Chromium CDP startup failed; see browser-startup.json and browser-stderr.log: websocket: '+timeout

export async function startStudio(open,out,platform) {
  try {return await open()} catch (error) {
    if(platform!=='win32'||error.message!==message)throw error
    const path=name=>join(out,name)
    const startup=path('browser-startup.json')
    const {attempts}=JSON.parse(await readFile(startup,'utf8'))
    const first=attempts?.[0]
    if(!Array.isArray(attempts)||attempts.length!==1||first?.transport!=='websocket'||
       first.status!=='FAILED'||first.message!==timeout||first.spawnError!==null||
       first.exitCode!==null||first.signal!=='SIGTERM')throw error
    // The launcher has already stopped the child and closed its profile.
    await rename(startup,path('first-browser-startup.json'))
    await rename(path('browser-stderr.log'),path('first-browser-stderr.log'))
    console.warn('Windows DevTools port timed out before any checks. Starting one fresh profile.')
    return open()
  }
}

export function launchStudioBrowser(executable,out,onEvent) {
  return startStudio(()=>launch(executable,out,onEvent),out,process.platform)
}
