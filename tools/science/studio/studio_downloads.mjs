/** Bind one real Chromium download to each Scientific Studio export. */
import assert from 'node:assert/strict'
import {lstat, mkdir, mkdtemp, readdir, readFile, writeFile} from 'node:fs/promises'
import {basename, join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {completedDownload, downloadTracker} from '../../studios/download_sync.mjs'

async function unused(path) {
  try { await lstat(path) }
  catch (e) {
    if (e.code === 'ENOENT') return
    throw e
  }
  throw Error('Existing Studio download ' + basename(path))
}

export async function studioDownloads(out, setDirectory) {
  const incoming = join(out, 'incoming')
  const downloads = join(out, 'downloads')
  await mkdir(incoming)
  await mkdir(downloads)
  const tracker = downloadTracker()
  const receipts = []
  let active = null
  async function capture(trigger, filename, file = filename, {timeout, check} = {}) {
    for (const part of [filename, file]) {
      assert.match(part, /^[A-Za-z0-9][A-Za-z0-9_.-]*$/)
    }
    assert.equal(active, null, 'Concurrent Studio export')
    active = {filename, file}
    const to = join(downloads, file)
    await unused(to)
    // Browser-owned files may appear between exports. Give every click a new
    // destination and check the exact expected path, never directory emptiness.
    const inbox = await mkdtemp(join(incoming, 'd-'))
    const from = join(inbox, filename)
    await setDirectory(inbox)
    await unused(from)
    await unused(from + '.crdownload')
    tracker.finish()
    await trigger()
    const wait = check ? async ms => { await check(); await delay(ms) } : undefined
    const {bytes, receipt} = await completedDownload(tracker, filename, from, {info:lstat, timeout, delay:wait})
    if (check) await check()
    tracker.finish()
    // Retain only the completed bytes. Never replace earlier evidence or
    // move an original that Chromium may still have open on Windows.
    await writeFile(to, bytes, {flag:'wx'})
    assert.deepEqual(await readFile(to), bytes, 'Retained Studio bytes differ')
    receipts.push({file, ...receipt})
    active = null
    return bytes
  }
  async function finish() {
    assert.equal(active, null)
    assert.deepEqual((await readdir(downloads)).sort(), receipts.map(r => r.file).sort())
    tracker.finish()
    return receipts
  }
  return {incoming, downloads, observe:tracker.observe, capture, finish,
    diagnostics:() => ({active, ...tracker.diagnostics(), receipts})}
}
