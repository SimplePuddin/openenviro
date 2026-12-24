import {capitalPanel} from './capital_ui.js'
// A read-only child of a specific, fully recalculated site.
export function impactPanel({root,ui,box,row,h,p,small,pair,btn,title,t,n,apiDesk,message,reload,ref}){
  let ctx,draft,result,ok=false,epoch=0,index=0
  const label={
    source:'Factor set and source|Katsayı seti ve kaynak|Faktorsatz und Quelle',
    region:'Region|Bölge|Region',asOf:'Source date|Kaynak tarihi|Quellendatum',
    switch:'New grid factor from|Yeni şebeke katsayısının ilk yılı|Neuer Stromfaktor ab',
    unit:'Generated wet waste|Oluşan yaş atık|Erzeugter Nassabfall',
    boundary:'System boundary|Sistem sınırı|Systemgrenze',
    allocation:'Co-product rule|Yan ürün kuralı|Koppelprodukte',
    share:'Displacement share (%)|İkame payı (%)|Verdrängungsanteil (%)',
    methane:'Emitted CH₄|Salınan CH₄|Emittiertes CH₄',fossil:'Fossil CO₂|Fosil CO₂|Fossiles CO₂',
    compost:'Composting, direct|Kompostlama, doğrudan|Kompostierung, direkt',
    grid:'Base electricity|Başlangıç elektriği|Strom, Basis',later:'Later electricity|Sonraki dönem elektriği|Strom, Folgezeit',
    heat:'Heat|Isı|Wärme',lime:'Hydrated lime|Sönmüş kireç|Kalkhydrat',liner:'New liner|Yeni taban yalıtımı|Neue Abdichtung',
    cover:'Installed cover|Uygulanan örtü|Eingebaute Abdeckung',water:'Added water|Eklenen su|Zusatzwasser',
    recovered:'Mill deliveries|Geri kazanıma teslim|Stoffliche Lieferungen',sold:'Compost sold|Satılan kompost|Verkaufter Kompost',
    landfill:'Landfill|Depolama|Deponie',thermal:'Thermal treatment|Isıl işlem|Thermische Behandlung',
    sorting:'Sorting|Ayırma|Sortierung',digestion:'Digestion|Çürütme|Vergärung',
    power:'Electricity|Elektrik|Strom',leachate:'Leachate|Sızıntı suyu|Sickerwasser',
    network:'Network|Tesis ağı|Verbund',adGas:'Digester CH₄|Çürütücü CH₄|Faulung CH₄',
    siteGas:'Landfill CH₄|Depolama CH₄|Deponie CH₄',imports:'Grid imports|Şebekeden alım|Strombezug',
    fuel:'Heat purchased|Satın alınan ısı|Wärmebezug',exports:'Power delivered|Teslim edilen elektrik|Stromlieferung',
    useful:'Heat delivered|Teslim edilen ısı|Wärmelieferung',biogenic:'Biogenic CO₂|Biyojenik CO₂|Biogenes CO₂',
    dust:'Stack dust|Baca tozu|Staub',cod:'Bypass COD|Arıtılmayan KOİ|CSB im Bypass',
    nitrogen:'Bypass NH₃-N|Arıtılmayan NH₃-N|NH₃-N im Bypass',leakage:'Leakage|Sızıntı|Leckage',
    placed:'Placed waste|Depolanan atık|Eingelagerter Abfall',unresolved:'Unassigned mass|Yönlendirilmemiş kütle|Offene Masse',
    unusedPower:'Unused electricity|Kullanılmayan elektrik|Ungenutzter Strom',unusedHeat:'Unused heat|Kullanılmayan ısı|Ungenutzte Wärme',
    MEMO:'Inventory only|Sadece envanter|Nur Inventar',OUTSIDE:'Excluded|Kapsam dışı|Ausgeschlossen',
    MISSING:'Factor missing|Katsayı eksik|Faktor fehlt',INACTIVE:'Inactive|Etkin değil|Inaktiv',
    direct:'Direct only|Yalnız doğrudan|Nur direkt',supply:'Direct + inputs|Doğrudan ve tedarik|Direkt und Bezug',
    cutoff:'No credits|Kredisiz|Ohne Gutschriften',substitute:'Substitution|İkame|Substitution',
    credit:'Credit|Kredi|Gutschrift',net:'Net screening result|Net tarama sonucu|Nettoergebnis'
  }
  const alias={stack:'fossil',windrow:'compost',reagent:'lime',lining:'liner',soil:'cover',processWater:'water',recyclate:'recovered',compostSold:'sold'}
  const txt=k=>t(label[alias[k]||k]),unit=u=>({m2:'m²',m3:'m³',Nm3:'Nm³'}[u]||u)
  const grid=(...a)=>ui('div','net-grid',...a)
  const capital=capitalPanel({root,ui,box,row,h,p,small,pair,btn,title,t,n,apiDesk,message,reload,
    ref:()=>({...ref(),life:result.settings,lifeProof:result.proof})})
  const unset=()=>{capital.leave();ctx=draft=result=null;ok=false;index=0;epoch++}
  async function start(){
    unset()
    const token=epoch,v=await apiDesk({op:'impact-context',...ref()})
    if(token!==epoch)return
    ctx=v;draft=structuredClone(v.blank);reload()
  }
  function error(code,k,why){
    if(capital.opened())return capital.error(code,k,why)
    const field=$('lc-'+k)
    if(field){field.setAttribute('aria-invalid','true');field.focus()}
    const reasons={
      impactInput:'Check the source, dates and range. Use at most six decimal places.|Kaynağı, tarihleri ve aralığı kontrol et. En çok altı ondalık gir.|Quelle, Zeitraum und Bereich prüfen. Höchstens sechs Nachkommastellen.',
      impactFile:'Use the unchanged inputs for this network and site.|Bu ağa ve sahaya ait özgün girdileri kullan.|Unveränderte Daten dieses Verbunds und Standorts verwenden.',
      impactFeed:'Generated mass must be positive.|Oluşan atık miktarı pozitif olmalı.|Erzeugte Masse muss positiv sein.',
      impactParity:'The two engines disagree.|Hesap motorları uyuşmadı.|Rechenmodelle weichen ab.'
    }
    message((label[k]?txt(k)+' · ':'')+(reasons[code]?t(reasons[code]):why),true)
  }
  function revoke(){
    ok=false;$('lc-ok').checked=false;$('city-lc-run').disabled=true;message('')
  }
  function rules(change=false){
    const direct=draft.boundary==='direct'
    if(direct){draft.allocation='cutoff';$('lc-allocation').value='cutoff'}
    if(change&&draft.allocation==='cutoff'){draft.share='100';$('lc-share').value='100'}
    if(change&&direct){draft.switch=ctx.blank.switch;$('lc-switch').value=draft.switch}
    $('lc-allocation').disabled=direct
    $('lc-share').disabled=draft.allocation==='cutoff'
    $('lc-upstream').hidden=direct
    $('lc-credits').hidden=draft.allocation==='cutoff'
  }
  function field(k,choices){
    const a=el(choices?'select':'input'),factor=Object.hasOwn(ctx.units,k)
    const target=factor?draft.factors:draft
    a.id='lc-'+k
    if(choices)for(const key of choices)a.add(new Option(label[key]?txt(key):'1 '+key,key))
    else{
      a.type=k==='asOf'?'date':'text'
      a.maxLength=k==='source'?160:k==='region'?48:18
      if(factor||k==='share')a.inputMode='decimal'
      if(k==='switch')a.inputMode='numeric'
    }
    a.value=target[k]
    a[choices?'onchange':'oninput']=()=>{
      target[k]=a.value;a.removeAttribute('aria-invalid');revoke();rules(k==='boundary'||k==='allocation')
    }
    return ui('label','',txt(k),factor?small('kg CO₂e / '+unit(ctx.units[k])):'',a)
  }
  function form(){
    const file=el('input');file.id='lc-file';file.type='file';file.accept='.json';file.onchange=revoke
    const reset=mode=>{ok=false;draft=structuredClone(ctx[mode]);reload()}
    const read=btn('lc-restore',t('Load for review|İncelemek için yükle|Zur Prüfung laden'),async()=>{
      revoke()
      const f=file.files[0],token=epoch,id=ref()
      if(!f||f.size>24576)throw Error('impactFile')
      const data=btoa(String.fromCharCode(...new Uint8Array(await f.arrayBuffer())))
      if(epoch!==token)return
      const settings=await apiDesk({op:'impact-restore',...id,data})
      if(epoch!==token)return
      draft=settings;reload();message(t('Inputs only. Review and run again.|Yalnızca girdiler yüklendi. İncele ve tekrar hesapla.|Nur Eingaben geladen. Prüfen und neu berechnen.'))
    })
    const prompt=box(h(t('01 · Choose a basis|01 · Hesap temelini seç|01 · Bezugsrahmen wählen')),
      p(t('All city waste is counted once. Site aftercare adds impacts without adding tonnes.|Şehirde oluşan atık bir kez sayılır. Kapanış sonrası etkiler eklenir, atık miktarı artmaz.|Alle Abfälle zählen einmal. Nachsorge erhöht die Bezugsmenge nicht.')),
      row(btn('lc-example',t('Load synthetic factors|Sentetik katsayıları yükle|Beispielwerte laden'),()=>reset('example'),''),
          btn('lc-clear',t('Clear inputs|Girdileri temizle|Zurücksetzen'),()=>reset('blank'))),
      grid(field('unit',['t','kg']),field('boundary',['direct','supply']),field('allocation',['cutoff','substitute']),field('share')),
      small(t('All burdens stay with waste management. Only delivered energy, mill intake and sold compost can displace other supply.|Tüm yükler atık yönetiminde kalır. Yalnız teslim edilen enerji, geri kazanıma teslim ve satılan kompost ikame edebilir.|Alle Lasten verbleiben bei der Entsorgung. Nur gelieferte Energie, verwertetes Material und verkaufter Kompost zählen als Ersatz.')))
    const supply=ui('div','',grid(field('grid'),field('later'),field('switch'),field('heat'),field('lime'),field('liner'),field('cover'),field('water')),
      small(t('The switch applies to electricity purchases and deliveries. The comparison holds the base factor constant.|Geçiş yılı elektrik alımı ve teslimi için geçerlidir. Karşılaştırmada ilk katsayı sabittir.|Wechseljahr für Strombezug und Lieferung. Vergleich mit konstantem Basisfaktor.')))
    supply.id='lc-upstream'
    const credits=ui('div','',grid(field('recovered'),field('sold')));credits.id='lc-credits'
    const select=el('input');select.type='checkbox';select.id='lc-ok';select.checked=ok
    const run=btn('lc-run',t('Calculate impacts|Etkileri hesapla|Wirkungen berechnen'),async()=>{
      const token=epoch,settings=structuredClone(draft)
      for(const k in settings.factors)settings.factors[k]=settings.factors[k].trim().replace(',','.')
      settings.share=settings.share.trim().replace(',','.')
      const v=await apiDesk({op:'impact-run',...ref(),confirm:ok,settings})
      if(token!==epoch)return
      result=v;draft=structuredClone(v.settings);index=0;reload()
    },'')
    run.disabled=!ok
    select.onchange=()=>{ok=select.checked;run.disabled=!ok}
    root.append(prompt,box(h(t('02 · Climate factors|02 · İklim katsayıları|02 · Klimafaktoren')),
      p(t('Blank means unknown. Explicit zero means no effect. One regional set applies to all listed years unless the grid changes.|Boş alan bilinmeyen, sıfır etkisiz demektir. Şebeke geçişi dışında tüm yıllar aynı bölgesel seti kullanır.|Leer bedeutet unbekannt. Null bedeutet keine Wirkung. Ein regionaler Satz gilt bis auf den Stromwechsel.')),
      grid(field('region'),field('source'),field('asOf')),
      grid(field('methane'),field('fossil'),field('compost')),supply,credits,
      ui('label','cap-approval',select,t('I reviewed the units, scope and source.|Birimleri, kapsamı ve kaynağı kontrol ettim.|Einheiten, Umfang und Quelle geprüft.')),row(run)),
      box(h(t('Reopen assumptions|Varsayımları yeniden aç|Annahmen erneut öffnen')),
        ui('label','',t('Same site · JSON|Aynı saha · JSON|Gleicher Standort · JSON'),file),row(read)))
    rules()
  }
  function save(format,caption){
    return btn('lc-'+format,t(caption),async()=>{
      const token=epoch,r=result
      const out=await apiDesk({op:'impact-export',...ref(),settings:r.settings,confirm:true,proof:r.proof,format})
      if(token!==epoch)return
      const raw=Uint8Array.from(atob(out.data),x=>x.charCodeAt(0))
      const sum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),v=>v.toString(16).padStart(2,'0')).join('')
      if(token!==epoch)return
      if(sum!==out.sha256)throw Error('conflict')
      const link=el('a'),url=URL.createObjectURL(new Blob([raw],{type:'application/octet-stream'}))
      link.href=url;link.download='OpenEnviro_LifeCycle.'+format;document.body.append(link);link.click();link.remove()
      setTimeout(()=>URL.revokeObjectURL(url),30000);message('SHA-256 · '+sum)
    })
  }
  function results(){
    const r=result,s=r.settings,a=r.summary
    const output=el('div');output.id='lc-output'
    const unitScore='kg CO₂e',fmt=x=>x==null?'—':n(x)+' '+unitScore
    const card=(caption,value)=>ui('div','lc-card',small(caption),el('strong',value))
    const top=box(h(t('Screening result|Tarama sonucu|Orientierungsergebnis')),
      p([s.region,s.source,s.asOf,txt(s.boundary),txt(s.allocation)+(s.allocation==='substitute'?' · '+n(+s.share)+'%':'')].join(' · ')))
    const strip=ui('div','lc-cards',
      card(t('Known burdens|Bilinen yükler|Bekannte Lasten'),fmt(a.knownGross)),
      card(t('Known credits|Bilinen krediler|Bekannte Gutschriften'),fmt(a.knownCredit)),
      card(txt('net'),fmt(a.net)),card(t('Per functional unit|İşlevsel birim başına|Je funktioneller Einheit'),
        a.intensity==null?'—':n(a.intensity)+' '+unitScore+'/'+s.unit))
    strip.id='lc-summary';top.append(strip)
    const missing=[...new Set([...a.missing,...a.fixedMissing])]
    if(missing.length){
      const warn=el('p',txt('MISSING')+' · '+missing.map(txt).join(' / ')+'. '+t('Affected totals are withheld.|Etkilenen toplamlar gösterilmez.|Betroffene Summen entfallen.'),'lc-alert')
      warn.id='lc-gap';warn.setAttribute('role','status');top.append(warn)
    }
    top.append(pair(t('Fixed electricity factor|Sabit elektrik katsayısıyla|Konstanter Stromfaktor'),fmt(a.fixedNet)),
      pair(t('Dated minus fixed|Dönemsel eksi sabit|Zeitabhängig minus konstant'),fmt(a.delta)),
      pair(txt('unresolved'),n(r.openTonnes)+' t'),
      small(t('Excludes collection, infrastructure beyond listed inputs, unresolved destinations, pollutant fate and years beyond the study. No claim to tradable offsets.|Toplama, listedekiler dışındaki altyapı, açık akışların sonraki işlemleri, kirletici akıbeti ve dönem sonrası kapsam dışı. Sonuç alınıp satılabilir karbon kredisi oluşturmaz.|Sammlung, weitere Infrastruktur, offene Ziele, Schadstoffverbleib und Folgejahre sind ausgeschlossen. Keine handelbaren Zertifikate.')))
    const contributions=box(h(t('Contributions by process|Süreçlerin katkısı|Beiträge nach Prozess')))
    const groups=Object.entries(r.groups.process).filter(([,v])=>v.active)
    const max=Math.max(1,...groups.flatMap(([,v])=>[v.knownGross,v.knownCredit]))
    for(const [k,v] of groups.sort((a,b)=>b[1].knownGross-a[1].knownGross)){
      const bars=ui('div','lc-bars')
      for(const [num,cl] of [[v.knownGross,'burden'],[v.knownCredit,'offset']]){
        const meter=el('meter',undefined,cl);meter.max=max;meter.value=num;meter.setAttribute('aria-hidden','true');bars.append(meter)
      }
      const name=k==='compost'?t('Composting|Kompostlama|Kompostierung'):txt(k)
      contributions.append(ui('div','lc-line',el('strong',name),bars,
        ui('span','',n(v.knownGross)+' − '+n(v.knownCredit)+' = '+fmt(v.net),v.gaps?' · '+txt('MISSING'):'')))
    }
    const year=el('select');year.id='lc-year'
    for(const y of r.years)year.add(new Option(String(y.year),String(y.year)))
    year.selectedIndex=index
    const detail=el('div');detail.id='lc-detail'
    function draw(){
      const y=r.years[index]
      detail.replaceChildren(pair(t('Annual net|Yıllık net|Jahressaldo')+' · '+y.year,fmt(y.net)))
      if(y.afterClosure)detail.append(p(t('After closure|Kapanış sonrası|Nach Stilllegung')))
      for(const line of y.lines){
        const active=line.status==='SCORED'
        const quantity=n(line.amount)+' '+unit(line.unit)
        const calc=active?(line.layer==='credit'?'− ':'')+n(line.quantity)+' × '+n(line.rate)+' = '+fmt(line.score):txt(line.status)
        detail.append(ui('div','lc-line',el('strong',txt(line.flow)),el('span',quantity),el('span',calc)))
      }
    }
    year.onchange=()=>{index=year.selectedIndex;draw()};draw()
    output.append(top,contributions,box(h(t('Annual inventory|Yıllık envanter|Jahresinventar')),
       ui('label','',t('Year|Yıl|Jahr'),year),
       p(t('Flow · physical amount · quantity included × factor. Inventory-only rows carry no score.|Akış · fiziksel miktar · hesaba giren miktar × katsayı. Sadece envanter satırları puanlanmaz.|Strom · Menge · angerechnete Menge × Faktor. Reine Inventarzeilen bleiben unbewertet.')),detail))
    root.append(output)
  }
  function render(name,revision){
    if(capital.opened())return capital.render(name,revision)
    root.append(el('div',name+' · r'+revision+' · '+ctx.first+'–'+ctx.last+' · '+n(ctx.tonnes)+' t','desk-step'),
      title(t('Life cycle and impacts|Yaşam döngüsü ve etkiler|Lebenszyklus und Wirkungen')),
      p(t('Synthetic city. Climate screening only. The project stays unchanged.|Sentetik şehir. Yalnız iklim taraması yapılır. Proje değişmez.|Modellstadt. Nur Klimaabschätzung. Das Projekt bleibt unverändert.')))
    const tools=row(btn('lc-back',t('Back to site|Sahaya dön|Zurück zur Deponie'),()=>{unset();reload()}))
    root.append(tools,small(draft.provenance==='synthetic'?t('Synthetic factors · teaching only|Sentetik katsayılar · eğitim amaçlı|Beispielwerte · nur Lehre'):t('User-declared factor set|Kullanıcının beyan ettiği katsayı seti|Selbst angegebene Faktoren')))
    if(!result){form();return}
    tools.append(btn('lc-edit',t('Change assumptions|Varsayımları değiştir|Annahmen ändern'),()=>{ok=false;result=null;reload()}),
      save('csv','Inventory · CSV|Envanter · CSV|Inventar · CSV'),save('json','Inputs · JSON|Girdiler · JSON|Eingaben · JSON'))
    if(result.summary.net!==null)
      tools.append(btn('capital',t('Dispatch and investment|Yönlendirme ve yatırım|Zuteilung und Investition'),capital.start,''))
    else root.append(small(t('Complete the dated factors to compare investments.|Yatırımları karşılaştırmak için dönemsel katsayıları tamamla.|Für den Investitionsvergleich die zeitabhängigen Faktoren ergänzen.')))
    results()
  }
  return {start,leave:unset,opened:()=>!!ctx,render,error}
}
