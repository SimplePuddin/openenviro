// A view of the link editor's inputs. Coordinates belong to this tab, never to the solver.
export function flowCanvas({ui,str,amount,plan,owner,connect,disconnect,move,edit,travel,history}){
  const t=(...x)=>str(...x)
  const b=(name,label,fn,cls='secondary')=>{
    const el=ui('button',cls,label)
    el.id='city-map-'+name;el.type='button';el.onclick=fn
    return el
  }
  const svg=name=>document.createElementNS('http://www.w3.org/2000/svg',name)
  const output=k=>k==='A'||k==='B'
  const receivers=plan.secondary?['R','S']:['R']
  const names=['A','B',...receivers],nodes={},lines=[],routes=[]
  const slot='oe-board/1/'+owner
  const blank=()=>({A:[.16,.09],B:[.16,.91],R:[.84,plan.secondary ? .09 : .5],S:[.84,.91]})
  let positions=blank(),armed='',drag,watcher
  const ok=p=>p&&names.every(k=>Array.isArray(p[k])&&p[k].length===2&&p[k].every(a=>Number.isFinite(a)&&a>=0&&a<=1))
  try{
    const saved=JSON.parse(sessionStorage.getItem(slot))
    if(ok(saved))for(const k of names)positions[k]=saved[k]
  }catch{/* Use a clean layout when tab storage is unavailable. */}
  const scene=ui('div','fm-scene')
  scene.id='link-scene'
  const state=ui('strong','fm-state')
  const notice=ui('div','fm-notice')
  notice.role='status';notice.id='link-map-status'
  const say=s=>{notice.textContent=s}
  const layer=svg('svg'),elastic=svg('path')
  layer.setAttribute('aria-hidden','true');layer.classList.add('fm-paths')
  elastic.classList.add('fm-pending')
  scene.append(layer)
  const undo=b('undo',t('Undo edit','Düzenlemeyi geri al','Schritt zurück'),()=>travel(true))
  const redo=b('redo',t('Redo edit','Düzenlemeyi yinele','Schritt vor'),()=>travel(false))
  const reset=b('layout',t('Arrange','Hizala','Anordnen'),()=>{
    positions=blank();arrange();keep();say(t('Layout reset','Yerleşim hizalandı','Anordnung zurückgesetzt'))
  })
  const instructions=ui('div','fm-help',t('Drag the output arrow onto a receiver, or select both in turn. Move a card with the grip or arrow keys.',
    'Çıkış okunu alıcıya sürükle veya sırayla ikisini seç. Kartları tutamaçtan ya da yön tuşlarıyla taşı.',
    'Ausgangspfeil auf ein Ziel ziehen oder beide nacheinander wählen. Karten am Griff oder mit Pfeiltasten verschieben.'))
  instructions.id='link-map-help'
  const list=ui('div','fm-routes')
  const surface=ui('section','fm',
    ui('div','fm-head',state,ui('div','fm-tools',undo,redo,reset)),instructions,scene,list,notice)
  surface.setAttribute('aria-label',t('Facility map','Tesis şeması','Anlagenschema'))
  function keep(){
    try{sessionStorage.setItem(slot,JSON.stringify(positions))}catch{/* Layout remains usable. */}
  }
  const clamp=n=>Math.max(0,Math.min(1,n))
  function area(k){
    const card=nodes[k].card
    const lane=scene.clientWidth/2
    return {x:output(k)?0:lane+16,w:Math.max(0,lane-card.offsetWidth-16),h:scene.clientHeight-card.offsetHeight}
  }
  function crowded(){
    return [['A','B'],['R','S']].some(([a,b])=>names.includes(b)&&
      Math.abs(positions[a][1]-positions[b][1])*area(a).h<nodes[a].card.offsetHeight+8)
  }
  function point(k){
    const {card,port}=nodes[k]
    return [card.offsetLeft+(output(k)?card.offsetWidth:0),card.offsetTop+port.offsetTop+port.offsetHeight/2]
  }
  function curve([x,y],[xx,yy],arrow=true){
    const mid=(x+xx)/2
    return 'M'+x+' '+y+' C'+mid+' '+y+' '+mid+' '+yy+' '+xx+' '+yy+
      (arrow?' l-7 -5 M'+xx+' '+yy+' l-7 5':'')
  }
  function arrange(){
    if(!scene.offsetWidth)return
    for(const k of names){
      const a=area(k),p=positions[k],card=nodes[k].card
      card.style.left=Math.round(a.x+a.w*p[0])+'px'
      card.style.top=Math.round(a.h*p[1])+'px'
    }
    for(const {src,dest,path} of lines){
      const a=point(src),z=point(dest)
      a[1]+=plan.secondary?(dest==='R'?-7:7):0
      z[1]+=src==='A'?-7:7
      z[0]-=3
      path.setAttribute('d',curve(a,z))
    }
  }
  function fit(){
    if(scene.offsetWidth&&crowded()&&!drag)positions=blank()
    arrange()
  }
  function target(e){
    const el=document.elementFromPoint(e.clientX,e.clientY)
    return receivers.find(k=>nodes[k].card.contains(el))
  }
  function light(){
    for(const k of names){
      nodes[k].card.classList.toggle('fm-armed',k===armed)
      nodes[k].card.classList.toggle('fm-drop',!!armed&&!output(k))
      if(output(k))nodes[k].port.setAttribute('aria-pressed',String(k===armed))
    }
  }
  function cancel(){
    if(drag?.kind==='place')positions[drag.k]=drag.before
    if(drag?.element.hasPointerCapture(drag.pointer))drag.element.releasePointerCapture(drag.pointer)
    drag=null;armed='';elastic.removeAttribute('d')
    for(const k of names)nodes[k].card.classList.remove('fm-moving','fm-hit')
    arrange();light()
  }
  function choose(k){
    if(output(k)){
      armed=armed===k?'':k;light()
      if(armed){
        say(k+' → '+t('Choose a receiver','Alıcı seç','Ziel wählen'))
        const free=receivers.find(n=>!plan.edges.some(e=>e.from===k&&e.to===n))
        nodes[free||'R'].port.focus()
      }else say('')
    }else if(armed)finish(armed,k)
    else edit('capacity'+(k==='S'?'-S':''))
  }
  function finish(src,dest){
    cancel()
    const present=plan.edges.some(e=>e.from===src&&e.to===dest)
    if(!present)connect(src,dest)
    say(src+' → '+dest+' · '+(present?t('Already connected','Zaten bağlı','Bereits verbunden'):t('Connected in draft','Taslağa bağlandı','Im Entwurf verbunden')))
  }
  function gestures(element,k,kind){
    let suppress=false
    element.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0||drag)return
      suppress=false
      drag={kind,k,element,pointer:e.pointerId,x:e.clientX,y:e.clientY,before:positions[k],suppress:()=>{suppress=true}}
      element.setPointerCapture(e.pointerId)
    }
    element.onpointermove=e=>{
      if(!drag||drag.element!==element||e.pointerId!==drag.pointer)return
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y
      if(!drag.moved&&Math.hypot(dx,dy)<5)return
      drag.moved=true
      if(kind==='place'){
        const {w,h}=area(k)
        positions[k]=[clamp(drag.before[0]+dx/(w||1)),clamp(drag.before[1]+dy/h)]
        nodes[k].card.classList.add('fm-moving');arrange()
      }else{
        const rect=scene.getBoundingClientRect()
        elastic.setAttribute('d',curve(point(k),[e.clientX-rect.left,e.clientY-rect.top],false))
        armed=k;light()
        const hit=target(e)
        for(const n of receivers)nodes[n].card.classList.toggle('fm-hit',n===hit)
      }
    }
    element.onpointerup=e=>{
      if(!drag||drag.element!==element||e.pointerId!==drag.pointer)return
      const moved=drag.moved
      if(!moved){drag=null;return}
      suppress=true
      if(kind==='place'){
        if(crowded()){
          const other={A:'B',B:'A',R:'S',S:'R'}[k]
          positions[k]=positions[other];positions[other]=drag.before
        }
        const saved=positions[k]
        cancel();positions[k]=saved;fit();keep()
        say(k+' · '+t('Layout changed','Yerleşim değişti','Anordnung geändert'))
      }else{
        const hit=target(e)
        if(hit)finish(k,hit)
        else{cancel();say(t('Drop onto R or S.','Alıcı kartına bırak.','Auf einem Ziel ablegen.'))}
      }
    }
    element.onpointercancel=element.onlostpointercapture=e=>{
      if(drag?.pointer===e.pointerId&&drag.element===element)cancel()
    }
    element.onclick=e=>{
      if(e.detail&&suppress){suppress=false;return}
      if(kind==='wire')choose(k)
      else say(t('Use arrow keys to move','Taşımak için yön tuşlarını kullan','Mit Pfeiltasten verschieben')+' · '+k)
    }
    element.onkeydown=e=>{
      const step={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
      if(!step||kind!=='place'||drag)return
      e.preventDefault()
      const old=positions[k]
      positions[k]=old.map((v,i)=>clamp(v+step[i]*(e.shiftKey ? .2 : .05)))
      if(crowded())positions[k]=old
      arrange();keep()
      say(k+' · '+positions[k].map(v=>Math.round(100*v)+'%').join(' / '))
    }
  }
  surface.onkeydown=e=>{
    if(e.key==='Escape'&&(armed||drag)){
      const from=armed
      if(drag?.moved)drag.suppress()
      cancel();say(t('Cancelled','İptal edildi','Abgebrochen'))
      if(from)nodes[from].port.focus()
    }
  }
  for(const k of names){
    const src=output(k)
    const handle=b('move-'+k,'⠿',null,'fm-grip')
    handle.setAttribute('aria-label',t('Move','Taşı','Verschieben')+' '+k)
    handle.setAttribute('aria-describedby',instructions.id)
    const label=ui('span','fm-label')
    const name=b('edit-'+k,'',()=>edit(src?'value-'+k:'capacity'+(k==='S'?'-S':'')),'fm-name')
    name.append(ui('strong','',k),label)
    const qty=ui('strong','fm-qty')
    const port=b('port-'+k,src?'→':'↳',()=>choose(k),'fm-port')
    port.setAttribute('aria-label',(src?t('Connect from','Çıkış seç','Ausgang wählen'):t('Receiver','Alıcı','Ziel'))+' '+k)
    const card=ui('div','fm-card'+(src?' fm-out':' fm-in')+(k==='S'?' fm-blue':''),
      ui('div','fm-top',handle,name),ui('div','fm-qtyrow',qty,port))
    card.id='link-node-'+k
    nodes[k]={card,handle,name,label,qty,port}
    gestures(handle,k,'place');if(src)gestures(port,k,'wire')
    if(!src)card.onclick=e=>{if(armed&&!e.target.closest('button'))choose(k)}
    scene.append(card)
  }
  for(const a of plan.outputs)for(const dest of receivers){
    const src=a.id,key=src+'-'+dest,path=svg('path')
    layer.append(path);lines.push({path,src,dest})
    const action=b('edge-'+key,'',()=>plan.edges.some(e=>e.id===key)?edit((dest==='R'?'offer-':'offerS-')+src):finish(src,dest),'fm-edit')
    const alt=dest==='R'?'S':'R'
    const swap=b('shift-'+key,'→ '+alt,()=>move(src,alt),'fm-shift')
    swap.setAttribute('aria-label',key+' · '+t('Move flow to','Akışı taşı','Fluss umleiten nach')+' '+alt)
    const drop=b('cut-'+key,'×',()=>{disconnect(src,dest);action.focus()},'fm-cut')
    drop.setAttribute('aria-label',key+' · '+t('Disconnect','Bağı kes','Trennen'))
    const row=ui('div','fm-edge'+(dest==='S'?' fm-blue':''),action,swap,drop)
    routes.push({src,dest,path,row,action,swap,drop,key})
    list.append(row)
  }
  layer.append(elastic)
  watcher=new ResizeObserver(fit);watcher.observe(scene)
  function paint(r,code,approved){
    state.textContent=plan.year+' · '+(approved?t('Approved','Onaylı','Bestätigt'):t('Draft','Taslak','Entwurf'))+' · '+t('Wet mass','Yaş kütle','Feuchtmasse')
    undo.disabled=!history.available(true);redo.disabled=!history.available(false)
    const valid=r&&!['cycle','reject','days','supply','stale'].includes(code)
    for(const k of names){
      const src=output(k),n=nodes[k],p=src?plan.outputs.find(x=>x.id===k):k==='S'?plan.secondary:plan.receiver
      const flow=valid&&(src?r.parts.find(x=>x.id===k):k==='S'?r.secondary:r)
      n.label.textContent=p.name||'—'
      n.name.title=t('Edit','Düzenle','Bearbeiten')+' · '+k+' · '+p.name
      n.qty.textContent=flow?(src?amount(flow.tonnes):amount(flow.assigned)+' / '+amount(flow.capacity)):'—'
      n.qty.title=n.qty.textContent
      n.card.classList.toggle('fm-bad',!!flow?.excess||code==='split'+k)
    }
    for(const item of routes){
      const {src,dest,path,row,action,drop,swap,key}=item
      const live=plan.edges.some(e=>e.id===key)
      const part=valid&&r.parts.find(x=>x.id===src)
      const bad=live&&(dest==='R'?!!r?.excess:!!r?.secondary?.excess)
      const alert=bad||live&&!valid
      const offer=dest==='R'?plan.outputs.find(x=>x.id===src).offer:plan.secondary.offers[src]
      const caption=src+' → '+dest
      const qty=part?amount(dest==='R'?part.assigned:part.second):'—'
      action.textContent=live?caption+' · '+qty:'+ '+caption
      action.title=live?caption+' · '+qty:caption+' · '+t('Connect','Bağla','Verbinden')
      drop.hidden=!live
      swap.hidden=!live||!plan.secondary||plan.edges.some(e=>e.from===src&&e.to!==dest)
      row.classList.toggle('fm-live',live);row.classList.toggle('fm-bad',alert)
      row.classList.toggle('fm-proposed',!live&&!!offer)
      path.setAttribute('class',(dest==='S'?'fm-blue ':'')+(live?'fm-live ':'')+(alert?'fm-bad':''))
    }
    light();arrange()
  }
  return {surface,paint,say,close(){watcher.disconnect();cancel()}}
}
