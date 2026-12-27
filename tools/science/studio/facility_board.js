import {flowBalance} from './flow_balance.mjs'
import {convertSupply,isMap,multiVersion,outdated,basisFor,schemaFor,feeds,outlets,separationExample,takeoff,roles,materials,MAX_NODES,example,empty,lift,shape,inspect,canonical,facility,compatible,route,tonnes} from './facility_map.mjs'
import {denseExample} from './engineering_model.mjs'
import {scene,layout} from './facility_scene.js'

const terms={
  source:['Source','Kaynak','Quelle'],transfer:['Transfer','Aktarma','Umschlag'],receiver:['Receiver','Alıcı','Abnehmer'],
  separator:['Separator','Ayırma','Sortierung'],
  declare:['Declare each positive output.','Her çıkış için pozitif miktar gir.','Jeden Ausgang positiv angeben.'],
  portMissing:['Output unassigned','Çıkışta kalan','Ausgang nicht zugewiesen'],
  portExcess:['Output over-allocated','Çıkışta fazla tahsis','Ausgang überbelegt'],
  splitMass:['Input and declared outputs differ','Giriş ve beyan edilen çıkışlar farklı','Zufluss und Ausgangssumme weichen ab'],
  feedChanged:['Update the sorting feed.','Ayırma beslemesini güncelle.','Sortierzulauf aktualisieren.'],
  in:['Input','Giriş','Eingang'],out:['Output','Çıkış','Ausgang'],
  organic:['Organic','Organik','Organisch'],dry:['Dry','Kuru','Trocken'],mixed:['Mixed','Karışık','Gemischt'],
  residual:['Residual','Bakiye','Rest'],unspecified:['Unspecified','Belirsiz','Unbestimmt'],
  material:['Material types differ.','Malzeme türleri uyuşmuyor.','Materialarten stimmen nicht überein.'],
  port:['Select an output and an input.','Bir çıkış ve bir giriş seç.','Ausgang und Eingang auswählen.'],
  duplicate:['Route already exists.','Bu hat zaten bağlı.','Verbindung ist bereits vorhanden.'],
  cycle:['Return flow is unsupported.','Geri akış desteklenmiyor.','Kreislauf nicht unterstützt.'],
  size:['Up to 24 nodes and 64 links.','En fazla 24 düğüm ve 64 hat.','Bis zu 24 Knoten und 64 Verbindungen.'],
  stale:['Project inputs changed. Review the network.','Proje girdileri değişti. Ağı yeniden incele.','Projektdaten geändert. Netz erneut prüfen.'],
  days:['Check the operating days.','Çalışma gününü kontrol et.','Betriebstage prüfen.'],
  pair:['Add a source and a receiver.','Kaynak ve alıcı ekle.','Quelle und Abnehmer hinzufügen.'],
  name:['Enter a unique name.','Benzersiz bir ad gir.','Eindeutigen Namen eingeben.'],
  value:['Enter a positive amount.','Pozitif miktar gir.','Positive Menge eingeben.'],
  rate:['Set the tariff in EUR/t.','Tarifeyi EUR/t olarak gir.','Preis in EUR/t eingeben.'],
  amount:['Set a positive flow.','Pozitif akış miktarı gir.','Positiven Fluss eingeben.'],
  incoming:['No incoming stream.','Giriş akışı eksik.','Zufluss fehlt.'],
  capacity:['Over capacity','Kapasite aşımı','Kapazität überschritten'],
  double:['Over-allocated','Fazla tahsis','Überbelegung'],
  remaining:['Unassigned','Hedef bekliyor','Nicht zugewiesen'],
  supply:['Inputs exceed city generation.','Girdi şehir üretimini aşıyor.','Zufluss über Stadtaufkommen.'],
  range:['Value outside the supported range.','Değer desteklenen aralığın dışında.','Wert außerhalb des Bereichs.'],
  overlap:['Place the card in free space.','Kartı boş bir alana taşı.','Karte auf einer freien Fläche ablegen.'],
  shape:['Check the input.','Girdiyi kontrol et.','Eingabe prüfen.'],
  citation:['Identify the data source.','Veri kaynağını yaz.','Datenquelle angeben.']
}
export function facilityBoard({root,ui,title,tr:t,current,key,apiDesk,select,message,btn,navigate,draw}){
  const words=k=>t(...(terms[k]||terms.shape))
  const id=k=>document.getElementById('fb-'+k)
  const named=(el,k)=>{el.id='fb-'+k;return el}
  const tag=(cls,...kids)=>ui('div','fb-'+cls,...kids)
  const action=(k,label,fn,cls='secondary')=>{
    const b=named(ui('button',cls,label),k)
    b.type='button';b.onclick=fn
    return b
  }
  const language=()=>t('en','tr','de')
  const fmt=g=>Number.isSafeInteger(g)?(g/1e6).toLocaleString(language(),{maximumFractionDigits:6}):'—'
  const cost=c=>{
    if(c===null)return '—'
    const frac=c%100
    return (BigInt(c)/100n).toLocaleString(language())+(frac?(language()==='en'?'.':',')+String(frac).padStart(2,'0'):'')+' EUR'
  }
  const unit=()=>t('t/yr','t/yıl','t/Jahr')
  const counts=p=>p.nodes.length+t(' nodes',' düğüm',' Knoten')+' · '+p.edges.length+t(' links',' hat',' Verbindungen')
  const context=()=>current().linkContext
  const slot=()=>key().id+'/'+key().revision
  const store=k=>'oe-facility-'+k+'/1/'+slot()
  const memory=new Map(),positions=new WeakMap()
  function savePositions(plan){
    positions.set(plan,{pos:structuredClone(pos),scale:view.scale})
  }
  let p,diagram,result,selected,owner,review,group,disabledStorage,dialog
  let pos={},view={},undo=[],redo=[]
  function saved(){
    try{
      const v=memory.get(slot())||JSON.parse(sessionStorage.getItem(store('draft')))
      if(!v)return null
      shape(v)
      return structuredClone(v)
    }catch{/* Foreign or corrupt transient data cannot drive the reviewer. */}
    return null
  }
  function forget(){
    memory.delete(slot())
    try{sessionStorage.removeItem(store('draft'))}catch{}
  }
  function remember(){
    if(!current()||owner!==slot())return
    try{sessionStorage.setItem(store('layout'),JSON.stringify({pos,scale:view.scale,focus:view.focus}))}catch{}
  }
  function persist(){
    memory.set(slot(),structuredClone(p))
    if(memory.size>32)memory.delete(memory.keys().next().value)
    try{sessionStorage.setItem(store('draft'),JSON.stringify(p));disabledStorage=false}catch{disabledStorage=true}
  }
  const approved=()=>isMap(current().links)
  const unchanged=()=>approved()&&canonical(p)===canonical(current().links)
  function earlier(){
    // A previous draft is never loaded or rebased implicitly. Key by the same project.
    const {id,revision}=key()
    for(let i=revision-1;i>=Math.max(1,revision-20);i--){
      const name=id+'/'+i
      try{
        const plan=memory.get(name)||JSON.parse(sessionStorage.getItem('oe-facility-draft/1/'+name))
        if(!plan)continue
        shape(plan)
        if(plan.nodes.length&&canonical(plan)!==canonical(current().links))return {plan:structuredClone(plan),revision:i}
      }catch{/* Malformed tab data cannot replace this project. */}
    }
  }
  function overview(tools){
    const v=current(),draft=saved()
    const open=btn('board',t('Facility network','Tesis ağı','Anlagennetz'),start,'')
    tools.prepend(open)
    const text=(plan,report)=>counts(plan)+' · '+(report.reason?words(report.reason==='source'?'citation':report.reason):
      fmt(report.total)+' '+unit()+' · '+cost(report.cents))
    if(approved()){
      const summary=ui('p','',t('Approved network','Onaylı ağ','Bestätigtes Netz')+' · r'+v.doc.revision+' · '+text(v.links,v.linkReport))
      summary.id='city-allocation-summary';root.append(summary)
    }
    const previous=!draft&&earlier()
    if(previous){
      const item=ui('section','desk-draft-strip',
        ui('strong','',t('Earlier draft','Önceki taslak','Früherer Entwurf')+' · r'+previous.revision+' · '+counts(previous.plan)),
        btn('prior-board',t('Compare in this revision','Bu sürümde karşılaştır','In dieser Revision vergleichen'),()=>{
          start()
          ask(t('Copy this earlier draft into the editor? Approval remains separate.',
            'Önceki taslak düzenleyiciye kopyalansın mı? Onay ayrı bir adımdır.',
            'Früheren Entwurf in den Editor kopieren? Bestätigung erfolgt separat.'),()=>{
              apply(()=>{p=previous.plan;selected=p.nodes[0]?.id})
          })
        }))
      item.id='city-prior-network';root.append(item)
    }
    if(draft&&canonical(draft)!==canonical(v.links)){
      const resume=btn('resume-board',t('Resume network','Ağa dön','Netz öffnen'),start,'')
      const item=ui('section','desk-draft-strip',ui('strong','',t('Draft','Taslak','Entwurf')+' · r'+v.doc.revision+' · '+text(draft,inspect(draft,context()))),resume)
      item.id='city-network-draft';root.append(item)
    }
  }
  // Show the active draft beside the allocation at the same city revision.
  // Selection goes through the regular editor. There is no second approval path.
  function reconcile(data){
    const entry=slot()
    const host=ui('div','eng-check')
    host.id='eng-allocation'
    const follow=(label,k,go)=>{
      const b=ui('button','secondary',label)
      b.id='eng-'+k;b.type='button'
      b.onclick=()=>{
        if(!current()||entry!==slot()||!host.isConnected)return
        start()
        requestAnimationFrame(()=>{
          if(!current()||entry!==slot()||!id('inspector'))return
          go()
        })
      }
      return b
    }
    const approvedText=t('Approved','Onaylı','Bestätigt')
    const draftText=t('Draft','Taslak','Entwurf')
    const score=r=>r?fmt(r.total)+' '+unit()+' · '+cost(r.cents):'—'
    const bar=ui('div','eng-totals')
    if(data.changed)bar.append(ui('span','',approvedText+' · '+score(data.prior)))
    bar.append(ui('strong','',(data.changed?draftText:approvedText)+' · '+score(data.current)))
    const delta=(n,display)=>n===null?'—':(n>0?'+':n<0?'−':'')+display(Math.abs(n))
    if(data.delta){
      const diff=ui('span','',t('Change','Fark','Differenz')+' · '+delta(data.delta.total,fmt)+' '+unit()+' · '+delta(data.delta.cents,cost))
      diff.id='eng-delta';bar.append(diff)
    }
    host.append(bar)
    if(data.reason){
      const issues=ui('div','eng-alerts')
      for(const [i,q] of data.issues.entries()){
        if(i===5)break
        issues.append(follow(reportIssue(q)+' ↗','fix-'+i,()=>{
          if(q.code==='stale'&&id('rebase'))id('rebase').focus()
          else if(q.id||q.field)jump(q)
          else id('role').focus()
        }))
      }
      host.append(issues)
      return host
    }
    const body=ui('details','eng-capacity')
    body.id='eng-capacity'
    body.append(ui('summary','',t('Facility loads and spare capacity','Tesis yükleri ve boş kapasite','Anlagenlast und freie Kapazität')+
      ' ('+unit()+')'))
    for(const n of data.stations){
      const b=follow('','station-'+n.id,()=>focusStation(n.id,'value'))
      b.append(ui('strong','',n.id+' · '+n.name),ui('span','',words(n.material)+' · '+fmt(n.input)+' / '+fmt(n.limit)),
        ui('span','',t('Free','Boş','Frei')+' '+fmt(n.spare)))
      if(data.comparable)b.append(ui('span','',t('Change','Fark','Differenz')+' '+delta(n.delta,fmt)))
      body.append(b)
    }
    host.append(body)
    return host
  }
  function revoke(){
    if(review){apiDesk({op:'cancel',ticket:review.ticket}).catch(()=>{});review=null}
  }
  function leave(){
    revoke();diagram?.stop();diagram=null;dialog?.remove();dialog=null
    delete root.dataset.network
  }
  function start(){
    const v=current()
    leave()
    if(owner!==slot()){
      owner=slot();undo=[];redo=[];group=''
      pos={};view={scale:0};disabledStorage=false
      try{
        const old=JSON.parse(sessionStorage.getItem(store('layout')))
        if(old&&old.pos&&typeof old.pos==='object'){
          pos=old.pos;view.focus=old.focus===true
          if(Number.isFinite(old.scale)&&(old.scale===-1||old.scale>=.25&&old.scale<=1.6))view.scale=old.scale
        }
      }catch{}
    }
    const restored=saved()
    p=restored||(approved()?structuredClone(v.links):v.links&&!v.linkReport.reason?lift(v.links,context()):empty(context()))
    selected=p.nodes.some(n=>n.id===selected)?selected:p.nodes[0]?.id
    navigate('board')
  }
  function notify(s,bad=false){
    const hint=id('notice')
    if(hint){hint.textContent=s;hint.dataset.bad=String(bad)}
  }
  function rerender(focus){
    const scroll=id('scroll'),x=scroll?.scrollLeft,y=scroll?.scrollTop
    draw(false)
    const next=id('scroll')
    if(next){next.scrollLeft=x||0;next.scrollTop=y||0}
    if(focus)id(focus)?.focus({preventScroll:true})
  }
  function apply(change,k='',focus=''){
    const prior=structuredClone(p)
    if(!k)savePositions(prior)
    change()
    const schema=schemaFor(p.nodes)
    if(schema!==p.schema){
      p.schema=schema
      if(!outdated(prior,context()))p.basis=basisFor(p,context())
      if(schema!==multiVersion)for(const n of p.nodes)delete n.feedRef
    }
    try{shape(p)}catch(e){p=prior;rerender();notify(words(e.message),true);return}
    if(canonical(prior)===canonical(p))return
    if(!k||k!==group){
      undo.push(prior)
      if(undo.length>32)undo.shift()
    }
    group=k;redo=[];revoke();persist()
    if(!k&&canonical(prior.nodes.map(n=>n.id))!==canonical(p.nodes.map(n=>n.id)))delete view.previous
    if(k){notify('');refresh()}else{rerender(focus);remember()}
  }
  function travel(back){
    const src=back?undo:redo,dst=back?redo:undo
    if(!src.length)return
    const next=src.pop(),before=positions.get(next)
    if(canonical(next.nodes.map(n=>n.id))!==canonical(p.nodes.map(n=>n.id))){
      savePositions(p)
      pos=before?.pos??{}
      view={scale:before?.scale??0}
    }
    revoke();group='';dst.push(p);p=next;persist();rerender(back?'undo':'redo')
    remember()
  }
  function focusStation(node,k){
    if(!k?.startsWith('edge-'))diagram.anchor(node)
    selected=node;panel();diagram.mark(selected,k?.startsWith('edge-')?Number(k.slice(5)):undefined)
    const field=k&&id(k)
    if(field){field.focus();field.scrollIntoView({block:'nearest'})}
    else if(window.innerWidth<=900)id('inspector').scrollIntoView({block:'nearest'})
  }
  function join(from,to,output='out'){
    const why=compatible(p,from,to,null,output)
    if(why){notify(from+' → '+to+' · '+words(why),true);return}
    const node=p.nodes.find(n=>n.id===from),row=result.rows[from]
    const port=result.ports?.[from]?.[output]
    const left=port?port.target-port.assigned:(node.role==='source'?row.limit:row.input)-row.output
    const edge=route(from,to,left>0&&Number.isSafeInteger(left)?tonnes(left):'',output)
    selected=from
    apply(()=>p.edges.push(edge))
    focusStation(from,'edge-'+(p.edges.length-1))
    notify(from+' → '+to+' · '+(edge.tonnes?edge.tonnes+' '+unit():words('amount')))
  }
  function reroute(i,to){
    const edge=p.edges[i]
    if(to===edge.to)return
    const why=compatible(p,edge.from,to,edge)
    if(why){notify(edge.from+' → '+to+' · '+words(why),true);return}
    selected=edge.from
    apply(()=>{edge.to=to},'','to-'+i)
    diagram.locate(i)
  }
  function add(){
    if(p.nodes.length>=MAX_NODES)return notify(words('size'),true)
    const role=id('role').value,material=id('material').value
    selected=[...'ABCDEFGHIJKLMNOPQRSTUVWX'].find(k=>!p.nodes.some(n=>n.id===k))
    apply(()=>p.nodes.push(facility(selected,role,material,words(role)+' '+selected)))
    id('node-'+selected)?.scrollIntoView({block:'nearest',inline:'nearest'})
    focusStation(selected,'name')
  }
  function ask(label,fn){
    const back=document.activeElement
    const close=()=>{dialog.close();dialog.remove();dialog=null;back?.focus()}
    dialog=ui('dialog','fb-confirm',ui('strong','',label),tag('row',
      action('cancel',t('Cancel','İptal','Abbrechen'),close),
      action('continue',t('Continue','Devam et','Weiter'),()=>{close();fn()},'')))
    dialog.setAttribute('aria-label',label)
    dialog.oncancel=e=>{e.preventDefault();close()}
    root.append(dialog);dialog.showModal()
  }
  function field(k,label,obj,name,max=17,items=null,after=null){
    const input=named(ui(items?'select':'input',''),k)
    if(items)for(const [v,s] of items)input.add(new Option(s,v))
    else{input.type='text';input.maxLength=max;input.autocomplete='off';if(max===17)input.inputMode='decimal'}
    input.value=obj[name]
    input[items?'onchange':'oninput']=()=>{
      const value=input.value
      apply(()=>{obj[name]=value;after?.()},items?'':k,items?k:'')
    }
    input.onblur=()=>{group=''}
    return ui('label','fb-field',label,input)
  }
  function menu(k,label,items,onchange){
    const input=named(ui('select',''),k)
    for(const [v,s] of items)input.add(new Option(s,v))
    input.setAttribute('aria-label',label)
    input.onchange=()=>onchange(input.value)
    return input
  }
  function panel(){
    const pane=id('inspector')
    pane.replaceChildren()
    const n=p.nodes.find(n=>n.id===selected)
    if(!n){
      pane.append(ui('strong','',words('pair')),ui('span','',t('Start with the example or add a node.','Örneği aç veya bir düğüm ekle.','Beispiel öffnen oder Knoten hinzufügen.')))
      return
    }
    const pick=menu('pick',t('Station','Tesis','Anlage'),p.nodes.map(m=>[m.id,m.id+' · '+(m.name||words(m.role))]),k=>{
      focusStation(k);id('node-'+k).scrollIntoView({block:'nearest',inline:'nearest'});id('pick').focus({preventScroll:true})
    })
    pick.value=selected
    const attached=p.edges.filter(e=>e.from===selected||e.to===selected)
    const split=n.role==='separator'
    const kind=field('kind',split?t('Feed material','Giriş malzemesi','Eingangsmaterial'):t('Material','Malzeme','Material'),
      n,'material',0,(split?feeds:materials).map(k=>[k,words(k)]),()=>{
        if(split)n.outputs=facility(n.id,n.role,n.material).outputs
        delete n.feedRef
      })
    kind.lastChild.disabled=!!attached.length
    pane.append(tag('line',ui('strong','',selected+' · '+words(n.role)),action('remove',t('Remove','Kaldır','Entfernen'),()=>{
      ask(selected+' · '+t('Remove node and all incident links?','Düğüm ve tüm bağlı hatlar kaldırılsın mı?','Knoten und zugehörige Verbindungen entfernen?')+' ('+attached.length+')',()=>{
        apply(()=>{p.edges=p.edges.filter(e=>!attached.includes(e));p.nodes=p.nodes.filter(v=>v!==n)})
      })
    })),pick,field('name',t('Name','Ad','Name'),n,'name',100),kind)
    if(attached.length&&!split)pane.append(ui('small','',t('Disconnect to change material.','Tür değişikliği için önce bağlantıları ayır.','Für Materialwechsel Verbindungen trennen.')))
    const source=n.role==='source'
    pane.append(tag('pair',field('value',source?t('Supply','Miktar','Menge'):t('Limit','Kapasite','Kapazität')+' · '+unit(),n,'value',17,null,()=>{delete n.feedRef;if(id('feed-tag'))id('feed-tag').hidden=true}),
      source?field('unit',t('Unit','Birim','Einheit'),n,'unit',0,[['t/y',unit()],['kg/d',t('kg/day','kg/gün','kg/Tag')]],()=>{n.value='';delete n.feedRef}):
        n.role==='receiver'?field('rate','EUR/t',n,'rate'):ui('span','')))
    if(source&&!n.feedRef){
      const swap=action('convert',t('Convert exactly','Tam değeri dönüştür','Exakt umrechnen'),()=>{
        const converted=convertSupply(n,p.days)
        if(!converted){notify(t('No exact conversion. Check days and precision.','Tam dönüşüm yapılamıyor. Gün ve hassasiyeti kontrol et.','Keine exakte Umrechnung. Tage und Genauigkeit prüfen.'),true);return}
        apply(()=>Object.assign(n,converted),'','convert')
      })
      pane.append(swap,ui('small','',t('Changing unit manually clears the amount. Undo restores it.',
        'Birimi elle değiştirirsen miktar temizlenir. Geri al ile geri getirebilirsin.',
        'Manueller Einheitenwechsel leert den Wert. Rückgängig stellt ihn wieder her.')))
    }
    if(source&&p.schema===multiVersion&&n.material==='mixed'){
      const feed=takeoff(context()),used=p.nodes.find(x=>x!==n&&x.feedRef)
      if(n.feedRef)pane.append(named(ui('small','',t('Linked to sorting input','Ayırma girdisine bağlı','Mit Sortierzulauf verknüpft')),'feed-tag'))
      if(feed&&!used){
        const label=t('Use sorting feed','Ayırma beslemesini al','Sortierzulauf übernehmen')+' · '+feed+' '+unit()
        pane.append(action('takeoff',label,()=>ask(t('Use the full sorting feed once? Reconcile all other sources.',
          'Ayırma beslemesinin tamamı bir kez alınsın mı? Diğer kaynakların çakışmadığını denetle.',
          'Gesamten Sortierzulauf einmal verwenden? Weitere Quellen abgleichen.'),()=>{
          apply(()=>{n.value=feed;n.unit='t/y';n.feedRef='flow.feed'},'','value')
        })))
      }
    }
    pane.append(named(tag('balance'),'balance'))
    if(split){
      const list=tag('fractions',ui('strong','',t('Declared outputs','Beyan edilen çıkışlar','Deklarierte Ausgänge')+' · '+unit()))
      for(const [i,port] of n.outputs.entries()){
        const label=(i+1)+' · '+words(port.material)
        const item=tag('fraction',field('port-'+port.id,label,port,'tonnes'),named(ui('small',''),'used-'+port.id))
        item.dataset.material=port.material;list.append(item)
      }
      pane.append(list)
    }
    if(n.role!=='receiver'){
      for(const port of outlets(n)){
        const suffix=split?'-'+port.id:''
        const possible=p.nodes.filter(m=>!compatible(p,n.id,m.id,null,port.id))
        const label=words(port.material)
        const to=menu('target'+suffix,t('Target','Hedef','Ziel')+' · '+label,possible.map(m=>[m.id,m.id+' · '+m.name]),()=>{})
        const link=action('connect'+suffix,t('Connect','Bağla','Verbinden'),()=>join(selected,to.value,port.id))
        if(possible.length)pane.append(tag('pair',split?ui('label','fb-field',label,to):to,link))
        else if(!split||!p.edges.some(e=>e.from===n.id&&e.output===port.id))
          pane.append(ui('small','',label+' · '+t('No free compatible input.','Başka uygun giriş yok.','Kein freier passender Eingang.')))
      }
    }
    for(const edge of attached){
      const i=p.edges.indexOf(edge)
      const options=p.nodes.filter(m=>!compatible(p,edge.from,m.id,edge))
      const to=menu('to-'+i,t('Reroute','Yönlendir','Umleiten')+' '+edge.from+' → '+edge.to,
        options.map(m=>[m.id,'→ '+m.id]),k=>reroute(i,k))
      to.value=edge.to
      const cut=action('cut-'+i,'×',()=>{apply(()=>p.edges.splice(i,1),'','node-'+selected)})
      cut.title=t('Disconnect','Bağı kes','Trennen')+' '+edge.from+' → '+edge.to;cut.setAttribute('aria-label',cut.title)
      const name=edge.from+' → '+edge.to+(edge.output==='out'?'':' · '+words(edge.output))
      const amount=field('edge-'+i,name+' · '+unit(),edge,'tonnes')
      amount.lastChild.onfocus=()=>diagram.mark(selected,i)
      pane.append(tag('edge',amount,to,cut))
    }
    if(result){balance();highlight()}
  }
  function balance(){
    const row=result.rows[selected],box=id('balance')
    if(!row||!box)return
    for(const [k,port] of Object.entries(result.ports?.[selected]||{})){
      const target=id('used-'+k)
      if(!target)continue
      const remaining=port.target===null?null:port.target-port.assigned
      target.dataset.bad=String(remaining!==0)
      target.textContent=(remaining===0?'✓ ':remaining===null?'':remaining>0?'+':'')+
        (remaining===0?t('Assigned','Tamam','Zugewiesen'):fmt(remaining)+' '+unit()+' '+t('left','kalan','übrig'))
    }
    box.textContent=words('in')+' '+fmt(row.input)+'  ·  '+words('out')+' '+fmt(row.output)+' '+unit()
  }
  function reportIssue(q){
    const port=q.field.startsWith('port-')?words(q.field.slice(5))+' · ':''
    return (q.id?q.id+' · ':'')+port+words(q.code==='source'?'citation':q.code)+(q.grams?' · '+fmt(q.grams)+' '+unit():'')
  }
  function jump(q){
    if(q.id)focusStation(q.id,q.field||'pick')
    else if(q.field)id(q.field)?.focus()
  }
  function refresh(){
    result=inspect(p,context())
    const changed=!unchanged(),n=result.issues.length
    root.dataset.network=review?'review':n?'blocked':!changed?'approved':'draft'
    const caption=review?t('In review','İncelemede','In Prüfung'):!changed&&!n?t('Approved','Onaylı','Bestätigt'):t('Draft','Taslak','Entwurf')
    id('flag').textContent=caption+' · '+counts(p)
    id('total').textContent=(result.issues.some(q=>['value','range','days','stale','feedChanged'].includes(q.code))?'—':fmt(result.total))+' '+unit()
    id('terminal').textContent=(result.issues.some(q=>['range','amount','stale','feedChanged'].includes(q.code))?'—':fmt(result.terminal))+' '+unit()
    id('cost').textContent=cost(result.cents)
    id('undo').disabled=!undo.length;id('redo').disabled=!redo.length
    id('add').disabled=p.nodes.length>=MAX_NODES
    const preview=document.getElementById('city-board-review')
    preview.disabled=!!n||!changed;preview.hidden=!!review
    document.getElementById('city-board-confirm').hidden=!review
    id('inspect').hidden=!review
    if(review){
      const prior=current().linkReport
      const before=prior&&!prior.reason?(approved()?cost(prior.cents):cost(Math.round(prior.costs.selection*100))):'—'
      id('comparison').textContent=t('Receiving fees','Alım bedelleri','Annahmekosten')+' · '+before+' → '+cost(result.cents)
    }
    const problems=id('problems')
    problems.hidden=!n
    problems.replaceChildren()
    if(n){
      problems.append(ui('summary','',t('All input checks','Tüm girdi uyarıları','Alle Eingabehinweise')+' · '+n))
      for(const [i,q] of result.issues.entries()){
        problems.append(action('problem-'+i,reportIssue(q)+' ↗',()=>{
          if(q.code==='stale')id('rebase')?.focus()
          else if(q.code==='supply')focusStation(p.nodes.find(m=>m.role==='source')?.id,'value')
          else if(!q.id&&!q.field)id('role').focus()
          else jump(q)
        }))
      }
    }
    id('ribbons').disabled=!!n
    id('status').dataset.bad=String(n>0)
    id('status').replaceChildren()
    const issue=result.issues[0]
    if(n){
      const first=action('issue',reportIssue(issue)+' ↗',()=>jump(issue))
      id('status').append(first)
      if(n>1)id('status').append(ui('small','',' +'+(n-1)))
    }else id('status').textContent=review?t('Mass verified by the city.','Şehir hesabı dengeyi doğruladı.','Stadtbilanz bestätigt.'):
      t('Mass balanced','Kütle dengede','Bilanz ausgeglichen')
    if(disabledStorage)id('storage').textContent=t('Tab storage unavailable.','Sekme kaydı kullanılamıyor.','Tab-Speicher nicht verfügbar.')
    id('table').replaceChildren()
    for(const [i,e] of p.edges.entries()){
      const n=p.nodes.find(x=>x.id===e.from)
      const target=p.nodes.find(x=>x.id===e.to)
      const row=action('flow-'+i,'',()=>{focusStation(e.from,'edge-'+i);diagram.locate(i)},'fb-flow')
      const amount=Number(e.tonnes.replace(',','.'))
      const bar=ui('span','fb-meter')
      bar.style.width=(!result.reason&&result.total?Math.min(100,amount*1e8/result.total):0)+'%'
      row.append(ui('span','',e.from+' · '+n.name+' → '+e.to+' · '+target.name),ui('span','',words(e.output==='out'?n.material:e.output)),
        ui('strong','',(e.tonnes||'—')+' '+unit()),bar)
      row.setAttribute('aria-label',p.year+' · '+row.textContent)
      row.onfocus=()=>diagram.mark(selected,i)
      row.onblur=()=>diagram.mark(selected)
      id('table').append(row)
    }
    if(id('pick'))for(const opt of id('pick').options){
      const node=p.nodes.find(m=>m.id===opt.value);opt.textContent=node.id+' · '+(node.name||words(node.role))
    }
    const active=document.activeElement?.id||''
    diagram.refresh(result);diagram.mark(selected,active.startsWith('fb-edge-')?Number(active.slice(8)):undefined);balance()
    const valid=!result.reason
    const rest=valid?Math.max(0,context().generated-result.total/1e6):null
    id('coverage').textContent=valid?
      (result.total/1e4/context().generated).toLocaleString(language(),{maximumFractionDigits:3})+'% · '+
      rest.toLocaleString(language(),{maximumFractionDigits:6})+' '+unit()+' '+t('outside this network','bu ağın dışında','außerhalb dieses Netzes'):'—'
    id('material-totals').replaceChildren()
    if(valid){
      const masses=new Map()
      for(const n of p.nodes.filter(n=>n.role==='receiver'))masses.set(n.material,(masses.get(n.material)||0)+result.rows[n.id].input)
      for(const [k,g] of masses){
        const item=ui('span','fb-material',words(k)+' · '+fmt(g)+' '+unit())
        item.dataset.material=k;id('material-totals').append(item)
      }
    }
    highlight()
  }
  function highlight(){
    for(const el of id('inspector').querySelectorAll('input'))el.setAttribute('aria-invalid',String(result.issues.some(q=>q.id===selected&&'fb-'+q.field===el.id)))
  }

  async function preview(){
    const expected=canonical(p),ref=owner,plan=structuredClone(p)
    if(result.reason||unchanged()||review||ref!==slot())throw Error('conflict')
    const item=await apiDesk({op:'link-preview',...key(),plan})
    const view=item.view
    if(!current()||ref!==slot()||!id('status')||canonical(p)!==expected||view.doc.id!==key().id||
       view.doc.revision!==key().revision+1||view.linkReport.reason||canonical(view.links)!==expected||
       view.linkReport.cents!==result.cents||view.linkReport.terminal!==result.total||
       canonical(view.linkReport.ports)!==canonical(result.ports)){
      await apiDesk({op:'cancel',ticket:item.ticket})
      throw Error('conflict')
    }
    review={input:expected,ticket:item.ticket}
    refresh();message('')
    requestAnimationFrame(()=>document.getElementById('city-board-confirm')?.focus())
  }
  async function confirm(){
    if(owner!==slot()||!review||review.input!==canonical(p))throw Error('conflict')
    const ticket=review.ticket
    review=null;refresh()
    const next=await apiDesk({op:'commit',ticket,confirm:true})
    forget()
    select(next)
    message(t('Network approved. Save a recovery file to keep it.','Ağ onaylandı. Kalıcı kopya için kurtarma dosyasını indir.','Netz bestätigt. Sicherung herunterladen.'))
  }
  function render(){
    diagram?.stop()
    if(!id('css')){
      const sheet=named(ui('link',''),'css');sheet.rel='stylesheet';sheet.href='/facility_board.css'
      document.head.append(sheet)
    }
    const v=current(),ctx=context()
    if(!p.nodes.some(n=>n.id===selected))selected=p.nodes[0]?.id
    pos=layout(p,pos)

    diagram=scene({p,ui,t,action,fmt,words,pos,view,select:focusStation,choose:i=>focusStation(p.edges[i].from,'edge-'+i),
      link:join,reroute,notify,remember})
    const home=document.getElementById('city-home')
    const back=btn('board-back',t('← Project','← Proje','← Projekt'),()=>navigate('project'))
    const checking=btn('board-review',t('Review network','Ağı incele','Netz prüfen'),preview,'')
    const approve=btn('board-confirm',t('Confirm revision','Sürümü onayla','Revision bestätigen'),confirm,'')
    const bar=tag('line',tag('row',back,home),ui('strong','',v.doc.title+' · '+v.doc.id.slice(-8)+'  /  '+ctx.year+'  ·  r'+ctx.revision+'  ·  '+ctx.generated.toLocaleString(language())+' '+unit()))
    const head=tag('line',title(t('Facility network','Tesis ağı','Anlagennetz')),tag('row',
      action('undo',t('↶ Undo','↶ Geri al','↶ Zurück'),()=>travel(true)),
      action('redo',t('↷ Redo','↷ Yinele','↷ Vor'),()=>travel(false)),checking,approve))
    const kpi=(k,label)=>tag('kpi',ui('span','',label),named(ui('strong',''),k))
    const notifyRegion=named(tag('notice'),'notice');notifyRegion.role='status'
    const badge=named(tag('status'),'status');badge.role='status'
    const figures=tag('figures',tag('caption',named(ui('strong',''),'flag'),badge),
      kpi('total',t('Source mass','Kaynak miktarı','Quellmenge')),
      kpi('terminal',t('Received','Alıcılara ulaşan','Angekommen')),
      kpi('cost',t('Receiving fees','Alım bedeli','Annahmekosten')))
    const label=t('Add a node','Düğüm ekle','Knoten hinzufügen')
    const role=menu('role',label,roles.map(k=>[k,words(k)]),()=>{
      const old=material.value,split=role.value==='separator'
      material.replaceChildren(...(split?feeds:materials).map(k=>new Option(words(k),k)))
      if(!split)material.value=old
    })
    const material=menu('material',t('Material','Malzeme','Material'),materials.map(k=>[k,words(k)]),()=>{})
    const addButton=action('add',t('+ Add','+ Ekle','+ Hinzufügen'),add)
    addButton.title=label
    const addTools=tag('add',role,material,addButton)
    if(!v.links&&(!p.nodes.length||p.origin==='SYNTHETIC'&&p.nodes.length<MAX_NODES)){
      const dense=action('dense',t('Try 24 / 64','24 / 64 dene','24 / 64 testen'),()=>ask(
        t('Replace this draft with a synthetic 24-node, 64-route example? Undo restores your inputs.',
          'Taslak yerine 24 düğümlü ve 64 hatlı sentetik örnek açılsın mı? Geri al ile girdileri geri getirebilirsin.',
          'Entwurf durch Beispiel mit 24 Knoten und 64 Verbindungen ersetzen? Eingaben sind wiederherstellbar.'),()=>{
          apply(()=>{p=denseExample(ctx);selected='I';view={scale:-1};pos={}})
          remember()
        }))
      dense.title=t('Synthetic network','Sentetik tesis ağı','Beispielnetz')
      addTools.append(dense)
    }
    const switcher=action('ribbons',t('Mass flow','Kütle akışı','Massenstrom'),toggleFlow)
    switcher.setAttribute('aria-pressed','false')
    checking.before(switcher)
    const controls=tag('toolbar',addTools,diagram.tools)
    const guide=tag('guide',diagram.desc,notifyRegion)
    const sidebar=named(tag('inspect'),'inspector')
    const work=tag('work',tag('canvas',controls,diagram.trace,guide,diagram.scroll),sidebar)
    const tools=tag('row')
    if(!p.nodes.length&&!v.links)tools.append(action('example',t('Load seven nodes','Yedi düğümlü örneği aç','Sieben Knoten laden'),()=>{
      apply(()=>{p=example(ctx);selected='D'})
    },''))
    if(!p.nodes.length&&!v.links)tools.prepend(action('multi',t('Try a separator','Ayırma örneğini aç','Sortierung testen'),()=>{
      apply(()=>{p=separationExample(ctx);selected='D'})
    },''))
    if(outdated(p,ctx))tools.append(action('rebase',t('Review against current city','Güncel şehirle incele','Mit aktueller Stadt prüfen'),()=>{
      ask(p.year+' → '+ctx.year+' · '+words('stale'),()=>apply(()=>{p.year=ctx.year;p.basis=basisFor(p,ctx)}))
    }))
    const comparison=ui('strong','')
    const inspectBox=named(tag('review',ui('strong','',t('Confirm this network as the city’s allocation?','Şehrin tahsisi bu ağ ile güncellensin mi?','Netz als Zuweisung übernehmen?')+'  r'+ctx.revision+' → r'+(ctx.revision+1)),
      ui('span','',t('Replaces the previous allocation. Only declared receiver fees count.','Önceki tahsisin yerini alır. Yalnızca beyan edilen alım bedelleri dahildir.','Ersetzt die bisherige Zuweisung. Nur deklarierte Annahmekosten.')),
      named(comparison,'comparison'),action('dismiss',t('Back to draft','Taslağa dön','Zum Entwurf'),()=>{revoke();refresh()})),'inspect')
    const settings=tag('settings',field('days',t('Operating days','Çalışma günü','Betriebstage')+' ≤ '+ctx.days,p,'days'),
      field('origin',t('Origin','Veri türü','Herkunft'),p,'origin',0,[['SYNTHETIC',t('Synthetic','Sentetik','Synthetisch')],['ASSUMPTION',t('Assumption','Varsayım','Annahme')]]),
      field('source',t('Data source','Veri kaynağı','Datenquelle'),p,'source',100))
    const caveat=tag('foot',ui('span','',t('Subset of city waste. Transfers preserve material. Receiving fees only. No process yields or suitability checks.',
      'Şehir atığının bir alt kümesi. Aktarma malzemeyi değiştirmez. Yalnızca alım bedelleri dahildir. Proses verimi ve tesis uygunluğu değerlendirilmez.',
      'Teilmenge des Stadtaufkommens. Material bleibt beim Umschlag erhalten. Nur Annahmekosten. Keine Prozessausbeute oder Eignungsprüfung.')),
      named(ui('span',''),'storage'),action('discard',t('Discard draft','Taslağı bırak','Entwurf verwerfen'),()=>{
        ask(t('Discard all network edits?','Tüm ağ düzenlemeleri bırakılsın mı?','Alle Netzänderungen verwerfen?'),()=>{
          forget();owner=null;start()
        })
      }))
    const ledger=tag('ledger',tag('line',ui('strong','',t('Share of city mass','Şehirdeki pay','Anteil der Stadtmenge')),
      named(ui('span',''),'coverage')),named(tag('row'),'material-totals'),
      ui('small','',t('Receiving totals by material. Keep transfers and separate studies out of the city total.',
      'Malzemeye göre alıcı toplamları. Aktarmalar ve ayrı çalışmalar şehir toplamına eklenmez.',
      'Annahme je Material. Umschläge und separate Studien nicht zum Stadtaufkommen addieren.')))
    const problems=named(ui('details','fb-problems'),'problems')
    const flowSlot=tag('flow-area')
    flowSlot.hidden=true
    function closeFlow(){
      flowSlot.replaceChildren()
      flowSlot.hidden=true;work.hidden=false;settings.hidden=false
      switcher.setAttribute('aria-pressed','false')
      switcher.focus()
    }
    function toggleFlow(){
      if(!flowSlot.hidden){closeFlow();return}
      if(result.reason)return
      const content=flowBalance({ui,t,words,fmt,unit,plan:p,ctx,back:closeFlow,edit:i=>{
        closeFlow()
        id('reset-routes').click()
        focusStation(p.edges[i].from,'edge-'+i)
        diagram.locate(i)
        id('edge-'+i).scrollIntoView({block:'nearest'})
      }})
      flowSlot.replaceChildren(content)
      flowSlot.hidden=false;work.hidden=true;settings.hidden=true
      switcher.setAttribute('aria-pressed','true')
      document.getElementById('mass-back').focus({preventScroll:true})
    }
    root.append(tag('wrap',bar,head,figures,inspectBox,problems,tools,flowSlot,work,ledger,settings,
      tag('line',ui('h2','',t('Route quantities','Hat miktarları','Verbindungsmengen')+' · '+p.year),
        ui('small','',t('Select a row to edit','Düzenlemek için satırı seç','Zeile zum Bearbeiten wählen'))),
      named(tag('table'),'table'),caveat))
    if(v.links&&!approved())tools.append(ui('small','',v.linkReport.reason?words('stale'):
      t('From the approved allocation. Check unspecified materials and any missing capacity.','Onaylı tahsisten aktarıldı. Belirsiz malzeme türlerini ve eksik kapasiteyi kontrol et.','Aus bestätigter Zuweisung. Unbestimmte Materialien und fehlende Kapazitäten prüfen.')))
    result=null;panel();refresh()
  }
  function openScenario(source){
    const next=structuredClone(source),ctx=context()
    if(current().links||saved()||next.year===ctx.year)throw Error('conflict')
    next.year=ctx.year;next.basis=basisFor(next,ctx)
    shape(next)
    start()
    apply(()=>{p=next;selected=next.nodes[0].id})
    notify(t('Copied inputs only. Check operating days, flows and tariffs before approval.',
      'Girdiler kopyalandı. Onaydan önce çalışma gününü, hatları ve tarifeleri incele.',
      'Eingaben kopiert. Vor Bestätigung Tage, Mengen und Preise prüfen.'))
  }
  return {overview,render,leave,draft:saved,reconcile,openScenario}
}
