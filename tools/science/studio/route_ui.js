/** Local project tab. Review comes only from the city adapter, never from form estimates. */
export function routingUI({root,ui,el,btn,pair,box,h,p,small,row,title,number,tr,dt,caption,
  unit,cityKeys,versionId,short,current,key,stage,apiDesk,message,go,provenance,makeTable}){
  const drafts=new Map()
  const tag=i=>'ABCDEF'[i]
  const gates=['mode','share','capacity','days','km','fee','yield','onward']
  const common=['capacity','days','rate','freight','priceYear','source']
  const perOpen=()=>tr('t/operating day','t/çalışma günü','t/Betriebstag')
  const knownOnly=()=>tr('Known flows only','Yalnızca bilinen akışlar','Nur bekannte Mengen')
  const allToSite=()=>tr('If all unresolved waste goes to disposal','Belirsiz yükün tamamı bertarafa giderse','Falls alle offenen Mengen zur Deponie gehen')
  const blank=keys=>Object.fromEntries(keys.map(k=>[k,'']))
  const text=k=>({
    entry:tr('Route city waste','Şehir atığını yönlendir','Stoffströme planen'),
    mode:tr('Mixed waste intake','Karışık atık kabulü','Annahme von Mischabfall'),
    share:tr('Feed share','Girdi payı','Anteil')+' · %',
    capacity:tr('Capacity','Kapasite','Kapazität')+' · '+dt(),
    days:tr('Operating days/year','Çalışma günü/yıl','Betriebstage/Jahr'),
    km:tr('City to gate','Şehirden tesise','Stadt bis Anlage')+' · km',
    fee:tr('Intake & processing','Kabul ve işlem','Annahme und Betrieb')+' · EUR/t',
    yield:tr('Product yield','Ürün verimi','Produktausbeute')+' · %',
    onward:tr('To disposal','Bertarafa taşıma','Zur Deponie')+' · km',
    common:tr('Shared disposal','Ortak bertaraf','Gemeinsame Deponie'),
    freight:tr('Haul rate','Taşıma ücreti','Frachtrate')+' · EUR/(t·km)',
    rate:tr('Disposal fee','Bertaraf ücreti','Deponiegebühr')+' · EUR/t',
    priceYear:tr('Price year','Fiyat yılı','Preisjahr'),
    source:tr('Network data source','Ağ verilerinin kaynağı','Quelle der Netzdaten'),
    sort:tr('Sort','Ayırma','Sortierung'),transfer:tr('Transfer to disposal','Bertarafa aktarım','Umschlag zur Deponie'),
    unknown:tr('Unknown outlet','Çıkış belirsiz','Verbleib offen'),
    reject:tr('Not accepted','Kabul edilmez','Keine Annahme'),
    product:tr('Product potential','Ürün potansiyeli','Produktpotenzial'),
    residue:tr('To disposal','Bertarafa giden','Zur Deponie'),
    open:tr('Unresolved','Çözümlenmemiş','Ungeklärt'),
    load:tr('Generated wet waste','Oluşan yaş atık','Feuchtes Aufkommen'),
    duty:tr('Per operating day','Çalışma günü başına','Je Betriebstag'),
    margin:tr('Spare capacity','Boş kapasite','Freie Kapazität'),
    gap:tr('Shortfall','Kapasite açığı','Fehlmenge'),
    total:tr('Annual gross cost','Yıllık brüt gider','Jahresbruttokosten'),
    first:tr('First overload','İlk kapasite aşımı','Erste Überlastung'),
    empty:tr('No load','Yük yok','Keine Last'),
    ok:tr('Within limits','Sınırlar içinde','Innerhalb der Grenzen'),
    over:tr('Over capacity','Kapasite aşıldı','Überlastet'),
    unresolved:tr('Outlet required','Çıkış gerekli','Ziel fehlt')
  })[k]??k
  const boundary=()=>tr('All generated wet waste, before any diversion. Separate from the city balance and the two-site grid.',
    'Kaynak, yönlendirme öncesi oluşan yaş atığın tamamı. Şehir dengesi ve iki tesisli tarama ayrı senaryolardır.',
    'Gesamtes feuchtes Aufkommen vor der Aufteilung. Stadtbilanz und Zwei-Anlagen-Vergleich sind separate Szenarien.')
  const details=(name,...kids)=>ui('details','route-more',el('summary',name),...kids)
  const fmt=x=>x==null?'—':x!==0&&Math.abs(x)<1e-4?
    x.toLocaleString(document.documentElement.lang,{maximumSignificantDigits:5}):number(x)
  function start(v){
    const id=versionId(v)
    if(!drafts.has(id)){
      const config=structuredClone(v.routing??{version:1,kind:'declared',...blank(common),
        sites:Array.from({length:3},()=>blank(gates))})
      drafts.set(id,{config,fields:{...v.fields,note:''},expert:false})
    }
    go('routes')
  }
  function sample(d){
    d.config={version:1,kind:'synthetic',source:'Synthetic A/B/C · 50/30/20',days:'365',
      rate:'20',capacity:'80',priceYear:'2031',freight:'0.1',
      sites:['50','30','20'].map((share,i)=>({share,mode:i===2?'transfer':'sort',days:'365',
        capacity:['60','40','20'][i],km:String(10*(i+1)),fee:'10',yield:['40','20',''][i],onward:'5'}))}
    go('routes')
  }
  function editor(){
    const v=current(),id=versionId(v),draft=drafts.get(id)
    const {config:r,fields,expert}=draft
    const area=ui('div','route-editor')
    const allocation=el('strong');allocation.id='route-share';allocation.setAttribute('role','status')
    function total(){
      const values=r.sites.map(s=>s.share.trim().replace(',','.'))
      const sum=values.every(s=>/^(?:\d{1,7}(?:\.\d{1,6})?|\.\d{1,6})$/.test(s))?
        values.reduce((n,s)=>n+Math.round(Number(s)*1e6),0):null
      allocation.textContent=tr('Allocated','Ayrılan pay','Zugewiesen')+' · '+
        (sum===null?'—':(sum/1e6).toLocaleString(document.documentElement.lang,{maximumFractionDigits:6}))+' / 100 %'
      allocation.className=sum===100000000?'route-good':'route-bad'
    }
    function control(target,k,prefix=''){
      const city=target===fields,name=city?caption(k)+(unit(k)?' · '+unit(k):''):text(k)
      const choice=k==='mode',free=k==='note'||k==='source'
      const input=el(choice?'select':'input')
      input.id='route-'+prefix+k
      if(prefix)input.setAttribute('aria-label',name+' · '+tr('Gate ','Tesis ','Anlage ')+prefix[0])
      else if(!city)input.setAttribute('aria-label',name+' · '+text('common'))
      if(choice){
        input.append(new Option('—',''))
        for(const mode of ['sort','transfer','unknown','reject'])input.append(new Option(text(mode),mode))
      }else {
        input.type='text';input.inputMode=free?'text':'decimal'
        input.autocomplete='off'
      }
      input.value=target[k];input.required=k!=='note'
      const hint=small('');hint.id=input.id+'-hint'
      input.setAttribute('aria-describedby',hint.id)
      input.oninput=()=>{
        target[k]=input.value
        input.removeAttribute('aria-invalid');hint.textContent='';message('')
        if(k==='share')total()
        if(choice)toggle(target,prefix)
      }
      if(choice)input.onchange=input.oninput
      return ui('label',free||choice?'joint-wide':'',name,input,hint)
    }
    function toggle(site,prefix){
      for(const [k,off] of [['yield',site.mode!=='sort'],['onward',!['sort','transfer'].includes(site.mode)]]){
        const input=document.getElementById('route-'+prefix+k)
        input.disabled=off;input.required=!off;input.parentElement.hidden=off
      }
    }
    total()
    const top=box(el('div',short(v.doc)+' · '+provenance(r.kind),'eyebrow'),
      title(text('entry')),p(boundary()),row(el('strong',v.row.year+' · '+number(v.row.dailyGenerated)+' '+dt()),allocation))
    const mode=btn('route-mode',expert?tr('Guided','Rehberli','Geführt'):tr('Expert','Uzman','Experte'),
      ()=>{draft.expert=!expert;go('routes')})
    const actions=row(mode,btn('route-back',tr('Keep draft and return','Taslağı koru ve dön','Entwurf behalten und zurück'),()=>go('project')))
    if(!v.routing&&r.kind==='declared'&&r.sites.length===3&&r.sites.every(s=>Object.values(s).every(x=>!x))&&common.every(k=>!r[k]))
      actions.prepend(btn('route-example',tr('Try synthetic 50 / 30 / 20','Sentetik 50 / 30 / 20 örneğini dene','Beispiel 50 / 30 / 20 laden'),()=>sample(draft),''))
    top.append(actions)
    const city=details(tr('1 · Change city demand','1 · Şehir yükünü değiştir','1 · Aufkommen ändern'),
      p(tr('Give a source when changing demand.','Yükü değiştirirsen kaynak belirt.','Bei Änderungen Quelle nennen.')),
      ui('div','joint-grid',...cityKeys.map(k=>control(fields,k))))
    city.open=expert||cityKeys.some(k=>k!=='note'&&v.fields[k]!==fields[k])
    top.append(city)
    if(!expert)top.append(p(tr('2 · Use one slot per physical gate. Choose a fate, enter every zero and assign exactly 100%. Use a decimal comma or point, up to six decimal places.',
      '2 · Her fiziksel tesisi bir kez gir. Çıkış türünü seç, sıfırları yaz ve tam %100 dağıt. Virgül veya nokta ile en çok altı ondalık basamak kullan.',
      '2 · Jede Anlage einmal eintragen. Verbleib wählen, Nullwerte angeben und genau 100 % zuweisen. Komma oder Punkt, bis zu sechs Nachkommastellen.')))
    const group=ui('div','route-grid')
    for(const [i,s] of r.sites.entries()){
      const prefix=tag(i)+'-'
      const panel=box(h(tr('Gate ','Tesis ','Anlage ')+tag(i)),ui('div','joint-grid',...gates.map(k=>control(s,k,prefix))))
      group.append(panel)
    }
    const more=row()
    if(r.sites.length<6)more.append(btn('route-add',tr('Add gate','Tesis ekle','Anlage hinzufügen'),()=>{
      r.sites.push(blank(gates));go('routes');requestAnimationFrame(()=>document.getElementById('route-'+tag(r.sites.length-1)+'-mode').focus())
    }))
    if(r.sites.length>3)more.append(btn('route-less',tr('Remove ','Kaldır ','Entfernen ')+tag(r.sites.length-1),()=>{
      r.sites.pop();go('routes')
    }))
    const end=box(h('3 · '+text('common')),p(tr('One limit for all rejects and transfers. Fees exclude haul and each other. Use 1–366 operating days. No product sales.',
      'Ayırma artıkları ve aktarmalar tek sınırı paylaşır. Ücretlere taşıma veya diğer işlem ücretlerini ekleme. 1–366 çalışma günü gir. Ürün satışı yok.',
      'Gemeinsame Grenze für Sortierreste und Umschlag. Gebühren ohne Fracht oder andere Gebühren. 1–366 Betriebstage. Keine Erlöse.')),
      ui('div','joint-grid',...common.map(k=>control(r,k))))
    const check=btn('route-preview',tr('Review routing','Dağılımı incele','Verteilung prüfen'),()=>{
      const {note,...values}=fields,next=structuredClone(r)
      for(const s of next.sites){
        if(s.mode!=='sort')s.yield=''
        if(!['sort','transfer'].includes(s.mode))s.onward=''
      }
      return stage({op:'route',...key(),fields:values,note,next})
    },'')
    area.append(top,group,more,end,ui('div','desk-row desk-controls',check,
      btn('route-discard',tr('Discard draft','Taslağı sil','Entwurf verwerfen'),()=>{drafts.delete(id);go('project')})))
    root.append(area)
    r.sites.forEach((s,i)=>toggle(s,tag(i)+'-'))
  }
  function error(code,field,why){
    const e=document.getElementById('route-'+field)
    if(!e)return false
    const msg=({
      shares:tr('Shares must total exactly 100%.','Payların toplamı tam %100 olmalı.','Anteile müssen genau 100 % ergeben.'),
      precision:tr('Use 0–1,000,000 and up to six decimals.','0–1.000.000 arasında en çok altı ondalık basamak gir.','0–1.000.000 mit bis zu sechs Dezimalstellen eingeben.'),
      material:tr('This gate cannot accept mixed waste. Set its share to zero or change the intake.','Bu tesis karışık atık almıyor. Payı sıfırla veya kabul türünü değiştir.','Kein Mischabfall. Anteil auf null setzen oder Annahme ändern.'),
      domain:tr('Check all years. Daily feed must be zero or 1e−9 to 1e6 t.','Tüm yılları denetle. Yük sıfır ya da 1e−9 ile 1e6 t/gün arasında olmalı.','Alle Jahre prüfen. Tagesmenge null oder 1e−9 bis 1e6 t.')
    })[code]??why
    if(e.closest('details'))e.closest('details').open=true
    e.setAttribute('aria-invalid','true')
    document.getElementById(e.id+'-hint').textContent=msg
    message(msg,true);e.focus();e.scrollIntoView({block:'center'})
    return true
  }
  async function download(op,name){
    const {data,sha256}=await apiDesk({op,...key()})
    const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))]))
    const a=el('a');a.href=url;a.download='OpenEnviro_Routing.'+name
    document.body.append(a);a.click();a.remove()
    setTimeout(()=>URL.revokeObjectURL(url),30000);message('SHA-256 · '+sha256)
  }
  function result(v,prior,approved){
    const r=v.routing,study=v.routeStudy
    const action=btn('route',drafts.has(versionId(v))?
      tr('Resume routing','Yönlendirmeye dön','Planung fortsetzen'):text('entry'),()=>start(v),'')
    if(!r)return box(row(action,el('strong',number(v.row.dailyGenerated)+' '+dt())),
      small(tr('Compare 3–6 gates and one shared disposal limit.','3–6 tesis ve ortak bertaraf sınırını incele.','3–6 Anlagen und gemeinsame Deponie prüfen.')))
    const y=study.design,old=prior?.routeStudy?.design,before=prior?.routing
    const name=id=>id==='common'?text('common'):id
    const uncertain=study.years.some(x=>x.unknown>0)
    const conditional=study.years.find(x=>x.ifAllDisposed?.margin<0)
    const first=study.years.find(x=>x.limits.length)
    const sharedLabel=text('common')
    const delta=(a,b)=>old&&a!==b?fmt(a)+' → '+fmt(b):fmt(b)
    const metric=(k,x,u)=>ui('div','route-stat',small(k),el('strong',x),small(u))
    const main=box(el('div',y.year+' · r'+v.doc.revision+' · '+provenance(r.kind),'eyebrow'),
      row(h(tr('Routing before treatment','İşlem öncesi yönlendirme','Verteilung vor Behandlung')),
        el('strong',text(y.status),y.status==='ok'?'route-good':'route-bad')))
    main.id='route-result'
    main.append(ui('div','route-stats',metric(text('load'),delta(old?.load,y.load),dt()),
      metric(uncertain?text('first')+' · '+knownOnly():text('first'),first?String(first.year):
        uncertain?tr('Undetermined','Belirsiz','Unklar'):tr('None','Yok','Keine'),first?
        first.limits.map(k=>name(k)+' · '+fmt(-((k==='common'?first.common:first.sites.find(s=>s.id===k)).margin))+' '+perOpen()).join(' / '):
        study.years[0].year+'–'+study.years.at(-1).year),
      metric(text('total'),fmt(y.total),'EUR · '+r.priceYear)))
    if(y.ifAllDisposed){
      const stress=y.ifAllDisposed
      const outcome=stress.margin<0?'gap':'margin'
      const panel=ui('section','route-range',h(text('common')+' · '+text('open')+' '+fmt(y.unknown)+' '+dt()),
        p(tr('The shared load is a minimum. No flow has been reassigned.',
          'Ortak tesiste gösterilen yük alt sınırdır. Dağılım değiştirilmedi.',
          'Die angezeigte Menge ist ein Mindestwert. Keine Umleitung vorgenommen.')),
        pair(knownOnly(),fmt(y.common.demand)+' '+perOpen()),
        pair(allToSite(),fmt(stress.demand)+' '+perOpen()),
        pair(text(outcome),fmt(Math.abs(stress.margin))+' '+perOpen()))
      if(conditional)panel.append(small(tr('First shared overload in this scenario','Bu senaryoda ilk ortak kapasite aşımı','Erste Überlastung der Deponie im Szenario')+' · '+conditional.year))
      main.append(panel)
    }
    if(y.limits.length||y.unknown)main.append(el('p',tr('Review the gaps and unknown outlets. Requested flows are retained. Costs withheld.',
      'Açıkları ve belirsiz çıkışları incele. İstenen miktarlar korundu. Gider gösterilmiyor.',
      'Engpässe und offene Ziele prüfen. Bedarf bleibt erhalten. Keine Kostenausgabe.'),'desk-warning'))
    if(approved)main.append(row(action,btn('route-csv',tr('Annual CSV','Yıllık CSV','Jahres-CSV'),()=>download('route-csv','csv')),
      btn('route-file',tr('Save routing & history','Dağılımı ve geçmişi kaydet','Plan und Verlauf sichern'),()=>download('save-copy','oecity'))))
    if(v.flow)main.prepend(el('p',tr('Reference with fixed yield. Its CSV excludes sorting line changes.',
      'Sabit verim hesabı. Bu CSV, ayırma hattı senaryosunu içermez.',
      'Referenz mit fester Ausbeute. CSV ohne Sortierlinie.'),'desk-warning'))
    const grid=ui('div','route-grid')
    for(const [i,site] of [...y.sites,y.common].entries()){
      const s=r.sites[i]??r,g=site.id??'common',a=old?.sites[i]
      const cap=Number(s.capacity.replace(',','.'))
      const label=g==='common'?sharedLabel+(y.unknown?' · '+knownOnly():''):g+' · '+text(s.mode)
      const meter=el('meter');meter.min=0;meter.max=Math.max(cap,site.demand,1e-12);meter.value=site.demand
      meter.setAttribute('aria-label',label+' · '+text('duty'))
      meter.setAttribute('aria-valuetext',fmt(site.demand)+' / '+fmt(cap)+' '+dt())
      const input=g==='common'?y.residue:site.input
      if(site.margin<0){meter.low=0;meter.high=cap;meter.optimum=0}
      const partial=g==='common'&&y.unknown>0
      const summary=ui('section','route-card'+(site.margin<0||partial?' route-alert':''),
        el('strong',label),el('div',delta(g==='common'?old?.residue:a?.input,input)+' '+dt(),'route-amount'),
        small(text('duty')+' · '+fmt(site.demand)+' / '+fmt(cap)+' '+dt()),meter,
        el('strong',text(site.margin<0?'gap':'margin')+(partial?(site.margin<0?' ≥ ':' ≤ '):' · ')+fmt(Math.abs(site.margin))+' '+dt()))
      const openDays=s.days+' '+tr('days','gün','Tage')
      summary.append(small(site.id?fmt(Number(s.share.replace(',','.')))+' % · '+s.km+' km · '+openDays:openDays))
      grid.append(summary)
    }
    main.append(grid,p(boundary()),pair(text('product'),delta(old?.product,y.product)+' '+dt()),
      pair(text('residue')+(y.unknown?' · '+knownOnly():''),delta(old?.residue,y.residue)+' '+dt()),pair(text('open'),delta(old?.unknown,y.unknown)+' '+dt()))
    if(old){
      const same=y.year===old.year&&Number(r.priceYear)===Number(before.priceYear)&&
        v.row.daysInYear===prior.row.daysInYear&&r.kind===before.kind
      const historical=ui('div','desk-changes',tr('Historical result','Geçmiş sonuç','Historisches Ergebnis')+' · r'+prior.doc.revision+' · '+old.year,
        pair(text('total')+' · '+before.priceYear,fmt(old.total)+' EUR'))
      for(const [i,x] of [...y.sites,y.common].entries()){
        const previous=x.id?old.sites[i]:old.common
        const basis=!x.id&&(y.unknown||old.unknown)?' · '+knownOnly():''
        historical.append(pair(name(x.id??'common')+' · '+text('margin')+basis,delta(previous?.margin,x.margin)+' '+perOpen()))
      }
      if(same&&y.total!==null&&old.total!==null)
        historical.append(pair('Δ · '+text('total'),fmt(y.total-old.total)+' EUR'))
      else historical.append(small(tr('Different basis or unavailable cost. No difference shown.',
        'Bazlar farklı veya gider yok. Fark gösterilmiyor.','Andere Basis oder Kosten fehlen. Keine Differenz.')))
      main.append(historical)
    }
    if(!approved&&before){
      const change=ui('div','desk-changes')
      for(const k of common)if(before[k]!==r[k])change.append(pair(text(k),before[k]+' → '+r[k]))
      for(let i=0;i<Math.max(before.sites.length,r.sites.length);i++){
        for(const k of gates){
          const a=before.sites[i]?.[k],b=r.sites[i]?.[k]
          const show=x=>x?(k==='mode'?text(x):x):'—'
          if(a!==b)change.append(pair(tag(i)+' · '+text(k),show(a)+' → '+show(b)))
        }
      }
      if(change.childElementCount)main.append(change)
    }
    const flows=makeTable([tr('Gate','Tesis','Anlage'),text('share'),text('load'),text('product'),text('residue'),text('open'),
      tr('Processing','İşlem','Verarbeitung')+' · EUR',tr('Haul','Taşıma','Fracht')+' · EUR'],
      y.sites.map((s,i)=>[s.id,r.sites[i].share,...[s.input,s.product,s.residue,s.unknown,s.processing,s.haul].map(fmt)]))
    const costs=details(tr('Flow and cost breakdown','Akış ve gider dökümü','Mengen und Kosten')+' · '+dt(),
      flows,pair(sharedLabel,fmt(y.disposal)+' EUR'),pair(text('total'),fmt(y.total)+' EUR'),
      p(tr('Gate fees + both haul legs + shared disposal. No sales or capital. Product potential is neither a sale nor verified recovery.',
        'Tesis giderleri, iki taşıma ayağı ve ortak bertaraf toplanır. Satış ve yatırım hariçtir. Ürün potansiyeli satış veya doğrulanmış geri kazanım anlamına gelmez.',
        'Annahme, beide Transporte und Deponie. Ohne Erlös und Investition. Produktpotenzial ist kein Verkauf oder Verwertungsnachweis.')))
    const annual=details(tr('Annual limits','Yıllık sınırlar','Jahresgrenzen'),
      p(tr('Fixed shares. Operating load = annual mass / operating days. Even distribution assumed. Storage between days is unverified.',
        'Paylar sabit. İşletme yükü, yıllık kütlenin çalışma gününe bölümüdür. Eşit dağılım varsayılır. Ara depolama doğrulanmadı.',
        'Feste Anteile. Tagesbedarf aus Jahresmenge geteilt durch Betriebstage. Gleichmäßige Verteilung, Zwischenlager ungeprüft.')),
      small(tr('Signed margins','İşaretli kapasite farkları','Kapazitätsreserven mit Vorzeichen')+' · '+perOpen()),
      makeTable([tr('Year','Yıl','Jahr'),text('load')+' · '+dt(),...r.sites.map((_,i)=>tag(i)+' · '+text('margin')),
        text('common')+' · '+text('margin')+(uncertain?' · '+knownOnly():''),
        ...(uncertain?[allToSite()+' · '+text('margin')]:[]),tr('Limits','Sınırlar','Grenzen'),'EUR · '+r.priceYear],
        study.years.map(a=>[String(a.year),fmt(a.load),...a.sites.map(s=>fmt(s.margin)),fmt(a.common.margin),
          ...(uncertain?[fmt(a.ifAllDisposed?.margin)]:[]),text(a.status)+' '+a.limits.map(name).join(' '),fmt(a.total)])))
    if(uncertain)annual.append(small('CSV · known_disposal_only · '+knownOnly()))
    const info=details(tr('Inputs and sources','Girdiler ve kaynaklar','Eingaben und Quellen'),
      small(short(v.doc)+' · '+study.model+' · '+study.network),p(r.source),small('SHA-256 · '+v.archiveHash))
    const show=(label,k,x,b)=>{
      const display=n=>k==='mode'?text(n):n||'—'
      info.append(pair(label+text(k),(before&&x!==b?display(b)+' → ':'')+display(x)))
    }
    for(const k of common)show('',k,r[k],before?.[k])
    for(let i=0;i<Math.max(r.sites.length,before?.sites.length??0);i++)
      for(const k of gates)show(tag(i)+' · ',k,r.sites[i]?.[k],before?.sites[i]?.[k])
    for(const section of [costs,annual,info]){
      for(const t of section.querySelectorAll('.tablewrap')){
        t.tabIndex=0;t.setAttribute('role','region');t.setAttribute('aria-label',section.firstChild.textContent)
      }
      main.append(section)
    }
    main.append(small(tr('CSV and .oecity belong together. The city archive and two-site profile omit routing.',
      'CSV ve .oecity birlikte kullanılır. Şehir arşivi ve iki tesis profili yönlendirmeyi içermez.',
      'CSV und .oecity gehören zusammen. Stadtarchiv und Zwei-Anlagen-Profil enthalten keine Routen.')))
    return main
  }
  return {editor,result,error,clear:v=>drafts.delete(versionId(v))}
}
