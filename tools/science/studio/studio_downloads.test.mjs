import {createHash} from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {studioDownloads} from './studio_downloads.mjs'

const name = 'OpenEnviro_Process.json'
const record = Buffer.from('{"result":{"projectWritten":false}}')
async function setup(t, configure = async () => {}) {
  const dir = await mkdtemp(join(tmpdir(), 'studio transfers '))
  t.after(() => rm(dir,{force:true,recursive:true}))
  const dirs = []
  const transfer = await studioDownloads(dir, async inbox => {
    dirs.push(inbox)
    await configure(inbox)
  })
  const begin = (guid, filename = name) => transfer.observe({
    method:'Page.downloadWillBegin', params:{guid,suggestedFilename:filename}})
  const progress = (guid, state, n = record.length) => transfer.observe({
    method:'Page.downloadProgress', params:{guid,state,receivedBytes:n,totalBytes:n}})
  return {...transfer,dirs,get path(){return join(dirs.at(-1),name)},begin,progress}
}

test('empty AD placeholder and partial JSON after completion wait for matching bytes', async t => {
  const s = await setup(t)
  let count = 0, writing
  const data = await s.capture(async () => {
    count++
    s.begin('ad')
    await writeFile(s.path,'')
    s.progress('ad','inProgress',0)
    const empty = await readFile(s.path)
    assert.throws(() => JSON.parse(empty),SyntaxError)
    s.progress('ad','completed')
    writing = (async () => {
      await delay(120)
      await writeFile(s.path,record.subarray(0,8))
      await delay(120)
      await writeFile(s.path,record)
    })()
  }, name,'process-ad.json')
  await writing
  assert.equal(count,1)
  assert.equal(JSON.parse(data).result.projectWritten,false)
  assert.deepEqual(await readFile(join(s.downloads,'process-ad.json')),record)
  assert.equal((await s.finish())[0].guid,'ad')
})

test('same suggested filename retains five separate process records in order', async t => {
  const s = await setup(t)
  const cases = ['compost','ad','wte','pyrolysis','gasification']
  for (const id of cases) {
    const bytes = Buffer.from(JSON.stringify({id}))
    const raw = await s.capture(async () => {
      s.begin(id)
      await writeFile(s.path,bytes)
      s.progress(id,'completed',bytes.length)
    }, name,'process-'+id+'.json')
    assert.deepEqual(raw,bytes)
  }
  const receipts = await s.finish()
  assert.equal(new Set(s.dirs).size,cases.length)
  assert.deepEqual(receipts.map(r=>r.guid),cases)
  assert.equal(new Set(receipts.map(r=>r.sha256)).size,5)
})

test('stale source, partial file or destination stops before the click', async t => {
  for (const suffix of ['', '.crdownload', null]) {
    const s = await setup(t, async inbox => writeFile(join(inbox,name+suffix),record))
    if (suffix === null) await writeFile(join(s.downloads,name),record)
    await assert.rejects(s.capture(()=>assert.fail('unexpected click'),name),/Existing Studio/)
    const file = suffix === null ? join(s.downloads,name) : s.path+suffix
    assert.deepEqual(await readFile(file),record)
  }
})

test('wrong filename, cancellation and conflicting progress cannot satisfy a download', async t => {
  for (const problem of ['other','canceled','conflict']) {
    const s = await setup(t)
    await assert.rejects(s.capture(async () => {
      s.begin('id',problem==='other'?'other.json':name)
      await writeFile(s.path,record)
      s.progress('id',problem==='canceled'?'canceled':'completed')
      if (problem==='conflict') s.progress('id','canceled')
    },name),/filename|canceled|Conflicting terminal/)
    assert.equal(s.diagnostics().active.filename,name)
  }
})

test('complete but invalid JSON remains invalid and is never exported twice', async t => {
  const s = await setup(t)
  let count = 0
  const data = await s.capture(async () => {
    count++
    s.begin('broken')
    await writeFile(s.path,'{')
    s.progress('broken','completed',1)
  },name)
  assert.throws(()=>JSON.parse(data),SyntaxError)
  assert.equal(count,1)
  assert.equal((await s.finish())[0].bytes,1)
})

test('extra browser download without a consumer invalidates the session', async t => {
  const s = await setup(t)
  s.begin('unexpected')
  await assert.rejects(s.finish(),/Unverified browser download/)
})

test('Windows downloads.htm and its partial file never become Studio evidence', async t => {
  const noise = ['downloads.htm','downloads.htm.crdownload']
  async function seed(dir) {
    for (const file of noise) await writeFile(join(dir,file),'unrelated')
  }
  const s = await setup(t,seed)
  await seed(s.incoming)
  for (const key of ['compost','ad','accounting']) {
    const suggested = key === 'accounting' ? 'OpenEnviro_Portfolio_Accounting.json' : name
    const raw = await s.capture(async () => {
      s.begin(key,suggested)
      await writeFile(join(s.dirs.at(-1),suggested),record)
      s.progress(key,'completed')
    },suggested,key+'.json')
    assert.deepEqual(raw,record)
  }
  assert.equal(new Set(s.dirs).size,3)
  assert.deepEqual((await s.finish()).map(r=>r.file),['compost.json','ad.json','accounting.json'])
  for (const dir of [s.incoming,...s.dirs]) {
    for (const file of noise) assert.equal(await readFile(join(dir,file),'utf8'),'unrelated')
  }
})

test('even downloads.htm as an actual unexpected page event is refused', async t => {
  const s = await setup(t)
  await assert.rejects(s.capture(async () => {
    s.begin('other','downloads.htm')
    s.progress('other','completed')
    await writeFile(s.path,record)
  }, name),/Unexpected browser download filename/)
})

test('a destination created during transfer cannot be overwritten', async t => {
  const s = await setup(t)
  const dest = join(s.downloads,name)
  await assert.rejects(s.capture(async () => {
    s.begin('ad')
    await writeFile(s.path,record)
    await writeFile(dest,'retained')
    s.progress('ad','completed')
  },name),{code:'EEXIST'})
  assert.equal(await readFile(dest,'utf8'),'retained')
})

test('additional files in the retained evidence directory fail the inventory', async t => {
  const s = await setup(t)
  await writeFile(join(s.downloads,'downloads.htm'),'not evidence')
  await assert.rejects(s.finish(),{code:'ERR_ASSERTION'})
})

test('split exports ignore a stale shared source and late files in earlier inboxes', async t => {
  const s = await setup(t)
  const original = 'OpenEnviro_Feed_Split.json'
  const shared = join(s.incoming, original)
  await writeFile(shared, 'stale')
  const cases = ['preset','zero','full','limited','restored']
  for (const id of cases) {
    const bytes = Buffer.from(JSON.stringify({id}))
    const raw = await s.capture(async () => {
      if (s.dirs.length > 1) await writeFile(join(s.dirs.at(-2),original),'late')
      s.begin(id,original)
      await writeFile(join(s.dirs.at(-1),original),bytes)
      s.progress(id,'completed',bytes.length)
    }, original, id+'.json')
    assert.deepEqual(raw,bytes)
  }
  const receipts = await s.finish()
  assert.equal(new Set(s.dirs).size,5)
  assert.equal(await readFile(shared,'utf8'),'stale')
  assert.deepEqual(receipts.map(r => r.guid),cases)
  for (const {guid,file,sha256} of receipts) {
    const retained = await readFile(join(s.downloads,file))
    assert.equal(JSON.parse(retained).id,guid)
    assert.equal(createHash('sha256').update(retained).digest('hex'),sha256)
  }
})

test('municipal application errors stop the transfer without another click', async t => {
  const s = await setup(t)
  let clicks = 0
  await assert.rejects(s.capture(async () => { clicks++ },'OpenEnviro_Municipal.zip','report.zip',{
    check: async () => { throw Error('Municipal export refused') }
  }),/Municipal export refused/)
  assert.equal(clicks,1)
  assert.deepEqual(s.diagnostics().receipts,[])
})
