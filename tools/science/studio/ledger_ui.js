// This file control is independent of term import and consent to create new files.
export function ledgerPanel(study, request, ui, title, money) {
  const {element:el, t, row, same} = ui
  const tag = (id,node)=>{node.id='ov-'+id; return node}
  const panel = tag('panel',el('section'))
  const heading = tag('title',el('h4','',t('Check a saved ledger','Kayıtlı dökümü doğrula','Gespeicherte Jahreswerte prüfen')))
  panel.setAttribute('aria-labelledby',heading.id)
  const help = tag('help',el('p','',t(
    'Use the original JSON from this study and offer. The local check recalculates the saved plan without changing your inputs.',
    'Bu çalışma ve teklife ait özgün JSON dosyasını seç. Yerel kontrol, girdileri değiştirmeden kayıtlı planı yeniden hesaplar.',
    'Original-JSON zu dieser Studie und diesem Angebot wählen. Die lokale Prüfung berechnet den gespeicherten Plan neu. Alle Eingaben bleiben erhalten.')))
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
  let ticket=0
  function reset() {
    ticket++
    name.textContent=file.files[0]?t('Change file','Dosyayı değiştir','Datei wechseln')+' · '+file.files[0].name:t('Choose annual ledger','Yıllık dökümü seç','Jahreswerte wählen')+' · JSON'
    output.replaceChildren()
    status.textContent=''
    delete status.dataset.state
    file.removeAttribute('aria-invalid')
    stamp.removeAttribute('aria-invalid')
    run.disabled=!file.files.length
    clear.disabled=run.disabled&&!stamp.value
  }
  file.addEventListener('change',reset)
  stamp.addEventListener('input',reset)
  clear.addEventListener('click',()=>{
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
    const item=file.files[0]
    if(!item||run.disabled||!panel.isConnected)return
    reset()
    const token=ticket
    const printed=stamp.value.trim().toLowerCase()
    const live=()=>panel.isConnected&&token===ticket&&file.files[0]===item
    if(!item.size||item.size>1048576) return refuse('invalid',invalid)
    if(printed&&!/^[a-f0-9]{64}$/.test(printed))return refuse('digest',t(
      'Enter 64 hexadecimal characters or leave this field blank.',
      '64 onaltılık karakter gir veya bu alanı boş bırak.',
      '64 Hexadezimalzeichen eingeben oder das Feld leer lassen.'),stamp)
    run.disabled=true
    status.textContent=t('Checking both prices…','İki fiyat da kontrol ediliyor…','Beide Preise werden geprüft…')
    try {
      // Preserve original UTF-8 bytes, duplicate keys and numeric spelling.
      const bytes=new Uint8Array(await item.arrayBuffer())
      if(!live())return
      const digest=await crypto.subtle.digest('SHA-256',bytes)
      const sha=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')
      if(!live())return
      let binary=''
      for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384))
      const r=await request({op:'outlet-check',inputs:study.inputs,term:study.term,
        record:btoa(binary),printed,confirm:true})
      if(!live())return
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
      const p=study.rows.find(v=>v.contract===r.choice.contract&&v.share===r.choice.share&&v.tariff===r.choice.tariff)
      const start=r.choice.start
      if(r.status!=='MATCH'||!p||r.printed!==!!printed||(printed&&printed!==sha)||
         (p.starts.length?!p.starts.includes(start):start!==null)||!same(p.cost,r.cost)||
         r.winners!==study.rows.filter(v=>v.winner).length||r.firstYear!==study.firstYear||
         r.endYear!==study.endYear||r.years!==study.endYear-study.firstYear+1||
         r.covered!==(p.contract==='full'?r.years:p.contract==='current'?0:study.length))throw Error('check')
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
      status.dataset.state='match'
      status.textContent=text
    }catch{
      if(live())refuse('invalid',invalid)
    }finally{
      if(live())run.disabled=false
    }
  })
  return panel
}
