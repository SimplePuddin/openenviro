/** Inspect the actual active plan before drawing any band. Intermediate
 * vertices reserve space for a route that skips an entire process layer. */
import {inspect} from './facility_map.mjs'

export function ribbons(plan,ctx){
  const r=inspect(plan,ctx)
  if(r.reason)return {reason:r.reason,nodes:[],flows:[]}
  const nodes=new Map(plan.nodes.map(n=>[n.id,{...n,grams:r.rows[n.id].input||r.rows[n.id].output,ins:[],outs:[]}]))
  function rank(n){
    return n.rank??=Math.max(0,...plan.edges.filter(e=>e.to===n.id).map(e=>rank(nodes.get(e.from))+1))
  }
  const depth=Math.max(...[...nodes.values()].map(rank))
  const levels=Array.from({length:depth+1},()=>[])
  for(const n of nodes.values()){
    if(n.role==='receiver')n.rank=depth
    levels[n.rank].push(n)
  }
  const flows=plan.edges.map((e,i)=>{
    const first=nodes.get(e.from),end=nodes.get(e.to)
    const [a,b='']=e.tonnes.split(/[,.]/)
    const grams=Number(a+b.padEnd(6,'0'))
    const material=e.output==='out'?first.material:e.output
    const parts=[]
    let from=first
    for(let j=first.rank+1;j<=end.rank;j++){
      const to=j===end.rank?end:{rank:j,grams,ins:[],outs:[]}
      if(to!==end)levels[j].push(to)
      const section={from,to,grams}
      parts.push(section);from.outs.push(section);to.ins.push(section)
      from=to
    }
    return {i,first,end,material,grams,parts}
  })
  const order=()=>levels.forEach(level=>level.forEach((n,i)=>n.order=i))
  order()
  for(const side of ['ins','outs','ins','outs']){
    const cross=side==='ins'?'from':'to'
    for(const layer of side==='ins'?levels:[...levels].reverse()){
      const center=n=>n[side].reduce((a,e)=>a+e[cross].order*e.grams,0)/n.grams
      layer.sort((a,b)=>center(a)-center(b))
      order()
    }
  }
  const padding=n=>n.id?44:8
  const maxGap=Math.max(...levels.map(l=>l.reduce((s,n)=>s+padding(n),0)))
  const bandHeight=Math.max(230,Math.max(...levels.map(l=>l.filter(n=>n.id).length))*25)
  const scale=bandHeight/r.total
  const width=Math.max(730,depth*260+148),height=bandHeight+maxGap+24
  for(const layer of levels){
    let y=(height-layer.reduce((s,n)=>s+padding(n)+n.grams*scale,0))/2
    for(const n of layer){
      n.x=74+n.rank*(width-148)/depth
      n.y=y+padding(n)-5;n.h=n.grams*scale
      for(const side of ['ins','outs']){
        let offset=0
        const cross=side==='ins'?'from':'to'
        for(const e of n[side].sort((a,b)=>a[cross].order-b[cross].order)){
          e[side]=n.y+(offset+e.grams/2)*scale
          offset+=e.grams
        }
      }
      y+=padding(n)+n.h
    }
  }
  for(const flow of flows){
    flow.thickness=flow.grams*scale
    flow.d=flow.parts.map(({from,to,ins,outs},i)=>{
      const x=from.x+(from.id?7:0),z=to.x-(to.id?7:0),m=(x+z)/2
      return (i?'':'M'+x+' '+outs)+'C'+m+' '+outs+' '+m+' '+ins+' '+z+' '+ins
    }).join('')
  }
  return {width,height,flows,nodes:[...nodes.values()],total:r.total}
}

export function flowBalance({ui,t,words,fmt,unit,plan,ctx,edit,back,index=0}){
  const {width,height,flows,nodes}=ribbons(plan,ctx)
  const svg=(tag,attrs={})=>{
    const el=document.createElementNS('http://www.w3.org/2000/svg',tag)
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v)
    return el
  }
  const label=t('Mass flow','Kütle akışı','Massenstrom')
  const amount=g=>fmt(g)+' '+unit()
  const action=(id,text,fn)=>{
    const b=ui('button','secondary',text)
    b.id='mass-'+id;b.type='button';b.onclick=fn
    return b
  }
  const head=ui('div','mass-head',ui('h2','',label+' · '+plan.year+' · '+unit()),
    action('back',t('← Edit network','← Ağı düzenle','← Netz bearbeiten'),back))
  const chart=svg('svg',{viewBox:'0 0 '+width+' '+height,'aria-hidden':'true'})
  chart.style.minWidth=width+'px'
  const viewport=ui('div','mass-viewport',chart)
  viewport.tabIndex=0;viewport.setAttribute('aria-label',label)
  const summary=ui('section','mass-read')
  summary.id='mass-detail';summary.setAttribute('aria-live','polite')
  const rows=ui('tbody','')
  const table=ui('table','mass-list',ui('caption','',t('All connections','Tüm bağlantılar','Alle Verbindungen')),
    ui('thead','',ui('tr','',...[t('Route','Hat','Verbindung'),t('Material','Malzeme','Material'),unit(),
      t('Share of output','Çıkış payı','Ausgangsanteil')].map(k=>ui('th','',k)))),rows)
  const name=n=>n.id+' · '+n.name
  const labelFor=f=>name(f.first)+' → '+name(f.end)
  const percent=f=>(f.grams/f.first.grams).toLocaleString(t('en','tr','de'),{style:'percent',maximumFractionDigits:3})
  let active
  function choose(i){
    const f=flows[i]
    active=i
    for(const x of flows){
      x.path.dataset.selected=String(i===x.i)
      x.button.setAttribute('aria-pressed',String(i===x.i))
    }
    const n=f.first
    const parts=n.outs.map(e=>flows.find(q=>q.parts[0]===e)).map(q=>
      words(q.material)+' → '+q.end.id+' · '+amount(q.grams))
    const detail=ui('div','mass-breakdown')
    for(const s of parts)detail.append(ui('span','',s))
    const source=n.feedRef?t('Sorting feed','Ayırma beslemesi','Sortierzulauf'):n.role==='source'?
      n.value+' '+(n.unit==='kg/d'?t('kg/day','kg/gün','kg/Tag'):unit()):t('Incoming mass','Giriş kütlesi','Zulauf')+' · '+amount(n.grams)
    summary.replaceChildren(ui('div','mass-heading',ui('strong','',labelFor(f)),
      ui('strong','',words(f.material)+' · '+amount(f.grams)+' · '+percent(f))),
      ui('small','',source+' · '+plan.days+t(' days',' gün',' Tage')+' · '+plan.source),
      detail,action('input',t('Open route input ↗','Hat girdisine git ↗','Verbindung öffnen ↗'),()=>edit(active)))
  }
  for(const f of flows){
    f.path=svg('path',{d:f.d,'stroke-width':f.thickness,'data-mat':f.material,'data-band':f.i,fill:'none'})
    const tip=svg('title');tip.textContent=labelFor(f)+' · '+amount(f.grams);f.path.append(tip)
    f.path.onclick=()=>choose(f.i)
    chart.append(f.path)
    const b=f.button=action('row-'+f.i,labelFor(f),()=>choose(f.i))
    b.setAttribute('aria-label',tip.textContent+' · '+words(f.material))
    b.setAttribute('aria-controls','mass-detail')
    b.onkeydown=e=>{
      if(!['ArrowUp','ArrowDown','Enter'].includes(e.key))return
      e.preventDefault()
      if(e.key==='Enter'){edit(f.i);return}
      const i=(f.i+(e.key==='ArrowUp'?-1:1)+flows.length)%flows.length
      choose(i);flows[i].button.focus()
    }
    rows.append(ui('tr','',ui('td','',b),ui('td','',words(f.material)),ui('td','',fmt(f.grams)),ui('td','',percent(f))))
  }
  for(const n of nodes){
    const block=svg('rect',{x:n.x-7,y:n.y,width:14,height:n.h,rx:Math.min(4,n.h/2)})
    const text=svg('text',{x:n.x,y:n.y-10,'text-anchor':'middle'})
    const short=Array.from(n.name)
    text.textContent=n.id+' · '+short.slice(0,11).join('')+(short.length>11?'…':'')
    const tip=svg('title');tip.textContent=name(n)+' · '+amount(n.grams)
    text.append(tip)
    chart.append(block,text)
  }
  choose(flows[index]?index:0)
  const scroll=ui('div','mass-scroll',table)
  const hint=ui('small','',t('Select a band or a row. ↑ ↓ select, Enter edits. Shares refer to the sending station. Blended inputs cannot be traced to individual origins.',
    'Bant veya satır seç. ↑ ↓ ile gez, Enter ile düzenle. Pay, gönderen tesisin toplam çıkışına göredir. Karışımın kaynak payları bilinmiyor.',
    'Band oder Zeile wählen. ↑ ↓ zur Auswahl, Enter zum Bearbeiten. Anteil am Stationsausgang. Herkunft gemischter Zuflüsse bleibt offen.'))
  const box=ui('section','mass-section',head,hint,ui('div','mass-layout',viewport,summary),scroll)
  box.id='mass-view'
  return box
}
