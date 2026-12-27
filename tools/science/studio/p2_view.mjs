/** Orthographic view of the actual checked triangle meshes. All axes use the same metre. */
export function scene(host,g,t,fmt) {
  const svg=(parent,name,attrs={},text)=>{
    const n=document.createElementNS('http://www.w3.org/2000/svg',name)
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v))
    if(text!==undefined)n.textContent=text
    parent.append(n)
    return n
  }
  const html=(parent,name,text)=>{
    const n=document.createElement(name)
    if(text!==undefined)n.textContent=text
    parent.append(n)
    return n
  }
  const labels=[t('3B görünüm','3D view','3D-Ansicht'),t('Plan','Plan','Lageplan'),t('Kesit','Section','Schnitt')]
  const bar=html(host,'div')
  bar.className='pw-switch'
  const buttons=labels.map((l,i)=>{
    const b=html(bar,'button',l)
    b.type='button'
    b.id='pw-view-'+i
    b.onclick=()=>paint(i)
    return b
  })
  const rotate=html(bar,'button',t('Döndür','Rotate','Drehen')+' ↻')
  rotate.type='button'
  rotate.id='pw-spin'
  let angle=-.68
  rotate.onclick=()=>{angle+=Math.PI/4;paint(0)}
  const canvas=svg(host,'svg',{viewBox:'0 0 660 326',role:'img',class:'pw-map'})
  const note=html(host,'small')
  const legend=t('Yeşil · Depolama    /    Turuncu · Tesis','Green · Cell    /    Orange · Plant','Grün · Deponie    /    Orange · Anlage')
  function paint(mode){
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===mode)))
    rotate.hidden=mode!==0
    canvas.replaceChildren()
    const w=g.width,h=g.depth,z=g.top,mid=g.bed.slice(10,15)
    const transform=([x,y,q])=>{
      if(mode===2)return [x,z-q,0]
      if(mode===1)return [x,-y,0]
      const u=x*Math.cos(angle)-y*Math.sin(angle),v=x*Math.sin(angle)+y*Math.cos(angle)
      return [u,.6*v-.8*(q-z),.8*v+.6*(q-z)]
    }
    const bounds=(mode===2?[[0,0,z],[w,0,z],...mid.map((d,i)=>[i*w/4,0,d])]:
         [...g.fine.vertices,...g.hall.vertices]).map(transform)
    const ex=bounds.map(v=>v[0]),ey=bounds.map(v=>v[1])
    const lo=Math.min(...ex),hi=Math.max(...ex),bottom=Math.min(...ey),top=Math.max(...ey)
    const s=Math.min(562/(hi-lo),219/(top-bottom))
    const xy=p=>{const [u,v]=transform(p);return [330+s*(u-(lo+hi)/2),148+s*(v-(bottom+top)/2)]}
    const pts=v=>v.map(p=>xy(p).join(',')).join(' ')
    const desc=labels[mode]+' · '+fmt(w)+' × '+fmt(h)+' m · '+fmt(g.fine.volume)+' m³ · '+g.datum
    canvas.setAttribute('aria-label',desc)
    svg(canvas,'title',{},desc)
    for(let i=10;i<660;i+=22)for(let j=10;j<326;j+=22)svg(canvas,'circle',{cx:i,cy:j,r:.85,fill:'#b6d0c9'})
    if(mode===0){
      const faces=[]
      for(const [m,palette] of [[g.fine,['#114e55','#19766f','#239584','#8ed4b8']],[g.hall,['#914529','#c26b37','#dc844a','#ffcf83']]]){
        for(const [i,f] of m.faces.entries()){
          const v=f.map(j=>m.vertices[j]),q=v.map(transform)
          const color=f.every(j=>j>=m.vertices.length/2)?palette[3]:palette[1+Math.floor(i/2)%2]
          faces.push({points:pts(v),depth:q.reduce((a,b)=>a+b[2],0),color,stroke:palette[0]})
        }
      }
      for(const f of faces.sort((a,b)=>a.depth-b.depth))
        svg(canvas,'polygon',{points:f.points,fill:f.color,stroke:f.stroke,'stroke-width':.7,'stroke-linejoin':'round'})
    }else if(mode===1){
      svg(canvas,'polygon',{points:pts([0,4,24,20].map(i=>g.fine.vertices[i])),fill:'#cae9dc',stroke:'#126757','stroke-width':2})
      svg(canvas,'polygon',{points:pts([0,1,3,2].map(i=>g.hall.vertices[i])),fill:'#ffc785',stroke:'#995326','stroke-width':2})
      for(const i of [1,2,3])svg(canvas,'polyline',{points:pts([[i*w/4,0,z],[i*w/4,h,z]]),stroke:'#208c83','stroke-width':1.5})
      svg(canvas,'polyline',{points:pts([[0,h/2,z],[w,h/2,z]]),stroke:'#0b3d46','stroke-width':2,'stroke-dasharray':'6 5'})
      for(const [x,y,d] of g.fine.vertices.slice(0,25)){
        const [cx,cy]=xy([x,y,d])
        svg(canvas,'circle',{cx,cy,r:2.4,fill:'#144e46'})
        if(w*s>200&&h*s>120)svg(canvas,'text',{x:cx,y:cy-7,'text-anchor':'middle',fill:'#133f40'},fmt(d))
      }
    }else{
      const line=mid.map((d,i)=>[i*w/4,0,d])
      svg(canvas,'polygon',{points:pts([[0,0,z],...line,[w,0,z]]),fill:'#99d7c2',stroke:'#196d68','stroke-width':2})
      for(const p of line){
        const [x,y]=xy(p)
        if(w*s>230)svg(canvas,'text',{x,y:y+19,'text-anchor':'middle',fill:'#144649'},fmt(p[2]))
      }
      svg(canvas,'text',{x:330,y:xy([0,0,z])[1]-10,fill:'#123a43','text-anchor':'middle'},g.datum+' · '+fmt(z)+' m')
    }
    const length=Math.pow(10,Math.floor(Math.log10(152/s)))
    const a=25,b=25+length*s
    svg(canvas,'path',{d:'M'+a+' 298v8H'+b+'v-8',fill:'none',stroke:'#133a43','stroke-width':2})
    svg(canvas,'text',{x:b+8,y:309,fill:'#133a43'},fmt(length)+' m')
    svg(canvas,'text',{x:635,y:309,fill:'#133a43','text-anchor':'end'},mode===2?'Y = '+fmt(h/2)+' m':'X / Y · m')
    note.textContent=mode===2?t('Orta kesit · eş ölçek · kotlar metre','Centre line · equal scale · elevations in metres','Mittelschnitt · gleicher Maßstab · Höhen in Metern'):legend
  }
  paint(0)
}
