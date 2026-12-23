// The server owns the revision, calculation, single-use proposal and history.
export function capacityAssistant({root, ui, box, row, h, p, small, pair, btn, title, label, unit, tr,
                                    current, key, apiDesk, draw, navigate, select, message}) {
  let draft, proposal, epoch=0, selectedGate
  const gates=v=>v.routing.sites.map((_,i)=>'ABCDEF'[i]).concat('common')
  const name=k=>k==='common'?tr('Shared disposal','Ortak bertaraf','Gemeinsame Deponie'):k
  const annual=()=>tr('wet t/year','yaş ton/yıl','t nass/Jahr')
  const daily=()=>tr('wet t/open day','yaş ton/çalışma günü','t nass/Betriebstag')
  const rate=n=>Number(String(n).replace(',','.'))
  const show=n=>rate(n).toLocaleString(lang,rate(n)!==0&&Math.abs(rate(n))<.000001?
    {maximumSignificantDigits:5}:{maximumFractionDigits:6})
  const prompts={
    tr:['Nüfus 110000 kişi olursa?','Atık 1,1 kg/kişi/gün olursa?','Nüfus artışı 2 %/yıl olursa?'],
    en:['What if population is 110000 people?','What if waste is 1.1 kg/person/day?','What if population growth is 2 %/year?'],
    de:['Was wäre bei 110000 Personen?','Was wäre bei 1,1 kg/Person/Tag?','Was wäre bei 2 %/Jahr Bevölkerungswachstum?']
  }
  const cityKeys=['basePopulation','baseWasteRate','annualPopulationGrowth','annualWasteRateGrowth']
  const receiver=(v,k)=>k==='common'?v.routing:v.routing.sites['ABCDEF'.indexOf(k)]
  const same=()=>draft&&current()?.doc.id===draft.id&&current()?.doc.revision===draft.revision
  function start(){
    const v=current()
    draft={...key(), method:'ask', lang, question:'', city:{}, mode:'cover',
      gate:'A', value:'', unit:'t/open-day', days:v.routing.sites[0].days, date:'', source:''}
    proposal=null
    navigate('capacity')
  }
  function discard(){
    epoch++
    const token=proposal?.ticket
    proposal=null
    if(token)apiDesk({op:'cancel',ticket:token}).catch(()=>{})
  }
  function leave(){
    discard()
    draft=null
  }
  async function calculate(){
    const turn=++epoch
    const policy={mode:draft.mode}
    if(draft.mode==='manual')for(const k of ['gate','unit','value','days'])policy[k]=draft[k]
    const q={op:'capacity-preview',id:draft.id,revision:draft.revision,policy,
      city:draft.method==='form'?draft.city:{},question:draft.method==='ask'?draft.question:'',
      lang:draft.lang,date:draft.date,source:draft.source}
    const result=await apiDesk(q)
    if(turn!==epoch||!same()){
      if(result.ticket)await apiDesk({op:'cancel',ticket:result.ticket})
      return
    }
    proposal=result
    const r=result.report
    selectedGate=r.annual.find(y=>y.projected.length)?.projected[0]??
      r.gates.find(s=>s.changed)?.gate??'A'
    draw()
  }
  async function save(){
    if(!same()||!proposal?.ticket||!$('cap-ack')?.checked)throw Error('conflict')
    const {ticket,binding}=proposal
    const state=await apiDesk({op:'capacity-apply',...key(),ticket,binding,confirm:true})
    proposal=null
    select(state)
    message(tr('Revision saved. Download the recovery file to keep the inputs and history.',
      'Sürüm kaydedildi. Girdileri ve geçmişi korumak için kurtarma dosyasını indir.',
      'Revision gespeichert. Zur Sicherung von Eingaben und Verlauf die Datei herunterladen.'))
  }
  function error(code,field,why){
    if(code==='conflict'||code==='preview'){
      discard()
      draw(false)
      message(tr('This review expired. Reopen the latest project.','Bu incelemenin süresi doldu. Projenin son sürümünü aç.','Vorschau abgelaufen. Aktuelles Projekt erneut öffnen.'),true)
      return
    }
    const msg={
      question:tr('Use a sample sentence with its unit or switch to fields.','Birimli örnek cümlelerden birini kullan veya alanlara geç.','Beispielsatz mit Einheit verwenden oder Felder wählen.'),
      annual:tr('Use a daily rate with at most six decimals. The annual limit cannot be split exactly over those days.',
        'Bu yıllık sınır seçilen günlere tam bölünemiyor. En fazla altı ondalıklı günlük değer gir.',
        'Jahresgrenze nicht exakt teilbar. Tageswert mit höchstens sechs Nachkommastellen eingeben.'),
      unresolved:tr('A destination is unknown. Review the route or use fixed limits.',
        'Hedefi belirsiz akış var. Dağılımı incele veya sabit sınırları kullan.',
        'Ein Ziel ist offen. Verteilung prüfen oder feste Grenzen verwenden.'),
      ceiling:tr('Demand exceeds the supported daily rating. Review inputs.','Talep desteklenen günlük kapasiteyi aşıyor. Girdileri incele.','Tagesbedarf außerhalb des Bereichs. Eingaben prüfen.'),
      number:tr('Use ungrouped numbers, whole people and days, at most six decimals elsewhere.',
        'Kişi ve gün sayısını tam sayı gir. Diğer değerlerde en çok altı ondalık kullan. Binlik ayırıcı kullanma.',
        'Personen und Tage ganzzahlig, sonst bis zu sechs Nachkommastellen. Keine Tausendertrennzeichen.')
    }[code]??why
    const target=$('cap-'+field)
    if(target){target.setAttribute('aria-invalid','true');target.focus()}
    message(msg,true)
  }
  function editor(v){
    const content=ui('div','cap-editor')
    const entry=box(h(tr('1 · Forecast','1 · Talep tahmini','1 · Prognose')))
    function control(parent,k,caption,options,type='text',obj=draft){
      const input=el(options?'select':'input')
      input.id='cap-'+k
      input.setAttribute('aria-describedby','city-message')
      if(options)for(const [id,text] of options)input.append(new Option(text,id))
      else{
        input.type=type
        input.maxLength=k==='source'?80:k==='question'?140:24
        if(!['date','question','source'].includes(k))input.inputMode=['days','basePopulation'].includes(k)?'numeric':'decimal'
      }
      input.value=obj[k]??''
      input[options?'onchange':'oninput']=()=>{
        epoch++
        input.removeAttribute('aria-invalid')
        if(obj===draft.city&&!input.value)delete obj[k]
        else obj[k]=input.value
        if(k==='question')draft.lang=lang
        if(k==='gate'){draft.days=receiver(v,draft.gate).days;draft.value=''}
        if(k==='unit')draft.value=''
        if(options){draw(false);$('cap-'+k).focus()}
      }
      parent.append(ui('label','',caption,input))
      return input
    }
    control(entry,'method',tr('Demand input','Talep girdisi','Bedarfseingabe'),[
      ['ask',tr('Ask the local assistant','Yerel asistana sor','Lokalen Assistenten fragen')],
      ['form',tr('Edit multiple inputs','Birden çok girdiyi değiştir','Mehrere Werte bearbeiten')],
      ['same',tr('Keep current demand','Mevcut talebi koru','Bedarf beibehalten')]])
    if(draft.method==='ask'){
      const input=control(entry,'question',tr('Question with unit','Birimli soru','Frage mit Einheit'))
      input.placeholder=prompts[lang][0]
      entry.append(small(tr('Select a sentence and edit the number. Only these three patterns are supported.',
        'Bir cümle seçip sayıyı değiştir. Yalnız bu üç kalıp desteklenir.',
        'Satz auswählen und Zahl ändern. Nur diese drei Muster werden erkannt.')))
      const choices=ui('div','cap-samples')
      prompts[lang].forEach((text,i)=>{
        const b=el('button',text,'secondary')
        b.id='cap-sample-'+i
        b.onclick=()=>{input.value=text;input.dispatchEvent(new Event('input'));input.focus()}
        choices.append(b)
      })
      entry.append(choices)
    }else if(draft.method==='form'){
      entry.append(small(tr('Leave unchanged fields blank.','Değişmeyecek alanları boş bırak.','Unveränderte Felder leer lassen.')))
      for(const k of cityKeys)control(entry,k,label(k)+' · '+unit(k),null,'text',draft.city).placeholder=v.fields[k]
    }
    entry.append(pair(label('basePopulation')+' · '+v.fields.baseYear,show(v.fields.basePopulation)),
      pair(label('baseWasteRate'),show(v.fields.baseWasteRate)+' '+unit('baseWasteRate')))
    const limits=box(h(tr('2 · Capacity','2 · Kapasite','2 · Kapazität')))
    control(limits,'mode',tr('Proposal','Öneri','Vorschlag'),[
      ['cover',tr('Cover peak annual demand','En yüksek yıllık talebi karşıla','Jahresspitzen abdecken')],
      ['manual',tr('Set one limit','Tek sınır belirle','Eine Grenze setzen')],
      ['hold',tr('Hold current limits','Mevcut sınırları koru','Grenzen beibehalten')]])
    if(draft.mode==='manual'){
      control(limits,'gate',tr('Receiver','Alıcı tesis','Annahme'),gates(v).map(k=>[k,name(k)]))
      control(limits,'days',tr('Operating days/year · 1–366','Çalışma günü/yıl · 1–366','Betriebstage/Jahr · 1–366'))
      control(limits,'unit',tr('Limit unit','Sınır birimi','Einheit'),[['t/open-day',daily()],['t/year',annual()]])
      const spec=receiver(v,draft.gate)
      control(limits,'value',tr('New limit','Yeni sınır','Neue Grenze')).placeholder=show(rate(spec.capacity)*(draft.unit==='t/year'?rate(spec.days):1))
      limits.append(small(tr('0–1,000,000 per operating day. No grouping. Up to six decimal places.',
        'Çalışma günü başına 0–1.000.000. Binlik ayırıcı kullanma. En çok altı ondalık gir.',
        '0–1.000.000 je Betriebstag. Keine Tausendertrennzeichen, bis sechs Nachkommastellen.')))
    }else limits.append(p(draft.mode==='hold'?
      tr('Check every forecast year without changing rated capacities.','Her yılı mevcut kapasitelerle kontrol et.','Jedes Jahr mit den bisherigen Kapazitäten prüfen.'):
      tr('Raise only overloaded gates. Divide peak annual demand by operating days and round up to six decimals.',
        'Yalnızca yetersiz kapasiteleri artır. En yüksek yıllık talebi çalışma gününe böl ve altı ondalığa yukarı yuvarla.',
        'Nur überlastete Anlagen erweitern. Maximalen Jahresbedarf durch Betriebstage teilen und auf sechs Stellen aufrunden.')))
    control(limits,'source',tr('Source or assumption for this scenario','Senaryonun kaynağı veya varsayımı','Quelle oder Annahme des Szenarios'))
    control(limits,'date',tr('Source date','Kaynak tarihi','Quelldatum'),null,'date')
    limits.append(small(tr('Local calculation only. No provider, file upload or automatic change.',
      'Hesap yereldir. Dış servise veri gönderilmez. Proje kendiliğinden değişmez.',
      'Lokale Berechnung ohne Cloud oder automatische Änderung.')))
    const submit=btn('cap-check',tr('Preview proposal','Öneriyi incele','Vorschlag prüfen'),async()=>{
      if(draft.method==='ask'&&!draft.question)throw Error('missing:question')
      await calculate()
    },'')
    limits.append(row(submit,btn('cap-back',tr('Back to project','Projeye dön','Zum Projekt'),()=>{leave();navigate('project')})))
    content.append(entry,limits)
    return content
  }
  function review(v){
    const r=proposal.report
    const body=ui('div','cap-preview')
    const unresolved=r.annual.some(y=>y.unresolved)
    const first=k=>r.annual.find(y=>y[k].length)
    const limit=k=>first(k)?first(k).year+' · '+first(k)[k].map(name).join(' + '):'—'
    const headline=ui('section','cap-summary')
    for(const [k,title] of [['oldLimits',tr('Current project','Mevcut proje','Aktuelles Projekt')],
                            ['projected',tr('New demand, old limits','Yeni talep, eski sınırlar','Neuer Bedarf, alte Grenzen')],
                            ['limits',tr('After proposal','Öneri sonrası','Nach Vorschlag')]]){
      const x=ui('div',first(k)?'cap-gap':'',small(title),
        el('strong',first(k)?limit(k):tr('No known gap','Bilinen açık yok','Kein bekannter Engpass')),
        small(tr('Years over limit','Sınır aşılan yıl sayısı','Jahre über Grenze')+' · '+r.annual.filter(y=>y[k].length).length))
      x.id='cap-'+k;headline.append(x)
    }
    body.append(h(tr('First year over capacity','Kapasitenin ilk aşıldığı yıl','Erste Überlastung')),headline)
    if(unresolved)body.append(el('p',tr('Unknown flows remain open. Shared demand is a lower bound.',
      'Hedefi belirsiz akışlar var. Ortak bertaraf talebi bir alt sınırdır.',
      'Offene Mengen. Gemeinsamer Bedarf ist eine Untergrenze.'),'desk-warning'))
    const change=box(h(tr('Inputs and annual limits','Girdiler ve yıllık sınırlar','Eingaben und Jahresgrenzen')))
    for(const [k,[a,b]] of Object.entries(r.changes))change.append(pair(label(k),show(a)+' → '+show(b)+' '+unit(k)))
    const cards=ui('div','cap-gates')
    for(const g of r.gates){
      const b=el('button',undefined,'secondary')
      b.type='button';b.id='cap-gate-'+g.gate
      b.append(el('strong',name(g.gate)),small(tr('Peak','Zirve','Spitze')+' · '+g.peakYear+' · '+show(g.peak)),
        el('span',show(g.oldAnnual)+' → '+show(g.annual)),small(annual()))
      if(g.changed)b.append(el('span',show(g.oldRate)+' × '+g.oldDays+' → '+show(g.rate)+' × '+g.days))
      b.setAttribute('aria-pressed',String(g.gate===selectedGate))
      b.setAttribute('aria-controls','cap-years')
      b.onclick=()=>{
        selectedGate=g.gate
        for(const x of cards.children)x.setAttribute('aria-pressed',String(x===b))
        renderYears()
      }
      cards.append(b)
    }
    change.append(p(tr('Choose a receiver for the annual breakdown. The daily rate times operating days gives one annual limit across the horizon.',
      'Yıllık döküm için bir tesis seç. Günlük kapasite ile çalışma gününün çarpımı, tüm dönem için geçerli yıllık sınırı verir.',
      'Anlage für Jahreswerte wählen. Tagesleistung mal Betriebstage ergibt die feste Grenze für alle Jahre.')),cards)
    const table=ui('div','cap-years')
    table.id='cap-years'
    function renderYears(){
      const k=selectedGate
      const heading=name(k)+' · '+annual()
      const wrap=makeTable([tr('Year','Yıl','Jahr'),tr('Old demand','Eski talep','Alter Bedarf'),
        tr('New demand','Yeni talep','Neuer Bedarf'),tr('Old limit − new demand','Eski sınır − yeni talep','Alte Grenze − neuer Bedarf'),
        tr('New margin','Yeni fark','Neue Reserve'),tr('Remaining limits','Kalan aşımlar','Übrige Engpässe')],
        r.annual.map(y=>[String(y.year),...['old','demand','prior','margin'].map(f=>show(y.gates[k][f])),
          y.limits.map(name).join(' + ')||'—']))
      wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',heading)
      Array.from(wrap.querySelectorAll('tbody tr')).forEach((row,i)=>{
        const year=el('th',row.firstChild.textContent)
        year.scope='row';row.firstChild.replaceWith(year)
        for(const [column,field] of [[3,'prior'],[4,'margin']])if(r.annual[i].gates[k][field]<0)row.children[column].className='cap-negative'
      })
      table.replaceChildren(el('h3',heading),wrap)
    }
    renderYears()
    change.append(table,small(daily()+' × '+tr('days','gün','Tage')+' · '+r.model+' · '+r.citation))
    if(r.newSource!==r.oldSource)change.append(pair(tr('Routing source','Dağılım kaynağı','Verteilungsquelle'),r.oldSource+' → '+r.newSource))
    if(r.annual.some(y=>y.limits.length))change.append(el('p',tr(
      'This scenario still exceeds capacity. Saving it records the shortage.',
      'Bu senaryoda kapasite açığı sürüyor. Kaydettiğinde açık da korunur.',
      'Diese Variante bleibt überlastet. Beim Speichern bleibt der Engpass bestehen.'),'desk-warning'))
    body.append(change)
    const action=box(h(tr('Review before saving','Kaydetmeden önce','Vor dem Speichern')))
    action.append(p(tr('Fixed shares before treatment. Check downstream constraints separately. Recalculate linked reports after saving. Undo and redo create new revisions.',
      'İşlem öncesi paylar sabit. Sonraki süreçlerin sınırlarını ayrıca incele. Kaydettikten sonra bağlı raporları yeniden hesapla. Geri alma ve yineleme yeni sürüm oluşturur.',
      'Feste Anteile vor Behandlung. Folgeprozesse separat prüfen und Berichte nach dem Speichern neu berechnen. Rückgängig und Wiederholen erzeugen neue Revisionen.')))
    const controls=row()
    if(proposal.ticket){
      const ack=el('input')
      ack.id='cap-ack';ack.type='checkbox'
      const apply=btn('cap-apply',tr('Save revision','Sürümü kaydet','Revision speichern')+' r'+r.target,save,'')
      apply.disabled=true
      ack.onchange=()=>{apply.disabled=!ack.checked}
      action.append(ui('label','cap-approval',ack,el('span',tr('I approve these changes to this local project.',
        'Bu yerel projedeki değişiklikleri onaylıyorum.','Ich bestätige die Änderungen an diesem lokalen Projekt.'))))
      controls.append(apply)
    }else action.append(p(tr('Inputs are unchanged. Nothing to save.','Girdiler değişmedi. Kaydedilecek değişiklik yok.','Keine Änderungen zu speichern.')))
    controls.append(btn('cap-edit',tr('Edit proposal','Öneriyi düzenle','Vorschlag bearbeiten'),()=>{discard();draw()}),
      btn('cap-cancel',tr('Cancel','İptal','Abbrechen'),()=>{leave();navigate('project')}))
    action.append(controls)
    body.append(action)
    return body
  }
  function render(){
    const v=current()
    root.append(title(tr('Local capacity assistant','Yerel kapasite asistanı','Lokale Kapazitätsassistenz')),
      el('p',v.doc.title+' · r'+v.doc.revision+' · '+v.fields.startYear+'–'+v.fields.endYear+' · '+
        (v.routing.kind==='synthetic'?tr('Synthetic inputs','Sentetik girdiler','Synthetische Eingaben'):tr('Declared inputs','Beyan edilen girdiler','Angegebene Eingaben'))))
    root.append(proposal?review(v):editor(v))
  }
  return {start,leave,error,render}
}
