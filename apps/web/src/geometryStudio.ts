/** Presentation geometry only. All dimensions are read from existing validated model outputs. */
export type MoundShape = {baseLength:number;baseWidth:number;topLength:number;topWidth:number;height:number}
export type Point3 = readonly [number,number,number]
export type Camera = {yaw:number;elevation:number;verticalScale:number}
export type ProjectedFace = {key:string;points:string;depth:number;kind:'top'|'side'}
type Face = {key:string;vertices:Point3[];kind:'top'|'side'}
const finite = (v:number)=>Number.isFinite(v)
const positive = (v:number)=>finite(v)&&v>0
const nonnegative = (v:number)=>finite(v)&&v>=0
export function validShape(g:MoundShape):boolean {
  return [g.baseLength,g.baseWidth,g.height].every(positive)&&[g.topLength,g.topWidth].every(nonnegative)&&g.topLength<=g.baseLength&&g.topWidth<=g.baseWidth
}
export function sectionDimensions(g:MoundShape,height:number) {
  if(!validShape(g)||!nonnegative(height)||height>g.height)throw new RangeError('Invalid display geometry or fill elevation')
  const f=height/g.height
  return {length:(1-f)*g.baseLength+f*g.topLength,width:(1-f)*g.baseWidth+f*g.topWidth,height}
}
/** Normalize before projection to avoid overflow at the edges of the model domain. */
function rings(g:MoundShape,h:number,scale:number):[Point3[],Point3[]] {
  const top=sectionDimensions(g,h)
  const ring=(l:number,w:number,z:number):Point3[]=>[[-l/scale/2,-w/scale/2,z/scale],[l/scale/2,-w/scale/2,z/scale],[l/scale/2,w/scale/2,z/scale],[-l/scale/2,w/scale/2,z/scale]]
  return [ring(g.baseLength,g.baseWidth,0),ring(top.length,top.width,h)]
}
function faces(r:[Point3[],Point3[]]):Face[]{
  const [a,b]=r
  return [...a.map((p,i):Face=>({key:`side-${i}`,vertices:[p,a[(i+1)%4],b[(i+1)%4],b[i]],kind:'side'})),{key:'top',vertices:b,kind:'top'}]
}
export function projectMound(g:MoundShape,filled:number,camera:Camera) {
  if(!validShape(g)||!nonnegative(filled)||filled>g.height||!finite(camera.yaw)||!finite(camera.elevation)||camera.elevation<15||camera.elevation>90||![1,3,6].includes(camera.verticalScale))throw new RangeError('Invalid display geometry or camera')
  const scale=Math.max(g.baseLength,g.baseWidth,g.height)
  const full=rings(g,g.height,scale), partial=rings(g,filled,scale)
  const a=(camera.yaw%360)*Math.PI/180,b=camera.elevation*Math.PI/180
  const project=(v:Point3)=>{
    const q=Math.sin(a)*v[0]+Math.cos(a)*v[1],z=v[2]*camera.verticalScale
    return {x:Math.cos(a)*v[0]-Math.sin(a)*v[1],y:Math.sin(b)*q-Math.cos(b)*z,depth:Math.cos(b)*q+Math.sin(b)*z}
  }
  const p=full.flat().map(project),xs=p.map(v=>v.x),ys=p.map(v=>v.y)
  const loX=Math.min(...xs),hiX=Math.max(...xs),loY=Math.min(...ys),hiY=Math.max(...ys)
  const factor=Math.min(560/Math.max(hiX-loX,1e-12),260/Math.max(hiY-loY,1e-12))
  const xy=(v:Point3)=>{const p=project(v);return `${(320+(p.x-(loX+hiX)/2)*factor).toFixed(4)},${(160+(p.y-(loY+hiY)/2)*factor).toFixed(4)}`}
  const polygons=(r:[Point3[],Point3[]]):ProjectedFace[]=>faces(r).map(f=>({key:f.key,kind:f.kind,points:f.vertices.map(xy).join(' '),depth:f.vertices.reduce((s,v)=>s+project(v).depth,0)/4})).sort((a,b)=>a.depth-b.depth)
  return {outline:polygons(full),fill:filled===0?[]:polygons(partial),base:full[0].map(xy).join(' '),section:sectionDimensions(g,filled)}
}
export type PadData = {count:number;padArea:number;geometry:{pitch:number;moduleLength:number;moduleArea:number}}
export function modulePage(count:number,page:number,pageSize=12) {
  if(!Number.isSafeInteger(count)||count<0||!Number.isSafeInteger(page)||page<0||!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>48)throw new RangeError('Invalid preview pagination')
  const pages=Math.max(1,Math.ceil(count/pageSize)),index=Math.min(page,pages-1),start=index*pageSize,end=Math.min(count,start+pageSize)
  return {pages,index,start,end,visible:end-start}
}
export function areaShares(areas:readonly number[]) {
  if(!areas.length||!areas.every(nonnegative))throw new RangeError('Invalid areas')
  const max=Math.max(...areas)
  if(max===0)return areas.map(()=>0)
  const normalized=areas.map(x=>x/max),total=normalized.reduce((a,b)=>a+b,0)
  return normalized.map(x=>x/total)
}
export function moduleStrip(pad:PadData,baseWidth:number,length:number,page:number) {
  const {pitch,moduleLength}=pad.geometry
  if(!positive(pitch)||!positive(moduleLength)||!positive(baseWidth)||!positive(length)||baseWidth>pitch||length>moduleLength)throw new RangeError('Invalid module dimensions')
  const p=modulePage(pad.count,page)
  // A bounded strip of actual planning modules, not a fabricated full site plan.
  const scale=Math.max(pitch,moduleLength),w=pitch/scale,h=moduleLength/scale
  const count=Math.max(1,p.visible),k=Math.min(560/(count*w),220/h)
  const width=w*k,height=h*k,innerWidth=baseWidth/pitch*width,innerHeight=length/moduleLength*height
  return {...p,width,height,innerWidth,innerHeight,x:(640-width*count)/2,y:(270-height)/2}
}
