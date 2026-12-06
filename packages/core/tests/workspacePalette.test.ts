import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
const css=readFileSync(new URL('../../../apps/web/src/workspace.css',import.meta.url),'utf8')
function color(name:string){const m=css.match(new RegExp('--oe-'+name+':(#[0-9a-f]{6});','i'));assert.ok(m,'Missing token '+name);return m[1]}
function luminance(hex:string){const v=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return v[0]*.2126+v[1]*.7152+v[2]*.0722}
function contrast(a:string,b:string){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
for(const [fg,bg,min] of [['text','canvas',4.5],['text','surface',4.5],['muted','surface',4.5],['muted','inset',4.5],['accent','inset',4.5],['canvas','accent',4.5],['control-border','inset',3],['focus','surface',3]] as const)test(`workspace contrast ${fg}/${bg}`,()=>assert.ok(contrast(color(fg),color(bg))>=min))
test('workspace CSS uses no network-loaded font or image',()=>assert.ok(!/@import\b|url\s*\(/i.test(css)))
