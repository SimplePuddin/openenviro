/** UI drafts never own an issued result. Only the local desk can accept a revision. */
export function flowUI({root,ui,el,btn,pair,box,h,p,small,row,title,number,tr,yr,versionId,current,key,stage,apiDesk,message,go,provenance,makeTable}){
  const drafts=new Map()
  const group=(...xs)=>ui('div','flow-fields',...xs)
  const more=(name,...xs)=>ui('details','route-more',el('summary',name),...xs)
  const partKeys='name share water pick bio C H O N S P'.split(' ')
  const options='speed hours availability limit purity distance fee source receiver reject bypass excess target'.split(' ')
  const blank=keys=>Object.fromEntries(keys.map(k=>[k,'']))
  const sample=gate=>({version:1,gate,kind:'synthetic',source:'Synthetic · 60/40',speed:'4',hours:'10',availability:'100',
    receiver:'Mill 01',limit:'6570',purity:'90',distance:'25',fee:'4',target:'0',excess:'common',reject:'common',bypass:'common',
    parts:[{name:'Fibre',share:'60',water:'20',pick:'80',C:'40',H:'6',O:'35',N:'1',P:'0.5',S:'0.5',bio:'50'},
      {name:'Organics',share:'40',water:'50',pick:'10',C:'45',H:'6',O:'38',N:'3',P:'0.5',S:'0.5',bio:'75'}]})
  const label=k=>({
    entry:tr('Sorting line','Ayırma hattı','Sortierlinie'),
    source:tr('Source of assumptions','Varsayımların kaynağı','Quelle der Annahmen'),
    gate:tr('Sorting gate','Ayırma tesisi','Sortieranlage'),
    speed:tr('Throughput','İşleme kapasitesi','Durchsatz')+' · t/h',
    hours:tr('Hours per open day','Çalışma günü başına saat','Stunden je Betriebstag'),
    availability:tr('Availability','Kullanılabilirlik','Verfügbarkeit')+' · %',
    name:tr('Material','Malzeme','Material'),
    share:tr('Wet share','Yaş kütle payı','Feuchtanteil')+' · %',
    water:tr('Moisture','Nem','Wassergehalt')+' · %',
    pick:tr('To product','Ürüne geçen','Zum Produkt')+' · %',
    bio:tr('Biodegradable','Biyobozunur','Abbaubar')+' · %',
    target:tr('Target material','Hedef malzeme','Zielstoff'),
    receiver:tr('Receiver','Alıcı','Abnehmer'),
    limit:tr('Receiver limit','Alıcı sınırı','Abnahmelimit')+' · '+yr(),
    purity:tr('Minimum purity','En düşük saflık','Mindestreinheit')+' · %',
    distance:tr('To receiver','Alıcı mesafesi','Zum Abnehmer')+' · km',
    fee:tr('Receiver fee','Alıcı ücreti','Abnahmegebühr')+' · EUR/t',
    reject:tr('Sorting residue','Ayırma kalıntısı','Sortierrest'),
    bypass:tr('Unprocessed','İşlenemeyen','Unbearbeitet'),
    excess:tr('Not taken','Alınmayan ürün','Nicht abgenommen'),
    common:tr('Shared disposal','Ortak bertaraf','Gemeinsame Deponie'),
    unresolved:tr('Unresolved','Belirsiz','Offen'),
    within:tr('Receiver limits met','Alıcı koşulları sağlandı','Vorgaben erfüllt'),
    limitHit:tr('Receiver capacity exceeded','Alıcı kapasitesi aşıldı','Abnahmelimit überschritten'),
    quality:tr('Below minimum purity','Saflık yetersiz','Reinheit zu niedrig'),
    empty:tr('No output','Çıktı yok','Kein Produkt'),
    ok:tr('Within limits','Sınırlar içinde','Innerhalb der Grenzen'),
    over:tr('Capacity exceeded','Kapasite aşıldı','Kapazität überschritten'),
    delivered:tr('To receiver','Alıcıya giden','Zur Abnahme'),
    condition:tr('Wet purity','Yaş kütlede saflık','Feuchtreinheit'),
    feed:tr('Line feed','Hat girdisi','Zulauf'),
    total:tr('Network cost','Ağ gideri','Netzkosten'),
    reference:tr('Fixed yield reference','Sabit verimli referans','Vergleich mit fester Ausbeute'),
    unknown:tr('Uncharacterized dry','Tanımsız kuru madde','Nicht bestimmte Trockenmasse'),
    dry:tr('Dry solids','Kuru madde','Trockenmasse'),
    liquid:tr('Water','Su','Wasser')
  })[k]??k+' · %'
  const names=x=>x.parts.map((v,i)=>[String(i),(i+1)+' · '+v.name])
  const ids=v=>v.routing.sites.flatMap((s,i)=>s.mode==='sort'?['ABCDEF'[i]]:[])
  const note=()=>tr('This alternative replaces the yield at one gate. Do not add the reference totals.',
    'Bu senaryo bir tesisin sabit veriminin yerine geçer. Referans toplamlarını ekleme.',
    'Diese Variante ersetzt die Ausbeute einer Anlage. Referenzwerte nicht addieren.')
  const amount=n=>n==null?'—':number(n)
  function open(v){
    const id=versionId(v)
    if(!drafts.has(id)){
      const fresh={...blank(options),version:1,kind:'declared',gate:ids(v)[0],parts:[blank(partKeys),blank(partKeys)]}
      drafts.set(id,{f:v.flow?structuredClone(v.flow):fresh,expert:false})
      if(drafts.size>24)drafts.delete(drafts.keys().next().value)
    }
    go('flow')
  }
  function editor(){
    const v=current(),draft=drafts.get(versionId(v)),{f,expert}=draft
    const total=el('strong'),duty=el('span')
    total.setAttribute('role','status')
    function summary(){
      const sum=f.parts.map(x=>x.share.replace(',','.'))
      const visible=sum.every(x=>/^(?:\d+(?:\.\d{1,6})?|\.\d{1,6})$/.test(x)&&Number(x)<=100)
      const value=visible?sum.reduce((a,x)=>a+Math.round(Number(x)*1e6),0):null
      total.className=value===100000000?'route-good':'route-bad'
      total.textContent=tr('Feed mix','Bileşim','Gemisch')+' · '+(visible?String(value/1e6).replace('.',tr('.',',',',')):'—')+' / 100%'
      const site=v.routing.sites['ABCDEF'.indexOf(f.gate)]
      duty.textContent=site.share+'% · '+site.days+' '+tr('operating days','çalışma günü','Betriebstage')+' · '+v.routing.priceYear+' EUR'
    }
    function control(k,i=null,choices=null){
      const obj=i===null?f:f.parts[i],x=el(choices?'select':'input')
      const id=(i===null?'':i+'-')+k
      x.id='flow-'+id;x.required=true
      if(choices){
        x.append(new Option(tr('Choose…','Seç…','Wählen…'),''))
        for(const [a,b] of choices)x.append(new Option(b,a))
        if(k==='gate')x.options[0].disabled=true
      }else{
        const length={name:48,source:160,receiver:60}[k]
        x.type='text';x.maxLength=length??32;x.inputMode=length?'text':'decimal'
      }
      x.value=obj[k]
      const hint=small('');hint.id=x.id+'-hint'
      x.setAttribute('aria-describedby',hint.id)
      if(i!==null)x.setAttribute('aria-label',(i+1)+' · '+label(k))
      x.oninput=()=>{
        obj[k]=x.value;x.removeAttribute('aria-invalid');hint.textContent='';message('')
        if(k==='name')document.getElementById('flow-target').options[i+1].textContent=names(f)[i][1]
        if(['gate','share'].includes(k))summary()
      }
      if(choices)x.onchange=x.oninput
      return ui('label','',label(k),x,hint)
    }
    const bar=row(btn('flow-mode',expert?tr('Guided','Rehberli','Geführt'):tr('Expert','Uzman','Experte'),()=>{
      draft.expert=!expert;go('flow')
    }),btn('flow-back',tr('Keep draft and return','Taslağı koru ve dön','Entwurf behalten und zurück'),()=>go('project')))
    if(!v.flow&&f.kind==='declared'&&options.every(k=>!f[k])&&f.parts.length===2&&f.parts.every(c=>partKeys.every(k=>!c[k])))
      bar.prepend(btn('flow-demo',tr('Load synthetic mix','Sentetik bileşim yükle','Beispielgemisch laden'),()=>{
        draft.f=sample(f.gate);go('flow')
      },''))
    if(f.kind==='synthetic'&&!v.flow)bar.append(btn('flow-clear',tr('Clear example','Örneği temizle','Beispiel löschen'),()=>{
      drafts.delete(versionId(v));open(v)
    }))
    const top=box(el('div','r'+v.doc.revision+' · '+provenance(f.kind),'eyebrow'),title(label('entry')),p(note()),bar,
      group(control('gate',null,ids(v).map(id=>[id,id])),control('source')),row(duty,total))
    const cards=ui('div','flow-parts')
    f.parts.forEach((c,i)=>{
      const chem=more(tr('Dry basis','Kuru madde bazında','Trockenbasis')+' · %',
        p(tr('Enter six elements totaling at most 100%. Biodegradability is a separate fraction.',
          'Altı elementin toplamı en çok %100 olabilir. Biyobozunur payı ayrıca gir.',
          'Sechs Elemente mit höchstens 100 % in Summe. Abbaubarkeit separat eingeben.')),
        group(...partKeys.slice(4).map(k=>control(k,i))))
      chem.open=expert
      const card=box(h(tr('Component','Bileşen','Stoff')+' '+(i+1)),group(...partKeys.slice(0,4).map(k=>control(k,i))),chem)
      if(f.parts.length>2)card.append(btn('flow-remove-'+i,tr('Remove row','Satırı kaldır','Zeile entfernen')+' '+(i+1),()=>{
        if(f.target!=='')f.target=Number(f.target)===i?'':String(Number(f.target)-(Number(f.target)>i?1:0))
        f.parts.splice(i,1);go('flow')
      }))
      cards.append(card)
    })
    const first=box(h(tr('1 · Incoming material','1 · Gelen malzeme','1 · Eingangsmaterial')),
      p(tr('Shares refer only to this gate. Enter percentages, including zeros. Capture applies to the processed fraction of each component.',
        'Paylar yalnızca seçilen tesisin girdisine aittir. Sıfırlar dahil tüm yüzdeleri gir. Ürüne geçen pay, her bileşenin işlenen kısmına uygulanır.',
        'Anteile nur für diese Anlage. Auch Nullen eintragen. Produktanteil je verarbeitetem Stoff angeben.')),cards)
    if(f.parts.length<8)first.append(btn('flow-add',tr('Add component','Bileşen ekle','Stoff hinzufügen'),()=>{
      f.parts.push(blank(partKeys));go('flow');document.getElementById('flow-'+(f.parts.length-1)+'-name').focus()
    }))
    const fate=['common','unresolved'].map(k=>[k,label(k)])
    const plant=box(h(tr('2 · Line and receiver','2 · Hat ve alıcı','2 · Linie und Abnahme')),
      group(control('speed'),control('hours'),control('availability')),
      p(tr('The gate calendar limits operating time. Unprocessed waste goes directly to its stated outlet.',
        'Çalışma süresini tesis takvimi sınırlar. İşlenemeyen atık doğrudan belirlenen çıkışa gider.',
        'Der Betriebskalender begrenzt die Zeit. Überschüsse gehen direkt zum gewählten Ziel.')),
      group(control('target',null,names(f)),...['receiver','purity','limit','distance','fee'].map(k=>control(k))),
      p(tr('Below the purity threshold the entire lot is refused. Otherwise apply the annual receiver limit.',
        'Saflık eşiği sağlanmazsa partinin tamamı reddedilir. Sağlanırsa yıllık alıcı sınırı uygulanır.',
        'Unter der Mindestreinheit entfällt die ganze Partie. Sonst gilt das Jahreslimit.')),
      group(...['bypass','reject','excess'].map(k=>control(k,null,fate))))
    summary()
    const preview=btn('flow-preview',tr('Review flows','Akışları incele','Stoffströme prüfen'),()=>stage({op:'flow',...key(),next:f}),'')
    root.append(top,ui('div','flow-editor',first,plant),ui('div','desk-row desk-controls',preview,
      btn('flow-return',tr('Return','Geri dön','Zurück'),()=>go('project'))))
  }
  function error(code,k,why){
    const x=document.getElementById('flow-'+k)
    if(!x)return false
    const msg=({
      composition:tr('Wet shares must add to 100%.','Yaş payların toplamı %100 olmalı.','Feuchtanteile müssen 100 % ergeben.'),
      elements:tr('Element total exceeds 100%.','Element toplamı %100’ü aşıyor.','Elementsumme über 100 %.'),
      duplicatePart:tr('Use distinct names.','Farklı adlar kullan.','Eindeutige Namen verwenden.'),
      target:tr('Choose a component with positive feed.','Payı sıfırdan büyük bir bileşen seç.','Stoff mit positivem Anteil wählen.'),
      precision:tr('Use one decimal mark and at most six decimals.','Tek ondalık ayırıcı ve en çok altı basamak kullan.','Höchstens sechs Nachkommastellen.')
    })[code]??why
    x.setAttribute('aria-invalid','true')
    if(x.closest('details'))x.closest('details').open=true
    document.getElementById(x.id+'-hint').textContent=msg
    message(msg,true);x.focus();x.scrollIntoView({block:'center'})
    return true
  }
  async function download(op,name){
    const {data,sha256}=await apiDesk({op,...key()})
    const a=el('a'),url=URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))]))
    a.href=url;a.download='OpenEnviro_Flow'+name;document.body.append(a);a.click();a.remove()
    setTimeout(()=>URL.revokeObjectURL(url),30000);message('SHA-256 · '+sha256)
  }
  function result(v,prior,approved){
    const f=v.flow,study=v.flowStudy
    const action=btn('flow',drafts.has(versionId(v))?tr('Resume line draft','Hat taslağına dön','Entwurf fortsetzen'):
      tr('Model a sorting line','Ayırma hattı modelle','Sortierlinie modellieren'),()=>open(v),'')
    if(!f){
      if(!approved&&prior?.flow)return box(h(tr('Remove line assumptions','Hat varsayımlarını kaldır','Linie entfernen')),p(label('reference')))
      if(!approved||!v.routing||!ids(v).length)return document.createDocumentFragment()
      return box(row(action,small(tr('Trace materials, purity and bypass at one sorting gate.',
        'Bir ayırma tesisinde bileşimi, saflığı ve işlenemeyen miktarı izle.',
        'Stoffe, Reinheit und Überlauf an einer Sortieranlage verfolgen.'))))
    }
    const panel=box(),y=study.design
    panel.id='flow-result'
    const head=ui('div','flow-heading',el('div',label('entry')+' '+f.gate+'   /   '+y.year+'   /   r'+study.revision,'eyebrow'),
      el('span',label(y.status),y.status==='ok'?'route-good':'route-bad'))
    const units=x=>amount(x)+' '+yr()
    const ratio=x=>x===null?'—':amount(x*100)+'%'
    const foot=small(tr('Intake fee includes bypass. Two haul legs, receiver and disposal fees included. No sales or storage model.',
      'Kabul ücreti işlenemeyen yükü de kapsar. İki taşıma ayağı, alıcı ve bertaraf giderleri dahildir. Satış ve depolama takvimi hesaplanmaz.',
      'Annahme inklusive Überlauf. Beide Transporte, Abnahme und Deponie enthalten. Ohne Verkauf und Lagerplanung.'))
    panel.append(head,h(tr('Where the load goes','Yük nereye gidiyor?','Verbleib der Mengen')),p(note()))
    const balance=ui('div','flow-balance')
    const chart=ui('div','flow-stack')
    chart.setAttribute('aria-hidden','true')
    for(const [i,k] of ['delivered','common','unresolved'].entries()){
      const mass=y.bins[i][0],part=y.feed?mass/y.feed:0
      const band=el('div','','flow-tone-'+i);band.style.width=(100*part)+'%';chart.append(band)
      const value=el('strong',units(mass));value.id='flow-mass-'+i
      balance.append(ui('div','flow-cell flow-tone-'+i,el('span',label(k)),value,
        small((y.feed?ratio(part):'—')+(i===0?' · '+f.receiver:''))))
    }
    panel.append(row(el('strong',label('feed')+' · '+units(y.feed)),small(provenance(f.kind)+' · '+f.source)),chart,balance)
    const detail=ui('div','flow-stats')
    const left=ui('div','',h(tr('Product check','Ürün kontrolü','Produktprüfung')),
      pair(label('target'),f.parts[Number(f.target)].name),pair(label('condition'),ratio(y.purity)+' / '+f.purity+'%'),
      pair(tr('Target captured','Yakalanan hedef payı','Zielstoffausbeute'),ratio(y.recovery)),
      pair(tr('Before acceptance','Kabul öncesi','Vor Abnahme'),units(y.gross)),
      el('p',label(y.disposition==='limit'?'limitHit':y.disposition),y.excess?'desk-warning':''))
    const right=ui('div','',h(tr('Whole network','Tüm ağ','Gesamtnetz')),
      pair(label('common'),units(y.common)),pair(label('unresolved'),units(y.unresolved)),
      pair(tr('Disposal margin','Bertaraf marjı','Deponiereserve'),(y.unresolved?'≤ ':'')+units(y.margin)),
      pair(label('total')+' · '+v.routing.priceYear,y.total===null?'—':amount(y.total)+' EUR'),
      pair(label('reference'),y.baseline===null?'—':amount(y.baseline)+' EUR'))
    if(y.total===null)right.append(el('p',tr('Cost withheld','Gider hesaplanmadı','Keine Kostenangabe')+' · '+label(y.status)+' '+y.flags.map(id=>id==='common'?label(id):id).join(', '),'desk-warning'))
    detail.append(left,right)
    const skipped=tr('First bypass','İlk işlenemeyen yük','Erster Überlauf')
    const gaps=tr('First unpriced year','Gideri hesaplanamayan ilk yıl','Erstes Jahr ohne Kostenansatz')
    panel.append(detail,foot,row(...['bypass','reject','excess'].map(k=>el('span',label(k)+' · '+units(y[k])+' → '+label(f[k]),'flow-chip'))),
      row(el('strong',skipped+' · '+(study.firstBypass??'—')),el('span',gaps+' · '+(study.firstBlocked??'—'))))
    if(prior?.flowStudy){
      const old=prior.flowStudy.design
      panel.append(pair(tr('Historical receiver load','Geçmiş alıcı yükü','Frühere Abnahme')+' · '+old.year+' r'+prior.doc.revision,amount(old.received)+' → '+units(y.received)))
    }
    if(approved){
      panel.append(row(action,btn('flow-file',tr('Save with history','Geçmişle kaydet','Mit Verlauf sichern'),()=>download('save-copy','.oecity')),
        btn('flow-years',tr('Annual CSV','Yıllık CSV','Jahres-CSV'),()=>download('flow-years','_Years.csv')),
        btn('flow-ledger',tr('Balance CSV','Denge CSV','Bilanz-CSV'),()=>download('flow-ledger','_Ledger.csv')),
        btn('flow-drop',tr('Review removal','Kaldırmayı incele','Entfernen prüfen'),()=>stage({op:'flow',...key(),next:null}))))
    }
    const m=more(tr('Component split','Bileşen dağılımı','Stoffaufteilung')+' · '+yr(),
      makeTable([label('name'),...['delivered','excess','reject','bypass'].map(label)],
        y.ledger.map((x,i)=>[(i+1)+' · '+f.parts[i].name,...x.map(amount)])))
    const vector=more(tr('Water, dry matter and elements','Su, kuru madde ve elementler','Wasser, Trockenmasse und Elemente')+' · '+yr(),
      p(tr('Dry elements and biodegradable dry matter are separate views. Never add them.',
        'Elementler ve biyobozunur madde aynı kuru kütlenin iki ayrı görünümüdür. Toplama.',
        'Elemente und abbaubare Stoffe sind zwei Ansichten der Trockenmasse. Nicht addieren.')),
      makeTable([label('name'),label('delivered'),label('common'),label('unresolved')],
        [label('feed'),label('liquid'),label('dry'),'C','H','O','N','S','P',label('unknown'),
          tr('Biodegradable','Biyobozunur','Abbaubar'),tr('Other dry','Diğer kuru madde','Übrige Trockenmasse')].map((name,i)=>[name,...y.bins.map(x=>amount(x[i]))])))
    const annual=more(tr('Annual network demand','Yıllık ağ talebi','Jahresbedarf im Netz')+' · '+yr(),
      makeTable([tr('Year','Yıl','Jahr'),label('feed'),label('bypass'),label('delivered'),label('common'),label('unresolved'),'EUR',tr('Status','Durum','Status')],
        study.years.map(x=>[String(x.year),...[x.feed,x.bypass,x.received,x.common,x.unresolved,x.total].map(amount),label(x.status)])))
    const info=more(tr('Inputs and scope','Girdiler ve kapsam','Eingaben und Umfang'),
      p(tr('Uniform mix and operating assumptions across years. No reaction, recirculation or market approval.',
        'Bileşim ve işletme varsayımları tüm yıllarda sabit. Tepkime, geri devir ve pazar onayı kapsam dışı.',
        'Konstante Mischung und Annahmen in allen Jahren. Keine Reaktion, Rückführung oder Marktzulassung.')),
      small(study.model+' · '+study.fingerprint),small('SHA-256 · '+v.archiveHash),
      ...['gate','source','speed','hours','availability','receiver','purity','limit','distance','fee'].map(k=>pair(label(k),f[k])),
      makeTable(partKeys.map(label),f.parts.map(c=>partKeys.map(k=>c[k]))))
    for(const section of [m,vector,annual,info]){
      for(const t of section.querySelectorAll('.tablewrap')){
        t.tabIndex=0;t.setAttribute('role','region');t.setAttribute('aria-label',section.firstChild.textContent)
      }
      panel.append(section)
    }
    return panel
  }
  return {editor,result,error,clear:v=>drafts.delete(versionId(v))}
}
