import {regionalPanel} from './regional_ui.js'
// Read-only comparison from one explicitly reviewed climate ledger.
export function capitalPanel({root,ui,box,row,h,p,small,pair,btn,title,t,n,apiDesk,message,reload,ref}){
  let ctx,draft,result,ok=false,epoch=0,view,year
  const names={
    region:'Region|Bölge|Region',source:'Source of terms|Koşulların kaynağı|Quelle der Bedingungen',
    asOf:'Source date|Kaynak tarihi|Quellendatum',objective:'Priority|Öncelik|Priorität',
    base:'Base cost|Temel maliyet|Basiskosten',regret:'Maximum regret|En yüksek pişmanlık|Maximales Bedauern',
    climate:'Additional emissions|Ek emisyon|Zusatzemissionen',
    opening:'Additional build year|Ek kurulum yılı|Zusätzliches Baujahr',
    switch:'Alternative prices from|Alternatif fiyatların ilk yılı|Alternativpreise ab',
    module:'Capacity per module|Modül kapasitesi|Kapazität je Modul',
    outside:'External capacity|Dış kapasite|Externe Kapazität',
    budget:'Total construction budget|Toplam yatırım bütçesi|Gesamtbaubudget',
    limit:'Additional emissions cap|Ek emisyon sınırı|Zusatzemissionsgrenze',
    build:'Construction per module|Modül başına yatırım|Bau je Modul',
    fixed:'Annual fixed cost per module|Modülün yıllık sabit gideri|Jährliche Fixkosten je Modul',
    retire:'Retirement per module|Modül başına söküm|Rückbau je Modul',
    local:'Local service|Yerel hizmet|Lokale Leistung',tariff:'External base price|Dış hizmetin temel fiyatı|Externer Basispreis',
    stress:'Second price|İkinci fiyat|Zweiter Preis',check:'Holdout price|Sınama fiyatı|Prüfpreis',
    discount:'Real discount rate|Reel iskonto oranı|Realer Diskontsatz',
    embodied:'Construction per module|Modül başına yapım etkisi|Bau je Modul',
    ownFactor:'Local service|Yerel hizmet|Lokale Leistung',otherFactor:'External service|Dış hizmet|Externe Leistung',
    capacity:'Unserved|Karşılanamayan|Ungedeckte Menge',excess:'Over budget|Bütçe aşımı|Budgetüberschreitung',
    over:'Above emissions cap|Emisyon sınırı aşımı|Emissionsüberschreitung',
    target:'Local target|Yerel hedef|Lokaler Zielanteil',orders:'Build years|Kurulum yılları|Baujahre',
    no:'No build|Kurulum yok|Kein Bau',refused:'Infeasible|Uygulanamaz|Unzulässig',
    feasible:'Feasible|Uygulanabilir|Zulässig',selected:'Selected|Seçilen|Auswahl',
    need:'Rejected at site|Sahanın alamadığı|Von der Deponie abgewiesen',
    focus:'Inspect plan|Planı incele|Plan prüfen',choice:'Dispatch and investment|Yönlendirme ve yatırım|Zuteilung und Investition'
  }
  const txt=k=>t(names[k])
  const euros=x=>n(x)+' €',kg=x=>n(x)+' kg CO₂e',mass=x=>n(x)+' t'
  const grid=(...kids)=>ui('div','net-grid',...kids)
  const card=(caption,value)=>ui('div','lc-card',small(caption),el('strong',value))
  const regional=regionalPanel({root,ui,box,row,h,p,small,pair,btn,title,t,n,apiDesk,message,reload,
    ref:()=>({...ref(),capital:result.settings,capitalProof:result.proof})})
  const leave=()=>{regional.leave();ctx=draft=result=null;ok=false;epoch++}
  async function start(){
    leave()
    const token=epoch,v=await apiDesk({op:'capital-context',...ref()})
    if(token!==epoch)return
    ctx=v;draft=structuredClone(v.blank);reload()
  }
  function error(code,k,why){
    if(regional.opened())return regional.error(code,k,why)
    const f=$('ci-'+k)
    if(f){f.setAttribute('aria-invalid','true');f.focus()}
    const msg={
      capitalInput:'Check the required value, unit and range.|Gerekli değeri, birimi ve aralığı kontrol et.|Pflichtangabe, Einheit und Bereich prüfen.',
      capitalFile:'Use the unchanged inputs for this site and factor set.|Bu saha ve katsayı seti için özgün girdileri kullan.|Unveränderte Eingaben für diesen Standort und Faktorsatz verwenden.',
      capitalParity:'The two engines disagree.|Hesap motorları uyuşmadı.|Berechnungen weichen ab.'
    }
    message((names[k]?txt(k==='base'?'tariff':k)+' · ':'')+(msg[code]?t(msg[code]):why),true)
  }
  function revoke(){
    ok=false;$('ci-ok').checked=false;$('city-ci-run').disabled=true;message('')
  }
  function field(k,unit){
    const target=Object.hasOwn(draft.rates,k)?draft.rates:draft
    const select=k==='objective'
    const a=el(select?'select':'input')
    a.id='ci-'+k
    if(select)for(const key of ['base','regret','climate'])a.add(new Option(txt(key),key))
    else{
      a.type=k==='asOf'?'date':'text'
      a.maxLength=k==='source'?160:k==='region'?48:14
      if(target===draft.rates)a.inputMode='decimal'
      if(['opening','switch'].includes(k))a.inputMode='numeric'
    }
    a.value=target[k]
    a[select?'onchange':'oninput']=()=>{target[k]=a.value;a.removeAttribute('aria-invalid');revoke()}
    return ui('label','',txt(k==='base'?'tariff':k),unit?small(unit):'',a)
  }
  function form(){
    const file=el('input');file.id='ci-file';file.type='file';file.accept='.json';file.onchange=revoke
    const reset=mode=>{ok=false;draft=structuredClone(ctx[mode]);reload()}
    const read=btn('ci-restore',t('Load for review|İncelemek için yükle|Zur Prüfung laden'),async()=>{
      revoke()
      const f=file.files[0],token=epoch,id=ref()
      if(!f||f.size>24576)throw Error('capitalFile')
      const data=btoa(String.fromCharCode(...new Uint8Array(await f.arrayBuffer())))
      if(epoch!==token)return
      const settings=await apiDesk({op:'capital-restore',...id,data})
      if(epoch!==token)return
      draft=settings;reload();message(t('Inputs only. Review and run again.|Girdiler yüklendi. İncele ve tekrar hesapla.|Eingaben geladen. Prüfen und neu berechnen.'))
    })
    const boxCheck=el('input');boxCheck.type='checkbox';boxCheck.id='ci-ok';boxCheck.checked=ok
    const run=btn('ci-run',t('Compare plans|Planları karşılaştır|Pläne vergleichen'),async()=>{
      const token=epoch,settings=structuredClone(draft)
      for(const k in settings.rates)settings.rates[k]=settings.rates[k].trim().replace(',','.')
      const v=await apiDesk({op:'capital-run',...ref(),confirm:ok,settings})
      if(token!==epoch)return
      result=v;draft=structuredClone(v.settings);view=v.selected||v.plans[0].code;year=v.peak;reload()
    },'')
    run.disabled=!ok
    boxCheck.onchange=()=>{ok=boxCheck.checked;run.disabled=!ok}
    const annual=t('t/year|t/yıl|t/Jahr'),span=ctx.first+'–'+ctx.last
    root.append(box(h(t('01 · Service and limits|01 · Hizmet ve sınırlar|01 · Leistung und Grenzen')),
      row(btn('ci-example',t('Load synthetic terms|Sentetik koşulları yükle|Beispiel laden'),()=>reset('example'),''),
          btn('ci-clear',t('Clear inputs|Girdileri temizle|Zurücksetzen'),()=>reset('blank'))),
      p(t('Build up to two modules in the first year, at the first peak or in the extra year. Test 0%, 50% and 100% local targets within both capacities.|İlk yılda, ilk zirvede veya ek yılda toplam en çok iki modül kurulur. İki kapasitenin izin verdiği ölçüde %0, %50 ve %100 yerel pay denenir.|Höchstens zwei Module im Startjahr, ersten Spitzenjahr oder Zusatzjahr. Lokale Zielanteile von 0, 50 und 100 % innerhalb beider Kapazitäten.')),
      grid(field('objective'),field('opening',span),field('module',annual),field('outside',annual),field('budget','€'),field('limit','kg CO₂e')),
      small(t('Use a positive module size. All fields are required. Values from 0 to 10⁹ with up to three decimal places.|Modül kapasitesi pozitif olmalı. Tüm alanlar zorunlu. 0–10⁹ arasında en çok üç ondalık basamak kullan.|Positive Modulgröße. Alle Angaben erforderlich. Werte von 0 bis 10⁹ mit bis zu drei Nachkommastellen.'))),
      box(h(t('02 · Prices and impacts|02 · Fiyatlar ve etkiler|02 · Preise und Wirkungen')),
        p(ctx.first+' · '+t('Constant EUR. Pay for construction at the start of the year. Pay other costs at year end through retirement in the last year.|Sabit avro. Yatırım yıl başında, diğer giderler son yıldaki söküme kadar yıl sonunda ödenir.|Reale EUR. Bau am Jahresanfang, übrige Kosten zum Jahresende bis zum Rückbau im letzten Jahr.')),
        grid(field('region'),field('source'),field('asOf')),
        grid(field('build','€'),field('fixed','€'),field('retire','€'),field('discount','0–100 %')),
        grid(field('local','€/t'),field('base','€/t'),field('switch',span),field('stress','€/t'),field('check','€/t')),
        p(t('Regret measures the extra cost over the cheapest feasible plan at each price. The holdout price tests the choice afterwards. No probabilities.|Pişmanlık, her fiyatta en ucuz uygulanabilir plana göre ek maliyettir. Sınama fiyatı seçimden sonra kullanılır. Olasılık atanmaz.|Bedauern misst die Mehrkosten zum jeweils günstigsten zulässigen Plan. Der Prüfpreis testet die Auswahl im Nachgang. Keine Wahrscheinlichkeiten.')),
        grid(field('embodied','kg CO₂e'),field('ownFactor','kg CO₂e/t'),field('otherFactor','kg CO₂e/t')),
        ui('label','cap-approval',boxCheck,t('I checked the dates, scope and source.|Tarihleri, kapsamı ve kaynağı kontrol ettim.|Daten, Umfang und Quelle geprüft.')),row(run)),
      box(h(t('Reopen assumptions|Varsayımları yeniden aç|Annahmen erneut öffnen')),
        ui('label','',t('Same impact ledger · JSON|Aynı etki hesabı · JSON|Gleiche Wirkungsbilanz · JSON'),file),row(read)))
  }
  function save(format,caption){
    return btn('ci-'+format,t(caption),async()=>{
      const token=epoch,r=result
      const out=await apiDesk({op:'capital-export',...ref(),settings:r.settings,confirm:true,proof:r.proof,format})
      if(token!==epoch)return
      const raw=Uint8Array.from(atob(out.data),x=>x.charCodeAt(0))
      const sum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),v=>v.toString(16).padStart(2,'0')).join('')
      if(token!==epoch)return
      if(sum!==out.sha256)throw Error('conflict')
      const link=el('a'),url=URL.createObjectURL(new Blob([raw],{type:'application/octet-stream'}))
      link.href=url;link.download='OpenEnviro_Investment.'+format;document.body.append(link);link.click();link.remove()
      setTimeout(()=>URL.revokeObjectURL(url),30000);message('SHA-256 · '+sum)
    })
  }
  function results(){
    const r=result,s=r.settings
    const cards=ui('div','lc-cards')
    const group=box(h(t('Which plan leads?|Hangi plan önde?|Welcher Plan führt?')),cards)
    group.id='ci-summary'
    for(const k of ['base','regret','climate']){
      if(!r.selected)break
      const code=r.best[k]
      const v=r.plans.find(a=>a.code===code).metrics[k]
      const lead=card(txt(k),code+' · '+(k==='climate'?kg(v):euros(v)))
      if(k===s.objective)lead.classList.add('ci-priority')
      cards.append(lead)
    }
    const status=r.selected?txt('selected')+' · '+r.selected+' · '+txt(s.objective):
      t('No feasible plan. Inspect the gaps below.|Uygulanabilir plan yok. Aşağıdaki açıkları incele.|Kein zulässiger Plan. Fehlbeträge unten prüfen.')
    group.append(el('p',status,r.selected?'ci-lead':'lc-alert'),
      p(txt('feasible')+' '+r.feasible+' / '+r.plans.length+' · Pareto '+r.front+' · '+txt('refused')+' '+(r.plans.length-r.feasible)),
      small([s.region,s.source,s.asOf,txt('orders')+' · '+r.dates.join(' / ')].join(' · ')))
    const menu=el('select');menu.id='ci-plan'
    for(const a of r.plans){
      const tag=a.front?'Pareto':txt(a.metrics?'feasible':'refused')
      menu.add(new Option(a.code+' · '+(a.orders.join(' + ')||txt('no'))+' · '+a.target+'% · '+tag,a.code))
    }
    const when=el('select');when.id='ci-year'
    for(const y of r.plans[0].annual)when.add(new Option(String(y.year),String(y.year)))
    menu.value=view;when.value=String(year)
    const info=el('div'),detail=el('div')
    info.id='ci-info';info.setAttribute('aria-live','polite');detail.id='ci-detail'
    function draw(){
      const a=r.plans.find(x=>x.code===view),m=a.metrics,y=a.annual[year-r.first]
      info.replaceChildren(pair(txt('orders'),a.orders.join(' + ')||txt('no')),pair(txt('target'),a.target+'%'))
      if(m){
        info.append(pair(txt('base'),euros(m.base)),pair(txt('stress'),euros(m.stress)),
          pair(t('Extra cost at each price|Her fiyattaki ek maliyet|Mehrkosten je Preis'),euros(m.baseLoss)+' / '+euros(m.stressLoss)),
          pair(txt('regret'),euros(m.regret)),pair(txt('climate'),kg(m.climate)),
          pair(t('Including earlier inventory|Önceki envanter dahil|Mit Vorbilanz'),kg(r.upstream+m.climate)),
          pair(t('Holdout cost and regret|Sınama maliyeti ve pişmanlığı|Prüfkosten und Bedauern'),euros(m.check)+' / '+euros(m.checkLoss)))
      }else{
        info.append(el('p',txt('refused'),'lc-alert'))
        for(const g of a.violations){
          const [key,fmt]=({capacity:['capacity',mass],limit:['over',kg],budget:['excess',euros]})[g.reason]
          info.append(pair(g.year+' · '+txt(key),fmt(g.excess)))
        }
      }
      detail.replaceChildren(pair(txt('need'),mass(y.need)),pair(txt('local'),mass(y.local)),pair(txt('otherFactor'),mass(y.outside)),
        pair(txt('capacity'),mass(y.short)),pair(t('New / active modules|Yeni / aktif modül|Neue / aktive Module'),y.added+' / '+y.units),
        pair(t('Start of year|Yıl başı|Jahresanfang'),euros(y.capex)),
        pair(t('End of year · base / second price|Yıl sonu · temel / ikinci fiyat|Jahresende · Basis / zweiter Preis'),euros(y.base)+' / '+euros(y.stress)),
        pair(t('Present value · both payments|Bugünkü değer · iki ödeme|Barwert · beide Zahlungen'),euros(y.pvBase)+' / '+euros(y.pvStress)),
        pair(txt('climate'),kg(y.kg)))
    }
    menu.onchange=()=>{view=menu.value;draw()}
    when.onchange=()=>{year=Number(when.value);draw()};draw()
    const chart=box(h(t('Trade-offs on the Pareto frontier|Pareto sınırındaki seçenekler|Optionen auf der Pareto-Front')),
      p(t('Base cost, maximum regret and additional emissions. Each bar uses its column maximum. Equal outcomes may have different targets.|Temel maliyet, en yüksek pişmanlık ve ek emisyon. Her çubuk kendi sütunundaki en büyük değere oranlanır. Farklı hedefler aynı sonucu verebilir.|Basiskosten, maximales Bedauern und Zusatzemissionen. Balken relativ zum jeweiligen Spaltenmaximum. Verschiedene Ziele können das gleiche Ergebnis liefern.')))
    const front=r.plans.filter(a=>a.front)
    const keys=['base','regret','climate']
    const max=keys.map(k=>Math.max(1,...front.map(x=>x.metrics[k])))
    for(const a of front){
      const go=btn('ci-'+a.code,a.code,()=>{view=menu.value=a.code;draw();menu.focus()})
      const items=keys.map((k,i)=>{
        const value=a.metrics[k],bar=el('meter')
        bar.max=max[i];bar.value=value;bar.setAttribute('aria-hidden','true')
        return ui('div','',small(txt(k)),bar,el('strong',k==='climate'?kg(value):euros(value)))
      })
      chart.append(ui('div','ci-row',go,...items))
    }
    root.append(group,box(h(txt('focus')),grid(ui('label','',txt('focus'),menu)),info,
      small(t('Switching plans here changes only the view. Edit the priority to change the exported choice.|Burada bir plan seçmek yalnızca görünümü değiştirir. Dışa aktarılan kararı değiştirmek için önceliği düzenle.|Planwechsel ändert nur die Ansicht. Für eine andere exportierte Auswahl die Priorität bearbeiten.')),
      h(t('Annual dispatch and cash|Yıllık yönlendirme ve nakit|Jährliche Zuteilung und Zahlungen')),
      grid(ui('label','',t('Year|Yıl|Jahr'),when)),detail,
      small(t('Rejected plans show only the service actually covered. No cost is assigned to unmet tonnes.|Elenen planlarda yalnız karşılanan hizmetin giderleri görünür. Açıkta kalan tonlar fiyatlandırılmaz.|Abgelehnte Pläne zeigen nur gedeckte Leistungen. Offene Mengen bleiben unbepreist.'))))
    if(front.length)root.append(chart)
  }
  function render(name,revision){
    if(regional.opened())return regional.render(name,revision)
    root.append(el('div',name+' · r'+revision+' · '+ctx.first+'–'+ctx.last,'desk-step'),title(txt('choice')),
      p(t('Synthetic city. Only the common residual rejected at the site enters this comparison. Other streams stay open. The project is unchanged.|Sentetik şehir. Yalnız sahanın alamadığı ortak kalıntı karşılaştırılır. Diğer açık akışlar ayrı kalır. Proje değişmez.|Modellstadt. Nur der abgewiesene gemeinsame Reststrom zählt. Andere offene Ströme bleiben getrennt. Projekt unverändert.')))
    const tools=row(btn('ci-back',t('Back to impacts|Etkilere dön|Zurück zu Wirkungen'),()=>{leave();reload()}))
    root.append(tools,small(draft.provenance==='synthetic'?t('Synthetic terms · teaching only|Sentetik koşullar · eğitim amaçlı|Beispielwerte · nur Lehre'):t('User-declared terms|Kullanıcının beyan ettiği koşullar|Selbst angegebene Bedingungen')))
    if(!result){
      root.append(ui('div','lc-cards',card(txt('need'),mass(ctx.blocked)),card(t('Other open streams|Diğer açık akışlar|Weitere offene Ströme'),mass(ctx.other)),
        card(t('First peak|İlk zirve|Erste Spitze')+' · '+ctx.peak,mass(ctx.peakTonnes))))
      form();return
    }
    tools.append(btn('ci-edit',t('Change terms|Koşulları değiştir|Bedingungen ändern'),()=>{ok=false;result=null;reload()}),
      save('csv','Annual plans · CSV|Yıllık planlar · CSV|Jahrespläne · CSV'),save('json','Inputs · JSON|Girdiler · JSON|Eingaben · JSON'))
    if(result.selected)tools.append(btn('regional',t('Sites and fleet|Sahalar ve filo|Standorte und Fuhrpark'),regional.start,''))
    results()
  }
  return {start,leave,opened:()=>!!ctx,render,error}
}
