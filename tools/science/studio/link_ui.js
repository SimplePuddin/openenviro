import {isMap} from './facility_map.mjs'
import {flowCanvas} from './flow_canvas.js'
import {draftJournal,redirect} from './link_session.mjs'
import {draft,edge,rejectEdge,evaluate,addReceiver,removeReceiver} from './link_plan.mjs'

// No separate project store. The desk owns the revision, ticket and input history.
export function linkEditor({root,ui,h,title,btn,tr,current,key,apiDesk,draw,select,message,navigate,history}){
  let plan,selected='',preview=null,drag=null,blocked=false
  const drafts=draftJournal(()=>sessionStorage)
  let diagram,persisted=true
  // The owner may serialize object keys in a different order. Array order remains significant.
  const signature=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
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
    invalidate()
    plan=drafts.open(version(),c,v.links||draft(c.year,c.basis))
    persisted=drafts.stored()
    selected='';preview=null;blocked=false;navigate('links')
  }
  function leave(){
    diagram?.close();diagram=null;drag=null;selected='';invalidate()
  }
  function pending(){
    const v=current()
    if(!v)return
    const buffer=drafts.retrieve(version(),v.linkContext)
    if(!buffer||signature(buffer)===signature(v.links))return
    let r,why
    try{r=evaluate(buffer,v.linkContext);why=r.reason}catch(e){why=e.message}
    const qty=!why?' · '+amount(r.totalOutput)+' · '+fmt(r.costs.selection)+' EUR':''
    return str('Connection draft','Bağlantı taslağı','Verbindungsentwurf')+
      ' · r'+v.doc.revision+' · '+buffer.year+' · '+(why?reason(why):str('Ready for review','İncelemeye hazır','Bereit zur Prüfung'))+
      (why==='over'?' R · '+amount(r.excess):why==='overS'?' '+amount(r.secondary.excess):qty)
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
      receiverS:['Name receiver S.','S alıcısının adını gir.','Abnehmer S benennen.'],
      capacityS:['Enter the annual limit for S.','S için yıllık sınırı gir.','Jahresgrenze für S angeben.'],
      rateS:['Enter the S tariff in EUR/t.','S tarifesini EUR/t olarak gir.','S-Tarif in EUR/t angeben.'],
      connectS:['Connect A or B to S.','A veya B çıkışını S’ye bağla.','A oder B mit S verbinden.'],
      overS:['S exceeds its limit by','S sınır aşımı','Überschreitung bei S'],
      over:['Reduce the offer by','Teklifi şu kadar azalt','Angebot reduzieren um'],
      double:['Output already assigned.','Çıkış zaten tahsis edildi.','Ausgang schon zugewiesen.'],
      conflict:['Reopen the current revision.','Güncel sürümü yeniden aç.','Aktuelle Revision erneut öffnen.'],
      unchanged:['Already approved.','Zaten onaylı.','Bereits bestätigt.'],
      amount:['Check amounts, prices and units. No grouping.','Miktar, fiyat ve birimleri kontrol et. Binlik ayırıcı kullanma.','Mengen, Preise und Einheiten ohne Gruppierung prüfen.']
    }
    if(/^offerS[AB]$/.test(code))return code.at(-1)+' → S · '+str('Enter a positive quantity.','Sıfırdan büyük bir miktar gir.','Positive Menge angeben.')
    if(/^split[AB]$/.test(code))return code.at(-1)+' · '+str('R + S exceeds this output. Reduce an offer.','R + S bu çıkışı aşıyor. Bir teklifi azalt.','R + S übersteigt den Ausstoß. Ein Angebot reduzieren.')
    return str(...(map[code]||map.amount))
  }
  function invalidate(){
    if(preview){
      const ticket=preview.ticket;preview=null
      apiDesk({op:'cancel',ticket}).catch(()=>{})
    }
  }
  function mark(result){if(result!==undefined)persisted=result}
  function change(field){invalidate();diagram?.say('');mark(drafts.edit(plan,field));update()}
  function refresh(next){
    plan=next;selected='';drag=null;invalidate();mark(drafts.edit(plan));draw(false)
  }
  function travel(back){
    const item=drafts.move(back)
    if(!item)return
    invalidate();mark(item.saved);plan=item.plan;selected='';drag=null;draw(false)
    const button=which=>document.getElementById('city-map-'+which)
    const primary=button(back?'undo':'redo')
    const focus=primary.disabled?button(back?'redo':'undo'):primary
    focus.focus({preventScroll:true})
    diagram.say(back?str('Edit undone','Düzenleme geri alındı','Rückgängig gemacht'):str('Edit restored','Düzenleme yinelendi','Wiederhergestellt'))
  }
  function edit(n){
    const field=id(n)
    field.scrollIntoView({block:'center'});field.focus({preventScroll:true})
    if(field.tagName==='INPUT')field.select()
  }
  function disconnect(k,to){
    plan.edges=plan.edges.filter(e=>e.id!==edge(k,to).id);selected='';change()
    diagram.say(k+' → '+to+' · '+str('Disconnected','Bağ kesildi','Getrennt'))
  }
  function move(k,to){
    const next=redirect(plan,k,to)
    if(!next){
      diagram.say(str('Destination has another offer. Check both amounts before rerouting.',
        'Hedefte farklı bir teklif var. Yönü değiştirmeden önce miktarları kontrol et.',
        'Abweichendes Angebot am Ziel. Vor dem Umleiten Mengen prüfen.'))
      return
    }
    refresh(next)
    document.getElementById('city-map-edge-'+k+'-'+to).focus({preventScroll:true})
    diagram.say(k+' → '+to+' · '+str('Rerouted','Yön değişti','Umgeleitet'))
  }
  function field(n,caption,obj,k,options=null){
    const e=named(ui(options?'select':'input',''),n)
    if(options)for(const [v,l] of options)e.append(new Option(l,v))
    else if(!['name','source'].includes(k))e.inputMode='decimal'
    e.value=obj[k];e.autocomplete='off';e.required=true
    e.onblur=()=>drafts.split()
    e[options?'onchange':'oninput']=()=>{obj[k]=e.value;change(n)}
    return ui('label','lp-field',span(caption),e)
  }
  const exists=(p,to=p==='R'?'A':'R')=>plan.edges.some(e=>e.from===p&&e.to===to)
  const suffix=to=>to==='S'?'-S':''
  const destinations=()=>plan.secondary?['R','S']:['R']
  function connect(p,to){
    if(!p){message(reason('connect'),true);return}
    if(exists(p,to)){selected='';update();message(p+' → '+to+' · '+reason('double'),true);return}
    plan.edges.push(edge(p,to));selected='';change()
    message(p+' → '+to+' · '+str('Draft','Taslak','Entwurf'))
    if(to==='S'&&!plan.secondary.offers[p])id('offerS-'+p).focus()
  }
  function port(k){
    const b=instant('port-'+k,'',()=>{
      if(blocked){blocked=false;return}
      selected=selected===k?'':k
      update()
      if(selected)document.getElementById('city-link-in'+(plan.secondary&&exists(k)?'-S':'')).focus()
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
      line.style.display='block';for(const to of destinations())id('dest'+suffix(to)).classList.add('lp-wait')
    }
    const finish=e=>{
      if(!drag)return
      const moved=drag.moved;drag=null
      id('wire').style.display='none';for(const to of destinations())id('dest'+suffix(to)).classList.remove('lp-wait')
      if(!moved)return
      blocked=true;setTimeout(()=>{blocked=false},0)
      const hit=document.elementFromPoint(e.clientX,e.clientY)
      const to=destinations().find(n=>id('dest'+suffix(n)).contains(hit))
      if(e.type==='pointerup'&&to)connect(k,to)
      else message(reason('connect'),true)
    }
    b.onpointerup=finish;b.onpointercancel=finish
    return b
  }
  function plant(p){
    const k=p.id
    const drop=to=>instant('remove-'+k+suffix(to),str('Disconnect','Bağı kes','Trennen')+' '+to,()=>{
      disconnect(k,to)
      document.getElementById('city-link-port-'+k).focus()
    },'lp-remove')
    const offer=field('offer-'+k,(plan.secondary?'R':str('Offer','Teklif','Angebot'))+' · '+yearUnit(),p,'offer')
    const second=plan.secondary?[field('offerS-'+k,'S · '+yearUnit(),plan.secondary.offers,k)]:[]
    return ui('section','lp-node',ui('div','lp-label',ui('b','lp-code',k),
      field('name-'+k,str('Facility','Tesis','Anlage')+' '+k,p,'name'),port(k)),
      ui('div','lp-values',field('value-'+k,str('Output','Çıkış','Ausstoß'),p,'value'),
      field('unit-'+k,str('Unit','Birim','Einheit'),p,'unit',[['kg/d',str('kg/day','kg/gün','kg/Tag')],['t/y',yearUnit()]]),
      offer,...second),ui('div','lp-flow',named(span(''),'flow-'+k),...destinations().map(drop)))
  }
  function receiver(to){
    const tag=suffix(to),s=to==='S'
    return named(ui('section','lp-node lp-dest'+(s?' lp-secondary':''),ui('div','lp-label',ui('b','lp-code',to),
      field('receiver'+tag,str('Receiver','Alıcı','Abnehmer')+' '+to,s?plan.secondary:plan.receiver,'name')),
      field('capacity'+tag,str('Annual limit','Yıllık sınır','Jahresgrenze')+' · '+yearUnit(),s?plan.secondary:plan,'capacity'),
      instant('in'+tag,'',()=>connect(selected,to),'lp-in'),named(ui('strong','lp-load',''),'load'+tag),
      named(ui('div','lp-track',named(ui('div',''),'fill'+tag)),'track'+tag),
      named(ui('span','lp-small',''),'margin'+tag)),'dest'+tag)
  }
  const tag=t=>document.createElementNS('http://www.w3.org/2000/svg',t)
  function svg(){
    const s=tag('svg');s.classList.add('lp-lines');s.setAttribute('aria-hidden','true')
    s.setAttribute('viewBox','0 0 100 200');s.setAttribute('preserveAspectRatio','none')
    for(const [i,k] of ['A','B'].entries())for(const to of destinations()){
      const a=named(tag('path'),'route-'+k+suffix(to))
      const y=(i?151:49)+(plan.secondary?(to==='R'?-6:6):0)
      const end=(plan.secondary?(to==='R'?49:151):100)+(i?6:-6)
      a.setAttribute('d','M0 '+y+' C48 '+y+' 43 '+end+' 94 '+end+' l-8 -3 M94 '+end+' l-8 3')
      a.setAttribute('vector-effect','non-scaling-stroke')
      if(to==='S')a.classList.add('lp-secondary')
      s.append(a)
    }
    return s
  }
  function render(){
    diagram?.close()
    const v=current(),ctx=v.linkContext
    if(!id('css')){const css=named(ui('link',''),'css');css.rel='stylesheet';css.href='/links.css';document.head.append(css)}
    const bar=ui('div','lp-bar',document.getElementById('city-home'),action('back',str('← Project','← Proje','← Projekt'),()=>{invalidate();navigate('project')}),
      ui('strong','',v.doc.title+'  ·  r'+ctx.revision+'  /  '+ctx.year),
      span(str('Generated','Üretilen','Aufkommen')+'  '+amount(ctx.generated)))
    for(const k of ['undo','redo']){
      const b=action(k,k==='undo'?str('Undo revision','Sürümü geri al','Revision zurück'):str('Redo revision','Sürümü yinele','Revision vor'),async()=>{
        invalidate();const saved=await apiDesk({op:k,...key()});drafts.clear();select(saved);
        if(!isMap(saved.view.links))start()})
      b.disabled=!history()[k];bar.append(b)
    }
    const backup=action('save',str('Save project','Projeyi kaydet','Projekt speichern'),async()=>{
      const {data,sha256}=await apiDesk({op:'save-copy',...key()})
      download('OpenEnviro_City.oecity',Uint8Array.from(atob(data),c=>c.charCodeAt(0)),'application/octet-stream')
      message('SHA-256 · '+sha256)
    })
    const exportReport=action('report',str('Decision report','Karar raporu','Entscheidungsbericht'),report)
    bar.append(backup,exportReport)
    const dual=!!plan.secondary
    diagram=flowCanvas({ui,str,amount,plan,owner:v.doc.id+'/'+(dual?'dual':'single'),connect,disconnect,move,edit,travel,history:drafts})
    const sample=instant('example',str('Use sample inputs','Örnek girdileri kullan','Beispieldaten'),()=>{
      refresh(draft(ctx.year,ctx.basis,true))})
    const example=instant('dual-example',str('Two-receiver example','İki alıcılı örnek','Beispiel mit zwei Zielen'),()=>{
      const p=addReceiver(draft(ctx.year,ctx.basis,true))
      p.outputs[1].offer='200';p.edges=[edge('A'),edge('B')]
      Object.assign(p.secondary,{name:'S-01',capacity:'40',rate:'44',offers:{A:'',B:'50'}})
      refresh(p);document.getElementById('city-map-port-B').focus({preventScroll:true})
    })
    const toggle=instant('dual',dual?str('Remove S','S’yi kaldır','S entfernen'):str('+ Receiver S','+ S alıcısı','+ Abnehmer S'),()=>{
      refresh(dual?removeReceiver(plan):addReceiver(plan))
      id(dual?'receiver':'receiver-S').focus()
    })
    const dest=ui('div','lp-receivers',...destinations().map(receiver))
    const wire=document.createElementNS('http://www.w3.org/2000/svg','svg')
    wire.classList.add('lp-wire');wire.setAttribute('aria-hidden','true')
    wire.append(named(document.createElementNS(wire.namespaceURI,'line'),'wire'))
    const canvas=named(ui('div','lp-board'+(dual?' lp-dual':''),ui('div','lp-sources',...plan.outputs.map(plant)),svg(),dest,wire),'board')
    const situation=named(ui('div','lp-situation'),'situation')
    situation.setAttribute('role','status')
    const discard=instant('reset',str('Discard draft','Taslağı bırak','Entwurf verwerfen'),()=>{
      invalidate();drafts.clear();start()})
    const header=ui('div','lp-head',title(str('Facility connections','Tesis bağlantıları','Anlagenverbindungen')),ui('div','lp-buttons',discard,sample,example,toggle))
    const top=instant('top',str('Back to map ↑','Şemaya dön ↑','Zum Plan ↑'),()=>{
      const scene=id('scene');scene.scrollIntoView({block:'center'})
      document.getElementById('city-map-port-A').focus({preventScroll:true})
    })
    const details=ui('div','lp-head',h(str('Facility inputs','Tesis girdileri','Anlagendaten')),top)
    const left=ui('div','lp-left',diagram.surface)
    const fields=ui('div','lp-left lp-fields',details,ui('p','lp-instruction',
      dual?str('Drag A or B to R or S. For the keyboard, select an output, then its receiver. Only connected offers count.',
      'A veya B’yi R ya da S’ye sürükle. Klavyeyle önce çıkışı, sonra alıcıyı seç. Yalnızca bağlı teklifler sayılır.',
      'A oder B auf R oder S ziehen. Mit Tastatur erst Ausgang, dann Abnehmer wählen. Nur Verbindungen zählen.'):
      str('Drag an output to R, or select the output and press Enter on R.',
      'Çıkışı R’ye sürükle veya çıkışı seçip R üzerinde Enter’a bas.',
      'Ausgang auf R ziehen oder Ausgang wählen und auf R Enter drücken.')),canvas,
      ui('div','lp-extra',instant('return','',()=>{
        plan.edges=exists('R')?plan.edges.filter(e=>e.from!=='R'):[...plan.edges,rejectEdge()];change()
      }),named(span(''),'remaining')))
    const approve=action('approve',str('Confirm allocation','Tahsisi onayla','Zuweisung bestätigen'),async()=>{
      if(!preview||JSON.stringify(plan)!==preview.input)throw Error('conflict')
      const s=await apiDesk({op:'commit',ticket:preview.ticket,confirm:true})
      drafts.clear();preview=null;select(s);start()
    },'')
    const review=action('preview',str('Review allocation','Tahsisi incele','Zuweisung prüfen'),async()=>{
      const input=JSON.stringify(plan),owner=version()
      const item=await apiDesk({op:'link-preview',...key(),plan})
      if(owner!==version()||input!==JSON.stringify(plan)){
        if(item.ticket)await apiDesk({op:'cancel',ticket:item.ticket})
        throw Error('conflict')
      }
      if(!item.ticket||item.view.linkReport.reason||item.view.linkReport.revision!==key().revision+1)throw Error('conflict')
      preview={...item,input}
      update();requestAnimationFrame(()=>approve.focus())
    },'')
    const cancel=instant('cancel',str('Cancel','İptal','Abbrechen'),()=>{invalidate();update();review.focus()})
    const binding=instant('rebind',str('Use current year and inputs','Güncel yılı ve girdileri kullan','Aktuelle Basis verwenden'),()=>{
      plan.basis=ctx.basis;plan.year=ctx.year;change()})
    const side=ui('aside','lp-side',h(str('Allocation','Tahsis','Zuweisung')),
      situation,instant('resolve','',()=>{
        const n=destination
        if(n==='connectS')document.getElementById('city-map-port-B').focus()
        else if(n)edit(n)
      }),named(ui('div','lp-draft-state'),'draft-state'),ui('div','lp-grid',field('days',str('Days worked','İşletme günü','Betriebstage'),plan,'days'),
        field('origin',str('Data type','Veri türü','Datentyp'),plan,'origin',[['ASSUMPTION',str('Assumption','Varsayım','Annahme')],['SYNTHETIC',str('Synthetic','Sentetik','Synthetisch')]])),
      field('source',str('Source for quantities and costs','Miktar ve maliyet kaynağı','Mengen- und Kostenquelle'),plan,'source'),
      ui('div','lp-grid'+(dual?' lp-rates':''),field('rate','R · EUR/t',plan,'rate'),
        ...(dual?[field('rate-S','S · EUR/t',plan.secondary,'rate')]:[]),field('alternative',str('Other','Diğer','Andere')+' · EUR/t',plan,'alternative')),
      named(ui('div','lp-cost'),'cost'),named(ui('div','lp-summary'),'summary'),binding,review,approve,cancel,
      named(ui('div','lp-small'),'saved'),instant('trace',str('Trace flows ↓','Akışları izle ↓','Flüsse prüfen ↓'),()=>{
        id('trace-title').focus();id('trace').scrollIntoView({block:'center'})
      }))
    root.append(ui('div','lp',bar,header,ui('div','lp-layout',left,side,fields),
      named(ui('section','lp-trace'),'trace'),
      ui('p','lp-fine',dual?str('Wet mass only. The other route takes the remainder. Only the three stated tariffs are compared. Save a separate copy. PR43S cannot open city histories with S.',
      'Yaş kütleden arta kalan miktar diğer yola gider. Yalnızca üç tarife karşılaştırılır. Ayrı bir kopya kaydet. PR43S, S içeren geçmişi açamaz.',
      'Feuchtmasse. Restmengen gehen an die andere Route. Nur drei Tarife im Vergleich. Separate Kopie speichern. PR43S kann Verläufe mit S nicht öffnen.'):
      str('Separate wet mass scenario. Other = offered output not sent to R. Costs cover the two declared rates only. City generation and process yields stay unchanged.',
      'Ayrı yaş kütle senaryosu. Diğer yol, R’ye gitmeyen tesis çıkışlarını alır. Maliyet yalnızca girilen iki tarifeyi kapsar. Şehir üretimi ve proses verimleri değişmez.',
      'Separates Feuchtmasseszenario. Andere Route für Restmengen. Kosten nur aus den zwei Tarifen. Stadtaufkommen und Prozessausbeute bleiben gleich.'))))
    update()
  }
  // Use one linear mass scale on both sides. Gaps separate labels and never add to a ribbon.
  function drawTrace(r,approved){
    const panel=id('trace')
    panel.replaceChildren()
    panel.hidden=!r||!r.totalOutput
    if(panel.hidden)return
    const other=str('Other','Diğer','Andere')
    const dest=[['R','assigned',r.assigned],...(r.secondary?[['S','second',r.secondary.assigned]]:[]),[other,'other',r.other]]
    const jump=(n,label,description)=>{
      const b=instant('jump-'+n,label,()=>{id(n).focus();id(n).select()},'lp-jump')
      b.setAttribute('aria-label',description+' · '+str('Edit input','Girdiyi düzenle','Eingabe ändern'))
      return b
    }
    const caption=named(h(str('Wet mass balance','Yaş kütle dengesi','Feuchtmassenbilanz')+' · '+r.year),'trace-title')
    caption.tabIndex=-1
    const state=approved?str('Approved','Onaylı','Bestätigt'):str('Draft','Taslak','Entwurf')
    const note=ui('div','lp-trace-note',state+' · r'+r.revision+' · '+plan.source+' · '+amount(r.totalOutput))
    const table=ui('table','lp-mass')
    const th=(label,scope)=>{const cell=ui('th','',label);cell.scope=scope;return cell}
    const fieldName=(k,key)=>key==='assigned'?'offer-'+k:key==='second'?'offerS-'+k:'value-'+k
    const head=ui('tr','',th(yearUnit(),'col'),...r.parts.map((p,i)=>
      th(jump('value-'+p.id,p.id,p.id+' · '+plan.outputs[i].name+' · '+amount(p.tonnes)),'col')),
      th(str('Total','Toplam','Summe'),'col'))
    const body=ui('tbody','')
    for(const [label,key,total] of dest){
      const row=ui('tr','',th(label,'row'))
      for(const p of r.parts){
        const cell=key==='other'?fmt(p[key]):jump(fieldName(p.id,key),fmt(p[key]),p.id+' → '+label+' · '+amount(p[key]))
        row.append(ui('td','',cell))
      }
      row.append(ui('td','',fmt(total)));body.append(row)
    }
    table.append(ui('thead','',head),body,ui('tfoot','',ui('tr','',th(str('Total','Toplam','Summe'),'row'),
      ...r.parts.map(p=>ui('td','',fmt(p.tonnes))),ui('td','',fmt(r.totalOutput)))))
    table.setAttribute('aria-labelledby',caption.id)
    const chart=ui('div','lp-chart'),left=ui('div','lp-axis'),right=ui('div','lp-axis')
    chart.setAttribute('aria-hidden','true')
    const svg=tag('svg')
    svg.setAttribute('viewBox','0 0 400 264');svg.setAttribute('preserveAspectRatio','none')
    const unit=120/r.totalOutput
    const axis=(node,labels)=>{
      let y=24+(3-labels.length)*24
      return labels.map(([name,qty])=>{
        const start=y,len=qty*unit
        const label=ui('div','',ui('b','',name),span(fmt(qty)))
        label.style.top=(y+len/2)*100/264+'%'
        node.append(label);y+=len+48
        return start
      })
    }
    const src=axis(left,r.parts.map(p=>[p.id,p.tonnes]))
    const tail=axis(right,dest.map(([name,,total])=>[name,total]))
    r.parts.forEach((p,i)=>dest.forEach(([label,key],j)=>{
      const a=src[i],b=tail[j],h=p[key]*unit
      if(!h)return
      const path=tag('path'),tip=tag('title')
      path.setAttribute('d','M0 '+a+' C175 '+a+' 225 '+b+' 400 '+b+' v'+h+
        ' C225 '+(b+h)+' 175 '+(a+h)+' 0 '+(a+h)+' Z')
      path.setAttribute('class','lp-ribbon lp-'+key)
      tip.textContent=plan.outputs[i].name+' → '+label+' · '+amount(p[key])
      path.append(tip);svg.append(path)
      path.onclick=()=>{const input=id(fieldName(p.id,key));input.focus();input.select()}
      src[i]+=h;tail[j]+=h
    }))
    chart.append(left,svg,right)
    panel.append(ui('div','lp-head',caption,note),ui('div','lp-disclosure',
      str('Choose a flow or a table value to edit its source. The other route takes the unassigned mass.',
      'Kaynağı düzenlemek için bir akış ya da tablo değeri seç. Atanmayan miktar diğer yola gider.',
      'Fluss oder Tabellenwert wählen, um die Quelle zu bearbeiten. Restmengen gehen an die andere Route.')),
      ui('div','lp-figures',chart,table))
  }
  let destination=''
  function update(){
    const ctx=current().linkContext,v=current()
    const button=k=>document.getElementById('city-link-'+k)
    let r,code
    try{r=evaluate(plan,ctx);code=r.reason;if(code==='stale')r=null}catch(e){code=e.message}
    const same=v.links&&signature(v.links)===signature(plan)
    const approved=same&&!code&&v.linkReport&&!v.linkReport.reason
    const proposed=preview?.view.linkReport
    const emphasis=code&&code!=='connect'
    for(const k of ['A','B']){
      const b=button('port-'+k)
      b.textContent=k+' →';b.setAttribute('aria-pressed',String(k===selected))
      b.setAttribute('aria-label',str('Select output ','Çıkışı seç ','Ausgang wählen ')+k)
      const p=r?.parts.find(x=>x.id===k)
      const amounts=[]
      for(const to of destinations()){
        const tag=suffix(to),active=exists(k,to)
        if(active)amounts.push(to+' '+(p?amount(to==='R'?p.assigned:p.second):'—'))
        button('remove-'+k+tag).hidden=!active
        button('remove-'+k+tag).setAttribute('aria-label',k+' → '+to+' · '+str('Disconnect','Bağı kes','Trennen'))
        id('route-'+k+tag).classList.toggle('on',active)
        const alert=code==='over'?to==='R':code==='overS'?to==='S':code==='splitA'||code==='splitB'?code.endsWith(k):emphasis
        id('route-'+k+tag).classList.toggle('bad',Boolean(active&&alert))
      }
      txt('flow-'+k,k+' · '+plan.year+' · '+(p?amount(p.tonnes):'—')+'  →  '+
        (amounts.join(' + ')||str('Open','Bağlanmadı','Offen')))
      if(plan.secondary){
        id('offerS-'+k).required=exists(k,'S')
        id('offerS-'+k).setAttribute('aria-invalid',String(code==='split'+k||code==='offerS'+k))
        id('offer-'+k).setAttribute('aria-invalid',String(code==='split'+k))
      }
    }
    for(const to of destinations()){
      const tag=suffix(to),load=to==='R'?r:r?.secondary
      button('in'+tag).textContent=(selected?selected+' → ':'')+(to==='R'?str('Connect to R','R’ye bağla','Mit R verbinden'):str('Connect to S','S’ye bağla','Mit S verbinden'))
      txt('load'+tag,load?fmt(load.assigned)+' / '+amount(load.capacity):'—')
      id('fill'+tag).style.width=(load?(load.excess?100:100*load.assigned/(load.capacity||1)):0)+'%'
      id('dest'+tag).classList.toggle('lp-over',!!load?.excess)
      id('dest'+tag).classList.toggle('lp-target',!!selected)
      id('capacity'+tag).setAttribute('aria-invalid',String(!!load?.excess))
      txt('margin'+tag,load?(load.excess?str('Over by ','Aşım ','Überschreitung ')+amount(load.excess):
        str('Available ','Kalan ','Frei ')+amount(load.capacity-load.assigned)):'')
    }
    button('return').textContent=(exists('R')?'− ':'+ ')+str('Reject return','Ret dönüşü','Rücklauf')+'  R → A'
    txt('remaining',r?str('Other route','Diğer yol','Andere Route')+' · '+amount(r.other):'')
    txt('situation',code?reason(code)+(code==='over'?' R · '+amount(r.excess):code==='overS'?' '+amount(r.secondary.excess):code==='cycle'?' '+r.cycle.edges.join(' ↔ '):''):
      approved?str('Approved','Onaylandı','Bestätigt')+' · r'+ctx.revision:
      proposed?str('Awaiting confirmation','Onay bekliyor','Bestätigung erforderlich'):str('Valid draft','Geçerli taslak','Gültiger Entwurf'))
    id('situation').classList.toggle('lp-warning',!!emphasis)
    diagram.paint(r,code,approved)
    destination=({over:'capacity',overS:'capacity-S',connectS:'connectS',capacityS:'capacity-S',rateS:'rate-S',
      receiverS:'receiver-S',receiver:'receiver',days:'days',source:'source',rate:'rate',capacity:'capacity',
      alternative:'alternative',splitA:'offerS-A',splitB:'offerS-B',offerSA:'offerS-A',offerSB:'offerS-B'})[code]
    button('resolve').hidden=!destination
    button('resolve').textContent=destination==='connectS'?str('Choose output on map','Şemada çıkış seç','Ausgang im Plan wählen'):
      str('Check input','Girdiyi kontrol et','Eingabe prüfen')+' → '+(destination?id(destination).labels[0].firstChild.textContent:'')
    root.dataset.linkBuffer=approved?'approved':drafts.has(version())?'draft':'empty'
    txt('draft-state',root.dataset.linkBuffer==='draft'?(persisted?
      str('Draft in this tab · not approved','Sekme taslağı · onaylanmadı','Entwurf im Tab · unbestätigt'):
      str('Memory only · do not refresh','Yalnızca bellekte · yenileme','Nur im Speicher · nicht neu laden')):'')
    const costs=r?.costs
    txt('cost',costs?str('Other route only','Yalnız diğer yol','Nur andere Route')+'  '+fmt(costs.alternative)+' EUR\n'+
      str('This allocation','Bu tahsis','Diese Zuweisung')+'  '+fmt(costs.selection)+' EUR':'')
    const totals=x=>'R '+amount(x.assigned)+(x.secondary?' · S '+amount(x.secondary.assigned):'')
    const prior=v.linkReport?.costs?.selection
    if(costs&&!approved&&prior!=null){
      const delta=(Math.round(costs.selection*100)-Math.round(prior*100))/100
      id('cost').append(span(str('Change vs approved','Onaylıya göre fark','Änderung zur Freigabe')+'  '+(delta>0?'+':'')+fmt(delta)+' EUR'))
    }
    drawTrace(code&&code!=='over'&&code!=='overS'&&code!=='connectS'&&code!=='connect'?null:r,approved)
    button('trace').hidden=id('trace').hidden
    txt('summary',proposed?'r'+ctx.revision+' → r'+proposed.revision+' · '+totals(proposed)+' · '+fmt(proposed.costs.selection)+' EUR':'')
    button('reset').hidden=!drafts.has(version())||approved;button('rebind').hidden=code!=='stale';button('preview').hidden=!!proposed||approved
    button('preview').disabled=!!code
    button('approve').hidden=button('cancel').hidden=!proposed
    button('report').disabled=button('save').disabled=!approved
    for(const op of ['undo','redo'])button(op).disabled=!history()[op]||root.dataset.linkBuffer==='draft'
    txt('saved',str('Approved revision','Onaylı proje','Bestätigte Version')+' · r'+ctx.revision+' · '+
      (v.linkReport?.costs?totals(v.linkReport):v.links?str('Review','İncele','Prüfen'):'—'))
  }
  function download(name,payload,type){
    const a=ui('a','');a.download=name;a.href=URL.createObjectURL(new Blob([payload],{type}))
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  async function report(){
    const v=(await apiDesk({op:'read',...key()})).view,r=v.linkReport
    if(!r?.costs||r.revision!==key().revision||signature(v.links)!==signature(plan))throw Error('conflict')
    const difference=r.costs.alternative-r.costs.selection
    const s=r.secondary
    const lines=[str('Municipal decision','Belediye kararı','Kommunale Entscheidung')+' · '+v.doc.title+' · r'+r.revision,
      v.doc.location.city+' · '+r.year+' · '+amount(v.row.annualGenerated)+' · '+v.doc.id,
      v.links.origin+' · '+v.links.source+' · '+v.links.days+' '+str('operating days','işletme günü','Betriebstage'),
      ...r.parts.map((p,i)=>p.id+' · '+plan.outputs[i].name+' · '+plan.outputs[i].value+' '+plan.outputs[i].unit+' → R '+amount(p.assigned)+
        (s?' · S '+amount(p.second)+' · '+str('Other','Diğer','Andere')+' '+amount(p.other):'')),
      ...(s?['S · '+v.links.secondary.name+' · '+fmt(s.assigned)+' / '+amount(s.capacity)+' · '+v.links.secondary.rate+' EUR/t']:[]),
      'R · '+v.links.receiver.name+' · '+fmt(r.assigned)+' / '+amount(r.capacity)+' · '+v.links.rate+' EUR/t',
      str('Other','Diğer','Andere')+' · '+amount(r.other)+' · '+v.links.alternative+' EUR/t',
      s?str('Three tariffs only. Both receiving limits checked.','Yalnızca üç tarife. İki alıcı sınırı da kontrol edildi.','Nur drei Tarife. Beide Grenzen geprüft.'):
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
  return {render,start,pending,leave}
}
