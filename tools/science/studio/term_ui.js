import {regretPanel} from './regret_ui.js'
import {timingPanel} from './timing_ui.js'

// This comparison depends on the annual offer. Removing its parent also
// invalidates outstanding host replies and file reads.
export function termPanel(study,request,ui) {
  const {element:el,t,n,pct,money,wet,local,labels,tariff,same,validDate,validAnnual,validSource} = ui
  const {firstYear:first,endYear:last,offer} = study
  const inputs = {...study.inputs,offer}
  const {outlet,review,focus} = inputs
  const schema = 'oe-outlet-term/1'
  const tag = (key,node) => { node.id = 'ot-'+key; return node }
  const label = (title,input) => el('label','',title,input)
  const row = (left,right) => el('div','on-row',el('span','',left),el('b','',right))
  const field = key => tag(key,el('input'))
  const yearUnit = t('€/year','€/yıl','€/Jahr')
  const names = {
    current:t('Current capacity','Mevcut kapasite','Bisherige Kapazität'),
    full:t('Full term · annual','Tüm dönem · yıllık','Gesamtlaufzeit · jährlich'),
    annual:t('Selected years · annual','Seçili yıllar · yıllık','Auswahl · jährlich'),
    upfront:t('Selected years · upfront','Seçili yıllar · peşin','Auswahl · einmalig')
  }
  const title = t('Compare contract dates and payment options','Sözleşme dönemini ve ödeme seçeneklerini karşılaştır',
    'Laufzeit und Zahlungen vergleichen')
  const box = tag('panel',el('details','',el('summary','',title)))
  const span = first+'–'+last
  const fields = Object.fromEntries(['start','end','annual','upfront','date','source'].map(k=>[k,field(k)]))
  const {start,end,annual,upfront,date,source} = fields
  const file = field('file')
  for (const input of [start,end]) {
    input.inputMode = 'numeric'
    input.maxLength = 4
  }
  for (const input of [annual,upfront]) input.inputMode = 'decimal'
  annual.maxLength = 13
  upfront.maxLength = 16
  date.type = 'date'
  date.max = '9999-12-31'
  source.maxLength = 100
  file.type = 'file'
  file.accept = '.json,application/json'
  const form = el('form')
  form.noValidate = true
  function button(key,text,click) {
    const node = tag(key,el('button','',text))
    node.type = 'button'
    node.addEventListener('click',click)
    return node
  }
  const run = tag('run',el('button','',t('Compare four options','Dört seçeneği karşılaştır','Vier Varianten vergleichen')))
  run.type = 'submit'
  const clear = button('clear',t('Clear dates and prices','Dönem teklifini temizle','Angebot leeren'),()=>{
    reset(true)
    start.focus()
  })
  const all = button('all',t('Use all years','Tüm yılları seç','Alle Jahre wählen')+' · '+span,()=>{
    reset()
    start.value = first
    end.value = last
    annual.focus()
  })
  const error = tag('error',el('p','iv-caution'))
  error.setAttribute('role','alert')
  error.hidden = true
  const status = tag('status',el('p'))
  status.setAttribute('role','status')
  const output = el('div')
  box.append(el('div','iv-tag',outlet.destination+' · '+names.full+' · '+n(offer.annual)+' '+yearUnit+' · '+span),
    tag('hint',el('p','',t(
      'Choose consecutive years, including both endpoints. Outside those years the original limit applies. The fixed digestion share must work every year.',
      'Başlangıç ve bitiş dahil ardışık yılları seç. Diğer yıllarda eski sınır geçerli. Sabit çürütme payı her yıl uygulanabilir olmalı.',
      'Beide Grenzjahre zählen mit. Außerhalb gilt die bisherige Grenze. Der feste Vergärungsanteil muss in jedem Jahr zulässig sein.'))))
  form.append(el('div','on-fields',
    label(t('First covered year','Başlangıç yılı','Erstes Vertragsjahr'),start),
    label(t('Last covered year','Bitiş yılı','Letztes Vertragsjahr'),end)),el('div','iv-actions',all),
    tag('timing',el('p','',t(
      'Enter two alternative quotes for the same years. Pay at each covered year-end, even if idle, or pay once at the start of the study. The equipment budget is unchanged.',
      'Aynı yıllar için iki alternatif fiyat gir. Ödeme, teslimat olmasa bile seçili her yılın sonunda veya çalışma başında tek seferde yapılır. Ekipman bütçesi değişmez.',
      'Zwei Angebote für dieselben Jahre. Zahlung an jedem gedeckten Jahresende, auch ohne Lieferung, oder einmalig zu Studienbeginn. Das Anlagenbudget bleibt gleich.'))),
    el('div','on-fields',label(t('Annual rate','Yıllık bedel','Jahrespreis')+' · '+yearUnit,annual),
      label(t('Single payment','Tek seferlik ödeme','Einmalzahlung')+' · €',upfront)),
    el('div','on-fields',label(t('Quote date','Teklif tarihi','Angebotsdatum'),date),
      label(t('Source for both prices','İki fiyatın kaynağı','Quelle beider Preise'),source)),
    el('div','iv-actions',run,clear),
    el('label','ot-picker',t('Reopen contract inputs','Dönem girdilerini aç','Vertragsdaten öffnen')+' · JSON',file))
  box.append(form,error,status,output)
  let ticket = 0
  const active = v => ticket===v && box.isConnected
  function reset(empty=false) {
    ticket++
    if(empty) form.reset()
    run.disabled = false
    output.replaceChildren()
    error.hidden = true
    error.textContent = status.textContent = ''
    for(const k of [...Object.values(fields),file,run]) k.removeAttribute('aria-invalid')
  }
  function reject(node,text) {
    error.textContent = text
    error.hidden = false
    status.textContent = ''
    node.setAttribute('aria-invalid','true')
    node.focus()
  }
  for(const input of Object.values(fields)) {
    input.required = true
    input.autocomplete = 'off'
    input.setAttribute('aria-describedby','ot-hint ot-timing ot-error')
    input.addEventListener('input',()=>reset())
  }
  file.setAttribute('aria-describedby','ot-error')
  function invalid(v) {
    const hint = t('Enter a year in','Şu aralıkta bir yıl gir','Jahr eingeben im Bereich')+' '+span
    for (const k of ['start','end']) {
      if(typeof v[k]!=='string'||!/^[1-9][0-9]{3}$/.test(v[k])||Number(v[k])<first||Number(v[k])>last)
        return [fields[k],hint]
    }
    if(v.start>v.end) return [end,t('End year must follow or equal the start year.',
      'Bitiş yılı başlangıçtan önce olamaz.','Das Endjahr darf nicht vor dem Startjahr liegen.')]
    if(!validAnnual(v.annual)) return [annual,t('Enter 0 to 1 billion euros with up to two decimals.',
      '0 ile 1 milyar avro arasında en fazla iki ondalık kullan.','0 bis 1 Milliarde Euro mit bis zu zwei Nachkommastellen eingeben.')]
    if(typeof v.upfront!=='string'||!/^(0|[1-9][0-9]{0,12})(\.[0-9]{1,2})?$/.test(v.upfront)||Number(v.upfront)>1e12)
      return [upfront,t('Enter 0 to 1 trillion euros with up to two decimals.',
        '0 ile 1 trilyon avro arasında en fazla iki ondalık kullan.','0 bis 1 Billion Euro mit bis zu zwei Nachkommastellen eingeben.')]
    if(!validDate(v.date)) return [date,t('Check the date.','Tarihi kontrol et.','Datum prüfen.')]
    if(!validSource(v.source)) return [source,t('Enter a source of up to 100 characters.',
      'En fazla 100 karakterle bir kaynak belirt.','Quelle mit bis zu 100 Zeichen angeben.')]
  }
  file.addEventListener('change',async()=>{
    const selected = file.files[0]
    file.value = ''
    if(!selected) return
    reset(true)
    const seq = ticket
    try {
      if(!selected.size || selected.size>1048576) throw Error('size')
      const doc = JSON.parse(await selected.text())
      if(!active(seq)) return
      const v = doc?.term
      if(![schema,'oe-outlet-timing/1','oe-outlet-regret/1','oe-outlet-brief/1'].includes(doc?.schema) || !same(doc.inputs,inputs) || !v || Object.keys(v).length!==6 || invalid(v)) throw Error('inputs')
      for(const [k,input] of Object.entries(fields)) input.value = ['annual','upfront'].includes(k)?local(v[k]):v[k]
      status.textContent = t('Inputs loaded. Review and compare again.','Girdiler açıldı. İncele ve yeniden karşılaştır.',
        'Eingaben geladen. Prüfen und erneut vergleichen.')
    } catch {
      if(active(seq)) reject(file,t('Check the file and the full-term offer.','Dosyayı ve tüm dönem teklifini kontrol et.',
        'Datei und Angebot für die Gesamtlaufzeit prüfen.'))
    }
  })
  form.addEventListener('submit',async event=>{
    event.preventDefault()
    if(run.disabled) return
    reset()
    const term = {start:start.value,end:end.value,annual:annual.value.trim().replace(',','.'),
      upfront:upfront.value.trim().replace(',','.'),date:date.value,source:source.value.trim()}
    const issue = invalid(term)
    if(issue) return reject(...issue)
    const seq = ticket
    run.disabled = true
    status.textContent = t('Comparing…','Karşılaştırılıyor…','Vergleich läuft…')
    try {
      const result = await request({op:'outlet-term',...inputs,term})
      if(!active(seq)) return
      if(result.schema!==schema||result.timing!=='REAL_EUR_UPFRONT_T0_OR_YEAR_END'||!same(result.inputs,inputs)||
          !same(result.term,term)||result.firstYear!==first||result.endYear!==last||result.projectWritten!==false||
          result.externalAcceptance!=='NOT_ASSERTED'||result.years.length!==last-first+1||
          !result.years.every((row,i)=>row.year===first+i&&row.covered===(row.year>=+term.start&&row.year<=+term.end)&&
            row.capacity===(row.covered?review:outlet).capacity)) throw Error('study')
      output.replaceChildren(render(result))
      status.textContent = t('Comparison ready','Karşılaştırma hazır','Vergleich bereit')+' · '+term.source+' · '+term.date
    } catch {
      if(active(seq)) reject(run,t('Review the study and try again.','Çalışmayı kontrol et ve tekrar dene.','Studie prüfen und erneut versuchen.'))
    } finally {
      if(active(seq)) run.disabled = false
    }
  })

  function save(r,filename='OpenEnviro_Reservation_Term.json') {
    const a = document.createElement('a')
    const url = URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}))
    a.href = url
    a.download = filename
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
  }

  function render(r) {
    const result = tag('result',el('section'))
    const years = r.term.start+'–'+r.term.end
    const current = t('Original limit','Mevcut sınır','Bisherige Grenze')
    const covered = t('Reserved limit','Rezervasyonlu sınır','Reservierte Kapazität')
    const firstGap = t('First shortfall','İlk açık yılı','Erstes Defizitjahr')
    const eligible = t('Feasible','Uygun','Zulässig')
    const blocked = t('Excluded','Elendi','Ausgeschlossen')
    const timeline = tag('timeline',document.createElementNS('http://www.w3.org/2000/svg','svg'))
    for(const [k,v] of Object.entries({width:'100%',height:16,viewBox:'0 0 1000 16',preserveAspectRatio:'none','aria-hidden':'true'}))
      timeline.setAttribute(k,v)
    const step = 1000/r.years.length
    for(const [i,y] of r.years.entries()) {
      const segment = document.createElementNS(timeline.namespaceURI,'rect')
      for(const [k,v] of Object.entries({x:i*step,width:step*.96,height:16,rx:2,class:y.covered?'on-covered':'on-gap'}))
        segment.setAttribute(k,v)
      timeline.append(segment)
    }
    const plan = r.plans.find(p=>p.share===focus)
    const selected = pct(focus)+' · '+(plan.feasible?eligible:blocked)
    const lead = el('div','on-lead',el('div','iv-tag',covered+' · '+years),
      el('strong','',n(review.capacity)+' '+wet),timeline,
      tag('axis',el('div','on-row',el('span','',String(first)),el('span','',String(last)))),el('div','on-legend',
        el('span','',el('i','on-covered'),years+' · '+n(review.capacity)+' '+wet),
        el('span','',el('i','on-gap'),current+' · '+n(outlet.capacity)+' '+wet)),
      tag('focus',el('b',plan.feasible?'on-good':'on-warn',selected+
        (plan.firstGap===null?'':' · '+firstGap+' '+plan.firstGap))))
    const show = value=>value===null?'—':money(value)
    const leadText = t(
      'Lowest present cost across all feasible shares and both tariffs. Each payment option is priced separately.',
      'Her ödeme biçimi için tüm uygun paylar ve iki tarife karşılaştırılır. Tabloda en düşük bugünkü maliyetler yer alır.',
      'Niedrigster Barwert je Zahlungsart über alle zulässigen Anteile und beide Tarife.')
    const scenario = mode=>{
      const {options,winners,reference,annualLimit,upfrontLimit} = r.markets[mode]
      const best = winners.map(k=>names[k]).join(' / ')
      const side = tag(mode,el('section','on-side',el('strong','',labels[mode]),
        el('div','on-cost',best||t('No feasible plan','Uygun plan yok','Kein zulässiger Plan'))))
      side.dataset.winners = winners.join(' ')
      for(const [k,title] of Object.entries(names)) {
        const entry = options[k]
        const item = tag(mode+'-'+k,el('div','on-plan',row(title,entry?money(entry.total):'—')))
        if(winners.includes(k)) item.classList.add('on-good')
        item.append(el('small','',entry ? pct(entry.share)+' · '+tariff[entry.tariff] : blocked))
        if(entry && k!=='current' && entry.saving!==null)
          item.append(row(t('Saving vs current','Mevcuda göre tasarruf','Ersparnis ggü. Bestand'),show(entry.saving)))
        side.append(item)
      }
      if(reference && annualLimit!==null && upfrontLimit!==null) {
        side.append(el('p','',t('Maximum prices to match or beat','Aşılmaması gereken tutarlar','Preisgrenzen gegenüber')+' · '+names[reference]),
          row(t('Per year','Yıllık','Pro Jahr'),local(annualLimit)+' '+yearUnit),
          row(t('Upfront','Peşin','Einmalig'),local(upfrontLimit)+' €'))
      } else if(options.annual) {
        side.append(el('p','on-warn',t('A free term still costs more overall.',
          'Seçili yıllar ücretsiz olsa bile toplam maliyet daha yüksek.', 'Selbst bei kostenloser Laufzeit sind die Gesamtkosten höher.')))
      }
      return side
    }
    result.append(lead,el('p','',leadText),el('div','on-pair',scenario('base'),scenario('stress')))
    const details = (key,title,...items)=>tag(key,el('details','',el('summary','',title),...items))
    const ledger = details('ledger',t('Annual limits and payments','Yıllık sınırlar ve ödemeler','Jahresgrenzen und Zahlungen'),
      el('p','',t('Fees only, in present euros. The upfront option has no later charges.',
        'Yalnızca rezervasyon ücretlerinin bugünkü değeri gösterilir. Peşin seçenekte ek taksit yoktur.',
        'Nur Reservierungsgebühren als Barwerte. Keine Folgeraten bei Einmalzahlung.')),
      row(names.upfront+' · t = 0',money(r.fees.upfront)))
    for(const [i,y] of r.years.entries()) {
      const entry = el('div','on-plan',row(String(y.year)+' · '+(y.covered?covered:current),n(y.capacity)+' '+wet),
        row(names.annual,money(y.annualPV)),row(names.full,money(y.fullPV)),
        row(t('Unserved','Karşılanamayan','Ungedeckt')+' · '+pct(focus),n(plan.gaps[i])+' t'))
      entry.dataset.year = y.year
      entry.dataset.covered = y.covered
      ledger.append(entry)
    }
    result.append(details('equivalence',t('Compare payment timing','Ödeme zamanını karşılaştır','Zahlungszeitpunkte vergleichen'),
      row(names.full,money(r.fees.full)),row(names.annual,money(r.fees.annual)),row(names.upfront,money(r.fees.upfront)),
      row(t('Annual equivalent of prepayment','Peşin tutarın yıllık eşdeğeri','Jahreswert der Einmalzahlung'),
        money(r.annualEquivalent)+t('/year','/yıl','/Jahr')),
      el('p','',t('Equivalent payments cover only the selected years. Prices use real euros of',
        'Eşdeğer ödemeler yalnız seçili yılları kapsar. Reel avro için baz yıl',
        'Gleichwertige Zahlungen gelten nur für gewählte Jahre. Reale Euro im Basisjahr')+' '+first+' · '+pct(n(inputs.settings.rate)))),
      details('shares',t('Check all fixed shares','Tüm sabit payları incele','Alle festen Anteile prüfen'),
        ...r.plans.map(p=>row(pct(p.share)+' · '+(p.feasible?eligible:blocked),firstGap+' · '+(p.firstGap??'—'))),
        el('small','',t('Other constraints still apply. Review them in the capacity comparison.',
          'Diğer kısıtlar geçerlidir. Ayrıntıları kapasite karşılaştırmasında incele.',
          'Weitere Grenzen gelten weiterhin. Details im Kapazitätsvergleich.'))),ledger,
      el('div','iv-actions',button('export',t('Save comparison','Karşılaştırmayı kaydet','Vergleich speichern')+' · JSON',()=>save(r))),
      el('small','',t('Includes private inputs. Reopen under the same full-term offer and recalculate.',
        'Özel girdileri içerir. Tüm döneme ait aynı teklifle aç ve yeniden hesapla.',
        'Enthält private Eingaben. Mit demselben Gesamtangebot öffnen und neu berechnen.')))
    result.append(timingPanel(r,request,{...ui,save,row}), regretPanel(r,request,{...ui,save,row}))
    return result
  }
  return box
}
