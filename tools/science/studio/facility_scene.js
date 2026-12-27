import {compatible} from './facility_map.mjs'

// Layout is deliberately a separate input. No DOM positions enter the city document.
const W=190,H=108,PAD=30,DX=286,DY=146
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const point=v=>Array.isArray(v)&&v.length===2&&v.every(x=>Number.isFinite(x)&&x>=16&&x<=7200)
const clear=(pos,[x,y],except)=>Object.entries(pos).every(([k,[a,b]])=>
  k===except||Math.abs(x-a)>=W+24||Math.abs(y-b)>=H+10)
export function layout(p,prior={}){
  const depth={},pos={}
  const rank=id=>{
    if(depth[id]!=null)return depth[id]
    const before=p.edges.filter(e=>e.to===id).map(e=>rank(e.from)+1)
    return depth[id]=Math.max(p.nodes.find(n=>n.id===id).role==='source'?0:1,...before)
  }
  const last=Math.max(2,...p.nodes.map(n=>rank(n.id)+(n.role==='transfer'?1:0)))
  const columns={}
  for(const n of p.nodes){
    const level=n.role==='receiver'?last:rank(n.id)
    ;(columns[level]??=[]).push(n.id)
    if(point(prior[n.id])&&clear(pos,prior[n.id]))pos[n.id]=[...prior[n.id]]
  }
  for(const [level,ids] of Object.entries(columns)){
    ids.forEach((id,i)=>{
      if(pos[id])return
      const offset=ids.length===1&&p.nodes.length>=5?DY*.5:0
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
  transfer:'M3 7h17l-4-4m4 4-4 4M21 17H4l4 4m-4-4 4-4',
  receiver:'M3 20V9l9-5 9 5v11H3Zm5 0v-8h8v8m-8-4h8'
}
export function scene({p,ui,t,action,fmt,words,pos,view,select,choose,link,notify,remember}){
  const plane=ui('div','fb-plane'),frame=ui('div','fb-frame',plane),scroll=ui('div','fb-scroll',frame)
  scroll.id='fb-scroll';scroll.tabIndex=0;scroll.role='region'
  scroll.setAttribute('aria-label',t('Facility network','Tesis ağı','Anlagennetz'))
  const ink=svg('svg',{'aria-hidden':'true'}),guide=svg('path',{class:'fb-guide'})
  const defs=svg('defs')
  for(const color of ['one','two']){
    const arrow=svg('marker',{id:'fb-arrow-'+color,markerWidth:6,markerHeight:6,refX:5,refY:3,orient:'auto'})
    arrow.append(svg('path',{d:'M0 0L6 3L0 6Z',class:'fb-fill-'+color}))
    defs.append(arrow)
  }
  ink.append(defs);plane.append(ink)
  const lines=p.edges.map((e,i)=>{
    const color=p.nodes.find(n=>n.id===e.from).material==='organic'?'two':'one'
    const g=svg('g',{'data-route':e.from+'-'+e.to})
    const line=svg('path',{class:'fb-arc fb-'+color,'marker-end':'url(#fb-arrow-'+color+')'})
    const chip=svg('g'),back=svg('rect',{height:22,y:-11,rx:7}),label=svg('text',{y:4,'text-anchor':'middle'})
    chip.append(back,label)
    g.append(line,chip);ink.append(g)
    g.onclick=()=>choose(i)
    return {line,chip,label,back,e,g}
  })
  ink.append(guide)
  const cards={}
  let armed='',gesture,zoom=1,size=[0,0],stopped=false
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
  function draw(){
    size=[Math.max(820,...Object.values(pos).map(v=>v[0]+W+PAD)),Math.max(460,...Object.values(pos).map(v=>v[1]+H+PAD))]
    const fit=Math.min((scroll.clientWidth-3)/size[0],(scroll.clientHeight-3)/size[1])
    zoom=view.scale>0?view.scale:view.scale===-1?clamp(fit,.05,1.6):clamp((scroll.clientWidth-4)/size[0],.82,1.1)
    plane.style.width=size[0]+'px';plane.style.height=size[1]+'px'
    plane.style.transform='scale('+zoom+')'
    frame.style.width=Math.ceil(size[0]*zoom)+'px';frame.style.height=Math.ceil(size[1]*zoom)+'px'
    percent.textContent=Math.round(zoom*100)+'%'
    for(const [id,{card}] of Object.entries(cards)){
      card.style.left=pos[id][0]+'px';card.style.top=pos[id][1]+'px'
    }
    for(const {line,chip,e} of lines){
      const [a,b]=pos[e.from],[c,d]=pos[e.to],x=a+W+13,y=b+H/2,u=c-17,v=d+H/2
      const span=Math.max(40,(u-x)*.45)
      if(u-x<60&&Math.abs(y-v)<H+8){
        const lane=Math.max(b,d)+H+16
        line.setAttribute('d','M'+x+' '+y+'h16V'+lane+'H'+(u-16)+'V'+v+'H'+u)
        chip.setAttribute('transform','translate('+((x+u)/2)+' '+lane+')')
      }else{
        line.setAttribute('d','M'+x+' '+y+'C'+(x+span)+' '+y+' '+(u-span)+' '+v+' '+u+' '+v)
        chip.setAttribute('transform','translate('+((x+u)/2)+' '+((y+v)/2)+')')
      }
    }
  }
  function arm(id){
    armed=id
    desc.textContent=id?id+' · '+t('Choose a highlighted input. Esc cancels.','Vurgulanan bir giriş seç. Esc ile iptal et.','Markierten Eingang wählen. Esc bricht ab.'):
      t('Drag a card or use arrow keys. Drag an output to a target, or select both ports. Labels use t/yr.',
        'Kartı sürükle veya yön tuşlarını kullan. Çıkışı hedefe bırak ya da iki noktayı sırayla seç. Oklar t/yıl gösterir.',
        'Karte ziehen oder Pfeiltasten nutzen. Ausgang zum Ziel ziehen oder beide Anschlüsse wählen. Angaben in t/Jahr.')
    for(const [k,{card,output,input}] of Object.entries(cards)){
      output?.setAttribute('aria-pressed',String(id===k))
      const why=id&&input?compatible(p,id,k):''
      card.dataset.match=id&&input?(why?'no':'yes'):''
      if(input)input.title=why?words(why):words('in')+' '+k
    }
  }
  function join(id){
    const from=armed
    arm('')
    if(from)link(from,id)
    else select(id)
  }
  function cancel(){
    if(gesture?.mode==='move'){pos[gesture.id]=gesture.start;draw()}
    gesture=null;guide.removeAttribute('d');arm('')
  }
  function grip(b,id,mode){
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
        const v=(n,step)=>clamp(Math.round((n+step/zoom)/4)*4,20,7100)
        pos[id]=[v(g.start[0],dx),v(g.start[1],dy)]
        draw()
      }else{
        if(armed!==id)arm(id)
        const r=plane.getBoundingClientRect()
        guide.setAttribute('d','M'+(pos[id][0]+W)+' '+(pos[id][1]+H/2)+'L'+((e.clientX-r.left)/zoom)+' '+((e.clientY-r.top)/zoom))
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
      if(mode==='out')arm(armed===id?'':id)
      else if(armed)join(id)
      else select(id)
    }
    if(mode==='move')b.onkeydown=e=>{
      const dir={ArrowDown:[0,1],ArrowUp:[0,-1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key]
      if(!dir)return
      e.preventDefault()
      const next=pos[id].map((v,i)=>clamp(v+(e.shiftKey?32:8)*dir[i],20,7100))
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
    let input,output
    if(role!=='source'){
      input=action('in-'+id,'→',()=>join(id),'fb-port fb-in')
      input.setAttribute('aria-label',words('in')+' '+id+' · '+words(n.material))
      card.append(input)
    }
    if(role!=='receiver'){
      output=action('out-'+id,'→',()=>{},'fb-port fb-out')
      output.setAttribute('aria-label',words('out')+' '+id+' · '+words(n.material))
      grip(output,id,'out');card.append(output)
    }
    cards[id]={card,handle,input,output,name,load}
    plane.append(card)
  }
  function mark(selected){
    for(const [id,{handle,card}] of Object.entries(cards)){
      card.dataset.selected=String(id===selected)
      handle.setAttribute('aria-pressed',String(id===selected))
    }
    for(const {e,g} of lines)g.dataset.active=String(e.from===selected||e.to===selected)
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
    for(const {e,label,back} of lines){
      label.textContent=e.tonnes.length<=7?e.tonnes||'…':'…'
      const width=Math.max(30,label.textContent.length*8+14)
      back.setAttribute('x',-width/2);back.setAttribute('width',width)
    }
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
