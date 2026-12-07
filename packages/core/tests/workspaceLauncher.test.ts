import test from 'node:test'
import assert from 'node:assert/strict'
import {activeLauncherIndex, launcherShortcut, moveLauncherIndex, type Shortcut} from '../../../apps/web/src/workspaceLauncher.ts'
const base: Shortcut={key:'k',ctrlKey:true,metaKey:false,altKey:false,shiftKey:false,repeat:false,defaultPrevented:false,isComposing:false}
test('Windows and Linux shortcut',()=>assert.equal(launcherShortcut(base,false,false),true))
test('macOS shortcut',()=>assert.equal(launcherShortcut({...base,ctrlKey:false,metaKey:true},false,false),true))
test('uppercase keyboard layout',()=>assert.equal(launcherShortcut({...base,key:'K'},false,false),true))
test('ordinary letter does not open a modal',()=>assert.equal(launcherShortcut({...base,ctrlKey:false},false,false),false))
for(const k of ['altKey','shiftKey','repeat','defaultPrevented','isComposing'] as const)test('ignore '+k,()=>assert.equal(launcherShortcut({...base,[k]:true},false,false),false))
for(const key of ['Enter','Escape','Unidentified','ArrowDown'])test('ignore '+key,()=>assert.equal(launcherShortcut({...base,key},false,false),false))
test('do not steal editing keys',()=>assert.equal(launcherShortcut(base,true,false),false))
test('do not open over another modal',()=>assert.equal(launcherShortcut(base,false,true),false))
test('wrap from first to last',()=>assert.equal(moveLauncherIndex(0,11,-1),10))
test('wrap from last to first',()=>assert.equal(moveLauncherIndex(10,11,1),0))
test('advance',()=>assert.equal(moveLauncherIndex(3,11,1),4))
test('go back',()=>assert.equal(moveLauncherIndex(3,11,-1),2))
for(const count of [0,-1,NaN,Infinity,1.5])test('no valid results '+count,()=>{assert.equal(moveLauncherIndex(9,count,1),0);assert.equal(activeLauncherIndex(9,count),0)})
for(const index of [-1,NaN,Infinity,11,1.5])test('clamp index '+index,()=>assert.equal(activeLauncherIndex(index,11),0))
test('single result stays selected',()=>{assert.equal(moveLauncherIndex(0,1,1),0);assert.equal(moveLauncherIndex(0,1,-1),0)})
test('active result remains stable',()=>assert.equal(activeLauncherIndex(7,11),7))
