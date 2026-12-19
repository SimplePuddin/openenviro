import test from 'node:test'
import assert from 'node:assert/strict'
import { createEngineeringBridge } from '../../apps/web/src/engineeringBridge.ts'
import { createMaterialsBridge } from '../../apps/web/src/materialsBridge.ts'

// The connected water and recovery labs use the bridge token as the memo
// dependency. A missing upstream input must invalidate their last read.
const adapter = token => ({read: () => ({token,input:{token},status:'declared'})})
function subscribedLab(slot) {
  if (slot === 'Landfill') {
    const bridge = createEngineeringBridge()
    return {subscribe:bridge.subscribeLandfill, token:bridge.getLandfillToken,
      read:bridge.landfillSnapshot, attach:bridge.registerLandfill}
  }
  const bridge = createMaterialsBridge({})
  for (const name of ['Physical','Elemental','Biodegradability']) {
    if (name !== slot) bridge['register'+name](adapter(name))
  }
  return {subscribe:bridge.subscribeMaterial, token:bridge.getMaterialToken,
    read:bridge.materialSnapshot, attach:bridge['register'+slot]}
}

for (const slot of ['Landfill','Physical','Elemental','Biodegradability']) {
  test(slot+' removal invalidates a connected result and reattachment restores it', async () => {
    const lab = subscribedLab(slot)
    const detach = lab.attach(adapter('A'))
    const current = lab.token()
    let visible = lab.read()
    assert.ok(visible)
    const unsubscribe = lab.subscribe(() => { visible=lab.read() })
    detach()
    assert.equal(lab.read(),null)
    assert.notEqual(lab.token(),current)
    await Promise.resolve()
    assert.equal(visible,null)
    lab.attach(adapter('A'))
    assert.ok(visible)
    unsubscribe()
  })
  test(slot+' ignores replaced adapters and same-commit layout effect churn', async () => {
    const lab = subscribedLab(slot)
    const stale = lab.attach(adapter('initial'))
    const clean = lab.attach(adapter('updated'))
    const token = lab.token()
    const events = []
    const off = lab.subscribe(() => events.push(lab.read()))
    stale()
    assert.ok(lab.read())
    clean()
    const detach = lab.attach(adapter('updated'))
    await Promise.resolve()
    assert.equal(lab.token(),token)
    assert.deepEqual(events,[])
    detach()
    detach()
    await Promise.resolve()
    assert.deepEqual(events,[null])
    off()
    lab.attach(adapter('restored'))
    assert.deepEqual(events,[null])
  })
}
