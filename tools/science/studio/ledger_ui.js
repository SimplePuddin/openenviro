// This file control is independent of term import and consent to create new files.
export function ledgerPanel(study, request, ui, title, money) {
  const {element:el, t, row, same} = ui
  const tag = (id,node)=>{node.id='ov-'+id; return node}
  const panel = tag('panel',el('section'))
  const heading = tag('title',el('h4','',t('Check a saved ledger','Kayıtlı dökümü doğrula','Gespeicherte Jahreswerte prüfen')))
  panel.setAttribute('aria-labelledby',heading.id)
  const help = tag('help',el('p','',t(
    'Choose the original JSON for this offer. The local check uses the copy read at selection. After edits, clear and select it again. Your inputs stay unchanged.',
    'Bu teklife ait özgün JSON dosyasını seç. Yerel kontrol, seçim anında okunan kopyayı kullanır. Dosyayı düzenlediysen kaldırıp yeniden seç. Girdilerin değişmez.',
    'Original-JSON zum Angebot wählen. Die lokale Prüfung nutzt die beim Auswählen gelesene Kopie. Nach Änderungen entfernen und erneut wählen. Eingaben bleiben erhalten.')))
  const file = tag('file',el('input'))
  file.type='file'
  file.accept='.json,application/json'
  file.setAttribute('aria-describedby','ov-help ov-status')
  const name = tag('name',el('span'))
  const stamp = tag('stamp',el('input'))
  stamp.autocomplete='off'
  stamp.spellcheck=false
  stamp.setAttribute('aria-describedby','ov-status')
  const run = tag('run',el('button','',t('Recalculate and check','Yeniden hesapla ve doğrula','Neu berechnen und prüfen')))
  const clear = tag('clear',el('button','',t('Clear file','Dosyayı kaldır','Datei entfernen')))
  run.type=clear.type='button'
  const status = tag('status',el('p'))
  status.setAttribute('role','status')
  const output = tag('output',el('div'))
  panel.append(heading,help,el('label','ot-picker',name,file),
    el('label','ov-stamp',t('SHA-256 from the printed brief (optional)','Basılı özetteki SHA-256 (isteğe bağlı)',
      'SHA-256 vom Ausdruck (optional)'),stamp),
    el('div','iv-actions',run,clear),status,output)
  const compare=el('section')
  compare.id='od-panel'
  compare.setAttribute('aria-live','polite')
  const resetMessage=clear.textContent
  let anchor=null
  const pin=(item)=>{
    const button=el('button','',t('Use as plan A','A planı olarak seç','Als Plan A wählen'))
    button.id='od-pin'
    button.type='button'
    button.onclick=()=>{
      if(!button.isConnected||!panel.isConnected)return
      anchor=item
      stamp.value=file.value=''
      reset()
      file.focus()
    }
    compare.append(el('p','',t('Compare with another checked ledger from this offer. Plan A stays in memory until cleared or the study changes.',
      'Aynı teklifin başka bir doğrulanmış dökümüyle karşılaştır. A planı, sen temizleyene veya çalışma değişene kadar bellekte kalır.',
      'Mit einem zweiten geprüften Plan dieses Angebots vergleichen. A bleibt bis zum Löschen oder Ändern der Studie im Speicher.')),button)
  }
  function describe(key,item){
    return el('div','od-choice',el('strong','',key+' · '+item.label),el('code','','SHA-256 · '+item.sha))
  }
  function comparison(item){
    if(!anchor)return pin(item)
    if(same(anchor.doc.choice,item.doc.choice)){
      compare.append(el('p','',t('Choose a different plan or start year for B.',
        'B için başka bir plan veya başlangıç yılı seç.','Für B einen anderen Plan oder Beginn wählen.')))
      return
    }
    const delta=differences(anchor.doc,item.doc,same)
    const block=el('div')
    block.id='od-result'
    const title=t('Cost difference · B − A','Maliyet farkı · B − A','Kostendifferenz · B − A')
    const base=t('Base price','Baz fiyat','Basispreis')
    const stress=t('Lower sales price','Düşük satış fiyatı','Niedrigerer Erlös')
    const present=t('Present value','Bugünkü değer','Barwert')
    const signed=(n,fmt=money)=>(n>0?'+':'')+fmt(n)
    const mass=new Intl.NumberFormat(ui.lang,{maximumFractionDigits:6})
    const totals=el('div','od-grid')
    for(const [key,label] of [['base',base],['stress',stress],['initial',t('Capital','Yatırım','Investition')],
        ['prepaid',t('Prepayment','Peşin ödeme','Vorauszahlung')],['fees',t('All reservation fees','Tüm rezervasyon bedelleri','Alle Reservierungsgebühren')]]){
      const num=el('b','',signed(delta[key]))
      num.id='od-'+key
      totals.append(el('div','',el('span','',label),num))
    }
    block.append(describe('B',item),el('h4','',title+' · '+present),totals,
      el('p','',t('Negative means B costs less. Add capital and prepayment once to the discounted yearly cost differences. The fees already include prepayment. Do not add charges or fees again.',
        'Eksi değer B’nin daha ucuz olduğunu gösterir. Yıllık maliyet farklarının bugünkü değerine yatırım ve peşin ödeme farkını bir kez ekle. Rezervasyon toplamı peşin ödemeyi içerir. Teslim ve rezervasyon bedellerini tekrar ekleme.',
        'Negative Werte bedeuten geringere Kosten für B. Investition und Vorauszahlung einmal zu den jährlichen Barwertdifferenzen addieren. Die Gebühren enthalten die Vorauszahlung. Lieferung und Gebühren nicht erneut addieren.')))
    const table=el('table')
    table.id='od-annual'
    const caption=t('Yearly differences · B − A','Yıllık farklar · B − A','Jahresdifferenzen · B − A')
    table.append(el('caption','',caption))
    const head=table.createTHead().insertRow()
    const headings=[t('Year','Yıl','Jahr'),t('Generated','Oluşan','Anfall'),t('Primary','Birincil','Primär'),
      t('Secondary','İkincil','Sekundär'),t('Delivery','Teslim','Lieferung'),t('Annual fee','Yıllık bedel','Jahresgebühr'),
      t('Fee','Bedel','Gebühr'),base,stress]
    for(const [i,label] of headings.entries()){
      const th=el('th','',label+(i===0?'':i<4?' · t':i<6?' · €':' · '+present+' (€)'))
      th.scope='col'
      head.append(th)
    }
    const body=table.createTBody()
    for(const values of delta.rows){
      const tr=body.insertRow()
      for(const [i,n] of values.entries()){
        const cell=el(i?'td':'th','',i?signed(n,i<4?x=>Math.abs(x)>0&&Math.abs(x)<1e-6?x.toExponential(4):mass.format(x):money):String(n))
        if(!i)cell.scope='row'
        tr.append(cell)
      }
    }
    const wrap=el('div','od-scroll',table)
    wrap.tabIndex=0
    wrap.setAttribute('aria-label',caption)
    wrap.setAttribute('role','region')
    block.append(wrap,el('small','',t('Both checks use one study. Values are rounded for display. No change to the project, offer or ranking.',
      'İki döküm aynı çalışmaya ait. Değerler ekranda yuvarlanır. Proje, teklif ve sıralama değişmez.',
      'Beide Prüfungen verwenden dieselbe Studie. Anzeigewerte sind gerundet. Projekt, Angebot und Rangfolge bleiben unverändert.')))
    compare.replaceChildren(describe('A',anchor),block)
  }
  // A digest edit invalidates the result, not the selected bytes. A new file
  // invalidates both, even if an earlier read or calculation finishes later.
  let ticket=0,selection=null
  function reset() {
    ticket++
    compare.replaceChildren()
    clear.textContent=anchor?t('Clear both plans','İki planı da kaldır','Beide Pläne entfernen'):resetMessage
    if(anchor)compare.append(describe('A',anchor),el('p','',t('Choose and check B above.', 'Yukarıda B planını seç ve doğrula.', 'Oben B wählen und prüfen.')))
    name.textContent=file.files[0]?t('Change file','Dosyayı değiştir','Datei wechseln')+' · '+file.files[0].name:t('Choose annual ledger','Yıllık dökümü seç','Jahreswerte wählen')+' · JSON'
    output.replaceChildren()
    status.textContent=''
    delete status.dataset.state
    delete status.dataset.phase
    delete status.dataset.error
    delete file.dataset.sha256
    delete file.dataset.bytes
    file.removeAttribute('aria-invalid')
    stamp.removeAttribute('aria-invalid')
    if(selection?.item!==file.files[0])selection=null
    run.disabled=!selection?.bytes
    clear.disabled=!anchor&&!file.files.length&&!stamp.value
    if(selection?.bytes){
      file.dataset.sha256=selection.sha
      file.dataset.bytes=String(selection.bytes.length)
    }else if(selection?.failure){
      const {phase,error}=selection.failure
      status.dataset.phase=phase
      status.dataset.error=error
      refuse('invalid',phase==='size'?invalid:t(
        'The file could not be read. Clear it and select the saved JSON again.',
        'Dosya okunamadı. Dosyayı kaldırıp kayıtlı JSON dosyasını yeniden seç.',
        'Datei nicht lesbar. Entfernen und die gespeicherte JSON-Datei erneut wählen.'))
    }else if(selection){
      status.textContent=t('Reading file…','Dosya okunuyor…','Datei wird gelesen…')
    }
  }
  const errorKind=e=>['NotReadableError','NotFoundError','SecurityError','AbortError',
    'TypeError','SyntaxError'].includes(e?.name)?e.name:'Error'
  file.addEventListener('change',async()=>{
    const item=file.files[0]
    const pending=selection=item?{item}:null
    reset()
    if(!pending||!panel.isConnected)return
    const live=()=>panel.isConnected&&selection===pending&&file.files[0]===item
    let phase='size'
    try{
      if(!item.size||item.size>1048576)throw Error('size')
      // Read this File exactly once. No parsing, normalization or host request here.
      phase='file-read'
      const bytes=new Uint8Array(await item.arrayBuffer())
      if(!live())return
      if(bytes.length!==item.size)throw Error('length')
      phase='file-digest'
      const digest=await crypto.subtle.digest('SHA-256',bytes)
      if(!live())return
      pending.sha=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')
      pending.bytes=bytes
    }catch(error){
      if(!live())return
      pending.failure={phase,error:errorKind(error)}
    }
    reset()
  })
  stamp.addEventListener('input',reset)
  clear.addEventListener('click',()=>{
    anchor=null
    stamp.value=file.value=''
    reset()
    file.focus()
  })
  reset()
  const invalid=t('Use the original JSON (up to 1 MiB) and the same approved project.',
    'Özgün JSON dosyasını (en fazla 1 MiB) ve aynı onaylı projeyi kullan.',
    'Original-JSON (bis 1 MiB) und dasselbe freigegebene Projekt verwenden.')
  function refuse(reason, message, field=file) {
    output.replaceChildren()
    status.dataset.state=reason
    status.textContent=message
    field.setAttribute('aria-invalid','true')
  }
  run.addEventListener('click',async()=>{
    const selected=selection
    if(!selected?.bytes||file.files[0]!==selected.item||run.disabled||!panel.isConnected)return
    const {item,bytes,sha}=selected
    reset()
    const token=ticket
    const printed=stamp.value.trim().toLowerCase()
    const live=()=>panel.isConnected&&token===ticket&&file.files[0]===item
    if(printed&&!/^[a-f0-9]{64}$/.test(printed))return refuse('digest',t(
      'Enter 64 hexadecimal characters or leave this field blank.',
      '64 onaltılık karakter gir veya bu alanı boş bırak.',
      '64 Hexadezimalzeichen eingeben oder das Feld leer lassen.'),stamp)
    run.disabled=true
    status.textContent=t('Checking both prices…','İki fiyat da kontrol ediliyor…','Beide Preise werden geprüft…')
    let phase='encode'
    try {
      let binary=''
      for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384))
      phase='request'
      const r=await request({op:'outlet-check',inputs:study.inputs,term:study.term,
        record:btoa(binary),printed,confirm:true})
      if(!live())return
      phase='response'
      if(r.schema!=='oe-outlet-check/1'||r.sha256!==sha||r.projectWritten!==false||
          r.externalAcceptance!=='NOT_ASSERTED')throw Error('scope')
      if(r.status==='MISMATCH'){
        const messages={
          context:t('Check the project, revision, inputs and offer dates.','Proje, sürüm, girdiler veya teklif bilgileri farklı.','Projekt, Version, Eingaben oder Angebot weichen ab.'),
          printed:t('The printed SHA-256 does not match this file.','Basılı SHA-256 bu dosyayla eşleşmiyor.','SHA-256 auf dem Ausdruck weicht ab.'),
          choice:t('Check the saved plan and its start year.','Kayıtlı planı ve başlangıç yılını kontrol et.','Plan und Startjahr prüfen.'),
          length:t('The number of annual entries differs.','Yıllık kayıt sayısı farklı.','Anzahl der Jahreswerte weicht ab.'),
          year:t('First annual difference','İlk farklı yıl','Erste Abweichung im Jahr')+' · '+r.year,
          plan:t('The plan or its totals differ.','Plan veya toplam maliyetleri farklı.','Plan oder Gesamtkosten weichen ab.'),
          summary:t('The decision summary differs.','Karar özeti farklı.','Entscheidungsübersicht weicht ab.'),
          format:t('File format changed. Choose the original export.','Dosya biçimi değişmiş. Özgün çıktıyı seç.','Format geändert. Originaldatei wählen.')
        }
        if(!Object.hasOwn(messages,r.reason))throw Error('reason')
        return refuse(r.reason,messages[r.reason],r.reason==='printed'?stamp:file)
      }
      phase='plan'
      const p=study.rows.find(v=>v.contract===r.choice.contract&&v.share===r.choice.share&&v.tariff===r.choice.tariff)
      const start=r.choice.start
      if(r.status!=='MATCH'||!p||r.printed!==!!printed||(printed&&printed!==sha)||
         (p.starts.length?!p.starts.includes(start):start!==null)||!same(p.cost,r.cost)||
         r.winners!==study.rows.filter(v=>v.winner).length||r.firstYear!==study.firstYear||
         r.endYear!==study.endYear||r.years!==study.endYear-study.firstYear+1||
         r.covered!==(p.contract==='full'?r.years:p.contract==='current'?0:study.length))throw Error('check')
      phase='render'
      const text=printed?t('Ledger and printed digest match','Döküm doğrulandı ve basılı SHA-256 değeri eşleşti','Jahreswerte und gedruckte Prüfsumme stimmen überein'):
        t('Ledger matches the calculation','Döküm yeniden hesaplanan değerlerle eşleşti','Jahreswerte stimmen mit der Berechnung überein')
      output.append(el('strong','',title({...p,starts:start===null?[]:[start]})),
        row(t('Years checked','Kontrol edilen yıl sayısı','Geprüfte Jahre')+' · '+r.firstYear+'–'+r.endYear,String(r.years)),
        row(t('Years reserved','Rezervasyonlu yıl sayısı','Reservierte Jahre'),String(r.covered)),
        row(t('Total at base price','Baz fiyatta toplam maliyet','Gesamtkosten zum Basispreis'),money(r.cost.base)),
        row(t('Total at lower sales price','Düşük satış fiyatında toplam maliyet','Gesamtkosten bei niedrigerem Erlös'),money(r.cost.stress)),
        el('code','','SHA-256 · '+sha),
        el('small','',t('This checks consistency only. The source and the offer remain unverified.',
          'Kontrol yalnızca hesap tutarlılığını gösterir. Kaynak ve teklif ayrıca doğrulanmalıdır.',
          'Nur die Rechenwerte wurden geprüft. Quelle und Angebot sind gesondert zu prüfen.')))
      phase='ledger'
      const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
      if(!same(doc.choice,r.choice)||!same(doc.selected.cost,r.cost))throw Error('ledger')
      comparison({doc,sha,label:title({...p,starts:start===null?[]:[start]})})
      status.dataset.state='match'
      status.textContent=text
    }catch(error){
      if(live()){
        status.dataset.phase=phase
        status.dataset.error=errorKind(error)
        refuse('invalid',invalid)
      }
    }finally{
      if(live())run.disabled=false
    }
  })
  const fragment=document.createDocumentFragment()
  fragment.append(panel,compare)
  return fragment
}

// Both records have individually passed a byte-bound outlet-check in this same live study.
function differences(a,b,same) {
  if (!same(a.inputs,b.inputs)||!same(a.term,b.term)||a.years.length!==b.years.length||
      a.firstYear!==b.firstYear||a.endYear!==b.endYear||!same(a.exportPrice,b.exportPrice))
    throw Error('context')
  const gap=(x,y)=>{
    if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(y-x))throw Error('amount')
    return y-x
  }
  const initial=gap(a.capital,b.capital),prepaid=gap(a.upfront,b.upfront)
  const rows=a.years.map((x,i)=>{
    const y=b.years[i]
    if(x.year!==y.year||x.year!==a.firstYear+i||x.factor!==y.factor)throw Error('year')
    return [x.year,gap(x.generated,y.generated),gap(x.primary,y.primary),gap(x.secondary,y.secondary),
      gap(x.charge,y.charge),gap(x.annual,y.annual),gap(x.feePV,y.feePV),
      gap(x.pv.base,y.pv.base),gap(x.pv.stress,y.pv.stress)]
  })
  const total=key=>gap(a.selected.cost[key],b.selected.cost[key])
  const check=(delta,amount,field)=>{
    const scale=rows.reduce((s,v)=>s+Math.abs(v[field]),Math.abs(amount))
    const sum=rows.reduce((s,v)=>s+v[field],amount)
    if(!Number.isFinite(scale)||!Number.isFinite(sum)||Math.abs(sum-delta)>Math.max(1e-7,scale*1e-12))
      throw Error('reconciliation')
  }
  const base=total('base'),stress=total('stress'),fees=gap(a.selected.fee,b.selected.fee)
  check(base,initial+prepaid,7)
  check(stress,initial+prepaid,8)
  check(fees,prepaid,6)
  return {initial,prepaid,base,stress,fees,rows}
}
