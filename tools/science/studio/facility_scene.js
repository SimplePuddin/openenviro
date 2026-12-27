import {W,H,outletY,routeGeometry} from './facility_paths.mjs'
import {traceRoutes} from './engineering_model.mjs'
import {compatible,outlets,materials} from './facility_map.mjs'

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
  // Compare adjacent layers at their actual output ordering. Accept only
  // strict reductions. Manual card positions always win over automatic layout.
  if(p.edges.length>10){
    const tiers=Object.fromEntries(Object.entries(columns).flatMap(([k,ids])=>ids.map(id=>[id,+k])))
    const ports=Object.fromEntries(p.nodes.map(n=>[n.id,n]))
    const adjacent=p.edges.filter(e=>tiers[e.to]===tiers[e.from]+1)
    const pairs=[]
    for(const [i,a] of adjacent.entries())for(const b of adjacent.slice(i+1)){
      if(tiers[a.from]!==tiers[b.from]||a.to===b.to)continue
      const delta=a.from===b.from?outletY(ports[a.from],a.output)-outletY(ports[b.from],b.output):0
      pairs.push([a,b,delta])
    }
    const score=()=>{
      let n=0
      for(const [a,b,delta] of pairs)
        if((delta||order.get(a.from)-order.get(b.from))*(order.get(a.to)-order.get(b.to))<0)n++
      return n
    }
    let best=score()
    for(let pass=0;pass<4;pass++){
      const before=best
      for(const ids of pass%2?[...levels].reverse():levels){
        for(let i=1;i<ids.length;i++){
          const swap=()=>{[ids[i-1],ids[i]]=[ids[i],ids[i-1]];index(ids)}
          swap()
          const n=score()
          if(n<best)best=n
          else swap()
        }
      }
      if(before===best)break
    }
  }
  const xAt=[PAD]
  for(let level=1;level<=last;level++){
    const load=p.edges.filter(e=>columns[level-1]?.includes(e.from)&&columns[level]?.includes(e.to)).length
    xAt.push(xAt.at(-1)+DX+Math.min(156,Math.max(0,load-8)*6))
  }
  for(const [level,ids] of Object.entries(columns)){
    ids.forEach((id,i)=>{
      if(pos[id])return
      const offset=ids.length===1&&p.nodes.length>=5?DY*(Math.max(...levels.map(v=>v.length))-1)/2:0
      const xy=[xAt[level],PAD+DY*i+offset]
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
export function scene({p,ui,t,action,fmt,words,pos,view,select,choose,link,reroute,notify,remember}){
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
    let moved=false
    g.onpointerdown=evt=>{
      if(gesture||!evt.isPrimary||evt.button!==0)return
      moved=false
      gesture={mode:'redirect',pointer:evt.pointerId,x:evt.clientX,y:evt.clientY}
      g.setPointerCapture(evt.pointerId)
    }
    g.onpointermove=evt=>{
      if(gesture?.pointer!==evt.pointerId||gesture.mode!=='redirect')return
      if(!moved&&Math.hypot(gesture.x-evt.clientX,gesture.y-evt.clientY)<6)return
      moved=true
      arm(e.from,e.output,e)
      const rect=plane.getBoundingClientRect()
      guide.setAttribute('d','M'+(gesture.x-rect.left)/zoom+' '+(gesture.y-rect.top)/zoom+
        ' L'+(evt.clientX-rect.left)/zoom+' '+(evt.clientY-rect.top)/zoom)
    }
    g.onpointerup=evt=>{
      if(gesture?.pointer!==evt.pointerId)return
      const target=document.elementFromPoint(evt.clientX,evt.clientY)?.closest('[data-station]')
      cancel()
      if(moved&&target)reroute(i,target.dataset.station)
    }
    g.onlostpointercapture=g.onpointercancel=evt=>{if(gesture?.pointer===evt.pointerId)cancel()}
    g.onclick=()=>{if(!moved)choose(i)}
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
      const now=layout(p)
      if(Object.keys(now).some(k=>now[k][0]!==pos[k][0]||now[k][1]!==pos[k][1]))view.previous={pos:structuredClone(pos),scale:view.scale}
      Object.assign(pos,now);view.scale=p.edges.length>12?-1:0;draw();remember()
      revert.hidden=!view.previous
      notify(t('Layout reset','Yerleşim hizalandı','Layout zurückgesetzt'))
    }),
    action('smaller','−',()=>scale(-.15)),percent,action('larger','+',()=>scale(.15)),
    action('fit',t('Fit','Sığdır','Einpassen'),()=>{view.scale=-1;draw();remember()}))
  tools.children[1].setAttribute('aria-label',t('Zoom out','Uzaklaştır','Verkleinern'))
  tools.children[3].setAttribute('aria-label',t('Zoom in','Yakınlaştır','Vergrößern'))
  function scale(step){view.scale=clamp(zoom+step,.25,1.6);draw();remember()}
  let selected,geometry,cache
  const focus=action('focus',t('Selected only','Yalnız seçili','Nur Auswahl'),()=>{
    view.focus=!view.focus;mode.value='all';resetAnchor();filter()
  })
  const revert=action('restore-layout',t('Restore positions','Yerleşimi geri al','Anordnung zurück'),()=>{
    if(!view.previous)return
    const previous=view.previous
    Object.assign(pos,layout(p,previous.pos));view.scale=previous.scale
    delete view.previous;revert.hidden=true;draw();remember();tools.firstChild.focus()
  })
  revert.hidden=!view.previous
  tools.append(focus,revert)
  const scopeOption=t('Trace direction','Hat yönü','Verlauf')
  function selectFilter(k,label,items,value){
    const node=ui('select','')
    node.id='fb-'+k
    node.setAttribute('aria-label',label)
    for(const [key,caption] of items)node.add(new Option(caption,key))
    node.value=value
    if(node.selectedIndex<0)node.selectedIndex=0
    return node
  }
  const search=ui('input','')
  search.id='fb-find';search.type='search';search.maxLength=80;search.autocomplete='off'
  search.placeholder=t('Find a route or station','Hat veya tesis ara','Verbindung suchen')
  search.setAttribute('aria-label',search.placeholder)
  search.value=view.query||''
  const mode=selectFilter('trace',scopeOption,[
    ['all',t('All directions','Tüm yönler','Alle Richtungen')],
    ['up',t('Upstream','Kaynağa doğru','Zulauf verfolgen')],
    ['down',t('Downstream','Hedefe doğru','Ablauf verfolgen')]
  ],view.scope||'all')
  const types=selectFilter('filter',t('Filter material','Malzeme süz','Material filtern'),
    [['',t('All materials','Tüm malzemeler','Alle Stoffe')],...materials.map(k=>[k,words(k)])],view.material||'')
  const counter=ui('output','')
  counter.id='fb-matches'
  const step=delta=>{
    let at=matches.indexOf(cursor)
    if(!matches.length)return
    if(at<0)at=delta===1?-1:0
    const i=matches[(at+delta+matches.length)%matches.length]
    choose(i)
    locate(i)
    ;(delta>0?forward:back).focus({preventScroll:true})
  }
  const back=action('prev-route','←',()=>step(-1)),forward=action('next-route','→',()=>step(1))
  back.setAttribute('aria-label',t('Previous route','Önceki hat','Vorige Verbindung'))
  forward.setAttribute('aria-label',t('Next route','Sonraki hat','Nächste Verbindung'))
  const clearFilters=action('reset-routes',t('Clear','Temizle','Löschen'),()=>{
    search.value='';types.value='';mode.value='all';view.focus=false;filter()
  })
  const trace=ui('div','fb-trace',search,mode,types,ui('div','fb-travel',back,counter,forward,clearFilters))
  const readout=ui('span','fb-trace-note')
  readout.id='fb-trace-note'
  trace.append(readout)
  let matches=[],cursor
  function resetAnchor(){
    view.anchor=selected
    cursor=undefined
  }
  function filter(){
    view.query=search.value
    view.material=types.value
    view.scope=mode.value
    cursor=undefined
    mark(selected)
    remember()
  }
  search.oninput=filter
  search.onkeydown=e=>{
    if(e.key==='Enter'){e.preventDefault();step(e.shiftKey?-1:1)}
    if(e.key==='Escape'){e.preventDefault();clearFilters.click();search.focus()}
  }
  types.onchange=filter
  mode.onchange=()=>{view.focus=false;resetAnchor();filter()}
  function locate(index){
    const e=p.edges[index]
    if(!e||!scroll.clientWidth||!geometry)return
    const points=[...geometry[index].points]
    for(const key of [e.from,e.to]){
      const [x,y]=pos[key];points.push([x,y],[x+W,y+H])
    }
    const left=Math.min(...points.map(q=>q[0])),right=Math.max(...points.map(q=>q[0]))
    const top=Math.min(...points.map(q=>q[1])),bottom=Math.max(...points.map(q=>q[1]))
    view.scale=clamp(Math.min((scroll.clientWidth-16)/(right-left+40),(scroll.clientHeight-16)/(bottom-top+40)),.25,1.15)
    draw();remember()
    scroll.scrollLeft=(left+right)*zoom/2-scroll.clientWidth/2
    scroll.scrollTop=(top+bottom)*zoom/2-scroll.clientHeight/2
    scroll.scrollIntoView({block:'nearest'})
  }

  function draw(){
    plane.classList.remove('fb-moving')
    size=[Math.max(844,...Object.values(pos).map(v=>v[0]+W+PAD)),Math.max(460,...Object.values(pos).map(v=>v[1]+H+PAD))]
    const fit=Math.min((scroll.clientWidth-3)/size[0],(scroll.clientHeight-3)/size[1])
    zoom=view.scale>0?view.scale:view.scale===-1?clamp(fit,.02,1.6):clamp((scroll.clientWidth-4)/size[0],.82,1.1)
    plane.style.width=size[0]+'px';plane.style.height=size[1]+'px'
    plane.style.transform='scale('+zoom+')'
    plane.dataset.compact=String(zoom<.62)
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
  function arm(id,output='out',skip=null){
    armed=id;port=output
    // Pointer coordinates refer to the canvas below these instructions.
    // Changing their line count mid-drag could silently change the receiver.
    if(!gesture)desc.textContent=id?id+(port==='out'?'':' · '+words(port))+' · '+t('Choose a highlighted input. Esc cancels.','Vurgulanan bir giriş seç. Esc ile iptal et.','Markierten Eingang wählen. Esc bricht ab.'):
      t('Drag a card or use arrow keys. Drag an output to a target, or select both ports. Drag a line to reroute it. Labels use t/yr.',
        'Kartı sürükle veya yön tuşlarını kullan. Çıkışı hedefe bırak ya da iki noktayı sırayla seç. Hattı yeni hedefe sürükle. Oklar t/yıl gösterir.',
        'Karte ziehen oder Pfeiltasten nutzen. Ausgang zum Ziel ziehen oder beide Anschlüsse wählen. Linie zum neuen Ziel ziehen. Angaben in t/Jahr.')
    for(const [k,{card,buttons,input}] of Object.entries(cards)){
      for(const [key,button] of buttons)button.setAttribute('aria-pressed',String(id===k&&key===port))
      const why=id&&input?compatible(p,id,k,skip,port):''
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
        // Avoid routing all 64 paths on every pointer event. Preview only
        // this card while moving, then recalculate all channels on release.
        if(lines.length>12){
          const item=cards[id].card
          item.style.left=pos[id][0]+'px';item.style.top=pos[id][1]+'px'
          plane.classList.add('fb-moving')
        }else draw()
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
    kind.dataset.code=id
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
    if(!cards[view.anchor])view.anchor=selected
    const anchor=view.anchor
    const direction=view.focus?'direct':mode.value
    const limited=direction!=='all'||!!types.value||!!search.value.trim()
    matches=traceRoutes(p,anchor,direction,types.value,search.value,words)
    if(edge!==undefined)cursor=edge
    if(!matches.includes(cursor))cursor=undefined
    back.disabled=forward.disabled=!matches.length
    mode.disabled=!selected
    clearFilters.disabled=!limited&&edge===undefined
    const picked=edge!==undefined?p.edges[edge]:null
    const prefix=direction!=='all'&&anchor?anchor+' · ':''
    counter.textContent=prefix+matches.length+' / '+lines.length
    const detail=picked?picked.from+' → '+picked.to+' · '+words(lines[edge].mat)+' · '+(picked.tonnes||'—')+' '+t('t/yr','t/yıl','t/Jahr')+' · '+p.year:
      !matches.length&&limited?t('No route matches.','Eşleşen hat yok.','Keine passende Verbindung.'):
      ['up','down'].includes(direction)?t('Trace shows connected paths. It does not calculate shares by source.',
        'İzleme bağlı yolları gösterir. Kaynak bazında miktar hesaplamaz.',
        'Verbundene Pfade ohne Mengenanteile je Quelle.'):''
    readout.textContent=detail
    readout.hidden=!detail
    const nearby=new Set([selected])
    const visible=new Set(matches)
    for(const [i,b] of document.querySelectorAll('#fb-table .fb-flow').entries())b.hidden=!visible.has(i)
    for(const [i,{e,g,chip}] of lines.entries()){
      const active=edge===undefined?(limited?visible.has(i):e.from===selected||e.to===selected):i===edge
      if(active){nearby.add(e.from);nearby.add(e.to)}
      g.dataset.active=String(active)
      g.dataset.muted=String(!active&&(limited||edge!==undefined))
      chip.style.visibility=lines.length>12&&(!active||(limited&&matches.length>14&&edge===undefined))?'hidden':'visible'
      if(active)ink.insertBefore(g,guide)
    }
    for(const [id,{handle,card}] of Object.entries(cards)){
      card.dataset.dim=String((limited||edge!==undefined)&&!nearby.has(id))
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
      item.handle.title=[id,item.name.textContent,words(role),item.load.textContent].join(' · ')
      item.card.dataset.issue=String(result.issues.some(q=>q.id===id))
    }
    for(const {e,label,back,title,mat} of lines){
      title.textContent=p.year+' · '+e.from+' · '+words(mat)+' → '+e.to+' · '+(e.tonnes||'—')+' '+t('t/yr','t/yıl','t/Jahr')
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
  document.addEventListener('keydown',esc)
  const watch=new ResizeObserver(()=>{if(!stopped&&!gesture)draw()})
  watch.observe(scroll)
  arm('')
  return {scroll,tools,trace,desc,mark,refresh,locate,anchor(id){
    view.anchor=id;cursor=undefined
  },stop(){stopped=true;document.removeEventListener('keydown',esc);watch.disconnect();cancel()}}
}
