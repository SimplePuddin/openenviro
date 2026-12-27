import {W,H,outletY,routeGeometry} from './facility_paths.mjs'
import {compatible,outlets} from './facility_map.mjs'

// Layout is deliberately a separate input. No DOM positions enter the city document.
const PAD=32,DX=306,DY=148
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const point=v=>Array.isArray(v)&&v.length===2&&v.every(x=>Number.isFinite(x)&&x>=26&&x<=7200)
const clear=(pos,[x,y],except)=>Object.entries(pos).every(([k,[a,b]])=>
  k===except||Math.abs(x-a)>=W+60||Math.abs(y-b)>=H+30)
export function layout(p,prior={}){
  const depth={},pos={}
  const rank=id=>{
    if(depth[id]!=null)return depth[id]
    const before=p.edges.filter(e=>e.to===id).map(e=>rank(e.from)+1)
    return depth[id]=Math.max(p.nodes.find(n=>n.id===id).role==='source'?0:1,...before)
  }
  const last=Math.max(2,...p.nodes.map(n=>rank(n.id)+(['transfer','separator'].includes(n.role)?1:0)))
  const columns={}
  for(const n of p.nodes){
    const level=n.role==='receiver'?last:rank(n.id)
    ;(columns[level]??=[]).push(n.id)
    if(point(prior[n.id])&&clear(pos,prior[n.id]))pos[n.id]=[...prior[n.id]]
  }
  // Alternate sweeps place each level near its neighbours. Ties retain stable input order.
  const levels=Object.values(columns)
  const order=new Map()
  const index=ids=>ids.forEach((k,i)=>order.set(k,(i+.5)/ids.length))
  levels.forEach(index)
  if(p.edges.length>7||p.nodes.some(n=>n.role==='separator')){
    for(const forward of [true,false,true,false,true]){
      for(const ids of forward?levels:[...levels].reverse()){
        const weight=id=>{
          const neighbours=p.edges.filter(e=>(forward?e.to:e.from)===id)
          return neighbours.length?neighbours.reduce((a,e)=>a+order.get(forward?e.from:e.to)+
            (forward?(outletY(p.nodes.find(n=>n.id===e.from),e.output)-H/2)/DY:0),0)/neighbours.length:order.get(id)
        }
        const weights=Object.fromEntries(ids.map(id=>[id,weight(id)]))
        ids.sort((a,b)=>weights[a]-weights[b]);index(ids)
      }
    }
  }
  for(const [level,ids] of Object.entries(columns)){
    ids.forEach((id,i)=>{
      if(pos[id])return
      const offset=ids.length===1&&p.nodes.length>=5?DY*(Math.max(...levels.map(v=>v.length))-1)/2:0
      const xy=[PAD+DX*Number(level),PAD+DY*i+offset]
      while(!clear(pos,xy))xy[1]+=DY
      pos[id]=xy
    })
  }
  return pos
}
const svg=(name,attrs={})=>{
  const el=document.createElementNS('http://www.w3.org/2000/svg',name)
  for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v)
  return el
}
const icons={
  source:'M4 20h16M5 17V8h4v9m0-5h6V4h4v13M12 9V6',
  separator:'M3 12h6m0 0 6-7h6M9 12h12M9 12l6 7h6',
  transfer:'M3 7h17l-4-4m4 4-4 4M21 17H4l4 4m-4-4 4-4',
  receiver:'M3 20V9l9-5 9 5v11H3Zm5 0v-8h8v8m-8-4h8'
}
export function scene({p,ui,t,action,fmt,words,pos,view,select,choose,link,notify,remember}){
  const plane=ui('div','fb-plane'),frame=ui('div','fb-frame',plane),scroll=ui('div','fb-scroll',frame)
  scroll.id='fb-scroll';scroll.tabIndex=0;scroll.role='region'
  scroll.setAttribute('aria-label',t('Facility network','Tesis ağı','Anlagennetz'))
  const ink=svg('svg',{'aria-hidden':'true'}),guide=svg('path',{class:'fb-guide'})
  const defs=svg('defs')
  for(const color of ['one','two','three']){
    const arrow=svg('marker',{id:'fb-arrow-'+color,markerWidth:6,markerHeight:6,refX:5,refY:3,orient:'auto'})
    arrow.append(svg('path',{d:'M0 0L6 3L0 6Z',class:'fb-fill-'+color}))
    defs.append(arrow)
  }
  ink.append(defs);plane.append(ink)
  const lines=p.edges.map((e,i)=>{
    const mat=outlets(p.nodes.find(n=>n.id===e.from)).find(o=>o.id===e.output).material
    const color=mat==='organic'?'two':mat==='residual'?'three':'one'
    const g=svg('g',{'data-route':e.from+'-'+e.to})
    const line=svg('path',{class:'fb-arc fb-'+color,'marker-end':'url(#fb-arrow-'+color+')'})
    const chip=svg('g'),back=svg('rect',{height:22,y:-11,rx:7}),label=svg('text',{y:4,'text-anchor':'middle'})
    chip.append(back,label)
    const title=svg('title')
    const halo=svg('path',{class:'fb-halo'})
    g.dataset.output=e.output
    g.append(title,halo,line,chip);ink.append(g)
    g.onclick=()=>choose(i)
    return {line,chip,label,back,e,g,halo,title,mat}
  })
  ink.append(guide)
  const cards={}
  let armed='',port='out',gesture,zoom=1,size=[0,0],stopped=false
  const percent=ui('output','')
  const desc=ui('div','fb-instructions')
  desc.id='fb-instructions'
  const tools=ui('div','fb-zoom',
    action('align',t('Arrange','Hizala','Anordnen'),()=>{
      Object.assign(pos,layout(p));view.scale=0;draw();remember()
      notify(t('Layout reset','Yerleşim hizalandı','Layout zurückgesetzt'))
    }),
    action('smaller','−',()=>scale(-.15)),percent,action('larger','+',()=>scale(.15)),
    action('fit',t('Fit','Sığdır','Einpassen'),()=>{view.scale=-1;draw();remember()}))
  tools.children[1].setAttribute('aria-label',t('Zoom out','Uzaklaştır','Verkleinern'))
  tools.children[3].setAttribute('aria-label',t('Zoom in','Yakınlaştır','Vergrößern'))
  function scale(step){view.scale=clamp(zoom+step,.25,1.6);draw();remember()}
  let selected,geometry,cache
  const focus=action('focus',t('Selected only','Yalnız seçili','Nur Auswahl'),()=>{
    view.focus=!view.focus;mark(selected);remember()
  })
  tools.append(focus)
  function draw(){
    size=[Math.max(844,...Object.values(pos).map(v=>v[0]+W+PAD)),Math.max(460,...Object.values(pos).map(v=>v[1]+H+PAD))]
    const fit=Math.min((scroll.clientWidth-3)/size[0],(scroll.clientHeight-3)/size[1])
    zoom=view.scale>0?view.scale:view.scale===-1?clamp(fit,.02,1.6):clamp((scroll.clientWidth-4)/size[0],.82,1.1)
    plane.style.width=size[0]+'px';plane.style.height=size[1]+'px'
    plane.style.transform='scale('+zoom+')'
    frame.style.width=Math.ceil(size[0]*zoom)+'px';frame.style.height=Math.ceil(size[1]*zoom)+'px'
    percent.textContent=Math.round(zoom*100)+'%'
    for(const [id,{card}] of Object.entries(cards)){
      card.style.left=pos[id][0]+'px';card.style.top=pos[id][1]+'px'
    }
    const key=JSON.stringify(pos)+p.edges.map(e=>Math.min(e.tonnes.length,7)).join(',')
    if(cache!==key){
      geometry=routeGeometry(p,pos);cache=key
      lines.forEach(({line,halo,chip},i)=>{
        const {points,label}=geometry[i]
        const d='M'+points.map(pt=>pt.join(' ')).join('L')
        line.setAttribute('d',d);halo.setAttribute('d',d)
        chip.setAttribute('display',label?'inline':'none')
        if(label)chip.setAttribute('transform','translate('+label.join(' ')+')')
      })
    }
  }
  function arm(id,output='out'){
    armed=id;port=output
    desc.textContent=id?id+(port==='out'?'':' · '+words(port))+' · '+t('Choose a highlighted input. Esc cancels.','Vurgulanan bir giriş seç. Esc ile iptal et.','Markierten Eingang wählen. Esc bricht ab.'):
      t('Drag a card or use arrow keys. Drag an output to a target, or select both ports. Labels use t/yr.',
        'Kartı sürükle veya yön tuşlarını kullan. Çıkışı hedefe bırak ya da iki noktayı sırayla seç. Oklar t/yıl gösterir.',
        'Karte ziehen oder Pfeiltasten nutzen. Ausgang zum Ziel ziehen oder beide Anschlüsse wählen. Angaben in t/Jahr.')
    for(const [k,{card,buttons,input}] of Object.entries(cards)){
      for(const [key,button] of buttons)button.setAttribute('aria-pressed',String(id===k&&key===port))
      const why=id&&input?compatible(p,id,k,null,port):''
      card.dataset.match=id&&input?(why?'no':'yes'):''
      if(input)input.title=why?words(why):words('in')+' '+k
    }
  }
  function join(id){
    const from=armed,key=port
    arm('')
    if(from)link(from,id,key)
    else select(id)
  }
  function cancel(){
    if(gesture?.mode==='move'){pos[gesture.id]=gesture.start;draw()}
    gesture=null;guide.removeAttribute('d');arm('')
  }
  function grip(b,id,mode,output='out',y=H/2){
    let skip=false
    b.setAttribute('aria-describedby','fb-instructions')
    b.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0||gesture)return
      skip=false
      gesture={id,mode,pointer:e.pointerId,x:e.clientX,y:e.clientY,start:pos[id],moved:false}
      b.setPointerCapture(e.pointerId)
    }
    b.onpointermove=e=>{
      const g=gesture
      if(g?.pointer!==e.pointerId)return
      const dx=e.clientX-g.x,dy=e.clientY-g.y
      if(!g.moved&&Math.hypot(dx,dy)<5)return
      g.moved=true
      if(mode==='move'){
        const v=(n,step)=>clamp(Math.round((n+step/zoom)/4)*4,28,7100)
        pos[id]=[v(g.start[0],dx),v(g.start[1],dy)]
        draw()
      }else{
        if(armed!==id||port!==output)arm(id,output)
        const r=plane.getBoundingClientRect()
        guide.setAttribute('d','M'+(pos[id][0]+W)+' '+(pos[id][1]+y)+'L'+((e.clientX-r.left)/zoom)+' '+((e.clientY-r.top)/zoom))
      }
    }
    b.onpointerup=e=>{
      const g=gesture
      if(g?.pointer!==e.pointerId)return
      gesture=null
      if(!g.moved)return
      skip=true
      if(mode==='move'){
        if(!clear(pos,pos[id],id)){pos[id]=g.start;notify(words('overlap'),true)}
        draw();remember()
      }else{
        guide.removeAttribute('d')
        const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-station]')
        if(target)join(target.dataset.station)
        else arm('')
      }
    }
    b.onlostpointercapture=b.onpointercancel=e=>{if(gesture?.pointer===e.pointerId)cancel()}
    b.onclick=e=>{
      if(skip&&e.detail){skip=false;return}
      if(mode==='out')arm(armed===id&&output===port?'':id,output)
      else if(armed)join(id)
      else select(id)
    }
    if(mode==='move')b.onkeydown=e=>{
      const dir={ArrowDown:[0,1],ArrowUp:[0,-1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key]
      if(!dir)return
      e.preventDefault()
      const next=pos[id].map((v,i)=>clamp(v+(e.shiftKey?32:8)*dir[i],28,7100))
      if(clear(pos,next,id)){pos[id]=next;draw();remember();b.scrollIntoView({block:'nearest',inline:'nearest'})}
      else notify(words('overlap'),true)
    }
  }
  for(const n of p.nodes){
    const {id,role}=n
    const icon=svg('svg',{viewBox:'0 0 24 24','aria-hidden':'true'})
    icon.append(svg('path',{d:icons[role]}))
    const name=ui('strong',''),load=ui('span','fb-load'),kind=ui('span','fb-kind',icon,id+' · '+words(role))
    const handle=action('node-'+id,'',()=>{},'fb-body')
    handle.append(kind,name,load)
    grip(handle,id,'move')
    const card=ui('div','fb-card',handle)
    card.dataset.station=id;card.dataset.material=n.material
    let input
    const buttons=new Map()
    if(role!=='source'){
      input=action('in-'+id,'→',()=>join(id),'fb-port fb-in')
      input.setAttribute('aria-label',words('in')+' '+id+' · '+words(n.material))
      card.append(input)
    }
    for(const [i,port] of outlets(n).entries()){
      const normal=port.id==='out',y=outletY(n,port.id)
      const output=action('out-'+id+(normal?'':'-'+port.id),normal?'→':String(i+1),()=>{},'fb-port fb-out')
      const label=words('out')+' '+id+(normal?'':' · '+(i+1))+' · '+words(port.material)
      output.style.top=y-14+'px';output.dataset.material=port.material
      output.title=label;output.setAttribute('aria-label',label)
      buttons.set(port.id,output)
      grip(output,id,'out',port.id,y);card.append(output)
    }
    cards[id]={card,handle,input,buttons,name,load}
    plane.append(card)
  }
  function mark(id,edge){
    selected=id
    focus.setAttribute('aria-pressed',String(!!view.focus))
    focus.disabled=!id
    const nearby=new Set([selected])
    for(const [i,{e,g,chip}] of lines.entries()){
      const active=edge===undefined?e.from===selected||e.to===selected:i===edge
      if(active){nearby.add(e.from);nearby.add(e.to)}
      g.dataset.active=String(active)
      g.dataset.muted=String(!active&&(view.focus||edge!==undefined))
      chip.style.visibility=lines.length>12&&!active?'hidden':'visible'
      if(active)ink.insertBefore(g,guide)
    }
    for(const [id,{handle,card}] of Object.entries(cards)){
      card.dataset.dim=String(!!view.focus&&!nearby.has(id))
      card.dataset.selected=String(id===selected)
      handle.setAttribute('aria-pressed',String(id===selected))
    }

  }
  function refresh(result){
    for(const n of p.nodes){
      const {id,role}=n,row=result.rows[id],item=cards[id]
      item.name.textContent=n.name||id
      item.name.title=n.name
      const amount=role==='source'?row.output:row.input
      item.load.textContent=words(n.material)+' · '+fmt(amount)+' / '+(row.limit===null?'—':fmt(row.limit))
      item.load.title=item.load.textContent
      item.card.dataset.issue=String(result.issues.some(q=>q.id===id))
    }
    for(const {e,label,back,title,mat} of lines){
      title.textContent=e.from+' · '+words(mat)+' → '+e.to+' · '+(e.tonnes||'—')+' '+t('t/yr','t/yıl','t/Jahr')
      label.textContent=e.tonnes.length<=7?e.tonnes||'…':'…'
      const width=Math.max(30,label.textContent.length*8+14)
      back.setAttribute('x',-width/2);back.setAttribute('width',width)
    }
    if(geometry)draw()
  }
  const esc=e=>{
    if(e.key==='Escape'){
      const pointer=gesture?.pointer
      cancel();notify('')
      if(pointer!==undefined&&e.target.hasPointerCapture?.(pointer))e.target.releasePointerCapture(pointer)
    }
  }
  scroll.addEventListener('keydown',esc)
  const watch=new ResizeObserver(()=>{if(!stopped&&!gesture)draw()})
  watch.observe(scroll)
  arm('')
  return {scroll,tools,desc,mark,refresh,stop(){stopped=true;watch.disconnect();cancel()}}
}
