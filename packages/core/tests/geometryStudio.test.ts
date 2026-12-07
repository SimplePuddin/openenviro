import {test} from 'node:test'
import assert from 'node:assert/strict'
import {areaShares,modulePage,moduleStrip,projectMound,sectionDimensions,validShape} from '../../../apps/web/src/geometryStudio.ts'
const g={baseLength:1040,baseWidth:720,topLength:920,topWidth:600,height:20}
const camera={yaw:35,elevation:35,verticalScale:1}
const close=(a:number,b:number)=>assert.ok(Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(a),Math.abs(b)),`${a} != ${b}`)
for(const f of [0,.01,.1,.25,.5,.75,.9,1])test(`section ${f}`,()=>{const s=sectionDimensions(g,g.height*f);close(s.length,g.baseLength-120*f);close(s.width,g.baseWidth-120*f);assert.equal(s.height,g.height*f)})
for(const yaw of [0,35,90,180,270,360])for(const elevation of [15,35,90])for(const verticalScale of [1,3,6])test(`finite bounded projection ${yaw}/${elevation}/${verticalScale}`,()=>{const s=projectMound(g,10,{yaw,elevation,verticalScale});assert.equal(s.outline.length,5);assert.equal(s.fill.length,5);for(const face of [...s.outline,...s.fill]){const pts=face.points.split(' ').map(p=>p.split(',').map(Number));assert.equal(pts.length,4);assert.ok(pts.every(([x,y])=>Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&x<=640&&y>=0&&y<=320))}assert.ok(s.fill.every((f,i)=>i===0||f.depth>=s.fill[i-1].depth));assert.deepEqual(s.section,sectionDimensions(g,10))})
test('zero fill draws no solid',()=>assert.equal(projectMound(g,0,camera).fill.length,0))
test('full fill exactly matches envelope',()=>assert.deepEqual(projectMound(g,g.height,camera).outline,projectMound(g,g.height,camera).fill))
test('camera changes view but not original geometry',()=>{const before=JSON.stringify(g);assert.notDeepEqual(projectMound(g,10,camera).fill,projectMound(g,10,{...camera,yaw:90}).fill);assert.equal(JSON.stringify(g),before)})
test('pyramid and ridge top',()=>{for(const shape of [{...g,topLength:0,topWidth:0},{...g,topWidth:0}]){assert.ok(validShape(shape));assert.ok(projectMound(shape,20,camera).fill.every(x=>!x.points.includes('NaN')))}})
test('rectangular prism',()=>assert.ok(projectMound({...g,topLength:g.baseLength,topWidth:g.baseWidth},20,camera).fill.length===5))
for(const k of [1e-200,1e-100,1e100,1e200])test(`normalization scale ${k}`,()=>{const s=Object.fromEntries(Object.entries(g).map(([key,v])=>[key,v*k])) as typeof g;assert.ok(projectMound(s,s.height/2,camera).fill.every(f=>!f.points.includes('NaN')&&!f.points.includes('Infinity')))})
for(const invalid of [{...g,height:0},{...g,baseWidth:Infinity},{...g,topWidth:-1},{...g,topLength:1041}])test(`reject shape ${JSON.stringify(invalid)}`,()=>assert.throws(()=>projectMound(invalid,0,camera),RangeError))
for(const h of [-1,21,NaN,Infinity])test(`reject fill ${h}`,()=>assert.throws(()=>projectMound(g,h,camera),RangeError))
for(const c of [{...camera,yaw:Infinity},{...camera,elevation:0},{...camera,elevation:91},{...camera,verticalScale:2}])test(`reject camera ${JSON.stringify(c)}`,()=>assert.throws(()=>projectMound(g,10,c),RangeError))
for(const n of [0,1,11,12,13,24,25,1000,Number.MAX_SAFE_INTEGER])test(`bounded module pagination ${n}`,()=>{const p=modulePage(n,0),q=modulePage(n,Number.MAX_SAFE_INTEGER);assert.ok(p.visible<=12&&q.visible<=12);assert.equal(q.end,n);assert.equal(p.start,0);assert.equal(q.index,q.pages-1);assert.equal(q.visible,n-q.start)})
for(const a of [[0,0,0],[1,1,2],[1e300,1e300,1e300],[0,7,0],[1e-200,1e-200,2e-200]])test(`area shares ${a}`,()=>{const r=areaShares(a);close(r.reduce((s,x)=>s+x,0),a.some(Boolean)?1:0);assert.ok(r.every(x=>Number.isFinite(x)&&x>=0));assert.ok(r.every((x,i)=>a[i]!==0||x===0))})
test('invalid area and pagination rejected',()=>{for(const a of [[],[-1],[Infinity],[NaN]])assert.throws(()=>areaShares(a));for(const [n,p] of [[-1,0],[1,-1],[1.5,0],[1,NaN]])assert.throws(()=>modulePage(n,p))})
const pad={count:25,padArea:11625,geometry:{pitch:7.5,moduleLength:62,moduleArea:465}}
for(const page of [0,1,2,3])test(`module strip ${page}`,()=>{const s=moduleStrip(pad,4.5,50,page);close(s.innerWidth/s.width,4.5/7.5);close(s.innerHeight/s.height,50/62);close(s.width/s.height,7.5/62);assert.ok(s.width*s.visible<=560.00001&&s.height<=220.00001);assert.ok(s.visible<=12)})
test('empty pad has zero modules',()=>assert.equal(moduleStrip({...pad,count:0},4.5,50,0).visible,0))
test('invalid module sizes rejected',()=>{assert.throws(()=>moduleStrip(pad,8,50,0));assert.throws(()=>moduleStrip(pad,4.5,63,0))})
test('256 independent rectangular section samples',()=>{for(let i=1;i<=256;i++){const l=100+i*3,w=80+i,h=10+i/50,g={baseLength:l,baseWidth:w,topLength:l-h,topWidth:w-h,height:h},f=i/256,s=sectionDimensions(g,h*f);close(s.length,l-h*f);close(s.width,w-h*f);const geom=projectMound(g,h*f,{yaw:i*137,elevation:15+i%16*5,verticalScale:1});assert.ok(geom.fill.every(x=>!x.points.includes('NaN')))}})
