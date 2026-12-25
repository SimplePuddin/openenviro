import {draft,edge,rejectEdge,evaluate} from './link_plan.mjs'

// No separate project store. The desk owns the revision, ticket and input history.
export function linkEditor({root,ui,h,title,btn,tr,current,key,apiDesk,draw,select,message,navigate,history}){
  let plan,selected='',preview=null,drag=null,blocked=false
  const drafts=new Map()
  const version=()=>key().id+'/'+key().revision
  const id=n=>document.getElementById('link-'+n)
  const str=(en,tk,de)=>tr(en,tk,de)
  const fmt=x=>new Intl.NumberFormat(str('en','tr','de'),{maximumFractionDigits:6}).format(x)
  const named=(node,n)=>{node.id='link-'+n;return node}
  const span=t=>ui('span','',t)
  const txt=(n,s)=>{id(n).textContent=s}
  const yearUnit=()=>str('t/yr','t/yıl','t/Jahr')
  const amount=x=>fmt(x)+' '+yearUnit()
  const action=(n,s,fn,c='secondary')=>btn('link-'+n,s,fn,c)
  const instant=(n,s,fn,c='secondary')=>{
    const b=ui('button',c,s);b.type='button';b.id='city-link-'+n;b.onclick=fn;return b}
  function start(){
    const v=current(),c=v.linkContext
    plan=structuredClone(drafts.get(version())||v.links||draft(c.year,c.basis))
    selected='';preview=null;blocked=false;navigate('links')
  }
  function reason(code){
    const map={
      days:['Enter operating days within the city calendar.','Şehir takvimine uygun işletme gününü gir.','Betriebstage im Stadtkalender angeben.'],
      receiver:['Name the receiver.','Alıcı adını gir.','Abnehmer benennen.'],
      node:['Give each facility a distinct name.','Tesislere farklı adlar ver.','Unterschiedliche Namen angeben.'],
      source:['Name your data source.','Veri kaynağını belirt.','Datenquelle angeben.'],
      supply:['Declared output exceeds municipal waste.','Beyan edilen çıkış şehir atığını aşıyor.','Ausstoß übersteigt das Abfallaufkommen.'],
      quantity:['Route a positive amount within each available output.','Her teklif sıfırdan büyük ve çıkış sınırı içinde olmalı.','Eine positive Menge innerhalb des Ausstoßes zuweisen.'],
      stale:['City inputs changed. Review the year and bind again.','Şehir girdileri değişti. Yılı kontrol et ve yeniden bağla.','Stadtdaten geändert. Jahr prüfen und neu zuordnen.'],
      cycle:['Return loop · no convergence solver. Remove the return.','Geri dönüş çevrimi çözülemiyor. Ret bağlantısını kaldır.','Kreislauf ohne Konvergenzlöser. Rücklauf entfernen.'],
      reject:['Remove the unresolved return.','Çözülemeyen ret bağlantısını kaldır.','Offenen Rücklauf entfernen.'],
      connect:['Connect an output to the receiver.','Bir çıkışı alıcıya bağla.','Ausgang mit Abnehmer verbinden.'],
      over:['Reduce the offer by','Teklifi şu kadar azalt','Angebot reduzieren um'],
      double:['Output already assigned.','Çıkış zaten tahsis edildi.','Ausgang schon zugewiesen.'],
      conflict:['Reopen the current revision.','Güncel sürümü yeniden aç.','Aktuelle Revision erneut öffnen.'],
      unchanged:['Already approved.','Zaten onaylı.','Bereits bestätigt.'],
      amount:['Check amounts, prices and units. No grouping.','Miktar, fiyat ve birimleri kontrol et. Binlik ayırıcı kullanma.','Mengen, Preise und Einheiten ohne Gruppierung prüfen.']
    }
    return str(...(map[code]||map.amount))
  }
  function invalidate(){
    if(preview){
      const ticket=preview.ticket;preview=null
      apiDesk({op:'cancel',ticket}).catch(()=>{})
    }
  }
  function change(){invalidate();drafts.set(version(),structuredClone(plan));update()}
  function field(n,caption,obj,k,options=null){
    const e=named(ui(options?'select':'input',''),n)
    if(options)for(const [v,l] of options)e.append(new Option(l,v))
    else if(!['name','source'].includes(k))e.inputMode='decimal'
    e.value=obj[k];e.autocomplete='off';e.required=true
    e[options?'onchange':'oninput']=()=>{obj[k]=e.value;change()}
    return ui('label','lp-field',span(caption),e)
  }
  const exists=p=>plan.edges.some(e=>e.from===p)
  function connect(p){
    if(exists(p)){message(reason('double'),true);return}
    plan.edges.push(edge(p));selected='';change()
    message(p+' → R · '+str('Draft','Taslak','Entwurf'))
  }
  function target(){
    if(!selected){message(reason('connect'),true);return}
    connect(selected)
  }
  function port(k){
    const b=instant('port-'+k,'',()=>{
      if(blocked){blocked=false;return}
      selected=selected===k?'':k
      update()
      if(selected)document.getElementById('city-link-in').focus()
    },'lp-port')
    b.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return
      blocked=false;drag={k,x:e.clientX,y:e.clientY};b.setPointerCapture(e.pointerId)
    }
    b.onpointermove=e=>{
      if(!drag||drag.k!==k||Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return
      drag.moved=true
      const board=id('board').getBoundingClientRect(),line=id('wire'),p=b.getBoundingClientRect()
      line.setAttribute('x1',p.left+p.width/2-board.left);line.setAttribute('y1',p.top+p.height/2-board.top)
      line.setAttribute('x2',e.clientX-board.left);line.setAttribute('y2',e.clientY-board.top)
      line.style.display='block';id('dest').classList.add('lp-wait')
    }
    const finish=e=>{
      if(!drag)return
      const moved=drag.moved;drag=null
      id('wire').style.display='none';id('dest').classList.remove('lp-wait')
      if(!moved)return
      blocked=true;setTimeout(()=>{blocked=false},0)
      if(e.type==='pointerup'&&id('dest').contains(document.elementFromPoint(e.clientX,e.clientY)))connect(k)
      else message(reason('connect'),true)
    }
    b.onpointerup=finish;b.onpointercancel=finish
    return b
  }
  function plant(p){
    const k=p.id
    const drop=instant('remove-'+k,str('Disconnect','Bağı kes','Trennen'),()=>{
      plan.edges=plan.edges.filter(e=>e.from!==k);selected='';change()
      document.getElementById('city-link-port-'+k).focus()
    },'lp-remove')
    return ui('section','lp-node',ui('div','lp-label',ui('b','lp-code',k),
      field('name-'+k,str('Facility','Tesis','Anlage')+' '+k,p,'name'),port(k)),
      ui('div','lp-values',field('value-'+k,str('Output','Çıkış','Ausstoß'),p,'value'),
      field('unit-'+k,str('Unit','Birim','Einheit'),p,'unit',[['kg/d',str('kg/day','kg/gün','kg/Tag')],['t/y',yearUnit()]]),
      field('offer-'+k,str('Offer','Teklif','Angebot')+' · '+yearUnit(),p,'offer')),
      ui('div','lp-flow',named(span(''),'flow-'+k),drop))
  }
  function svg(){
    const tag=t=>document.createElementNS('http://www.w3.org/2000/svg',t)
    const s=tag('svg');s.classList.add('lp-lines');s.setAttribute('aria-hidden','true')
    for(const [i,k] of ['A','B'].entries()){
      const a=named(tag('path'),'route-'+k)
      const view=tag('svg');view.setAttribute('viewBox','0 0 100 200');view.setAttribute('preserveAspectRatio','none')
      a.setAttribute('d',i?'M0 151 C48 151 43 108 92 108 l-8 -4 M92 108 l-8 4':'M0 49 C48 49 43 92 92 92 l-8 -4 M92 92 l-8 4')
      a.setAttribute('vector-effect','non-scaling-stroke');view.append(a);s.append(view)
    }
    return s
  }
  function render(){
    const v=current(),ctx=v.linkContext
    if(!id('css')){const css=named(ui('link',''),'css');css.rel='stylesheet';css.href='/links.css';document.head.append(css)}
    const bar=ui('div','lp-bar',document.getElementById('city-home'),action('back',str('← Project','← Proje','← Projekt'),()=>{invalidate();navigate('project')}),
      ui('strong','',v.doc.title+'  ·  r'+ctx.revision+'  /  '+ctx.year),
      span(str('Generated','Üretilen','Aufkommen')+'  '+amount(ctx.generated)))
    for(const k of ['undo','redo']){
      const b=action(k,k==='undo'?str('Undo','Geri al','Rückgängig'):str('Redo','Yinele','Wiederholen'),async()=>{
        invalidate();drafts.delete(version());select(await apiDesk({op:k,...key()}));start()})
      b.disabled=!history()[k];bar.append(b)
    }
    const backup=action('save',str('Save project','Projeyi kaydet','Projekt speichern'),async()=>{
      const {data,sha256}=await apiDesk({op:'save-copy',...key()})
      download('OpenEnviro_City.oecity',Uint8Array.from(atob(data),c=>c.charCodeAt(0)),'application/octet-stream')
      message('SHA-256 · '+sha256)
    })
    const exportReport=action('report',str('Decision report','Karar raporu','Entscheidungsbericht'),report)
    bar.append(backup,exportReport)
    const sample=instant('example',str('Use sample inputs','Örnek girdileri kullan','Beispieldaten'),()=>{
      plan=draft(ctx.year,ctx.basis,true);selected='';invalidate();drafts.set(version(),structuredClone(plan));draw(false)})
    const connectBtn=instant('in','',target,'lp-in')
    const dest=named(ui('section','lp-node lp-dest',ui('div','lp-label',ui('b','lp-code','R'),
      field('receiver',str('Receiver','Alıcı','Abnehmer'),plan.receiver,'name')),
      field('capacity',str('Annual limit','Yıllık sınır','Jahresgrenze')+' · '+yearUnit(),plan,'capacity'),
      connectBtn,named(ui('strong','lp-load',''),'load'),named(ui('div','lp-track',named(ui('div',''),'fill')),'track'),
      named(ui('span','lp-small',''),'margin')),'dest')
    const wire=document.createElementNS('http://www.w3.org/2000/svg','svg')
    wire.classList.add('lp-wire');wire.setAttribute('aria-hidden','true')
    wire.append(named(document.createElementNS(wire.namespaceURI,'line'),'wire'))
    const canvas=named(ui('div','lp-board',ui('div','lp-sources',...plan.outputs.map(plant)),svg(),dest,wire),'board')
    const situation=named(ui('div','lp-situation'),'situation')
    situation.setAttribute('role','status')
    const discard=instant('reset',str('Discard draft','Taslağı bırak','Entwurf verwerfen'),()=>{
      invalidate();drafts.delete(version());start()})
    const header=ui('div','lp-head',title(str('Facility connections','Tesis bağlantıları','Anlagenverbindungen')),ui('div','lp-buttons',discard,sample))
    const left=ui('div','lp-left',ui('p','lp-instruction',
      str('Drag an output to R, or select the output and press Enter on R.',
      'Çıkışı R’ye sürükle veya çıkışı seçip R üzerinde Enter’a bas.',
      'Ausgang auf R ziehen oder Ausgang wählen und auf R Enter drücken.')),canvas,
      ui('div','lp-extra',instant('return','',()=>{
        plan.edges=exists('R')?plan.edges.filter(e=>e.from!=='R'):[...plan.edges,rejectEdge()];change()
      }),named(span(''),'remaining')))
    const approve=action('approve',str('Confirm allocation','Tahsisi onayla','Zuweisung bestätigen'),async()=>{
      if(!preview||JSON.stringify(plan)!==preview.input)throw Error('conflict')
      const s=await apiDesk({op:'commit',ticket:preview.ticket,confirm:true})
      drafts.delete(version());preview=null;select(s);start()
    },'')
    const review=action('preview',str('Review allocation','Tahsisi incele','Zuweisung prüfen'),async()=>{
      const item=await apiDesk({op:'link-preview',...key(),plan})
      if(!item.ticket||item.view.linkReport.reason||item.view.linkReport.revision!==key().revision+1)throw Error('conflict')
      preview={...item,input:JSON.stringify(plan)}
      update();requestAnimationFrame(()=>approve.focus())
    },'')
    const cancel=instant('cancel',str('Cancel','İptal','Abbrechen'),()=>{invalidate();update();review.focus()})
    const binding=instant('rebind',str('Use current year and inputs','Güncel yılı ve girdileri kullan','Aktuelle Basis verwenden'),()=>{
      plan.basis=ctx.basis;plan.year=ctx.year;change()})
    const side=ui('aside','lp-side',h(str('Allocation','Tahsis','Zuweisung')),
      situation,ui('div','lp-grid',field('days',str('Days worked','İşletme günü','Betriebstage'),plan,'days'),
        field('origin',str('Data type','Veri türü','Datentyp'),plan,'origin',[['ASSUMPTION',str('Assumption','Varsayım','Annahme')],['SYNTHETIC',str('Synthetic','Sentetik','Synthetisch')]])),
      field('source',str('Source for quantities and costs','Miktar ve maliyet kaynağı','Mengen- und Kostenquelle'),plan,'source'),
      ui('div','lp-grid',field('rate','R · EUR/t',plan,'rate'),field('alternative',str('Other','Diğer','Andere')+' · EUR/t',plan,'alternative')),
      named(ui('div','lp-cost'),'cost'),named(ui('div','lp-summary'),'summary'),binding,review,approve,cancel,
      named(ui('div','lp-small'),'saved'))
    root.append(ui('div','lp',bar,header,ui('div','lp-layout',left,side),
      ui('p','lp-fine',str('Separate wet mass scenario. Other = offered output not sent to R. Costs cover the two declared rates only. City generation and process yields stay unchanged.',
      'Ayrı yaş kütle senaryosu. Diğer yol, R’ye gitmeyen tesis çıkışlarını alır. Maliyet yalnızca girilen iki tarifeyi kapsar. Şehir üretimi ve proses verimleri değişmez.',
      'Separates Feuchtmasseszenario. Andere Route für Restmengen. Kosten nur aus den zwei Tarifen. Stadtaufkommen und Prozessausbeute bleiben gleich.'))))
    update()
  }
  function update(){
    const ctx=current().linkContext,v=current()
    const button=k=>document.getElementById('city-link-'+k)
    let r,code
    try{r=evaluate(plan,ctx);code=r.reason}catch(e){code=e.message}
    const same=v.links&&JSON.stringify(v.links)===JSON.stringify(plan)
    const approved=same&&!code&&v.linkReport&&!v.linkReport.reason
    const proposed=preview?.view.linkReport
    const emphasis=code&&code!=='connect'
    for(const k of ['A','B']){
      const b=button('port-'+k)
      b.textContent=k+' →';b.setAttribute('aria-pressed',String(k===selected))
      b.setAttribute('aria-label',str('Select output ','Çıkışı seç ','Ausgang wählen ')+k)
      const p=r?.parts.find(x=>x.id===k)
      const flow=p?amount(p.tonnes):'—'
      txt('flow-'+k,k+' · '+plan.year+' · '+flow+'  →  '+(exists(k)?'R · '+(p?amount(p.assigned):'—'):str('Open','Bağlanmadı','Offen')))
      button('remove-'+k).hidden=!exists(k)
      id('route-'+k).classList.toggle('on',exists(k))
      id('route-'+k).classList.toggle('bad',Boolean(exists(k)&&emphasis))
    }
    button('in').textContent=(selected?selected+' → ':'')+str('Connect to R','R’ye bağla','Mit R verbinden')
    button('return').textContent=(exists('R')?'− ':'+ ')+str('Reject return','Ret dönüşü','Rücklauf')+'  R → A'
    txt('load',r?fmt(r.assigned)+' / '+amount(r.capacity):'—')
    id('fill').style.width=(r?Math.min(100,100*r.assigned/(r.capacity||1)):0)+'%'
    id('dest').classList.toggle('lp-over',!!r?.excess)
    id('dest').classList.toggle('lp-target',!!selected)
    txt('margin',r?(r.excess?str('Over by ','Aşım ','Überschreitung ')+amount(r.excess):str('Available ','Kalan ','Frei ')+amount(r.capacity-r.assigned)):'')
    txt('remaining',r?str('Other route','Diğer yol','Andere Route')+' · '+amount(r.other):'')
    txt('situation',code?reason(code)+(code==='over'?' '+amount(r.excess):code==='cycle'?' '+r.cycle.edges.join(' ↔ '):''):
      approved?str('Approved','Onaylandı','Bestätigt')+' · r'+ctx.revision:
      proposed?str('Awaiting confirmation','Onay bekliyor','Bestätigung erforderlich'):str('Valid draft','Geçerli taslak','Gültiger Entwurf'))
    id('situation').classList.toggle('lp-warning',!!emphasis)
    const costs=r?.costs
    txt('cost',costs?str('Other route only','Yalnız diğer yol','Nur andere Route')+'  '+fmt(costs.alternative)+' EUR\n'+
      str('This allocation','Bu tahsis','Diese Zuweisung')+'  '+fmt(costs.selection)+' EUR':'')
    txt('summary',proposed?'r'+ctx.revision+' → r'+proposed.revision+' · R '+amount(proposed.assigned)+' · '+fmt(proposed.costs.selection)+' EUR':'')
    button('reset').hidden=!drafts.has(version())||approved;button('rebind').hidden=code!=='stale';button('preview').hidden=!!proposed||approved
    button('preview').disabled=!!code
    button('approve').hidden=button('cancel').hidden=!proposed
    button('report').disabled=button('save').disabled=!approved
    txt('saved',str('Approved revision','Onaylı proje','Bestätigte Version')+' · r'+ctx.revision+' · '+
      (v.linkReport?.costs?'R '+amount(v.linkReport.assigned):v.links?str('Review','İncele','Prüfen'):'—'))
  }
  function download(name,payload,type){
    const a=ui('a','');a.download=name;a.href=URL.createObjectURL(new Blob([payload],{type}))
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  async function report(){
    const v=(await apiDesk({op:'read',...key()})).view,r=v.linkReport
    if(!r?.costs||r.revision!==key().revision||JSON.stringify(v.links)!==JSON.stringify(plan))throw Error('conflict')
    const difference=r.costs.alternative-r.costs.selection
    const lines=[str('Municipal decision','Belediye kararı','Kommunale Entscheidung')+' · '+v.doc.title+' · r'+r.revision,
      v.doc.location.city+' · '+r.year+' · '+amount(v.row.annualGenerated)+' · '+v.doc.id,
      v.links.origin+' · '+v.links.source+' · '+v.links.days+' '+str('operating days','işletme günü','Betriebstage'),
      ...r.parts.map((p,i)=>p.id+' · '+plan.outputs[i].name+' · '+plan.outputs[i].value+' '+plan.outputs[i].unit+' → R '+amount(p.assigned)),
      'R · '+v.links.receiver.name+' · '+fmt(r.assigned)+' / '+amount(r.capacity)+' · '+v.links.rate+' EUR/t',
      str('Other','Diğer','Andere')+' · '+amount(r.other)+' · '+v.links.alternative+' EUR/t',
      str('Two-rate comparison only','Yalnızca iki tarifenin karşılaştırması','Nur Tarifvergleich'),
      fmt(r.costs.alternative)+' EUR → '+fmt(r.costs.selection)+' EUR',
      str('Savings (+) / added cost (−)','Tasarruf (+) / ek gider (−)','Einsparung (+) / Mehrkosten (−)')+' · '+fmt(difference)+' EUR',
      str('The approved allocation respects both output limits and the shared cap. No claim of optimality.',
        'Onaylı tahsis iki çıkışı ve ortak sınırı korur. Optimum olduğu ileri sürülmez.',
        'Zuordnung hält Ausgänge und gemeinsame Grenze ein. Kein Optimalitätsnachweis.'),
      'SHA-256 · '+v.links.basis]
    download('OpenEnviro_Decision.txt',lines.join('\n')+'\n','text/plain;charset=utf-8')
    message(str('Report exported.','Rapor indirildi.','Bericht exportiert.'))
  }
  return {render,start}
}
