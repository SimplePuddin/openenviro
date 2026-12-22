/** Read the same path in a detached control before handing it to a workspace.
 * A readable corrupt archive must still reach the editor's own rejection test.
 */
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {probeDownload} from './studios/download_sync.mjs'

export async function selectWorkspaceFile(cdp,path,select){
  const bytes=await readFile(path)
  const probe=await probeDownload(cdp,path,bytes)
  assert.deepEqual(await readFile(path),bytes,'Workspace file changed before selection')
  await select()
  assert.deepEqual(await readFile(path),bytes,'Workspace file changed during selection')
  return probe
}
