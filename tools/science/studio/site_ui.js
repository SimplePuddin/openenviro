import {impactPanel} from './impact_ui.js'
// From a reviewed network into a read-only landfill study.
export function sitePanel({root,ui,box,row,h,p,small,pair,btn,title,t,n,apiDesk,message,section,bar,reload,ref}){
  let ctx,draft,report,consent=false,epoch=0,index=0,month=0
  const labels={
    source:'Assumption source|Varsayım kaynağı|Quelle der Annahmen',asOf:'As of|Kaynak tarihi|Bezugsdatum',
    cells:'Equal cells (1–8)|Eşit hücre sayısı (1–8)|Gleiche Felder (1–8)',
    area:'Total footprint|Toplam taban alanı|Gesamtgrundfläche',capDepth:'Final cover depth|Son örtü kalınlığı|Dicke der Endabdeckung',
    lastIntake:'Last permitted intake year|Planlanan son kabul yılı|Letztes Annahmejahr',
    after:'Years beyond city horizon (0–50)|Şehir döneminden sonra ek yıl (0–50)|Zusatzjahre nach Stadtplanung (0–50)',
    step:'Water time step|Su hesabı adımı|Zeitschritt Wasser',rain:'Annual rain|Yıllık yağış|Jahresniederschlag',
    evap:'Annual ET demand|Yıllık evapotranspirasyon talebi|Jährlicher ET-Bedarf',
    runoff:'Active runoff|Açık yüzey akışı|Abfluss aktiv',closedRunoff:'Capped runoff|Kapalı yüzey akışı|Abfluss abgedeckt',
    external:'External water per year|Yıllık ek su|Fremdwasser pro Jahr',initial:'Initial water in cell 1|İlk hücrede başlangıç suyu|Anfangswasser in Feld 1',
    storage:'Total storage capacity|Toplam su tutma kapasitesi|Gesamtspeicher',
    drain:'Annual drainage, active|Açık hücrede yıllık drenaj|Jährliche Drainage aktiv',
    closedDrain:'Annual drainage, capped|Kapalı hücrede yıllık drenaj|Jährliche Drainage abgedeckt',
    monthlyDrain:'Monthly drainage, active|Açık hücrede aylık drenaj|Monatliche Drainage aktiv',
    monthlyClosed:'Monthly drainage, capped|Kapalı hücrede aylık drenaj|Monatliche Drainage abgedeckt',
    rainWeights:'Rain weights, Jan–Dec|Yağış ağırlıkları, Ocak–Aralık|Niederschlag, Gewichte Jan–Dez',
    etWeights:'ET weights, Jan–Dec|ET ağırlıkları, Ocak–Aralık|ET, Gewichte Jan–Dez',
    collection:'Leachate collection|Sızıntı suyu toplama|Sickerwasserfassung',
    capacity:'Treatment capacity|Arıtma kapasitesi|Behandlungskapazität',
    days:'Operating days per year (0–365)|Yıllık çalışma günü (0–365)|Betriebstage pro Jahr (0–365)',
    recovery:'Water recovery|Su geri kazanımı|Wasserrückgewinnung',specific:'Treatment electricity|Arıtmada özgül elektrik|Strombedarf Behandlung',
    cod:'COD inflow|Giriş KOİ|CSB Zulauf',removal:'COD removal|KOİ giderimi|CSB Entfernung',
    transfer:'Removed COD to residuals|Giderilen KOİ’den katıya|Entfernter CSB in Reststoffen',
    nitrogen:'NH₃-N inflow|Giriş NH₃-N|NH₃-N Zulauf',nRemoval:'NH₃-N removal|NH₃-N giderimi|NH₃-N Entfernung',
    nTransfer:'Removed NH₃-N to residuals|Giderilen NH₃-N’den katıya|Entfernter NH₃-N in Reststoffen',
    mode:'Methane timing|Metan zamanlaması|Methan-Zeitansatz',
    k:'Decay rate k|Bozunma hızı k|Abbaukonstante k',l0:'Methane potential L₀|Metan potansiyeli L₀|Methanpotenzial L₀',
    collectFrom:'First collection year|İlk gaz toplama yılı|Erstes Fassungsjahr',collectTo:'Last collection year|Son gaz toplama yılı|Letztes Fassungsjahr',
    capture:'Gas collection|Gaz toplama|Gasfassung',oxidation:'Oxidation in operation|İşletmede oksidasyon|Oxidation im Betrieb',
    cappedOx:'Oxidation after closure|Kapanış sonrası oksidasyon|Oxidation nach Stilllegung',
    engineShare:'Collected gas to engine|Toplanan gazdan motora|Gefasstes Gas zum Motor',
    generator:'Generator rating|Jeneratör gücü|Generatorleistung',availability:'Availability|Kullanılabilirlik|Verfügbarkeit'
  }
  const group=(...a)=>ui('div','net-columns',...a)
  const grid=(...a)=>ui('div','net-grid',...a)
  const stepNames={annual:'Annual|Yıllık|Jährlich',monthly:'Monthly|Aylık|Monatlich'}
  const modes={'FOD-R10/1':'FOD-R10/1 · 0.1–1.0','FOD-L10/1':'FOD-L10/1 · 0.0–0.9'}
  const impact=impactPanel({root,ui,box,row,h,p,small,pair,btn,title,t,n,apiDesk,message,reload,
    ref:()=>({...ref(),site:report.settings,siteProof:report.proof})})
  const reset=()=>{impact.leave();epoch++;ctx=draft=report=null;index=month=0;consent=false}
  async function start(){
    reset()
    const e=epoch,data=await apiDesk({op:'site-context',...ref()})
    if(e!==epoch)return
    ctx=data;draft=structuredClone(data.defaults);reload()
  }
  function error(code,k,why){
    if(impact.opened())return impact.error(code,k,why)
    const reasons={
      siteInput:'Check value, range, units and dates. Use up to six decimals. Check loads on empty outlets.|Değeri, birimi ve tarihleri denetle. En çok altı ondalık kullan. Boş çıkışlara kirletici yükü atanamaz.|Wert, Einheit und Daten prüfen. Höchstens sechs Nachkommastellen. Keine Lasten in leeren Ausläufen.',
      siteFile:'Check the file and use the same project and network inputs.|Dosyayı kontrol et. Aynı proje ve tesis girdilerini kullan.|Datei prüfen. Dasselbe Projekt und dieselben Anlagendaten verwenden.',
      siteParity:'Model agreement could not be verified.|İki hesap motorunun uyumu doğrulanamadı.|Modellvergleich fehlgeschlagen.',
      siteBalance:'Balance check failed.|Denge kontrolü başarısız.|Bilanzprüfung fehlgeschlagen.'
    }
    const f=$('site-'+k)
    if(f){f.setAttribute('aria-invalid','true');f.focus()}
    message((labels[k]?t(labels[k])+' · ':'')+(reasons[code]?t(reasons[code]):why),true)
  }
  function revoke(){
    consent=false;$('site-ok').checked=false;$('city-site-run').disabled=true;message('')
  }
  function field(k,u='',options=null){
    const x=el(options?'select':'input')
    x.id='site-'+k
    if(options){
      for(const [v,name] of Object.entries(options))x.add(new Option(k==='mode'?name:t(name),v))
    }else{
      x.type=k==='asOf'?'date':'text'
      x.maxLength=k==='source'?160:k.endsWith('Weights')?180:20
      if(!['source','asOf'].includes(k)&&!k.endsWith('Weights'))x.inputMode='decimal'
    }
    x.value=draft[k]
    x[options?'onchange':'oninput']=()=>{
      draft[k]=x.value;x.removeAttribute('aria-invalid');revoke()
      if(k==='step')showStep()
    }
    return ui('label','',t(labels[k]),u?' · '+u:'',x)
  }
  function showStep(){
    for(const k of ['annual','monthly'])$('site-'+k).hidden=draft.step!==k
  }
  function form(){
    const f=field,pc=k=>f(k,'%'),phys=ctx.physical
    const file=el('input');file.type='file';file.id='site-file';file.accept='.json';file.onchange=revoke
    const restore=btn('site-replay',t('Check and load|Doğrula ve yükle|Prüfen und laden'),async()=>{
      revoke()
      const e=epoch,a=file.files[0],id=ref()
      if(!a||a.size>24576)throw Error('siteFile')
      const data=btoa(String.fromCharCode(...new Uint8Array(await a.arrayBuffer())))
      const value=await apiDesk({op:'site-replay',...id,data})
      if(e!==epoch)return
      draft=value;reload();message(t('Inputs loaded. Review again.|Girdiler yüklendi. Tekrar incele.|Eingaben geladen. Erneut prüfen.'))
    })
    const resetForm=btn('site-defaults',t('Reset inputs|İlk değerlere dön|Eingaben zurücksetzen'),()=>{
      consent=false;draft=structuredClone(ctx.defaults);reload()
    })
    const annual=el('div'),monthly=el('div')
    annual.id='site-annual';monthly.id='site-monthly'
    annual.append(grid(pc('drain'),pc('closedDrain')))
    monthly.append(grid(pc('monthlyDrain'),pc('monthlyClosed')),grid(f('rainWeights'),f('etWeights')),
      small(t('Separate 12 relative weights by spaces. Unused capacity expires monthly.|12 bağıl ağırlığı boşlukla ayır. Kullanılmayan kapasite sonraki aya geçmez.|12 relative Gewichte mit Leerzeichen trennen. Freie Kapazität verfällt monatlich.')))
    const check=el('input');check.type='checkbox';check.id='site-ok';check.checked=consent
    const run=btn('site-run',t('Calculate site history|Saha geçmişini hesapla|Standortverlauf berechnen'),async()=>{
      const e=epoch,settings=structuredClone(draft)
      for(const k in settings)if(k!=='source')settings[k]=settings[k].trim().replaceAll(',','.')
      const data=await apiDesk({op:'site-run',...ref(),settings,confirm:consent})
      if(e!==epoch)return
      index=month=0;report=data;reload()
    },'')
    run.disabled=!consent
    check.onchange=()=>{consent=check.checked;run.disabled=!consent}
    root.append(box(h(t('01 · Cells and cover|01 · Hücreler ve örtü|01 · Felder und Abdeckung')),
      pair(t('Gross volume|Brüt hacim|Bruttovolumen'),n(phys.space)+' m³'),
      pair(t('Density / daily cover / design reserve|Yoğunluk / günlük örtü / tasarım yedeği|Dichte / Tagesabdeckung / Reserve'),
        n(phys.density)+' t/m³ · '+n(phys.cover)+'% · '+n(phys.reserve)+'%'),
      p(t('Final cover is reserved for the entire area. Cells close at year end. Only placed waste contributes methane from the next year.|Son örtü hacmi tüm alan için ayrılır. Hücreler yıl sonunda kapanır. Yalnızca yerleştirilen atık, bir sonraki yıldan itibaren metan üretir.|Die Endabdeckung ist für die gesamte Fläche reserviert. Felder schließen zum Jahresende. Nur eingelagerter Abfall erzeugt ab dem Folgejahr Methan.')),
      grid(f('source'),f('asOf')),grid(f('cells'),f('area','m²'),f('capDepth','m'),f('lastIntake'),f('after')),
      ui('label','',t('Saved site inputs|Kayıtlı saha girdileri|Gespeicherte Standortdaten')+' · JSON',file),row(restore,resetForm)),
    box(h(t('02 · Water by cell|02 · Hücre bazında su|02 · Wasser je Feld')),
      p(ctx.waterSource?t('Initial water settings from project|Projedeki başlangıç su verileri|Anfangsdaten aus dem Projekt')+' · '+ctx.waterSource:
        t('No water data. Complete the blank fields.|Su verisi yok. Boş alanları doldur.|Keine Wasserdaten. Leere Felder ausfüllen.')),
      grid(f('step','',stepNames),f('rain','mm'),f('evap','mm'),pc('runoff'),pc('closedRunoff'),f('external','m³'),f('initial','m³'),f('storage','m³')),annual,monthly),
    box(h(t('03 · Shared leachate treatment|03 · Ortak sızıntı suyu arıtımı|03 · Gemeinsame Sickerwasserbehandlung')),
      grid(pc('collection'),f('capacity',t('m³/day|m³/gün|m³/Tag')),f('days'),pc('recovery'),f('specific','kWh/m³')),
      grid(f('cod','mg/L'),pc('removal'),pc('transfer')),grid(f('nitrogen','mg/L'),pc('nRemoval'),pc('nTransfer'))),
    box(h(t('04 · Methane and energy|04 · Metan ve enerji|04 · Methan und Energie')),
      p(t('Both age grids are shown. Only the selected one feeds the engine and flare. The external reference discrepancy is open.|İki yaş aralığı da gösterilir. Motor ve meşale için yalnızca seçilen sütun kullanılır. Dış referansla fark henüz çözülmedi.|Beide Zeitraster werden angezeigt. Nur das gewählte Raster speist Motor und Fackel. Die externe Referenzabweichung ist offen.')),
      grid(f('mode','',modes),f('k',t('1/year|1/yıl|1/Jahr')),f('l0','Nm³ CH₄/t'),f('collectFrom'),f('collectTo'),
        pc('capture'),pc('oxidation'),pc('cappedOx'),pc('engineShare'),f('generator','kW'),pc('availability')),
      small(t('Engine overflow goes to flare. Electricity / heat efficiencies|Motor fazlası meşaleye gider. Elektrik / ısı verimi|Motorüberschuss zur Fackel. Wirkungsgrad Strom / Wärme')+' · 35% / 40% · 35.9 MJ/Nm³'),
      row(ui('label','cap-approval',check,t('I reviewed the site assumptions.|Saha varsayımlarını inceledim.|Ich habe die Annahmen geprüft.'))),run))
    showStep()
  }
  function water(w){
    const loads=(name,key)=>section(name,'kg',[
      ['Input|Giriş|Zulauf',w[key+'In']],['Bypass|Arıtılmadan geçen|Bypass',w[key+'Bypass']],
      ['Recovered stream|Geri kazanılan suda|Im Rückgewinnungsstrom',w[key+'Recovered']],
      ['Concentrate|Konsantrede|Im Konzentrat',w[key+'Concentrate']],['Residuals|Kalıntıda|Reststoffe',w[key+'Residual']],
      ['Difference|Fark|Differenz',w[key+'Error']]])
    return ui('div','',group(section('Water balance|Su dengesi|Wasserbilanz','m³',[
      ['Initial storage|Başlangıç suyu|Anfangsspeicher',w.initial],['Rain|Yağış|Niederschlag',w.rain],
      ['External water|Ek su|Fremdwasser',w.external],['Runoff|Yüzey akışı|Abfluss',w.runoff],
      ['Actual ET|Gerçekleşen ET|Tatsächliche ET',w.evap],['Drainage|Drenaj|Drainage',w.drainage],
      ['Final storage|Dönem sonu suyu|Endspeicher',w.stored],['Difference|Fark|Differenz',w.waterError]]),
      section('Leachate|Sızıntı suyu|Sickerwasser','m³',[
      ['Leakage|Toplanamayan|Verluste',w.leakage],['Collected|Toplanan|Gefasst',w.collected],
      ['Capacity|Kapasite|Kapazität',w.capacity],['Treated|Arıtılan|Behandelt',w.treated],
      ['Bypass|Arıtılmadan geçen|Bypass',w.bypass],['Recovered|Geri kazanılan|Rückgewinnung',w.recovered],
      ['Concentrate|Konsantre|Konzentrat',w.concentrate]])),group(loads('COD|KOİ|CSB','cod'),loads('NH₃-N|NH₃-N|NH₃-N','nh3n')))
  }
  function results(){
    const o=$('site-output'),y=report.years[index],g=y.gas,s=report.settings
    const select=el('select');select.id='site-year'
    for(const r of report.years)select.add(new Option(String(r.year),String(r.year)))
    select.selectedIndex=index
    const set=i=>{index=i;month=0;o.replaceChildren();results();$('site-year').focus()}
    select.onchange=()=>set(select.selectedIndex)
    const tools=row(ui('label','',t('Year|Yıl|Jahr'),select))
    for(const [k,label] of [['firstBlocked','First refusal|İlk ret|Erste Abweisung'],['firstBypass','First bypass|İlk arıtma açığı|Erster Bypass'],
      ['closed','Closure|Kapanış|Stilllegung'],['peak','CH₄ peak|CH₄ zirvesi|CH₄-Spitze']]){
      const year=report[k],jump=btn('site-'+k,t(label)+' · '+(year??'—'),()=>set(year-ctx.first),'secondary site-jump')
      jump.disabled=year===null;jump.setAttribute('aria-pressed',String(y.year===year));tools.append(jump)
    }
    const states=ui('div','site-cells'),names={unused:'Unused|Açılmadı|Unbenutzt',active:'Active|Açık|Aktiv',closed:'Capped|Kapalı|Abgedeckt'}
    y.states.forEach((state,i)=>states.append(el('span',(i+1)+' · '+t(names[state]),state)))
    const overview=box(h(y.year+' · '+(y.afterClosure?t('Aftercare|Kapanış sonrası|Nachsorge'):
        y.closedAtEnd?t('Closing this year|Yıl sonunda kapanış|Schließung zum Jahresende'):t('In operation|İşletmede|In Betrieb'))),
      pair(t('Placed|Yerleştirilen|Eingelagert'),n(y.placed)+' t'),pair(t('Remaining|Kalan|Verbleibend'),n(y.remaining)+' m³'),
      pair(t('Generated|Oluşan|Erzeugt'),n(g.generated)+' Nm³ CH₄'))
    overview.id='site-summary';overview.classList.add('desk-dark')
    const areas=box(h(t('Cell surfaces|Hücre yüzeyleri|Feldflächen')),states,
      pair(t('Active / capped|Açık / kapalı|Aktiv / abgedeckt'),n(y.activeArea)+' / '+n(y.closedArea)+' m²'),
      pair(t('Liner added / total|Yeni / toplam taban yalıtımı|Neue / gesamte Abdichtung'),n(y.linerAdded)+' / '+n(y.liner)+' m²'))
    const delta='Difference|Fark|Differenz'
    o.append(tools,group(overview,areas),group(
      bar('Disposal demand|Bertaraf talebi|Ablagerungsbedarf',[['Placed|Yerleştirilen|Eingelagert',y.placed],
        ['Network refusal|Tesis ağındaki ret|Im Verbund abgelehnt',y.upstreamBlocked],['Extra site refusal|Ek saha reddi|Zusätzlich abgewiesen',y.extraBlocked]]),
      bar('Gross volume|Brüt hacim|Bruttovolumen',[['Occupied|Kullanılan|Belegt',y.occupied],['Cover reserved|Örtüye ayrılan|Reserviert',y.capReserved],
        ['Remaining|Kalan|Verbleibend',y.remaining]],'m³')),
      group(section('Annual placement|Yıllık yerleşim|Jahreseinbau','m³',[
        ['Waste|Atık|Abfall',y.wasteVolume],['Daily cover|Günlük örtü|Tagesabdeckung',y.dailyCover],
        ['Final cover|Son örtü|Endabdeckung',y.capAdded],['Margin after reserve|Yedek sonrası marj|Nach Reserve',y.designMargin],[delta,y.volumeError]]),
      section('Open mass|Hedef bekleyen kütle|Offene Mengen','t',[
        ['Demand|Talep|Bedarf',y.required],['Network placement|Tesis ağında yerleşim|Im Verbund eingelagert',y.networkPlaced],
        ['Total refused|Toplam ret|Abgewiesen',y.blocked],['All unresolved city flows|Şehirdeki tüm açık akışlar|Alle offenen Stoffströme',y.allOpen]])))
    const detail=el('div');detail.id='site-water'
    if(report.months.length){
      const menu=el('select');menu.id='site-month'
      menu.add(new Option(t('Whole year|Tüm yıl|Gesamtjahr'),'0'))
      for(let m=1;m<=12;m++)menu.add(new Option(new Intl.DateTimeFormat(lang,{month:'long'}).format(new Date(2000,m-1,1)),String(m)))
      menu.selectedIndex=month
      menu.onchange=()=>{month=menu.selectedIndex;update()}
      o.append(row(ui('label','',t('Water period|Su hesabı dönemi|Wasserzeitraum')+' · '+y.year,menu)))
    }
    function update(){detail.replaceChildren(water(month?report.months[index*12+month-1]:y.water))}
    update();o.append(detail)
    const bus=(label,b)=>section(label,'kWh',[
      ['Supply|Üretim|Erzeugung',b.supply],['Demand|Tüketim|Verbrauch',b.demand],
      ['Imported|Dışarıdan alınan|Bezug',b.imported],['Delivered|Teslim edilen|Abgabe',b.delivered],
      ['Unused|Kullanılamayan|Ungenutzt',b.unused],[delta,b.error]])
    o.append(h(y.year+' · '+t('Annual gas and energy|Yıllık gaz ve enerji|Jahresgas und Energie')+' · '+s.mode),
      group(section('Gas management|Gaz yönetimi|Gasmanagement','Nm³ CH₄',[
        ['FOD-R10/1|FOD-R10/1|FOD-R10/1',g.legacy],['FOD-L10/1|FOD-L10/1|FOD-L10/1',g.worksheet],
        ['Collected|Toplanan|Gefasst',g.collected],['Engine|Motor|Motor',g.toEngine],['Flare|Meşale|Fackel',g.toFlare],
        ['Of which rerouted|Meşaleye yönlendirilen pay|Davon umgeleitet',g.rerouted],
        ['Oxidized|Oksitlenen|Oxidiert',g.oxidized],['Destroyed|Giderilen|Zerstört',g.destroyed],
        ['Fugitive / uncollected|Toplanamayan kaçak|Diffus',g.fugitive],['Slip|Yanma kaçağı|Schlupf',g.slip],
        ['Emitted|Yayılan|Emission',g.emitted],[delta,g.gasError]]),
      section('Site energy|Saha enerjisi|Standortenergie','kWh',[
        ['CH₄ fuel|CH₄ yakıtı|CH₄-Brennstoff',g.fuelKwh],['Gross power output|Brüt elektrik|Bruttostrom',g.grossKwh],
        ['Auxiliaries|Yardımcı tüketim|Hilfsenergie',g.auxKwh],['Net electricity|Net elektrik|Nettostrom',g.netKwh],
        ['Useful heat|Faydalı ısı|Nutzwärme',g.usefulHeat],['Unused heat|Kullanılmayan ısı|Abwärme',g.wasteHeat],
        ['Other losses|Diğer kayıplar|Sonstige Verluste',g.unconverted],['Water treatment|Su arıtma|Wasserbehandlung',y.treatmentKwh]])),
      group(bus('Shared electricity|Ortak elektrik|Gemeinsamer Strom',y.electric),bus('Shared heat|Ortak ısı|Gemeinsame Wärme',y.heat)),
      p(s.asOf+' · '+s.source),small(t('Both age conventions are estimates. External reference review remains open.|İki yaş yöntemi de tahmindir. Dış referans incelemesi sürüyor.|Beide Zeitansätze sind Schätzungen. Externe Prüfung offen.')))
  }
  function download(format,label){
    return btn('site-'+format,t(label),async()=>{
      const e=epoch,data=await apiDesk({op:'site-export',...ref(),format,proof:report.proof,settings:report.settings,confirm:true})
      if(e!==epoch)return
      const raw=Uint8Array.from(atob(data.data),c=>c.charCodeAt(0))
      const sum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('')
      if(e!==epoch)return
      if(sum!==data.sha256)throw Error('conflict')
      const a=el('a'),url=URL.createObjectURL(new Blob([raw],{type:'application/octet-stream'}))
      a.download='OpenEnviro_Landfill'+(format==='months'?'_Months.csv':'.'+format)
      a.href=url;document.body.append(a);a.click();a.remove()
      setTimeout(()=>URL.revokeObjectURL(url),30000);message('SHA-256 · '+sum)
    })
  }
  function render(name,revision){
    if(impact.opened())return impact.render(name,revision)
    const tools=row(btn('site-back',t('Back to facilities|Tesislere dön|Zurück zu Anlagen'),()=>{reset();reload()}))
    root.append(el('div',name+' · r'+revision+' · '+ctx.first+'–'+ctx.last,'desk-step'),
      title(t('Landfill, water and gas|Depolama, su ve gaz|Deponie, Wasser und Gas')),
      p(t('Synthetic study. No change to the project or existing network.|Sentetik inceleme. Proje ve tesis ağı değişmez.|Synthetische Studie. Projekt und Verbund bleiben unverändert.')),tools)
    if(!report){form();return}
    tools.append(btn('impact',t('Life cycle and impacts|Yaşam döngüsü ve etkiler|Lebenszyklus und Wirkungen'),impact.start,''),btn('site-edit',t('Change inputs|Girdileri değiştir|Eingaben ändern'),()=>{
      consent=false;report=null;reload()
    }),download('csv','Annual · CSV|Yıllık · CSV|Jährlich · CSV'),download('json','Inputs · JSON|Girdiler · JSON|Eingaben · JSON'))
    if(report.months.length)tools.append(download('months','Months · CSV|Aylar · CSV|Monate · CSV'))
    const out=el('div');out.id='site-output';root.append(out);results()
  }
  return {start,leave:reset,opened:()=>!!ctx,render,error}
}
