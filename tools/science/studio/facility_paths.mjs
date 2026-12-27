/** Orthogonal channels for the local editor. Coordinates never enter the material ledger. */
import {outlets} from './facility_map.mjs'
export const W=190,H=108
export function outletY(node,port){
  const list=outlets(node)
  return H/2+34*(list.findIndex(v=>v.id===port)-(list.length-1)/2)
}
function simplify(points){
  const line=[]
  for(const v of points){
    const a=line.at(-2),b=line.at(-1)
    if(b&&b[0]===v[0]&&b[1]===v[1])continue
    if(a&&((a[0]===b[0]&&b[0]===v[0])||(a[1]===b[1]&&b[1]===v[1])))line.pop()
    line.push(v)
  }
  return line
}
function overlap(a,b,c,d){return Math.max(0,Math.min(Math.max(a,b),Math.max(c,d))-Math.max(Math.min(a,b),Math.min(c,d)))}
export function routeGeometry(p,pos){
  const nodes=Object.fromEntries(p.nodes.map(n=>[n.id,n]))
  const boxes=Object.values(pos).map(([x,y])=>[x-18,y-9,x+W+18,y+H+9])
  // The frame leaves 32 px past the rightmost card. Keep the stroke inside
  // the viewport even for reverse routes to a card on the left margin.
  const maxX=Math.max(0,...Object.values(pos).map(([x])=>x+W))+28
  const used=[],labels=[]
  const clear=([x,y],[u,v])=>!boxes.some(([l,t,r,b])=>x===u?
    x>l&&x<r&&overlap(y,v,t,b):y>t&&y<b&&overlap(x,u,l,r))
  const cost=path=>{
    let score=path.length*26
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i]
      if(!clear(a,b))return Infinity
      const j=Number(a[0]===b[0]),k=1-j
      score+=Math.abs(a[j]-b[j])
      for(const [c,d] of used){
        if(c[k]===d[k]){
          if(Math.abs(a[k]-c[k])<5)score+=4*overlap(a[j],b[j],c[j],d[j])
        }else if(c[j]>Math.min(a[j],b[j])&&c[j]<Math.max(a[j],b[j])&&
           a[k]>Math.min(c[k],d[k])&&a[k]<Math.max(c[k],d[k]))score+=14
      }
    }
    return score
  }
  // For irregular manual placements use a visibility grid through clear card margins.
  function detour(start,end){
    const axes=[0,1].map(k=>[...new Set([start[k],end[k],...boxes.flatMap(b=>[b[k],b[k+2]])])].sort((a,b)=>a-b))
    const address=([x,y])=>axes[1].indexOf(y)*axes[0].length+axes[0].indexOf(x)
    const xy=i=>[axes[0][i%axes[0].length],axes[1][Math.floor(i/axes[0].length)]]
    const begin=address(start),finish=address(end),queue=[begin],prev=new Map([[begin,null]])
    for(let i=0;i<queue.length;i++){
      const at=queue[i],v=xy(at)
      if(at===finish){
        const path=[]
        for(let n=finish;n!==null;n=prev.get(n))path.unshift(xy(n))
        return path
      }
      for(const step of [-1,1,-axes[0].length,axes[0].length]){
        const next=at+step,w=xy(next)
        if(prev.has(next)||!w.every(Number.isFinite)||v[0]!==w[0]&&v[1]!==w[1]||!clear(v,w))continue
        prev.set(next,at);queue.push(next)
      }
    }
    return null
  }
  function path(e){
    const [a,b]=pos[e.from],[c,d]=pos[e.to]
    const x=a+W+21,y=b+outletY(nodes[e.from],e.output),u=c-21,v=d+H/2
    const first=[a+W+13,y],last=[c-15,v]
    let best,score=Infinity
    function consider(points){
      const line=simplify(points),s=cost(line)
      if(s<score){score=s;best=line}
    }
    if(u>=x){
      for(const delta of [0,-7,7,-14,14,-21,21,-28,28,-35,35]){
        const rail=(u+x)/2+delta
        if(rail>=x&&rail<=u)consider([[x,y],[rail,y],[rail,v],[u,v]])
      }
    }
    if(!best||score>Math.abs(u-x)+Math.abs(v-y)+190){
      const bands=new Set([Math.min(b,d)-16,Math.max(b,d)+H+16])
      for(const [l,t,r,bottom] of boxes){
        if(l>Math.max(x,u)||r<Math.min(x,u))continue
        bands.add(t-4);bands.add(bottom+4)
      }
      for(const h of bands){
        if(h<5||h===y||h===v)continue
        for(const inset of [0,7,14]){
          const left=x+inset,right=u-inset
          if(right>=4&&left<=maxX&&left!==right)consider([[x,y],[left,y],[left,h],[right,h],[right,v],[u,v]])
        }
      }
    }
    const middle=best||detour([x,y],[u,v])
    // Only an uncommitted pointer move can temporarily overlap another card.
    const points=simplify([first,...(middle||[[x,y],[x,v]]),last])
    for(let i=1;i<points.length;i++)used.push([points[i-1],points[i]])
    return points
  }
  const paths=p.edges.map(path)
  function place(points,edge){
    const w=Math.max(17,Math.min(edge.tonnes.length,7)*4+8)
    const choices=[]
    for(let i=1;i<points.length;i++){
      const [x,y]=points[i-1],[u,v]=points[i]
      for(const t of [.5,.25,.75,.125,.875]){
        const a=x+(u-x)*t,b=y+(v-y)*t
        if(a<w+2||b<13)continue
        const test=[a-w-3,b-13,a+w+3,b+13]
        if([...boxes,...labels].some(([l,t,r,d])=>test[0]<r&&test[2]>l&&test[1]<d&&test[3]>t))continue
        choices.push({test,xy:[a,b],score:Math.abs(a-(points[0][0]+points.at(-1)[0])/2)+Math.abs(b-(points[0][1]+points.at(-1)[1])/2)})
      }
    }
    const first=choices.sort((a,b)=>a.score-b.score)[0]
    if(first)labels.push(first.test)
    return first?.xy
  }
  return paths.map((points,i)=>({points,label:place(points,p.edges[i])}))
}
