/** Revision-local input buffers only. The project desk owns issued studies, approvals and exports. */
const fields='source receiver excess reject bypass fallback spill start end days capacity moisture minCN maxCN distance fee specific tariff density cover reserve space'.split(' ')
const waterFields='area rain evap runoff external initial storage drain collection capacity days recovery cod removal transfer specific tariff fee'.split(' ')
const blanks=keys=>Object.fromEntries(keys.map(k=>[k,'']))

function initial(flow,demo=false){
  const names=flow.parts.map(c=>c.name)
  const base={version:1,gate:flow.gate,names,allowed:names.map((_,i)=>demo&&i===names.length-1)}
  if(!demo)return {...base,kind:'declared',...blanks(fields),water:null}
  return {...base,kind:'synthetic',source:'Synthetic · 2031',receiver:'Organics 02',
    excess:'0',reject:'100',bypass:'50',fallback:'common',spill:'common',
    start:'2031',end:'2050',days:'300',capacity:'15',moisture:'60',minCN:'10',maxCN:'30',
    distance:'30',fee:'12',specific:'20',tariff:'0.15',density:'0.8',cover:'10',reserve:'10',space:'500000',
    water:{area:'10000',rain:'800',evap:'300',runoff:'25',external:'0',initial:'0',storage:'500',
      drain:'50',collection:'90',capacity:'6',days:'300',recovery:'80',cod:'1000',removal:'90',
      transfer:'50',specific:'2',tariff:'0.15',fee:'3'}}
}

export function tailUI({root,ui,el,btn,pair,box,h,p,small,row,title,number,tr,yr,versionId,current,key,
  stage,apiDesk,message,go,provenance,makeTable}){
  const drafts=new Map()
  const withId=(x,id)=>{x.id=id;return x}
  const val=(id,text)=>withId(el('strong',text),'tail-value-'+id)
  const amount=(n,u='')=>n==null?'—':number(n)+(u?' '+u:'')
  const mass=n=>amount(n,yr())
  const volume=n=>amount(n,'m³')
  const cost=n=>amount(n,'EUR')
  const percent=n=>n==null?'—':number(n*100)+'%'
  const code=(k,v,text)=>{const x=val(k,text);x.dataset.code=v;return x}
  const metric=(id,label,text)=>ui('div','desk-kpi',el('span',label),val(id,text))
  const grid=(...items)=>ui('div','tail-fields',...items)
  const split=(...items)=>ui('div','tail-split',...items)
  const note=text=>el('p',text,'desk-note')
  const warning=text=>el('p',text,'desk-warning')
  const area=(name,...items)=>ui('div','tail-section',h(name),...items)
  const fate=k=>k==='common'?tr('Shared landfill','Ortak depolama','Gemeinsame Deponie'):tr('Unassigned','Hedefi belirsiz','Nicht zugewiesen')
  const heading=()=>tr('From sorting to final destinations','Ayırmadan son hedeflere','Von der Sortierung zum Verbleib')
  const scope=()=>tr('This scenario changes the destinations of sorting residues. Compare it with the original line. Never add the two totals.',
    'Bu senaryo ayırma kalıntılarının hedeflerini değiştirir. İlk hatla karşılaştır. İki toplamı birbirine ekleme.',
    'Diese Variante ändert die Ziele der Sortierreste. Mit der bisherigen Linie vergleichen. Summen getrennt halten.')
  const waterTitle=()=>tr('Leachate and treatment','Sızıntı suyu ve arıtma','Sickerwasser und Behandlung')
  const waterScope=()=>tr('Annual site balance at a fixed area. Storage carries over. Specify water inputs independently of waste moisture. Water costs stay separate.',
    'Sabit alanda yıllık saha dengesi. Biriken su sonraki yıla devreder. Su girdilerini atık neminden bağımsız gir. Su giderleri ayrı tutulur.',
    'Jährliche Standortbilanz mit fester Fläche und Speicherübertrag. Zufluss unabhängig von Abfallfeuchte angeben. Wasserkosten bleiben separat.')
  const unitYear=()=>tr('year','yıl','Jahr')
  const sourceOf=v=>provenance(v.kind)+' · '+v.source
  const joining=()=>tr('Proposed mix','Önerilen karışım','Vorgesehene Mischung')
  const labels=()=>({
    source:tr('Source for these assumptions','Bu varsayımların kaynağı','Quelle dieser Annahmen'),
    receiver:tr('Receiving facility','Alıcı tesis','Annahmeanlage'),
    excess:tr('Unclaimed product','Alınmayan ürün','Nicht abgenommenes Produkt')+' · %',
    reject:tr('Sorting rejects','Ayırma kalıntısı','Sortierrest')+' · %',
    bypass:tr('Unprocessed feed','İşlenemeyen girdi','Unverarbeiteter Zulauf')+' · %',
    fallback:tr('Material outside mix','Karışım dışı malzeme','Stoffe außerhalb der Mischung'),
    spill:tr('Refused or bypassed mix','Reddedilen veya işlenemeyen karışım','Abgelehnte oder umgeleitete Mischung'),
    start:tr('First operating year','İlk işletme yılı','Erstes Betriebsjahr'),
    end:tr('Last operating year','Son işletme yılı','Letztes Betriebsjahr'),
    days:tr('Open days per year','Yıllık çalışma günü','Betriebstage im Jahr')+' · 1–366',
    capacity:tr('Capacity per open day','Çalışma günü başına kapasite','Kapazität pro Betriebstag')+' · t',
    moisture:tr('Maximum moisture','En yüksek nem','Maximale Feuchte')+' · %',
    minCN:tr('Minimum C/N','En düşük C/N','Minimales C/N'),
    maxCN:tr('Maximum C/N','En yüksek C/N','Maximales C/N'),
    distance:tr('One-way distance','Tek yön mesafe','Einfache Strecke')+' · km',
    fee:tr('Fee excluding electricity','Elektrik hariç ücret','Gebühr ohne Strom')+' · EUR/t',
    specific:tr('Electricity demand','Elektrik ihtiyacı','Strombedarf')+' · kWh/t',
    tariff:tr('Electricity price','Elektrik fiyatı','Strompreis')+' · EUR/kWh',
    density:tr('Compacted waste density','Sıkıştırılmış atık yoğunluğu','Verdichtete Abfalldichte')+' · t/m³',
    cover:tr('Cover relative to waste volume','Atık hacmine göre örtü','Abdeckung bezogen auf Abfallvolumen')+' · %',
    reserve:tr('Reserve relative to occupied volume','Dolu hacme göre yedek','Reserve bezogen auf belegtes Volumen')+' · %',
    space:tr('Available at start','Başlangıçtaki boş hacim','Anfangs verfügbar')+' · m³',
    'water-area':tr('Active area','Aktif alan','Aktive Fläche')+' · m²',
    'water-rain':tr('Precipitation','Yağış','Niederschlag')+' · mm/'+unitYear(),
    'water-evap':tr('Evapotranspiration demand','Buharlaşma ve terleme talebi','Evapotranspirationsbedarf')+' · mm/'+unitYear(),
    'water-runoff':tr('Surface runoff','Yüzey akışı','Oberflächenabfluss')+' · %',
    'water-external':tr('External inflow','Dışarıdan gelen su','Externer Zufluss')+' · m³/'+unitYear(),
    'water-initial':tr('Initial storage','Başlangıçtaki su','Anfangsspeicher')+' · m³',
    'water-storage':tr('Storage capacity','Su depolama kapasitesi','Speicherkapazität')+' · m³',
    'water-drain':tr('Annual drainage','Yıllık drenaj','Jährliche Drainage')+' · %',
    'water-collection':tr('Collection efficiency','Toplama verimi','Erfassungsgrad')+' · %',
    'water-capacity':tr('Treatment per open day','Çalışma günü başına arıtma','Behandlung pro Betriebstag')+' · m³',
    'water-days':tr('Treatment days per year','Yıllık arıtma günü','Behandlungstage pro Jahr')+' · 1–365',
    'water-recovery':tr('Water recovery','Su geri kazanımı','Wasserrückgewinnung')+' · %',
    'water-cod':tr('Influent COD','Giriş KOİ','CSB im Zulauf')+' · mg/L',
    'water-removal':tr('COD removal','KOİ giderimi','CSB-Entfernung')+' · %',
    'water-transfer':tr('Removed COD sent to residue','Giderilen KOİ’nin kalıntıya giden payı','Entfernter CSB im Rückstand')+' · %',
    'water-specific':tr('Treatment electricity','Arıtma elektriği','Behandlungsstrom')+' · kWh/m³',
    'water-tariff':tr('Treatment electricity price','Arıtma elektrik fiyatı','Strompreis der Behandlung')+' · EUR/kWh',
    'water-fee':tr('Treatment excluding electricity','Elektrik hariç arıtma','Behandlung ohne Strom')+' · EUR/m³'
  })

  function open(v){
    const id=versionId(v)
    if(!drafts.has(id)){
      drafts.set(id,{f:v.tail?structuredClone(v.tail):initial(v.flow),expert:false,dirty:false,opened:[true]})
      if(drafts.size>24)drafts.delete(drafts.keys().next().value)
    }
    go('tail')
  }

  function editor(){
    const v=current(),id=versionId(v),draft=drafts.get(id),{expert,f}=draft
    const caption=labels(),y=v.flowStudy.design
    const group=(keys,water=false)=>grid(...keys.split(' ').map(k=>control(k,water)))
    function changed(x){
      draft.dirty=true
      const demo=document.getElementById('city-tail-demo')
      if(demo)demo.disabled=true
      x.removeAttribute('aria-invalid')
      document.getElementById(x.id+'-hint').textContent=''
      message('')
    }
    function control(k,water){
      const model=water?f.water:f
      const name=(water?'water-':'')+k
      const choice=k==='fallback'||k==='spill'
      const x=withId(el(choice?'select':'input'),'tail-'+name)
      const hint=withId(small(''),x.id+'-hint')
      if(choice){
        x.append(new Option(tr('Choose…','Seç…','Auswählen…'),''))
        for(const a of ['common','unresolved'])x.append(new Option(fate(a),a))
      }else{
        const max={source:160,receiver:60}[k]
        x.type='text'
        x.inputMode=max?'text':['start','end','days'].includes(k)?'numeric':'decimal'
        // Do not truncate numeric pastes to a different, apparently valid value.
        if(max)x.maxLength=max
      }
      x.required=true
      x.value=model[k]
      x.setAttribute('aria-describedby',hint.id)
      x.oninput=()=>{model[k]=x.value;changed(x)}
      if(choice)x.onchange=x.oninput
      return ui('label','tail-field',el('span',caption[name]),x,hint)
    }
    const choose=ui('fieldset','tail-choices',
      el('legend',tr('Which materials can enter the mix?','Karışıma hangi malzemeler girebilir?','Welche Stoffe dürfen in die Mischung?')))
    f.names.forEach((name,i)=>{
      const x=withId(el('input'),'tail-allowed-'+i)
      x.type='checkbox'
      x.checked=f.allowed[i]
      x.onchange=()=>{
        f.allowed[i]=x.checked
        changed(document.getElementById('tail-allowed-0'))
      }
      if(i===0)x.setAttribute('aria-describedby','tail-allowed-0-hint')
      choose.append(ui('label','tail-choice',x,el('span',name)))
    })
    choose.append(withId(small(''),'tail-allowed-0-hint'))
    const guide=btn('tail-mode',expert?tr('Guided view','Rehberli görünüm','Geführte Ansicht'):tr('Expert view','Uzman görünümü','Expertenansicht'),()=>{
      draft.expert=!expert
      go('tail')
    })
    const bar=row(guide,btn('tail-back',tr('Keep draft and return','Taslağı koru ve dön','Entwurf behalten und zurück'),()=>go('project')))
    if(!v.tail&&f.kind==='declared'&&!draft.dirty){
      bar.prepend(btn('tail-demo',tr('Load synthetic example','Sentetik örnek yükle','Synthetisches Beispiel laden'),()=>{
        draft.f=initial(v.flow,true)
        go('tail')
      },''))
    }
    if(!v.tail&&f.kind==='synthetic'){
      bar.append(btn('tail-clear',tr('Clear example','Örneği temizle','Beispiel löschen'),()=>{
        drafts.delete(id)
        open(v)
      }))
    }
    const panel=withId(box(el('div','r'+v.doc.revision+' · '+provenance(f.kind)+' · EUR '+v.routing.priceYear,'eyebrow'),
      title(heading()),p(scope()),bar),'tail-editor')
    const streams=['reject','bypass','excess']
    panel.append(ui('div','tail-feed',...streams.map(k=>ui('div','',
      small(caption[k].split(' · ')[0]),el('strong',mass(y[k]))))),
      small(tr('Sorting gate','Ayırma tesisi','Sortieranlage')+' '+f.gate+' · '+y.year+' · '+sourceOf(v.flow)),
      note(tr('Enter all values, including zeros. Use one decimal mark and up to six decimal places.',
        'Sıfırlar dâhil tüm değerleri gir. Tek ondalık ayırıcı ve en çok altı ondalık basamak kullan.',
        'Alle Werte einschließlich Nullen eingeben. Ein Dezimalzeichen und bis zu sechs Nachkommastellen verwenden.')),
      group('receiver source'))
    function step(i,name,...contents){
      const d=ui('details','tail-step',ui('summary','',el('span',String(i+1).padStart(2,'0')),name),...contents)
      d.open=expert||!!draft.opened[i]
      d.ontoggle=()=>{if(d.isConnected&&!draft.expert)draft.opened[i]=d.open}
      panel.append(d)
    }
    step(0,tr('Build the feed mix','Girdi karışımını oluştur','Mischung festlegen'),choose,
      note(tr('Choose at least one material. For each stream, enter the share of selected materials to offer. Each percentage has its own basis.',
        'En az bir malzeme seç. Her akımda seçilen malzemelerin ne kadarını önereceğini gir. Her yüzde kendi akımına aittir.',
        'Mindestens einen Stoff wählen. Für jeden Strom den Anteil der ausgewählten Stoffe angeben. Jeder Anteil gilt für sich.')),
      group('reject bypass excess'),group('fallback spill'))
    step(1,tr('Check the receiver','Alıcı koşullarını belirle','Annahme prüfen'),
      group('start end days capacity'),
      note(tr('The receiver checks moisture on a wet basis and the carbon-to-nitrogen mass ratio. An undefined C/N fails the check. Acceptance covers incoming feed only.',
        'Alıcı, yaş bazda nemi ve karbonun azota kütle oranını denetler. C/N tanımsızsa karışım reddedilir. Kabul yalnızca tesise giren yükü kapsar.',
        'Geprüft werden Feuchte und Massenverhältnis von Kohlenstoff zu Stickstoff. Ohne C/N wird die Mischung abgelehnt. Die Annahme erfasst nur den Zulauf.')),
      group('moisture minCN maxCN'),group('distance fee specific tariff'))
    step(2,tr('Size the shared landfill','Ortak depolamayı boyutlandır','Gemeinsame Deponie bemessen'),
      note(tr('Use available volume before the first year. Reserve is a design allowance and does not consume space.',
        'İlk yıl öncesindeki kullanılabilir hacmi gir. Tasarım için ayrılan yedek hacim tüketilmez.',
        'Freies Volumen vor dem ersten Jahr eingeben. Die Planungsreserve wird nicht verbraucht.')),
      group('space density cover reserve'))
    const waterBody=withId(el('div'),'tail-water-inputs')
    const toggle=btn('tail-toggle','',()=>{
      if(f.water){draft.water=f.water;f.water=null}
      else f.water=draft.water??blanks(waterFields)
      draft.dirty=true
      const demo=document.getElementById('city-tail-demo')
      if(demo)demo.disabled=true
      renderWater()
      message('')
      requestAnimationFrame(()=>{if(toggle.isConnected)toggle.focus({preventScroll:true})})
    })
    toggle.setAttribute('aria-controls',waterBody.id)
    const waterState=el('span')
    function renderWater(){
      waterState.textContent=waterTitle()+' · '+(f.water?tr('Included','Dâhil','Einbezogen'):tr('Optional','İsteğe bağlı','Optional'))
      waterBody.replaceChildren()
      toggle.textContent=f.water?tr('Exclude water study','Su hesabını çıkar','Wasserbilanz ausschließen'):
        tr('Include water study','Su hesabını ekle','Wasserbilanz einbeziehen')
      toggle.setAttribute('aria-expanded',String(!!f.water))
      if(f.water)waterBody.append(group('area rain evap runoff',true),group('external initial storage drain collection',true),
        el('h3',tr('Treatment and chemical oxygen demand','Arıtma ve kimyasal oksijen ihtiyacı','Behandlung und chemischer Sauerstoffbedarf')),
        group('capacity days recovery',true),group('cod removal transfer',true),group('specific tariff fee',true))
    }
    renderWater()
    step(3,waterState,note(waterScope()),toggle,waterBody)
    panel.append(row(btn('tail-preview',tr('Review destinations','Hedefleri incele','Ziele prüfen'),()=>stage({op:'tail',...key(),next:f}),'')))
    root.append(panel)
  }

  function error(tag,k,why){
    const x=document.getElementById('tail-'+k)
    if(!x)return false
    const msg=({
      range:['days','water-days','start','end'].includes(k)?
        tr('Enter a whole number within the allowed range.','İzin verilen aralıkta tam sayı gir.','Eine ganze Zahl im zulässigen Bereich eingeben.'):
        k==='density'?tr('Density must exceed zero and be at most 100 t/m³.','Yoğunluk sıfırdan büyük ve en fazla 100 t/m³ olmalı.',
          'Dichte über null und höchstens 100 t/m³ eingeben.'):why,
      allowed:tr('Choose at least one material.','En az bir malzeme seç.','Mindestens einen Stoff wählen.'),
      cnOrder:tr('Maximum C/N must equal or exceed the minimum.','En yüksek C/N, alt sınırdan küçük olamaz.','Maximales C/N muss mindestens dem Minimum entsprechen.'),
      tailCalendar:tr('The last year must be at or after the first.','Son yıl, ilk yıldan önce olamaz.','Das letzte Jahr darf nicht vor dem ersten liegen.'),
      waterCOD:tr('A stream with no water cannot carry COD. Review recovery, removal and transfer.',
        'Su olmayan akım KOİ taşıyamaz. Geri kazanımı, giderimi ve aktarımı denetle.',
        'Ein Strom ohne Wasser kann keine CSB-Fracht tragen. Rückgewinnung, Entfernung und Übertragung prüfen.'),
      waterPrecision:tr('Water storage falls below numerical resolution. Check drainage or shorten the horizon.',
        'Su miktarı sayısal çözünürlüğün altında kalıyor. Drenajı denetle veya dönemi kısalt.',
        'Wassermenge unter der Rechengenauigkeit. Entwässerung prüfen oder Zeitraum verkürzen.'),
      precision:tr('Use one decimal mark and at most six decimal places.','Tek ondalık ayırıcı ve en çok altı ondalık basamak kullan.','Ein Dezimalzeichen und höchstens sechs Nachkommastellen verwenden.')
    })[tag]??why
    const d=x.closest('details')
    if(d)d.open=true
    x.setAttribute('aria-invalid','true')
    document.getElementById(x.id+'-hint').textContent=msg
    message(msg,true)
    x.focus()
    x.scrollIntoView({block:'center'})
    return true
  }

  const more=(name,...contents)=>ui('details','route-more',el('summary',name),...contents)
  const year=n=>n==null?'—':String(n)
  const statuses=()=>({
    ok:tr('Within limits','Sınırlar içinde','Innerhalb der Grenzen'),
    over:tr('Annual capacity exceeded','Yıllık kapasite aşıldı','Jahreskapazität überschritten'),
    full:tr('Landfill volume exceeded','Depolama hacmi aşıldı','Deponievolumen überschritten'),
    unresolved:tr('Unassigned mass in this or an earlier year','Bu yıl veya önceki yıllarda hedefi belirsiz yük','Offene Mengen in diesem oder früheren Jahren'),
    empty:tr('No waste generated','Atık oluşmadı','Kein Abfall')
  })
  const reasons=()=>({
    within:tr('Mix accepted in full','Karışımın tamamı kabul edildi','Mischung vollständig angenommen'),
    quality:tr('Mix refused on quality','Karışım kalite nedeniyle reddedildi','Mischung wegen Qualität abgelehnt'),
    limit:tr('Receiver capacity reached','Alıcı kapasitesine ulaşıldı','Annahmekapazität erreicht'),
    closed:tr('Outside operating years','İşletme yılları dışında','Außerhalb der Betriebsjahre'),
    empty:tr('No mix offered','Karışım önerilmedi','Keine Mischung angeboten')
  })
  const terms=()=>({
    year:tr('Year','Yıl','Jahr'),
    requested:joining(),
    capacity:tr('Available capacity','Kullanılabilir kapasite','Verfügbare Kapazität'),
    accepted:tr('Accepted','Kabul edilen','Angenommen'),
    direct:tr('Outside mix','Karışım dışı','Außerhalb der Mischung'),
    refused:tr('Refused','Reddedilen','Abgelehnt'),
    bypass:tr('Bypass','İşlenemeyen','Überlauf'),
    common:fate('common'),unresolved:fate('unresolved'),
    total:tr('Network cost','Ağ gideri','Netzkosten'),
    baseline:tr('Original line','İlk hat','Bisherige Linie'),
    delta:tr('Difference','Fark','Differenz'),
    waste:tr('Waste volume','Atık hacmi','Abfallvolumen'),
    coverVolume:tr('Cover','Örtü','Abdeckung'),
    occupied:tr('Annual use','Yıllık kullanım','Jahresbedarf'),
    cumulative:tr('Cumulative use','Birikimli kullanım','Gesamtbedarf'),
    remaining:tr('Remaining volume','Kalan hacim','Freies Volumen'),
    designMargin:tr('After reserve','Yedek sonrası','Nach Reserve'),
    stressMargin:tr('If all unassigned loads arrive','Tüm belirsiz yükler gelirse','Bei allen offenen Mengen')
  })

  function table(name,headers,rows,...notes){
    const view=makeTable(headers,rows)
    view.tabIndex=0
    view.setAttribute('role','region')
    view.setAttribute('aria-label',name)
    return more(name,...notes,view)
  }

  function destinations(y,t){
    const chart=ui('div','flow-stack'),cards=ui('div','flow-balance')
    chart.setAttribute('aria-hidden','true')
    for(const [i,k] of ['accepted','common','unresolved'].entries()){
      const n=y.bins[i][0],ratio=y.residual?n/y.residual:null
      const band=el('div','','flow-tone-'+i)
      band.style.width=(ratio*100)+'%'
      chart.append(band)
      const id=i?'local-'+k:k
      cards.append(ui('div','flow-cell flow-tone-'+i,el('span',t[k]),val(id,mass(n)),small(percent(ratio))))
    }
    return ui('div','tail-destinations',row(el('strong',tr('Sorting residues','Ayırma kalıntıları','Sortierreste')+' · '+mass(y.residual))),chart,cards)
  }

  function overview(v,t){
    const f=v.tail,s=v.tailStudy,y=s.design
    const quality=area(tr('Receiver decision','Alıcı kararı','Annahmeentscheidung'),
      code('reason',y.reason,reasons()[y.reason]),metric('requested',t.requested,mass(y.requested)),
      metric('capacity',t.capacity,mass(y.capacity)),
      metric('moisture',tr('Moisture','Nem','Feuchte')+' ≤ '+f.moisture+'%',percent(y.moisture)),
      metric('cn','C/N · '+f.minCN+' – '+f.maxCN,amount(y.cn)),
      metric('direct',t.direct+' → '+fate(f.fallback),mass(y.direct)),
      metric('refused',t.refused+' → '+fate(f.spill),mass(y.refused)),
      metric('bypass',t.bypass+' → '+fate(f.spill),mass(y.bypass)),
      small(tr('Incoming wet feed only. No yield or reaction assumed.','Yalnızca tesise giren yaş yük. Ürün verimi veya tepkime varsayılmadı.',
        'Nur feuchter Zulauf. Keine Ausbeute oder Reaktion angesetzt.')))
    if(y.reason==='quality'){
      quality.append(warning(y.cn==null?tr('C/N is undefined. Check nitrogen in the proposed mix.',
        'C/N tanımsız. Önerilen karışımdaki azotu kontrol et.','C/N ist nicht definiert. Stickstoff in der Mischung prüfen.'):
        tr('Review moisture and both C/N limits. The check uses values before display rounding.',
          'Nemi ve her iki C/N sınırını kontrol et. Karar, ekranda yuvarlama yapılmadan önceki değerlere dayanır.',
          'Feuchte und beide C/N-Grenzen prüfen. Die Prüfung erfolgt vor der Rundung für die Anzeige.')))
    }
    const network=area(tr('Whole network','Tüm ağ','Gesamtnetz')+' · '+y.year,
      code('status',y.status,statuses()[y.status]),
      metric('common',t.common,mass(y.common)),metric('unresolved',t.unresolved,mass(y.unresolved)),
      metric('margin',tr('Annual disposal margin','Yıllık bertaraf marjı','Jährliche Entsorgungsreserve'),(y.unresolved?'≤ ':'')+mass(y.margin)),
      metric('total',t.total+' · EUR '+v.routing.priceYear,cost(y.total)),
      metric('baseline',t.baseline,cost(y.baseline)),metric('delta',t.delta,cost(y.delta)),
      metric('kwh',tr('Receiver electricity','Alıcının elektrik ihtiyacı','Strombedarf der Annahme'),amount(y.kwh,'kWh')))
    if(y.total==null){
      const flags=y.flags.map(id=>id==='common'?t.common:id)
      network.append(warning([tr('No total issued','Toplam gider verilmedi','Keine Gesamtkosten ausgewiesen'),...flags].join(' · ')))
    }
    return split(quality,network)
  }

  function horizon(s,t){
    const y=s.design,start=s.years[0].year,end=s.years.at(-1).year
    const volumes=area(t.common+' · '+y.year,...['occupied','cumulative','remaining','designMargin','stressMargin'].map(k=>metric(k,t[k],volume(y[k]))))
    const first=area(tr('First occurrence','İlk gerçekleşme','Erstes Auftreten')+' · '+start+' – '+end,
      metric('firstBypass',tr('Receiver bypass','Alıcıda işlenemeyen yük','Überlauf an der Annahme'),year(s.firstBypass)),
      metric('firstOver',tr('Network overload','Ağda aşırı yük','Netzüberlastung'),year(s.firstOver)),
      metric('firstReserve',tr('Reserve shortfall','Yedek hacim açığı','Reserve unterschritten'),year(s.firstReserve)),
      metric('firstFull',tr('Volume shortfall','Hacim açığı','Volumen überschritten'),year(s.firstFull)),
      metric('firstUncertain',t.unresolved,year(s.firstUncertain)))
    const panel=ui('div','tail-horizon',split(volumes,first))
    if(s.firstUncertain!=null)panel.append(warning(tr(
      'Reported use covers known loads. The last volume also assigns all open loads to landfill with reserve. Uncertainty carries forward.',
      'Kullanım bilinen yükleri kapsar. Son hacim, belirsiz yüklerin tamamını da yedekle birlikte depolamaya ekler. Belirsizlik sonraki yıllara devreder.',
      'Der Verbrauch umfasst zugewiesene Mengen. Der letzte Wert berücksichtigt auch alle offenen Mengen mit Reserve. Unsicherheit bleibt in Folgejahren bestehen.')))
    panel.append(small(tr('A negative volume shows a shortfall. Reserve alone does not block costs. A dash under first occurrence means no event in this period.',
      'Negatif hacim açığı gösterir. Yedek açığı tek başına gider hesabını durdurmaz. İlk gerçekleşme sütununda çizgi, dönem içinde olay olmadığını gösterir.',
      'Negative Werte bedeuten Fehlvolumen. Eine Unterschreitung der Reserve allein sperrt keine Kosten. Ein Strich beim ersten Auftreten bedeutet kein Ereignis im Zeitraum.')))
    return panel
  }

  function ledgers(v,t){
    const f=v.tail,s=v.tailStudy,y=s.design
    const keys='direct accepted refused bypass'.split(' ')
    const name=tr('Material','Malzeme','Stoff')
    const parts=table(tr('Material split','Malzeme dağılımı','Stoffaufteilung')+' · '+y.year+' · '+yr(),
      [name,...keys.map(k=>t[k])],y.parts.map((a,i)=>[f.names[i],...a.map(n=>amount(n))]))
    const vector=[tr('Wet mass','Yaş kütle','Feuchtmasse'),tr('Water','Su','Wasser'),tr('Dry matter','Kuru madde','Trockenmasse'),
      'C','H','O','N','S','P',tr('Uncharacterized dry','Tanımsız kuru madde','Nicht charakterisiert'),
      tr('Biodegradable dry','Biyobozunur kuru madde','Biologisch abbaubar'),tr('Other dry','Diğer kuru madde','Übrige Trockenmasse')]
    const bins=table(tr('Mass balance of residues','Kalıntı kütle dengesi','Massenbilanz der Reste')+' · '+y.year+' · '+yr(),
      [name,t.accepted,t.common,t.unresolved],vector.map((k,i)=>[k,...y.bins.map(a=>amount(a[i]))]),
      p(tr('Elements and biodegradability describe the same dry matter. Read them separately.',
        'Elementler ve biyobozunurluk aynı kuru maddeyi gösterir. Ayrı değerlendir.',
        'Elemente und Abbaubarkeit beschreiben dieselbe Trockenmasse. Getrennt betrachten.')))
    for(const d of [parts,bins])d.classList.add('tail-materials')
    const annualKeys='requested capacity accepted refused bypass common unresolved'.split(' ')
    const status=statuses(),reason=reasons()
    const annual=table(tr('Annual network','Yıllık ağ','Jährliches Netz')+' · '+yr(),
      [t.year,...annualKeys.map(k=>t[k]),tr('Decision','Karar','Entscheidung'),t.total+' · EUR',t.delta+' · EUR',tr('Status','Durum','Status')],
      s.years.map(r=>[year(r.year),...annualKeys.map(k=>amount(r[k])),reason[r.reason],amount(r.total),amount(r.delta),status[r.status]]))
    const volumeKeys='waste coverVolume occupied cumulative remaining designMargin stressMargin'.split(' ')
    const landfill=table(tr('Landfill by year','Yıllara göre depolama','Deponie nach Jahr')+' · m³',
      [t.year,...volumeKeys.map(k=>t[k])],s.years.map(r=>[year(r.year),...volumeKeys.map(k=>amount(r[k]))]))
    return [parts,bins,annual,landfill]
  }

  function waterPanel(s,t){
    const w=s.water,y=w.years.find(r=>r.year===s.design.year)
    const cod=tr('COD','KOİ','CSB')
    const names={
      initial:tr('Opening storage','Başlangıçtaki su','Anfangsspeicher'),
      rain:tr('Rain','Yağış','Niederschlag'),runoff:tr('Runoff','Yüzey akışı','Abfluss'),
      evap:tr('Actual evapotranspiration','Gerçek buharlaşma ve terleme','Tatsächliche Evapotranspiration'),
      external:tr('Inflow','Dış girdi','Zufluss'),stored:tr('Closing storage','Dönem sonu su','Endspeicher'),
      collected:tr('Collected','Toplanan','Erfasst'),leakage:tr('Uncollected','Toplanamayan','Nicht erfasst'),
      capacity:t.capacity,treated:tr('Treated','Arıtılan','Behandelt'),bypass:tr('Untreated bypass','Arıtılamayan','Unbehandelter Überlauf'),
      recovered:tr('Recovered','Geri kazanılan','Zurückgewonnen'),concentrate:tr('Concentrate','Konsantre','Konzentrat'),
      codIn:cod+' · '+tr('Influent','Giriş','Zulauf'),codBypass:cod+' · '+t.bypass,
      codRecovered:cod+' · '+tr('Recovered water','Geri kazanılan su','Rückgewonnenes Wasser'),
      codConcentrate:cod+' · '+tr('Concentrate','Konsantre','Konzentrat'),
      codResidual:cod+' · '+tr('Residue','Kalıntı','Rückstand'),kwh:tr('Electricity','Elektrik','Strom'),
      power:tr('Power cost','Elektrik gideri','Stromkosten'),total:tr('Treatment cost','Arıtma gideri','Behandlungskosten')
    }
    const units=k=>k.startsWith('cod')?'kg':k==='kwh'?'kWh':['power','total'].includes(k)?'EUR':'m³'
    const entries=keys=>keys.split(' ').map(k=>metric('water-'+k,names[k],amount(y[k],units(k))))
    const panel=withId(ui('div','tail-water',h(waterTitle()+' · '+y.year),p(waterScope()),
      split(area(tr('Treatment','Arıtma','Behandlung'),...entries('collected capacity treated bypass recovered concentrate')),
        area(tr('Load and cost','Yük ve gider','Fracht und Kosten'),...entries('codIn codBypass codRecovered codConcentrate codResidual total')))),
      'tail-water-result')
    if(w.firstBypass!==null)panel.append(warning(tr('First untreated bypass','İlk arıtılamayan su','Erster unbehandelter Überlauf')+' · '+w.firstBypass))
    const keys=Object.keys(names)
    panel.append(small(tr('Costs include electricity and treatment fees for treated water only.',
      'Giderler yalnızca arıtılan suyun elektrik ve arıtma ücretlerini kapsar.',
      'Kosten umfassen nur Strom und Gebühren für behandeltes Wasser.')),
      more(tr('Water inputs and energy','Su girdileri ve enerji','Wasserzufuhr und Energie'),...entries('initial rain runoff evap external stored leakage kwh power')),
      table(tr('Annual water balance','Yıllık su dengesi','Jährliche Wasserbilanz'),
        [t.year,...keys.map(k=>names[k]+' · '+units(k))],w.years.map(r=>[year(r.year),...keys.map(k=>amount(r[k]))])))
    return panel
  }

  function assumptions(v){
    const f=v.tail,y=v.tailStudy.design,names=labels()
    const items={
      intake:tr('Inbound haul and gate fees','Giriş nakliyesi ve tesis ücretleri','Anlieferung und Annahmegebühren'),
      haul:tr('Landfill transport','Depolamaya nakliye','Deponietransport'),
      disposal:tr('Disposal','Bertaraf','Entsorgung'),
      primary:tr('Primary receiver and freight','İlk alıcı ve nakliye','Erstabnahme und Transport'),
      secondary:tr('Second receiver and freight','İkinci alıcı ve nakliye','Zweitabnahme und Transport'),
      power:tr('Electricity at second receiver','İkinci alıcının elektriği','Strom bei Zweitabnahme')
    }
    const costs=more(tr('Known costs','Bilinen giderler','Bekannte Kosten')+' · '+y.year+' · EUR '+v.routing.priceYear,
      ...Object.keys(items).map(k=>pair(items[k],cost(y[k]))))
    const info=more(tr('Inputs and sources','Girdiler ve kaynaklar','Eingaben und Quellen'),
      small(v.tailStudy.model+' · r'+v.doc.revision),
      pair(tr('Routing','Yönlendirme','Verteilung'),sourceOf(v.routing)),
      pair(tr('Sorting','Ayırma','Sortierung'),sourceOf(v.flow)),
      pair(names.source,sourceOf(f)),pair(joining(),f.names.filter((_,i)=>f.allowed[i]).join(' · ')),
      ...fields.slice(1).map(k=>pair(names[k],k==='fallback'||k==='spill'?fate(f[k]):f[k])))
    if(f.water)info.append(h(waterTitle()),...waterFields.map(k=>pair(names['water-'+k],f.water[k])))
    return [costs,info]
  }

  async function download(op,suffix){
    const lang=document.documentElement.lang
    const report=op==='tail-report'
    const {data,sha256}=await apiDesk(report?{op,...key(),lang}:{op,...key()})
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
    const a=el('a'),url=URL.createObjectURL(new Blob([bytes],{type:report?'application/zip':'application/octet-stream'}))
    a.href=url;a.download='OpenEnviro_Residual'+suffix;document.body.append(a);a.click();a.remove()
    setTimeout(()=>URL.revokeObjectURL(url),30000);message('SHA-256 · '+sha256)
  }

  function result(v,prior,approved){
    const f=v.tail,s=v.tailStudy
    if(!v.flow)return document.createDocumentFragment()
    const action=btn('tail',drafts.has(versionId(v))?tr('Resume residual draft','Kalıntı taslağına dön','Reststoffentwurf fortsetzen'):
      f?tr('Edit residuals','Kalıntıları düzenle','Reststoffe bearbeiten'):tr('Connect a second receiver','İkinci alıcı bağla','Zweite Annahme verbinden'),()=>open(v),'')
    if(!f){
      if(!approved&&prior?.tail)return box(h(tr('Remove downstream link','Kalıntı bağlantısını kaldır','Reststoffverknüpfung entfernen')),p(prior.tail.receiver))
      if(!approved)return document.createDocumentFragment()
      return box(row(action,small(tr('Route sorting residues and check landfill volume and leachate.',
        'Ayırma kalıntılarını yönlendir, depolama hacmini ve sızıntı suyunu denetle.',
        'Sortierreste zuweisen und Deponievolumen und Sickerwasser prüfen.'))))
    }
    const y=s.design,t=terms()
    const panel=withId(box(el('div',heading()+' · '+y.year+' · r'+s.revision,'eyebrow'),
      h(f.gate+' → '+f.receiver),small(sourceOf(f)),p(scope()),destinations(y,t),overview(v,t),horizon(s,t)),'tail-result')
    if(prior?.tailStudy){
      const old=prior.tailStudy.design
      panel.append(area(tr('Earlier result','Önceki sonuç','Bisheriges Ergebnis')+' · '+prior.tail.receiver+' · '+old.year+' · r'+prior.doc.revision,
        pair(t.accepted,mass(old.accepted)+' → '+mass(y.accepted)),pair(t.remaining,volume(old.remaining)+' → '+volume(y.remaining))))
    }
    if(approved){
      const actions=row(action,btn('tail-file',tr('Save with history','Geçmişle kaydet','Mit Verlauf sichern'),()=>download('save-copy','.oecity')),
        btn('tail-report',tr('Report ZIP','Rapor ZIP','Bericht als ZIP'),()=>download('tail-report','.zip')),
        btn('tail-years',tr('Annual CSV','Yıllık CSV','Jahres-CSV'),()=>download('tail-years','_Years.csv')),
        btn('tail-ledger',tr('Balance CSV','Denge CSV','Bilanz-CSV'),()=>download('tail-ledger','_Ledger.csv')))
      if(s.water)actions.append(btn('tail-water',tr('Water CSV','Su CSV','Wasser-CSV'),()=>download('tail-water','_Water.csv')))
      actions.append(btn('tail-drop',tr('Review removal','Kaldırmayı incele','Entfernen prüfen'),()=>stage({op:'tail',...key(),next:null})))
      const notice=withId(note(tr(
        'The report ZIP and project copy include private project history. Review before sharing.',
        'Rapor ZIP’i ve proje kopyası özel proje geçmişini içerir. Paylaşmadan önce kontrol et.',
        'Das ZIP-Archiv und die Projektkopie enthalten den privaten Projektverlauf. Vor der Weitergabe prüfen.')),'tail-privacy')
      for(const button of actions.querySelectorAll('#city-tail-report,#city-tail-file'))button.setAttribute('aria-describedby',notice.id)
      panel.append(notice,actions)
    }
    panel.append(...assumptions(v),...ledgers(v,t))
    if(s.water)panel.append(waterPanel(s,t))
    return panel
  }
  return {editor,result,error,clear:v=>drafts.delete(versionId(v))}
}
