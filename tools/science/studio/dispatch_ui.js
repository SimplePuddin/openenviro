import {sitePanel} from './site_ui.js'
// The project supplies all physical feed. A file can supply only controls.
export function networkPanel({root,ui,box,row,h,p,small,pair,btn,title,tr,key,apiDesk,message,navigate}){
  let context, draft, report, confirmed=false, index=0, epoch=0
  const t=s=>tr(...s.split('|'))
  const n=x=>x==null?'—':x.toLocaleString(lang,Math.abs(x)>0&&Math.abs(x)<0.005?
    {maximumSignificantDigits:3}:{maximumFractionDigits:2})
  const mass=()=>t('t/year|t/yıl|t/Jahr')
  const energy=()=>t('kWh/year|kWh/yıl|kWh/Jahr')
  const names={
    share:'AD share|Çürütme payı|Vergärungsanteil',capacity:'Digester intake|Çürütücü girişi|Fermenterzulauf',
    reactor:'Working volume|Çalışma hacmi|Arbeitsvolumen',conversion:'Conversion|Dönüşüm|Umsatz',
    capture:'Gas capture|Gaz toplama|Gasfassung',chp:'CHP share of captured gas|Toplanan gazda kojenerasyon payı|BHKW-Anteil des gefassten Gases',
    water:'Added water|Eklenen su|Zusatzwasser',aux:'AD electricity use|Çürütme elektrik tüketimi|Strombedarf der Vergärung',
    cakeLimit:'Cake receiver|Katı fraksiyon alıcısı|Feststoffabnahme', liquidLimit:'Liquid receiver|Sıvı fraksiyon alıcısı|Flüssigkeitsabnahme',
    sideLimit:'NH₃ and H₂S side streams|NH₃ ve H₂S yan akış alıcısı|NH₃- und H₂S-Nebenstromabnahme',
    thermal:'WtE intake|Enerji tesisi girişi|Feuerungsdurchsatz', minimum:'Minimum wet LHV|Asgari yaş alt ısıl değer|Mindestheizwert feucht',
    lime:'Calcium hydroxide|Kalsiyum hidroksit|Calciumhydroxid',
    ashLimit:'Ash and dry residues|Kül ve kuru kalıntı alıcısı|Asche- und Reststoffabnahme',
    grid:'Grid export|Şebekeye verilebilen elektrik|Netzeinspeisung',heat:'External heat demand|Haricî ısı talebi|Externer Wärmebedarf',
    sorting:'Sorting electricity|Ayırma elektriği|Sortierstrom',fraction:'Residual share|Kalıntı payı|Reststoffanteil',
    lhv:'Dry LHV|Kuru alt ısıl değer|Heizwert trocken',fossil:'Fossil share of carbon|Karbonun fosil payı|Fossiler Kohlenstoffanteil',
    chlorine:'Chlorine, dry|Kuru bazda klor|Chlor, trocken',source:'Source or assumption|Kaynak veya varsayım|Quelle oder Annahme',
    asOf:'Reference date|Referans tarihi|Bezugsdatum'
  }
  const labels={
    adBypass:'AD overflow to compost|Çürütmeden komposta|Überlauf zur Kompostierung',
    thermalBypass:'WtE bypass to shared intake|Isıl işlemden ortak tesise|Bypass zur Deponie',
    cake:names.cakeLimit,liquid:names.liquidLimit,ash:names.ashLimit,side:names.sideLimit,
    common:'Shared intake|Ortak giriş|Deponieannahme',space:'No space|Hacim tükendi|Volumen erschöpft',
    reserve:'Reserve used|Yedek hacim kullanıldı|Reserve genutzt',unassigned:'Missing destination|Hedef eksik|Verbleib offen',
    grid:names.grid,heat:names.heat,area:'Compost area|Kompost alanı|Kompostfläche',
    fan:'Blower|Üfleyici|Gebläse',energy:'Blower electricity|Üfleyici elektriği|Gebläsestrom'
  }
  const site=sitePanel({root,ui,box,row,h,p,small,pair,btn,title,t,n,apiDesk,message,section,bar,
    reload:()=>navigate('dispatch'),ref:()=>({...identity(),network:report.settings,networkProof:report.proof})})
  function leave(){site.leave();epoch++;context=draft=report=null;confirmed=false;index=0}
  async function start(){
    leave()
    const e=epoch,c=await apiDesk({op:'network-context',...key()})
    if(e!==epoch)return
    context=c
    draft=structuredClone(c.teaching)
    // The teaching assumptions are always marked and require explicit consent.
    navigate('dispatch')
  }
  const identity=()=>({id:context.id,revision:context.revision,basis:context.basis,recovery:context.recovery})
  function error(code,k,why){
    if(site.opened()&&code!=='conflict')return site.error(code,k,why)
    const field=$('net-'+k)
    if(field){field.setAttribute('aria-invalid','true');field.focus()}
    const reasons={
      input:'Enter a date, source or a nonnegative value within range. Up to six decimals.|Tarihi, kaynağı veya değeri kontrol et. En çok altı ondalık kullan. Negatif değer girme.|Datum, Quelle oder Wertebereich prüfen. Höchstens sechs Nachkommastellen.',
      thermalLhv:'Wet LHV below threshold. Review the blend.|Yaş alt ısıl değer eşik altında. Karışımı gözden geçir.|Heizwert zu niedrig. Mischung prüfen.',
      thermalInput:'Check dry composition and reagent dose.|Kuru bileşimi ve kireç dozunu kontrol et.|Trockenanteile und Kalkmenge prüfen.',
      adInventory:'The eligible substrate exceeds the feed inventory.|Uygun substrat, beslemedeki mevcut miktarı aşıyor.|Verfügbares Substrat reicht nicht aus.',
      networkFile:'Use the original input file with the same physical project.|Aynı fiziksel projeye ait özgün girdi dosyasını kullan.|Originaldatei für dasselbe Projekt verwenden.',
      feedOrder:'Repeated or missing feed.|Eksik veya mükerrer akış.|Fehlender oder doppelter Stoffstrom.'
    }
    if(code==='conflict'){leave();navigate('home')}
    message(reasons[code]?t(reasons[code]):why,true)
  }
  function field(k,unit='',place=draft,prefix=''){
    const x=el('input');x.id='net-'+prefix+k
    x.type=k==='asOf'?'date':'text'
    x.maxLength=k==='source'?140:20
    if(!['source','asOf'].includes(k))x.inputMode='decimal'
    x.value=place[k]
    x.oninput=()=>{
      place[k]=x.value
      x.removeAttribute('aria-invalid')
      confirmed=false;$('net-ok').checked=false;$('city-net-run').disabled=true;message('')
    }
    const label=ui('label','',t(names[k]),unit?' · '+unit:'',x)
    return label
  }
  function inputs(){
    const m=mass(),day=t('wet t/day|yaş t/gün|t nass/Tag'),e=energy()
    const grid=(...children)=>ui('div','net-grid',...children)
    const ad=(k,u)=>field(k,u,draft.ad)
    const sample=btn('net-sample',t('Restore teaching values|Örnek değerleri geri yükle|Beispielwerte laden'),()=>{
      draft=structuredClone(context.teaching);confirmed=false;navigate('dispatch')
    })
    const file=el('input');file.type='file';file.accept='.json';file.id='net-file'
    file.onchange=()=>{confirmed=false;$('net-ok').checked=false;$('city-net-run').disabled=true}
    const restore=btn('net-replay',t('Check and load inputs|Girdileri doğrula ve yükle|Eingaben prüfen und laden'),async()=>{
      const e=epoch,f=file.files[0],ref=identity()
      confirmed=false;$('net-ok').checked=false;$('city-net-run').disabled=true
      if(!f||f.size>24576)throw Error('networkFile')
      const data=btoa(String.fromCharCode(...new Uint8Array(await f.arrayBuffer())))
      const settings=await apiDesk({op:'network-replay',...ref,data})
      if(e!==epoch)return
      draft=settings;navigate('dispatch')
      message(t('Inputs loaded. Review before running.|Girdiler yüklendi. Çalıştırmadan önce incele.|Eingaben geladen. Bitte prüfen.'))
    })
    root.append(box(h(t('01 · Assumptions|01 · Varsayımlar|01 · Annahmen')),
      p(t('Start with synthetic values. Each run leaves your project unchanged.|Başlangıç değerleri sentetiktir. Hesaplama projenizi değiştirmez.|Die Startwerte sind synthetisch. Das Projekt bleibt unverändert.')),
      grid(field('source'),field('asOf')),row(sample),
      ui('label','',t('Saved inputs|Kayıtlı girdiler|Gespeicherte Eingaben')+' · JSON',file),row(restore)))
    root.append(box(h(t('02 · Compost and digestion|02 · Kompost ve çürütme|02 · Kompost und Vergärung')),
      p(t('Feed above either digester limit stays with compost. Uncaptured methane is tracked separately.|Giriş veya hacim sınırını aşan kısım komposta döner. Yakalanmayan metan ayrı izlenir.|Bei Überschreitung von Zulauf oder Volumen geht der Rest zur Kompostierung. Methanverluste werden separat erfasst.')),
      grid(ad('share','%'),ad('capacity',day),ad('reactor','m³'),ad('conversion','%'),ad('capture','%'),
           ad('chp','%'),ad('water','t/t'),ad('aux','kWh/t'),ad('cakeLimit',m),ad('liquidLimit',m),field('sideLimit',m))))
    const waste=box(h(t('03 · Energy from residuals|03 · Kalıntıdan enerji|03 · Energie aus Reststoffen')),
      p(t('Only sorted stream residues already routed to shared disposal qualify. One thermal limit applies in proportion to offers.|Yalnızca ayırma hattından ortak bertarafa yönlendirilmiş kalıntılar uygundur. Isıl kapasite teklif edilen miktarlarla orantılı paylaşılır.|Nur Sortierreste für die gemeinsame Deponie sind verfügbar. Das thermische Limit wird proportional aufgeteilt.')),
      grid(field('thermal',day),field('minimum','MJ/kg'),field('lime','kg/t'),field('ashLimit',m)))
    context.parts.forEach((name,i)=>{
      const f=(k,u)=>field(k,u,draft.feeds[i],'f'+i+'-')
      waste.append(el('h3',name),grid(f('fraction','%'),f('lhv','MJ/kg'),f('fossil','%'),f('chlorine','%')))
    })
    waste.append(small(t('Dry matter outside CHONS and declared chlorine stays in ash, including P. No auxiliary fuel.|Kuru maddede CHONS ve beyan edilen klor dışında kalan kısım fosforla birlikte külde kalır. Yardımcı yakıt yoktur.|Der trockene Rest nach CHONS und Chlor bleibt einschließlich P in der Asche. Kein Zusatzbrennstoff.')))
    root.append(waste)
    const agreed=el('input');agreed.type='checkbox';agreed.id='net-ok';agreed.checked=confirmed
    const run=btn('net-run',t('Calculate all years|Tüm yılları hesapla|Alle Jahre berechnen'),async()=>{
      const e=epoch,settings=structuredClone(draft)
      for(const group of [settings,settings.ad,...settings.feeds]){
        for(const [k,v] of Object.entries(group))if(typeof v==='string'&&k!=='source')group[k]=v.trim().replace(',','.')
      }
      const next=await apiDesk({op:'network-run',...identity(),settings,confirm:confirmed})
      if(e!==epoch)return
      report=next;index=0;navigate('dispatch')
    },'')
    run.disabled=!confirmed
    agreed.onchange=()=>{confirmed=agreed.checked;run.disabled=!confirmed}
    const c=context.constants
    root.append(box(h(t('04 · Shared energy limits|04 · Ortak enerji sınırları|04 · Gemeinsame Energiegrenzen')),
      grid(field('sorting','kWh/t'),field('grid',e),field('heat',e)),
      p(t('Local demand is served first. Excess stays visible without a revenue credit.|Önce yerel tüketim karşılanır. Fazla enerji görünür kalır ve gelir yazılmaz.|Eigenbedarf zuerst. Überschüsse bleiben ohne Erlösgutschrift sichtbar.')),
      small(t('Boiler efficiency|Kazan verimi|Kesselwirkungsgrad')+' '+n(c.boilerEfficiency*100)+'% · '+
        t('electricity / heat from recovered energy|kazanılan enerjiden elektrik / ısı|Strom / Wärme aus Rückgewinnung')+
        ' '+n(c.electricFractionOfRecovered*100)+'% / '+n(c.heatFractionOfRecovered*100)+'% · '+
        t('heat use|ısı kullanımı|Wärmenutzung')+' '+n(c.heatUtilizationFraction*100)+'% · '+n(c.auxElectricKwhPerT)+' kWh/t'),
      row(ui('label','cap-approval',agreed,t('I reviewed these synthetic assumptions.|Sentetik varsayımları inceledim.|Ich habe die synthetischen Annahmen geprüft.'))),run))
  }
  function download(format,label){
    return btn('net-'+format,t(label),async()=>{
      const e=epoch
      const data=await apiDesk({op:'network-export',...identity(),format,proof:report.proof,settings:report.settings,confirm:true})
      if(e!==epoch)return
      const raw=Uint8Array.from(atob(data.data),c=>c.charCodeAt(0))
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('')
      if(hash!==data.sha256||e!==epoch)throw Error('conflict')
      const a=el('a'),url=URL.createObjectURL(new Blob([raw],{type:'application/octet-stream'}))
      a.download='OpenEnviro_Network.'+format;a.href=url;document.body.append(a);a.click();a.remove()
      setTimeout(()=>URL.revokeObjectURL(url),30000);message('SHA-256 · '+hash)
    })
  }
  function section(label,unit,items){
    return box(h(t(label)+' · '+unit),...items.map(([l,x])=>pair(t(l),n(x))))
  }
  function bar(label,values,unit=mass()){
    const total=values.reduce((a,[,x])=>a+x,0),strip=ui('div','net-bar'),legend=ui('div','net-legend')
    strip.setAttribute('aria-hidden','true')
    for(const [text,x] of values){
      const span=el('span');span.style.width=(total?x*100/total:0)+'%';strip.append(span)
      legend.append(pair(t(text),n(x)))
    }
    return box(h(t(label)+' · '+unit),strip,legend)
  }
  function results(){
    const y=report.years[index],a=y.ad,m=y.material,w=y.thermal
    const massUnit=mass(),kwh=energy()
    const picker=el('select');picker.id='net-year'
    for(const r of report.years)picker.add(new Option(String(r.year),String(r.year)))
    picker.selectedIndex=index
    picker.onchange=()=>{index=picker.selectedIndex;output.replaceChildren();results();$('net-year').focus()}
    const first=report.firstBlocked
    const summary=box(ui('label','',t('Year|Yıl|Jahr'),picker),
      pair(t('City generation|Şehirde üretilen atık|Abfallaufkommen'),n(y.generated)+' '+massUnit),
      pair(t('Shared disposal before WtE|Isıl işlem öncesi ortak talep|Vor thermischer Behandlung'),n(y.before)+' '+massUnit),
      pair(t('After WtE|Isıl işlem sonrası talep|Nach thermischer Behandlung'),n(y.required)+' '+massUnit),
      pair(t('First refused disposal|İlk bertaraf açığı|Erste Abweisung'),first??'—'))
    summary.classList.add('desk-dark')
    const scope=box(h(t('Limits and open routes|Sınırlar ve açık akışlar|Grenzen und offene Wege')),
      el('strong',n(y.openMass)+' '+massUnit,'desk-metric'),p(y.gates.map(k=>labels[k]?t(labels[k]):k).join(' · ')||'—'),
      small(t('A closed balance can include material awaiting a destination.|Kütle dengesi kapansa bile alıcı bekleyen malzeme olabilir.|Auch bei geschlossener Bilanz kann der Verbleib offen sein.')))
    scope.id='net-limits'
    const group=(...xs)=>ui('div','net-columns',...xs)
    const bus=(label,b)=>section(label,kwh,[
      ['Supply|Üretim|Erzeugung',b.supply],['Local demand|Yerel tüketim|Eigenbedarf',b.demand],
      ['Imported|Dışarıdan alınan|Bezug',b.imported],['Delivered|Teslim edilen|Abgabe',b.delivered],
      ['Unused|Kullanılamayan|Ungenutzt',b.unused],['Difference|Fark|Differenz',b.error]])
    const output=$('net-output')
    output.append(group(summary,scope),group(
      bar('Biological feed|Biyolojik besleme|Biologische Behandlung',[['Digester|Çürütücü|Vergärung',m.diverted],['Compost|Kompost|Kompost',m.compost]]),
      bar('Eligible residuals|Uygun kalıntılar|Geeignete Reststoffe',[['Thermal|Isıl işlem|Verbrennung',w.processed],['Capacity bypass|Kapasite fazlası|Bypass',w.bypass],['Unselected|Seçilmeyen|Nicht gewählt',Math.max(0,w.eligible-w.offered)]])),
      group(section('Sorting and compost|Ayırma ve kompost|Sortierung und Kompost',massUnit,[
        ['Sorter intake|Ayırma girişi|Sortierzulauf',m.sorted],['Line bypass|Hat dışına çıkan|Bypass',y.sortBypass],['Primary receiver|Birincil alıcı|Erstabnehmer',m.received],
        ['Other products|Diğer ürünler|Andere Produkte',m.otherProducts],['Opening stock|Açılış stoku|Anfangsbestand',m.opening],
        ['Compost produced|Üretilen kompost|Kompostprodukt',m.product],['Sold|Satış|Verkauf',m.sold],['Closing stock|Kapanış stoku|Endbestand',m.closing],
        ['Screen rejects|Elek reddi|Siebreste',m.screen],['Overflow|Taşma|Überlauf',m.overflow],['To shared gate|Ortak kapıya|Zur Deponie',m.returned],
        ['Added water|Eklenen su|Wasserzugabe',m.addition],['Water removed|Ayrılan su|Wasserentzug',m.removed],['Process loss|Proses kaybı|Prozessverlust',m.loss]]),
      section('Digester outlets|Çürütücü çıkışları|Gärprodukte',massUnit,[
        ['Rerouted to compost|Komposta dönen|Zum Kompost',m.spill],['Water in|Eklenen su|Wasserzugabe',a.addedWater],['Gas before CHP|Kojenerasyon öncesi gaz|Gas vor BHKW',a.gasMass],
        ['Cake received|Alınan katı|Feststoff angenommen',m.cakeSent],['Cake open|Açık katı|Feststoff offen',m.cakeOpen],
        ['Liquid received|Alınan sıvı|Flüssigkeit angenommen',m.liquidSent],['Liquid open|Açık sıvı|Flüssigkeit offen',m.liquidOpen],
        ['Side streams received|Alınan yan akışlar|Nebenströme angenommen',y.sideSent],['Side streams open|Açık yan akışlar|Nebenströme offen',y.sideOpen],
        ['Difference|Fark|Differenz',a.massError]])))
    for(const [i,r] of w.streams.entries())output.append(pair(context.parts[i]+' · '+t('processed / eligible|işlenen / uygun|verarbeitet / verfügbar'),n(r.processed)+' / '+n(r.eligible)+' '+massUnit))
    output.append(group(section('Combustion|Yakma|Verbrennung',massUnit,[
      ['Dry air|Kuru hava|Trockene Luft',w.air],['Lime|Kireç|Kalk',w.lime],['Bottom ash received|Alınan taban külü|Schlacke angenommen',w.bottomSent],
      ['Bottom ash open|Açık taban külü|Schlacke offen',w.bottomOpen],['Dry residues received|Alınan kuru kalıntı|Filterreste angenommen',w.apcSent],
      ['Dry residues open|Açık kuru kalıntı|Filterreste offen',w.apcOpen],['Stack gas|Baca gazı|Abgas',w.stack],['Dust|Toz|Staub',w.dust],
      ['Fossil CO₂|Fosil CO₂|Fossiles CO₂',w.fossil],['Biogenic CO₂|Biyojenik CO₂|Biogenes CO₂',w.biogenic],['Difference|Fark|Differenz',w.massError]]),
      section('Shared disposal|Ortak bertaraf|Gemeinsame Deponie',massUnit,[
        ['Annual limit|Yıllık sınır|Jahresgrenze',y.capacity],['Placed|Yerleştirilen|Eingelagert',y.placed],['Gate refusal|Kapı reddi|Annahmegrenze',y.gateOpen],
        ['Space shortage|Hacim açığı|Platzmangel',y.spaceOpen],['Other unassigned|Diğer hedefsiz|Sonstige offene Mengen',m.unresolved],
        ['City boundary in|Toplam giriş|Gesamteingang',y.incoming],['City boundary out|Toplam çıkış|Gesamtausgang',y.outgoing],['Difference|Fark|Differenz',y.error]])),
      group(bus('Electricity|Elektrik|Strom',y.electric),bus('Heat|Isı|Wärme',y.heat)),
      group(section('Energy inputs and losses|Enerji girdileri ve kayıplar|Energie und Verluste',kwh,[
        ['CHP fuel|Kojenerasyon yakıtı|BHKW-Brennstoff',a.fuel],['Thermal feed|Atık enerjisi|Brennstoffenergie',w.feedKwh],
        ['Sorting|Ayırma|Sortierung',y.sorting],['Blower|Üfleyici|Gebläse',m.blower],['AD auxiliaries|Çürütme yardımcıları|Vergärung Hilfsstrom',a.auxElectric],
        ['WtE auxiliaries|Yakma yardımcıları|Verbrennung Hilfsstrom',w.aux],['CHP losses|Kojenerasyon kaybı|BHKW-Verluste',a.rejectedHeat],
        ['Thermal losses|Isıl kayıp|Abwärme',w.unused]]),
      section('Volume|Hacim|Volumen','m³',[
        ['Reactor|Reaktör|Reaktor',a.volume],['Placed with cover|Örtü dâhil hacim|Mit Abdeckung',y.occupied],['Remaining|Kalan|Verbleibend',y.remaining],
        ['After reserve|Yedek sonrası|Nach Reserve',y.designMargin]])),
      box(pair(t('Wet LHV|Yaş alt ısıl değer|Heizwert feucht'),n(w.wetLhv)+' MJ/kg'),
        pair(t('Methane / emitted methane|Metan / yayılan metan|Methan / emittiertes Methan'),n(a.methane)+' / '+n(a.emitted)+' Nm³'),
        p(report.settings.asOf+' · '+report.settings.source),small(Object.values(report.sources).join(' · '))))
  }
  function render(){
    if(site.opened())return site.render(context.title,context.revision)
    root.append(el('div',context.title+' · r'+context.revision+' · '+context.firstYear+'–'+context.lastYear,'desk-step'),
      title(t('Connected facilities|Bağlı tesisler|Anlagenverbund')),
      p(t('Synthetic screening, no permit or cost claim. Shared operating days|Sentetik ön inceleme. İzin veya maliyet sonucu içermez. Ortak çalışma günü|Synthetische Vorprüfung ohne Genehmigungs- oder Kostenbewertung. Gemeinsame Betriebstage')+' · '+context.days))
    const tools=row(btn('net-back',t('Back to project|Projeye dön|Zurück zum Projekt'),()=>{leave();navigate('project')}))
    root.append(tools)
    if(!report){inputs();return}
    tools.append(btn('site',t('Landfill, water and gas|Depolama, su ve gaz|Deponie, Wasser und Gas'),site.start,''),
      btn('net-edit',t('Change assumptions|Varsayımları değiştir|Annahmen ändern'),()=>{
      report=null;confirmed=false;navigate('dispatch')
    }),download('csv','Annual ledger · CSV|Yıllık döküm · CSV|Jahresbilanz · CSV'),
      download('json','Save inputs · JSON|Girdileri kaydet · JSON|Eingaben speichern · JSON'))
    const output=el('div');output.id='net-output';root.append(output);results()
  }
  return {start,leave,render,error}
}
