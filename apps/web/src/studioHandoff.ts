import type { ProjectDocument } from '../../../packages/core/src/projectDocument'
import { encodeProjectArchive } from '../../../packages/core/src/projectArchive'

// A fresh, private channel per locally launched tab. No remote URL, cookies,
// storage or shared session credentials. The receiving owner still stages a copy.
const pair = new URLSearchParams(location.search).get('oe')
export function isPaired() {
  return location.hostname === '127.0.0.1' && !!pair && /^[a-f0-9]{32}$/.test(pair) &&
    typeof BroadcastChannel === 'function'
}
export async function sendCity(document: ProjectDocument): Promise<void> {
  if (!isPaired()) throw Error('Unpaired')
  const bytes = await encodeProjectArchive(document)
  const port = new BroadcastChannel('oe-import/1/' + pair)
  const request = crypto.randomUUID()
  try {
    await new Promise<void>((accept, refuse) => {
      const timer = setTimeout(refuse, 35000)
      port.onmessage = ({data}) => {
        if (data?.reply !== request) return
        clearTimeout(timer)
        if (data.ok) accept()
        else refuse()
      }
      port.postMessage({schema: 'oe-import/1', request, bytes, id:document.id, revision:document.revision})
    })
  } finally {
    port.close()
  }
}
