/** Revision-local raw drafts. Only the host can issue a study or approve a revision. */
const fields='source loss moisture screen waterRate density active cure reduction base top height length aisle end support land oxygen airDensity factor hours fan specific storage outlet distance'.split(' ')
const buyerFields='name source start end capacity price'.split(' ')
const blanks=keys=>Object.fromEntries(keys.map(k=>[k,'']))

function initial({gate,receiver},demo=false){
  const link={version:1,gate,receiver}
  if(!demo)return {...link,kind:'declared',...blanks(fields),buyer:null}
  return {...link,kind:'synthetic',source:'Synthetic · 2031',loss:'40',moisture:'40',screen:'10',waterRate:'2',
    density:'0.5',active:'30',cure:'20',reduction:'50',base:'4',top:'2',height:'2',length:'50',
    aisle:'3',end:'5',support:'25',land:'3000',oxygen:'23.15',airDensity:'1.2',factor:'2',hours:'12',
    fan:'4000',specific:'0.4',storage:'100',outlet:'common',distance:'20',
    buyer:{name:'Grower 03',source:'Synthetic pickup · 2031',start:'2031',end:'2050',capacity:'2200',price:'20',quality:true}}
}

export function plantUI({root,ui,el,btn,pair,box,h,p,small,row,title,number,tr,yr,versionId,current,key,
  stage,apiDesk,message,go,provenance,makeTable}){
  const drafts=new Map()
  const identify=(x,id)=>{x.id=id;return x}
  const amount=(n,u='')=>n==null?'—':number(n)+(u?' '+u:'')
  const source=f=>provenance(f.kind)+' · '+f.source
  const note=text=>el('p',text,'desk-note')
  const warning=text=>el('p',text,'desk-warning')
  const heading=()=>tr('Composting at the receiver','Alıcı tesiste kompostlaştırma','Kompostierung am Annahmestandort')
  const fate=k=>k==='common'?tr('Shared landfill','Ortak depolama','Gemeinsame Deponie'):tr('Unassigned','Hedefi belirsiz','Nicht zugewiesen')
  const pickup=()=>tr('Buyer pickup','Alıcının teslim aldığı ürün','Abholung durch Abnehmer')
  const choices=()=>({
    source:tr('Source of assumptions','Varsayımların kaynağı','Quelle der Annahmen'),
    loss:tr('Loss of biodegradable dry matter','Biyobozunur kuru madde kaybı','Abbau der biologisch abbaubaren Trockenmasse')+' · %',
    moisture:tr('Final moisture, wet basis','Son nem, yaş bazda','Endfeuchte der Frischmasse')+' · % (< 100)',
    screen:tr('Rejects in gross output','Brüt üründe elek artığı','Siebrest am Bruttoertrag')+' · %',
    waterRate:tr('Price of added water','Eklenen suyun fiyatı','Preis für Zusatzwasser')+' · EUR/t',
    density:tr('Feed bulk density','Girdi yığın yoğunluğu','Schüttdichte im Zulauf')+' · t/m³',
    active:tr('Active phase, days','Aktif evre, gün','Intensivrotte, Tage')+' · 1–365',
    cure:tr('Curing, days','Olgunlaşma, gün','Nachrotte, Tage')+' · 0–365',
    reduction:tr('Volume reduction before curing','Olgunlaşma öncesi hacim azalması','Volumenabnahme vor Nachrotte')+' · %',
    base:tr('Base width','Taban genişliği','Sohlenbreite')+' · m',
    top:tr('Top width','Üst genişlik','Kronenbreite')+' · m',
    height:tr('Height','Yükseklik','Höhe')+' · m',
    length:tr('Length','Uzunluk','Länge')+' · m',
    aisle:tr('Aisle width','Geçiş genişliği','Fahrgassenbreite')+' · m',
    end:tr('Clearance at each end','Her uçta boşluk','Freiraum je Stirnseite')+' · m',
    support:tr('Extra service area','Ek hizmet alanı','Zusätzliche Betriebsfläche')+' · %',
    land:tr('Available land','Mevcut alan','Verfügbare Fläche')+' · m²',
    oxygen:tr('O₂ by mass of dry air','Kuru havada kütlece O₂','O₂-Massenanteil in trockener Luft')+' · %',
    airDensity:tr('Air density','Hava yoğunluğu','Luftdichte')+' · kg/m³',
    factor:tr('Air supply factor','Hava besleme katsayısı','Luftfaktor')+' · 1–100 ×',
    hours:tr('Fan hours per open day','Çalışma günü başına fan süresi','Gebläselaufzeit je Betriebstag')+' · h',
    fan:tr('Fan capacity','Fan kapasitesi','Gebläseleistung')+' · m³/h',
    specific:tr('Blower electricity','Fan elektriği','Gebläsestrom')+' · kWh/1 000 m³',
    storage:tr('Wet product storage capacity','Yaş ürün stok kapasitesi','Lagerkapazität für Feuchtprodukt')+' · t',
    outlet:tr('Screen rejects and overflow','Elek artığı ve stok fazlası','Siebrest und Lagerüberschuss'),
    distance:tr('One-way haul to landfill','Depolamaya tek yön mesafe','Einfache Strecke zur Deponie')+' · km',
    'buyer-name':tr('Buyer','Alıcı','Abnehmer'),
    'buyer-source':tr('Source of pickup terms','Alım şartlarının kaynağı','Quelle der Abnahmebedingungen'),
    'buyer-start':tr('First pickup year','İlk alım yılı','Erstes Abnahmejahr'),
    'buyer-end':tr('Last pickup year','Son alım yılı','Letztes Abnahmejahr'),
    'buyer-capacity':tr('Maximum pickup','En yüksek alım','Höchstabnahme')+' · '+yr(),
    'buyer-price':tr('Price at site','Tesiste fiyat','Preis ab Anlage')+' · EUR/t',
    'buyer-quality':tr('Assume the product meets the buyer’s quality criteria','Ürünün alıcının kalite koşullarını sağladığını varsay',
      'Erfüllung der Qualitätsbedingungen des Abnehmers annehmen')
  })

  function open(v){
    const id=versionId(v)
    if(!drafts.has(id)){
      drafts.set(id,{f:v.plant?structuredClone(v.plant):initial(v.tail),expert:false,opened:[true],dirty:false})
      if(drafts.size>24)drafts.delete(drafts.keys().next().value)
    }
    go('plant')
  }

  function editor(){
    const v=current(),id=versionId(v),draft=drafts.get(id),{expert,f}=draft
    const labels=choices(),y=v.tailStudy.design
    const group=keys=>ui('div','tail-fields',...keys.split(' ').map(control))
    function changed(){
      draft.dirty=true
      const demo=document.getElementById('city-plant-demo')
      if(demo)demo.disabled=true
      message('')
    }
    function control(name){
      const [prefix,k]=name.includes('-')?name.split('-'):['',name]
      const model=prefix?f.buyer:f
      const x=identify(el(k==='outlet'?'select':'input'),'plant-'+name)
      const hint=identify(small(''),x.id+'-hint')
      if(k==='outlet'){
        x.append(new Option(tr('Choose…','Seç…','Auswählen…'),''))
        for(const a of ['common','unresolved'])x.append(new Option(fate(a),a))
      }else if(k==='quality'){
        x.type='checkbox'
        x.checked=model[k]
      }else{
        const max={source:160,name:60}[k]
        x.type='text'
        x.inputMode=max?'text':['active','cure','buyer-start','buyer-end'].includes(name)?'numeric':'decimal'
        if(max)x.maxLength=max
      }
      if(k!=='quality'){x.required=true;x.value=model[k]}
      x.setAttribute('aria-describedby',hint.id)
      const edit=()=>{
        model[k]=k==='quality'?x.checked:x.value
        x.removeAttribute('aria-invalid')
        hint.textContent=''
        changed()
      }
      if(k==='quality'||k==='outlet')x.onchange=edit
      else x.oninput=edit
      const caption=el('span',labels[name].replace(' · ','\u00a0·\u00a0'))
      return k==='quality'?ui('label','tail-choice',x,caption,hint):ui('label','plant-field',caption,x,hint)
    }

    const mode=btn('plant-mode',expert?tr('Guided view','Rehberli görünüm','Geführte Ansicht'):tr('Expert view','Uzman görünümü','Expertenansicht'),()=>{
      draft.expert=!expert
      go('plant')
    })
    const bar=row(mode,btn('plant-back',tr('Keep draft and return','Taslağı koru ve dön','Entwurf behalten und zurück'),()=>go('project')))
    if(!v.plant&&!draft.dirty&&f.kind==='declared'){
      bar.prepend(btn('plant-demo',tr('Load synthetic example','Sentetik örnek yükle','Synthetisches Beispiel laden'),()=>{
        draft.f=initial(v.tail,true)
        go('plant')
      }))
    }
    if(!v.plant&&f.kind==='synthetic'){
      bar.append(btn('plant-clear',tr('Clear example','Örneği temizle','Beispiel löschen'),()=>{
        drafts.delete(id)
        open(v)
      }))
    }
    const feed=(label,value)=>ui('div','',small(label),el('strong',value))
    const panel=identify(box(el('div','r'+v.doc.revision+' · '+provenance(f.kind)+' · EUR '+v.routing.priceYear,'eyebrow'),
      title(heading()),ui('div','tail-feed',
        feed(f.gate+' → '+f.receiver+' · '+y.year,amount(y.accepted,yr())),
        feed(tr('Open days per year','Yıllık çalışma günü','Betriebstage pro Jahr'),v.tail.days),
        feed(tr('Receiver electricity budget','Tesisin elektrik bütçesi','Strombudget der Anlage'),amount(y.kwh,'kWh'))),
      small(tr('Accepted feed','Kabul edilen girdi','Angenommene Menge')+' · '+source(v.tail)),bar,
      note(tr('Fill every field, including zeros. Use a decimal point or comma, up to six places and no grouping.',
        'Sıfırlar dâhil tüm değerleri gir. Binlik ayırıcı kullanma. Nokta veya virgülden sonra en çok altı basamak gir.',
        'Alle Werte einschließlich Nullen angeben. Punkt oder Komma, bis zu sechs Nachkommastellen, keine Tausendertrennzeichen.')),
      control('source')),'plant-editor')
    function step(i,name,...contents){
      const d=ui('details','tail-step',ui('summary','',el('span',String(i+1).padStart(2,'0')),name),...contents)
      d.open=expert||!!draft.opened[i]
      d.ontoggle=()=>{if(d.isConnected&&!draft.expert)draft.opened[i]=d.open}
      panel.append(d)
    }
    step(0,tr('Set conversion assumptions','Dönüşüm varsayımlarını belirle','Umwandlung ansetzen'),
      note(tr('Apply loss to biodegradable dry matter only. Adjust water to final moisture, then screen the wet output.',
        'Kaybı yalnızca biyobozunur kuru maddeye uygula. Suyu son neme göre ayarla, ardından yaş ürünü ele.',
        'Nur biologisch abbaubare Trockenmasse abbauen. Wasser auf Endfeuchte einstellen, dann Feuchtprodukt sieben.')),
      group('loss moisture screen waterRate'))
    step(1,tr('Size the windrows','Yığınları boyutlandır','Mieten bemessen'),
      note(tr('Assume uniform feed on open days. Use the same trapezoidal section for both phases.',
        'Çalışma günlerinde sabit besleme varsay. İki evrede de aynı yamuk kesiti kullan.',
        'Gleichmäßigen Zulauf an Betriebstagen annehmen. Für beide Phasen gilt dasselbe Trapezprofil.')),
      group('density active cure reduction'),group('base top height length'),group('aisle end support land'))
    step(2,tr('Check aeration','Havalandırmayı kontrol et','Belüftung prüfen'),
      note(tr('Blower demand must fit the receiver’s existing electricity budget. It is already priced there.',
        'Fan tüketimi tesisin mevcut elektrik bütçesine sığmalı. Elektrik gideri bu bütçede hesaplandı.',
        'Der Gebläsestrom muss in das vorhandene Strombudget der Anlage passen. Er ist dort bereits eingepreist.')),
      group('oxygen airDensity factor'),group('hours fan specific'))
    const body=identify(el('div'),'plant-buyer-inputs')
    const toggle=btn('plant-toggle','',()=>{
      if(f.buyer){draft.buyer=f.buyer;f.buyer=null}
      else f.buyer=draft.buyer??{...blanks(buyerFields),quality:false}
      changed()
      renderBuyer()
      requestAnimationFrame(()=>{if(toggle.isConnected)toggle.focus({preventScroll:true})})
    })
    toggle.setAttribute('aria-controls',body.id)
    function renderBuyer(){
      toggle.textContent=f.buyer?tr('Remove buyer','Alıcıyı çıkar','Abnehmer entfernen'):tr('Add buyer','Alıcı ekle','Abnehmer hinzufügen')
      toggle.setAttribute('aria-expanded',String(!!f.buyer))
      body.replaceChildren()
      if(f.buyer)body.append(group('buyer-name buyer-source'),group('buyer-start buyer-end buyer-capacity buyer-price'),control('buyer-quality'))
    }
    renderBuyer()
    step(3,tr('Assign residues and product','Kalıntı ve ürünü yönlendir','Reststoffe und Produkt zuweisen'),
      note(tr('Enter distance even for unassigned loads. It is used only for landfill trips.',
        'Hedefi belirsiz yükler için de mesafe gir. Yalnızca depolamaya giden seferlerde kullanılır.',
        'Strecke auch für offene Mengen angeben. Sie zählt nur für Fahrten zur Deponie.')),
      group('storage outlet distance'),
      note(tr('Optional pickup at site comes before storage. Sales require a buyer and assumed quality acceptance. Stock starts at zero and carries forward.',
        'İsteğe bağlı alım tesiste stoklamadan önce yapılır. Satış için alıcı ve kalite kabulü gerekir. Stok sıfırdan başlar ve sonraki yıla devreder.',
        'Optionale Abholung vor der Einlagerung. Verkauf setzt Abnehmer und angenommene Qualitätserfüllung voraus. Der Bestand beginnt bei null und wird vorgetragen.')),
      toggle,body)
    panel.append(row(btn('plant-preview',tr('Review composting','Kompostlaştırmayı incele','Kompostierung prüfen'),()=>stage({op:'plant',...key(),next:f}),'')))
    root.append(panel)
  }

  // Hints describe server limits. Keep all parsing and acceptance on the host.
  function rangeHint(k){
    const integers={active:'1–365',cure:'0–365','buyer-start':'1–9999','buyer-end':'1–9999'}
    if(integers[k])return tr('Whole number','Tam sayı','Ganze Zahl')+' · '+integers[k]
    const max={loss:100,screen:100,density:100,reduction:100,support:100,oxygen:100,airDensity:100,
      base:10000,top:10000,height:10000,length:10000,aisle:10000,end:10000,hours:24,factor:100,
      distance:100000,land:1e9,fan:1e9,storage:1e9,'buyer-capacity':1e9}[k]??1e6
    const lower=['density','base','height','length','oxygen','airDensity','hours'].includes(k)?'0 < ':k==='factor'?'1 ≤ ':'0 ≤ '
    const field=tr('value','değer','Wert')
    return lower+field+(k==='moisture'?' < 100':' ≤ '+number(max))
  }

  function error(tag,k,why){
    const x=document.getElementById('plant-'+k)
    if(!x)return false
    const msg=({
      range:rangeHint(k),
      missing:['source','buyer-name','buyer-source'].includes(k)?
        tr('Enter text without leading or trailing spaces.','Başında veya sonunda boşluk olmayan bir metin gir.',
          'Text ohne Leerzeichen am Anfang oder Ende eingeben.'):why,
      plantWindow:tr('The last year cannot precede the first.','Son yıl ilk yıldan önce olamaz.','Das letzte Jahr darf nicht vor dem ersten liegen.'),
      plantGeometry:k==='top'?tr('Top width must fit within the base.','Üst genişlik tabanı aşamaz.','Kronenbreite darf die Sohlenbreite nicht überschreiten.'):
        tr('Increase windrow size. The count exceeds numerical limits.','Yığın boyutunu artır. Sayı, hesaplama sınırını aşıyor.','Mieten vergrößern. Anzahl außerhalb des Rechenbereichs.'),
      plantOxygen:tr('Negative oxygen demand. Check feed composition and loss.','Oksijen ihtiyacı negatif. Bileşimi ve kaybı kontrol et.','Negativer Sauerstoffbedarf. Zusammensetzung und Abbau prüfen.'),
      precision:tr('Use an unsigned decimal with up to six decimal places.','İşaretsiz sayı ve en fazla altı ondalık basamak kullan.','Zahl ohne Vorzeichen mit höchstens sechs Nachkommastellen eingeben.')
    })[tag]??why
    const d=x.closest('details')
    if(d)d.open=true
    x.setAttribute('aria-invalid','true')
    document.getElementById(x.id+'-hint').textContent=msg
    message(choices()[k]+' · '+msg,true)
    x.focus()
    x.scrollIntoView({block:'center'})
    return true
  }

  const terms=()=>({
    year:tr('Year','Yıl','Jahr'),
    feed:tr('Accepted feed','Kabul edilen girdi','Angenommener Zulauf'),
    dry:tr('Dry matter','Kuru madde','Trockenmasse'),
    water:tr('Feed water','Girdideki su','Wasser im Zulauf'),
    bio:tr('Biodegradable dry matter','Biyobozunur kuru madde','Biologisch abbaubare Trockenmasse'),
    loss:tr('Dry loss','Kuru madde kaybı','Trockenmasseverlust'),
    retained:tr('Retained dry matter','Kalan kuru madde','Verbleibende Trockenmasse'),
    gross:tr('Before screening','Eleme öncesi','Vor der Siebung'),
    productWater:tr('Water before screening','Eleme öncesi su','Wasser vor der Siebung'),
    addition:tr('Water added','Eklenen su','Wasserzugabe'),
    removed:tr('Water removed','Uzaklaştırılan su','Wasserentzug'),
    screen:tr('Screen rejects','Elek artığı','Siebrest'),
    product:tr('Screened product','Elenmiş ürün','Gesiebtes Produkt'),
    activeVolume:tr('Active volume','Aktif hacim','Rottevolumen'),
    curingVolume:tr('Curing volume','Olgunlaşma hacmi','Nachrottevolumen'),
    activeCount:tr('Active windrows','Aktif yığın sayısı','Mieten in Intensivrotte'),
    curingCount:tr('Curing windrows','Olgunlaşan yığın sayısı','Mieten in Nachrotte'),
    area:tr('Required area','Gerekli alan','Flächenbedarf'),
    landMargin:tr('Area margin','Alan marjı','Flächenreserve'),
    chon:tr('Oxidized C, H, O, N','Oksitlenen C, H, O, N','Oxidierte C-, H-, O-, N-Masse'),
    oxygen:tr('O₂ demand','O₂ ihtiyacı','O₂-Bedarf'),
    co2:'CO₂',nh3:'NH₃',reaction:tr('Net reaction water','Net tepkime suyu','Netto-Reaktionswasser'),
    air:tr('Annual air demand','Yıllık hava ihtiyacı','Jährlicher Luftbedarf'),
    hourly:tr('Air flow required','Gerekli hava debisi','Luftvolumenstrom'),
    fanMargin:tr('Fan margin','Fan marjı','Gebläsereserve'),
    kwh:tr('Blower demand','Fan tüketimi','Gebläsestrom'),
    budget:tr('Electricity budget','Elektrik bütçesi','Strombudget'),
    powerMargin:tr('Electricity margin','Elektrik marjı','Stromreserve'),
    opening:tr('Opening stock','Dönem başı stok','Anfangsbestand'),
    available:tr('Available for pickup','Alıma hazır ürün','Verfügbar zur Abholung'),
    sold:tr('Potential sales','Olası satış','Möglicher Absatz'),
    closing:tr('Closing stock','Dönem sonu stok','Endbestand'),
    overflow:tr('Overflow','Stok fazlası','Lagerüberschuss'),
    returned:tr('Returned to landfill','Depolamaya dönen','Rücklauf zur Deponie'),
    open:tr('Unassigned residues','Hedefi belirsiz kalıntı','Offene Reststoffe'),
    common:fate('common'),unresolved:tr('Network unassigned','Ağda hedefi belirsiz','Im Netz nicht zugewiesen'),
    margin:tr('Annual disposal margin','Yıllık bertaraf marjı','Jährliche Entsorgungsreserve'),
    occupied:tr('Annual use','Yıllık kullanım','Jahresbedarf'),
    cumulative:tr('Cumulative use','Birikimli kullanım','Gesamtbedarf'),
    remaining:tr('Remaining volume','Kalan hacim','Freies Volumen'),
    designMargin:tr('After reserve','Yedek sonrası','Nach Reserve'),
    stressMargin:tr('After reserve with all open loads','Tüm belirsiz yüklerle yedek sonrası','Nach Reserve mit allen offenen Mengen'),
    revenue:tr('Potential revenue','Olası gelir','Möglicher Erlös'),
    waterCost:tr('Water cost','Su gideri','Wasserkosten'),
    haul:tr('Return haul','Dönüş nakliyesi','Rücktransport'),
    disposal:tr('Additional disposal','Ek bertaraf','Zusätzliche Entsorgung'),
    baseline:tr('Without composting','Kompostlaştırma olmadan','Ohne Kompostierung'),
    total:tr('Cost before sales','Satış öncesi gider','Kosten vor Verkauf'),
    net:tr('Net network cost','Net ağ gideri','Netto-Netzkosten'),
    delta:tr('Change from baseline','Referansa göre fark','Änderung zur Basis'),
    status:tr('Network status','Ağ durumu','Netzstatus'),
    sale:tr('Pickup decision','Alım kararı','Abnahmeentscheidung'),
    flags:tr('Limits exceeded','Aşılan sınırlar','Überschrittene Grenzen'),
    uncertain:tr('Unassigned to date','Şimdiye kadar hedefi belirsiz','Bisher offene Mengen'),
    firstLimit:tr('Annual limit exceeded','Yıllık sınır aşımı','Jahresgrenze überschritten'),
    firstFull:tr('Volume shortfall','Hacim açığı','Volumen überschritten'),
    firstReserve:tr('Reserve shortfall','Yedek açığı','Reserve unterschritten'),
    firstOverflow:tr('Storage overflow','Stok kapasitesi aşımı','Lagerüberlauf'),
    firstUncertain:tr('Unassigned load','Hedefi belirsiz yük','Offene Menge')
  })
  const statuses=()=>({
    ok:tr('Within annual limits and landfill volume','Yıllık sınırlar ve depolama hacmi içinde','Jahresgrenzen und Deponievolumen eingehalten'),
    over:tr('Capacity exceeded','Kapasite aşıldı','Kapazität überschritten'),
    full:tr('Landfill volume exceeded','Depolama hacmi aşıldı','Deponievolumen überschritten'),
    unresolved:tr('Unassigned mass in this or an earlier year','Bu yıl veya önceki yıllarda hedefi belirsiz yük','Offene Mengen in diesem oder früheren Jahren'),
    empty:tr('No generation or opening stock','Atık veya dönem başı stok yok','Kein Aufkommen und kein Anfangsbestand')
  })
  const sales=()=>({
    none:tr('No buyer','Alıcı yok','Kein Abnehmer'),
    quality:tr('Quality acceptance missing','Kalite kabulü yok','Qualitätszusage fehlt'),
    closed:tr('Outside pickup years','Alım dönemi dışında','Außerhalb der Abnahmejahre'),
    empty:tr('No product available','Alıma hazır ürün yok','Kein Produkt verfügbar'),
    limit:tr('Pickup capacity reached','Alım kapasitesine ulaşıldı','Abnahmekapazität erreicht'),
    within:tr('All product fits pickup capacity','Alım kapasitesi tüm ürüne yeterli','Abnahmekapazität reicht für die gesamte Menge')
  })
  const money='baseline waterCost haul disposal total revenue net delta'
  const airspace='occupied cumulative remaining designMargin stressMargin'
  function unit(k){
    if(money.split(' ').includes(k))return 'EUR'
    if(airspace.split(' ').includes(k))return 'm³'
    return ({activeVolume:'m³',curingVolume:'m³',activeCount:'',curingCount:'',area:'m²',landMargin:'m²',
      air:'m³',hourly:'m³/h',fanMargin:'m³/h',kwh:'kWh',budget:'kWh',powerMargin:'kWh',
      opening:'t',available:'t',closing:'t',status:'',sale:'',flags:'',uncertain:''})[k]??yr()
  }

  const more=(label,...contents)=>ui('details','route-more',el('summary',label),...contents)
  const value=(k,text)=>identify(el('strong',text),'plant-value-'+k)
  const yesNo=b=>b?tr('Yes','Evet','Ja'):tr('No','Hayır','Nein')
  function details(v){
    const names=choices(),f=v.plant
    const items=more(tr('Assumptions and sources','Varsayımlar ve kaynaklar','Annahmen und Quellen'),
      small(v.plantStudy.model+' · r'+v.doc.revision),
      pair(tr('Routing','Yönlendirme','Verteilung'),source(v.routing)),
      pair(tr('Sorting','Ayırma','Sortierung'),source(v.flow)),
      pair(f.gate+' → '+f.receiver,source(v.tail)),
      pair(names.source,source(f)),
      ...fields.slice(1).map(k=>pair(names[k],k==='outlet'?fate(f[k]):f[k])))
    if(f.buyer){
      items.append(h(pickup()),...buyerFields.map(k=>pair(names['buyer-'+k],f.buyer[k])),
        pair(names['buyer-quality'],yesNo(f.buyer.quality)))
    }
    return items
  }

  // Each strip has its own mass basis. The text rows carry the exact same partition.
  function splitBar(keys,total,metric,y){
    const bands=ui('div','flow-stack'),data=ui('div','plant-legend')
    bands.setAttribute('aria-hidden','true')
    for(const [i,k] of keys.split(' ').entries()){
      const tone='flow-tone-'+i
      const band=el('div','',tone)
      band.style.width=(total?y[k]/total*100:0)+'%'
      bands.append(band)
      const item=metric(k,k!=='product'&&k!=='sold')
      item.classList.add(tone)
      data.append(item)
    }
    return ui('div','plant-strip',bands,data)
  }

  function results(v,approved){
    const s=v.plantStudy,y=s.design,t=terms()
    const status=statuses(),sale=sales()
    const limits={common:t.common,area:tr('Land','Alan','Fläche'),fan:tr('Fan','Fan','Gebläse'),energy:t.budget}
    const format=(r,k)=>{
      if(k==='status')return status[r.status]
      if(k==='sale')return sale[r.sale]
      if(k==='flags')return r.flags.map(id=>limits[id]??id).join(', ')||'—'
      if(k==='uncertain')return yesNo(r.uncertain)
      return amount(r[k],unit(k))
    }
    function metric(k,primary=true){
      const x=primary?value(k,format(y,k)):el('strong',format(y,k))
      if(k==='status'||k==='sale')x.dataset.code=y[k]
      const line=ui('div','desk-kpi',el('span',t[k]),x)
      if(y[k]<0&&k!=='delta'&&k!=='net'&&k!=='reaction')line.classList.add('plant-short')
      return line
    }
    const list=keys=>keys.split(' ').map(k=>metric(k))
    const group=(label,...content)=>ui('div','tail-section',h(label),...content)
    const split=(...content)=>ui('div','tail-split',...content)
    const band=ui('div','plant-status',metric('status'),metric('sale'))
    const title=tr('Composting scenario','Kompostlaştırma senaryosu','Kompostierungsszenario')
    const state=approved?tr('Session copy','Oturum kopyası','Sitzungskopie'):tr('Preview','Önizleme','Vorschau')
    const provenanceLine=source(v.plant)+(v.plant.kind===v.tail.kind?'':' · '+t.feed+' · '+provenance(v.tail.kind))
    const panel=identify(box(ui('div','eyebrow',state+' · '+title+' · ',value('year',String(y.year)),' · r'+s.revision),
      h(v.plant.gate+' → '+v.plant.receiver),small(provenanceLine)),'plant-result')
    if(approved&&drafts.get(versionId(v))?.dirty)panel.append(note(tr(
      'These results exclude your unsaved compost draft.',
      'Kaydedilmemiş kompost taslağın bu sonuçlara dâhil değil.',
      'Diese Ergebnisse enthalten den ungespeicherten Kompostentwurf nicht.')))
    panel.append(band)
    if(y.net===null){
      panel.append(warning(tr('No net cost issued. Quantities and revenues show potential only.',
        'Net gider verilmedi. Miktarlar ve gelirler yalnızca olası değerlerdir.',
        'Keine Nettokosten ausgewiesen. Mengen und Erlöse zeigen nur Potenziale.')))
    }
    if(y.flags.length)panel.append(metric('flags'))
    const inputs=ui('div','plant-head',...list('feed product sold net'))
    panel.append(inputs,note(tr('Conditional estimate. Yield, quality, sales and safe operation are unverified. Compare with the network without composting. Never add both totals.',
      'Koşullu tahmin. Verim, kalite, satış ve güvenli işletme doğrulanmadı. Kompostlaştırma olmayan ağ ile karşılaştır. Toplamları birbirine ekleme.',
      'Bedingte Schätzung. Ausbeute, Qualität, Absatz und Betriebssicherheit sind ungeprüft. Mit dem Netz ohne Kompostierung vergleichen. Summen getrennt halten.')))
    const process=group(tr('Material balance','Malzeme dengesi','Massenbilanz')+' · '+y.year,
      metric('addition'),pair(tr('Feed plus added water','Girdi ve eklenen su','Zulauf mit Zusatzwasser'),amount(y.feed+y.addition,yr())),
      splitBar('product screen loss removed',y.feed+y.addition,metric,y))
    const stock=group(pickup()+' · '+(v.plant.buyer?.name??sale.none),...list('opening available'),
      splitBar('sold closing overflow',y.available,metric,y))
    panel.append(split(process,stock))

    const price=' · EUR '+v.routing.priceYear
    const costs=group(tr('Network cost','Ağ gideri','Netzkosten')+price,...list('baseline waterCost haul disposal total revenue delta'),
      small(tr('Blower electricity is already budgeted. Leachate treatment remains separate.',
        'Fan elektriği bütçeye dâhil. Sızıntı suyu arıtması ayrı tutulur.',
        'Gebläsestrom ist bereits veranschlagt. Sickerwasserbehandlung bleibt separat.')))
    const capacity=group(tr('Capacity check','Kapasite kontrolü','Kapazitätsprüfung'),
      ...list('area landMargin hourly fanMargin kwh budget powerMargin'),
      small(tr('Negative margins show shortfalls.','Negatif marjlar açığı gösterir.','Negative Reserven zeigen Fehlmengen.')))
    panel.append(split(capacity,costs))
    const first=group(tr('First occurrence','İlk gerçekleşme','Erstes Auftreten')+' · '+s.years[0].year+' – '+s.years.at(-1).year,
      ...['firstLimit','firstOverflow','firstUncertain','firstReserve','firstFull'].map(k=>
        ui('div','desk-kpi',el('span',t[k]),value(k,s[k]==null?'—':String(s[k])))),
      small(tr('A dash means no event in this period. Reserve alone does not block costs.',
        'Çizgi bu dönemde olay olmadığını gösterir. Yedek açığı tek başına giderleri engellemez.',
        'Strich bedeutet kein Ereignis im Zeitraum. Eine Reserveunterschreitung allein sperrt keine Kosten.')))
    const landfill=group(t.common+' · '+y.year,...list('common margin remaining designMargin stressMargin'))
    panel.append(ui('div','tail-horizon',split(landfill,first)))
    if(s.firstUncertain!=null)panel.append(warning(tr('Reported use covers assigned loads. Open loads can reduce margins and uncertainty carries forward.',
      'Kullanım yönlendirilen yükleri kapsar. Belirsiz yükler marjları azaltabilir ve belirsizlik sonraki yıllara devreder.',
      'Verbrauch umfasst zugewiesene Mengen. Offene Mengen können Reserven verringern. Unsicherheit bleibt in Folgejahren bestehen.')))
    const physical=more(tr('Process and disposal details','Süreç ve bertaraf ayrıntıları','Prozess- und Entsorgungsdetails'),
      split(group(tr('Feed and windrows','Girdi ve yığınlar','Zulauf und Mieten'),...list('dry water bio retained gross productWater activeVolume activeCount curingVolume curingCount')),
        group(tr('Aeration estimate','Havalandırma tahmini','Abschätzung der Belüftung'),
          ...list('chon oxygen co2 nh3 reaction air'),note(tr('Separate C, H, O, N oxidation estimate. No measured emissions. Reaction water stays outside the feed balance.',
            'Ayrı C, H, O, N oksidasyon tahmini. Emisyon ölçümü yok. Tepkime suyu girdi dengesine eklenmez.',
            'Separate Schätzung der C-, H-, O-, N-Oxidation. Keine Emissionsmessung. Reaktionswasser bleibt außerhalb der Zulaufbilanz.')))),
      ...list('returned open unresolved uncertain occupied cumulative'))
    if(!y.flags.length)physical.append(metric('flags'))
    const table=(name,keys)=>{
      const cols=keys.split(' ')
      const view=makeTable([t.year,...cols.map(k=>t[k]+(unit(k)?' · '+unit(k):''))],
        s.years.map(r=>[String(r.year),...cols.map(k=>unit(k)?amount(r[k]):format(r,k))]))
      view.tabIndex=0
      view.setAttribute('role','region')
      view.setAttribute('aria-label',name)
      return more(name,view)
    }
    const ledgers=[physical,details(v),
      table(tr('Annual conversion','Yıllık dönüşüm','Jährliche Umwandlung'),'feed dry water bio loss retained addition removed gross productWater screen product'),
      table(tr('Windrows and area','Yığınlar ve alan','Mieten und Fläche'),'activeVolume activeCount curingVolume curingCount area landMargin'),
      table(tr('Aeration and energy','Havalandırma ve enerji','Belüftung und Energie'),'chon oxygen co2 nh3 reaction air hourly fanMargin kwh budget powerMargin'),
      table(tr('Annual inventory','Yıllık stok','Jahresbestand'),'opening product available sale sold closing overflow'),
      table(tr('Annual destinations','Yıllık hedefler','Jährlicher Verbleib'),'returned open common unresolved margin uncertain flags status'),
      table(tr('Landfill volume','Depolama hacmi','Deponievolumen'),airspace),
      table(tr('Network cost by year','Yıllara göre ağ gideri','Netzkosten pro Jahr')+price,money+' status')]
    return {panel,stock,ledgers}
  }

  async function download(op,suffix){
    const report=op==='plant-report'
    const {data,sha256}=await apiDesk(report?{op,...key(),lang:document.documentElement.lang}:{op,...key()})
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
    const a=el('a'),url=URL.createObjectURL(new Blob([bytes],{type:report?'application/zip':'application/octet-stream'}))
    a.href=url;a.download='OpenEnviro_Compost'+suffix;document.body.append(a);a.click();a.remove()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
    message('SHA-256 · '+sha256)
  }

  function result(v,prior,approved){
    const f=v.plant
    if(!v.tail)return document.createDocumentFragment()
    const action=btn('plant',drafts.has(versionId(v))?tr('Resume compost draft','Kompost taslağına dön','Kompostentwurf fortsetzen'):
      f?tr('Edit composting','Kompostlaştırmayı düzenle','Kompostierung bearbeiten'):
        tr('Plan composting','Kompostlaştırmayı planla','Kompostierung planen'),()=>open(v),'')
    if(!f){
      if(!approved&&prior?.plant)return box(h(tr('Remove composting','Kompostlaştırmayı kaldır','Kompostierung entfernen')),p(prior.plant.receiver))
      if(!approved)return document.createDocumentFragment()
      return box(row(action,small(v.tail.receiver+' · '+tr('Test windrows, air demand and product pickup using accepted feed.',
        'Kabul edilen girdiyle yığınları, hava ihtiyacını ve ürün alımını dene.',
        'Mit dem angenommenen Zulauf Mieten, Luftbedarf und Produktabnahme prüfen.'))))
    }
    const {panel,stock,ledgers}=results(v,approved)
    if(approved&&f.buyer){
      stock.append(row(btn('plant-no-buyer',tr('Review without a buyer','Alıcı olmadan incele','Ohne Abnehmer prüfen'),
        ()=>stage({op:'plant',...key(),next:{...f,buyer:null}}))))
    }
    if(prior?.plantStudy){
      const old=prior.plantStudy.design,y=v.plantStudy.design,t=terms()
      if(!approved&&prior.plant.buyer&&!f.buyer){
        const warningText=tr('Saving removes the buyer. Cancel to keep the current scenario.',
          'Kaydettiğinde alıcı kaldırılır. Mevcut senaryoyu korumak için iptal et.',
          'Beim Speichern wird der Abnehmer entfernt. Abbrechen, um das bisherige Szenario zu behalten.')
        const alert=identify(warning(warningText),'plant-no-buyer-warning')
        if(old.year===y.year&&v.routing.priceYear===prior.routing.priceYear){
          alert.append(el('strong',t.net+' · EUR '+v.routing.priceYear+' · '+amount(old.net)+' → '+amount(y.net)))
        }
        panel.prepend(alert)
      }
      panel.append(more(tr('Previous scenario','Önceki senaryo','Vorheriges Szenario')+' · '+prior.plant.receiver+' · '+old.year+' · r'+prior.doc.revision,
        ...['feed','product','sold','overflow','remaining'].map(k=>pair(t[k],amount(old[k],unit(k))+' → '+amount(y[k],unit(k))))))
    }
    if(approved){
      const notice=identify(note(tr('The ZIP report and project copy contain private project history. Review before sharing.',
        'ZIP raporu ve proje kopyası özel proje geçmişini içerir. Paylaşmadan önce kontrol et.',
        'ZIP-Bericht und Projektkopie enthalten den privaten Projektverlauf. Vor der Weitergabe prüfen.')),'plant-privacy')
      const actions=row(action,
        btn('plant-file',tr('Save with history','Geçmişle kaydet','Mit Verlauf sichern'),()=>download('save-copy','.oecity')),
        btn('plant-report',tr('Report ZIP','Rapor ZIP','Bericht als ZIP'),()=>download('plant-report','.zip')),
        btn('plant-process',tr('Process CSV','Süreç CSV','Prozess-CSV'),()=>download('plant-process','_Process.csv')),
        btn('plant-market',tr('Market CSV','Pazar CSV','Markt-CSV'),()=>download('plant-market','_Market.csv')),
        btn('plant-drop',tr('Review removal','Kaldırmayı incele','Entfernen prüfen'),()=>stage({op:'plant',...key(),next:null})))
      for(const button of actions.querySelectorAll('#city-plant-report,#city-plant-file'))button.setAttribute('aria-describedby',notice.id)
      panel.append(notice,actions)
    }
    panel.append(...ledgers)
    return panel
  }

  return {editor,result,error,clear:v=>drafts.delete(versionId(v))}
}
