import {termPanel} from './term_ui.js'
// Read-only quote for one annual reservation. Monetary decisions come from the host.
function same(a,b) {
  if (a === b) return true
  return !!a && typeof a === 'object' && !Array.isArray(a) &&
    !!b && typeof b === 'object' && !Array.isArray(b) &&
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(b).every(k => Object.hasOwn(a,k) && same(a[k],b[k]))
}

function validAnnual(v) {
  return typeof v === 'string' && v.trim() === v &&
    /^(0|[1-9][0-9]{0,9})(\.[0-9]{1,2})?$/.test(v) && Number(v) <= 1e9
}

function validDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v.startsWith('0000')) return false
  const dt = new Date(v+'T00:00:00Z')
  return Number.isFinite(+dt) && dt.toISOString().slice(0,10) === v
}

function download(result) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}))
  a.href = url
  a.download = 'OpenEnviro_Reservation.json'
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url),30000)
}

export function reservationPanel(study, request, ui) {
  const {element:el, t, n, money, pct, labels, lang, validSource, local, wet} = ui
  const {quotes:{delivered:d,freight},ranges} = study.baseline
  const {id,revision,basis,recovery,settings,focus,outlet} = d
  const inputs = {id,revision,basis,recovery,settings,focus,outlet,freight,ranges,review:study.review}
  const schema = 'oe-outlet-reservation/1'
  const title = t('What is the annual reservation worth?', 'Yıllık rezervasyon için en fazla ne ödenebilir?',
    'Wie viel ist die Reservierung pro Jahr wert?')
  const year = t('€/year','€/yıl','€/Jahr')
  const name = (key,node) => { node.id = 'or-'+key; return node }
  const panel = name('panel',el('section','',el('h4','',title)))
  const tariff = {delivered:t('Delivered','Nakliye dahil','Komplettpreis'),
    split:t('Gate + haulage','Kabul + taşıma','Annahme + Transport')}
  const named = {reserve:t('Reservation costs less','Rezervasyon daha ucuz','Reservierung günstiger'),
    keep:t('Current capacity costs less','Mevcut kapasite daha ucuz','Bisherige Kapazität günstiger'),
    tie:t('Equal cost','Maliyetler eşit','Kostengleichheit'),
    unavailable:t('No feasible plan','Uygun plan yok','Kein zulässiger Plan'),
    'no-comparator':t('No feasible current plan','Mevcut kapasitede uygun plan yok','Bisher kein zulässiger Plan')}
  const head = t('Annual fee','Yıllık ücret','Jahresgebühr')
  const annual = name('annual',el('input')), date = name('date',el('input')), source = name('source',el('input'))
  const file = name('file',el('input'))
  annual.inputMode = 'decimal'
  annual.maxLength = 13
  date.type = 'date'
  date.max = '9999-12-31'
  source.maxLength = 100
  file.type = 'file'
  file.accept = '.json,application/json'
  const form = el('form')
  form.noValidate = true
  const run = name('run',el('button','',t('Compare costs','Maliyetleri karşılaştır','Kosten vergleichen')))
  run.type = 'submit'
  const clear = name('clear',el('button','',t('Clear offer','Teklifi temizle','Angebot löschen')))
  clear.type = 'button'
  const error = name('error',el('p','iv-caution'))
  error.setAttribute('role','alert')
  error.hidden = true
  const status = name('status',el('p'))
  status.setAttribute('role','status')
  const output = el('div'), terms = el('div')
  panel.append(el('div','iv-tag',outlet.destination+' · '+n(outlet.capacity)+' → '+n(study.review.capacity)+' '+wet+
    ' · '+d.firstYear+'–'+d.endYear),
    name('hint',el('p','',t('Enter the full fee for extra capacity. It is paid at each year-end, even with no deliveries. Per-tonne prices stay separate.',
      'Ek kapasite için yıllık toplam ücreti gir. Teslimat olmasa da her yıl sonunda ödenir. Ton başı bedeller ayrı hesaplanır.',
      'Gesamtgebühr der Zusatzkapazität eingeben. Sie fällt an jedem Jahresende an, auch ohne Lieferung. Tonnenpreise bleiben getrennt.'))),
    el('small','',t('Real discount rate','Reel iskonto oranı','Realer Kalkulationszins')+' · '+pct(n(settings.rate))+
      ' · EUR '+d.firstYear))
  const label = (text,field) => el('label','',text,field)
  form.append(el('div','on-fields',label(head+' · '+year,annual),
    label(t('Offer date','Teklif tarihi','Angebotsdatum'),date)),
    label(t('Offer source','Teklif kaynağı','Angebotsquelle'),source),
    el('div','iv-actions',run,clear),
    label(t('Reopen offer inputs','Teklif girdilerini aç','Angebotsdaten öffnen')+' · JSON',file))
  panel.append(form,error,status,output)
  let ticket = 0
  function reset(empty=false) {
    ticket++
    if (empty) annual.value = date.value = source.value = ''
    output.replaceChildren()
    terms.replaceChildren()
    run.disabled = false
    error.hidden = true
    error.textContent = status.textContent = ''
    for (const field of [annual,date,source,file,run]) field.removeAttribute('aria-invalid')
  }
  const current = seq => ticket === seq && panel.isConnected
  for (const input of [annual,date,source,file]) {
    input.setAttribute('aria-describedby','or-hint or-error')
    if (input === file) continue
    input.required = true
    input.autocomplete = 'off'
    input.addEventListener('input',() => reset())
  }
  function reject(field,message) {
    error.hidden = false
    error.textContent = message
    status.textContent = ''
    field.setAttribute('aria-invalid','true')
    field.focus()
  }
  clear.addEventListener('click',() => { reset(true); annual.focus() })
  file.addEventListener('change',async () => {
    const selected = file.files[0]
    file.value = ''
    if (!selected) return
    reset(true)
    const seq = ticket
    try {
      if (!selected.size || selected.size > 1048576) throw Error('size')
      const doc = JSON.parse(await selected.text())
      if (!current(seq)) return
      const offer = doc?.offer
      if (doc?.schema !== schema || !same(doc.inputs,inputs) || !validAnnual(offer?.annual) ||
          !validDate(offer.date) || !validSource(offer.source) || Object.keys(offer).length !== 3) throw Error('file')
      annual.value = local(offer.annual)
      date.value = offer.date
      source.value = offer.source
      status.textContent = t('Inputs loaded. Review and calculate again.', 'Girdiler yüklendi. İncele ve yeniden hesapla.',
        'Eingaben geladen. Prüfen und neu berechnen.')
    } catch {
      if (current(seq)) reject(file,t('Check the file, study and proposed limit.', 'Dosyayı, çalışmayı ve önerilen sınırı kontrol et.',
        'Datei, Studie und Kapazitätsvorschlag prüfen.'))
    }
  })
  form.addEventListener('submit',async event => {
    event.preventDefault()
    if (run.disabled) return
    reset()
    const offer = {annual:annual.value.trim().replace(',','.'),date:date.value,source:source.value.trim()}
    if (!validAnnual(offer.annual)) return reject(annual,t('Enter 0 to 1 billion euros with up to two decimals.',
      '0 ile 1 milyar avro arasında en fazla iki ondalık kullan.', '0 bis 1 Milliarde Euro mit bis zu zwei Nachkommastellen eingeben.'))
    if (!validDate(offer.date)) return reject(date,t('Enter a valid offer date.', 'Geçerli bir teklif tarihi gir.', 'Gültiges Angebotsdatum eingeben.'))
    if (!validSource(offer.source)) return reject(source,t('Name the source in up to 100 characters.',
      'Kaynağı en fazla 100 karakterle yaz.', 'Quelle mit bis zu 100 Zeichen angeben.'))
    const seq = ticket
    run.disabled = true
    status.textContent = t('Comparing…','Karşılaştırılıyor…','Vergleich läuft…')
    try {
      const r = await request({op:'outlet-reservation',...inputs,offer})
      if (!current(seq)) return
      if (r.schema !== schema || r.projectWritten !== false || r.externalAcceptance !== 'NOT_ASSERTED' ||
          r.terms !== 'REAL_EUR_EACH_YEAR_END' || !same(r.inputs,inputs) || !same(r.offer,offer) ||
          r.firstYear !== d.firstYear || r.endYear !== d.endYear || !Number.isFinite(r.present) ||
          !(r.extra > 0) || r.years.length !== Number(settings.horizon) ||
          !r.years.every((y,i) => y.year === d.firstYear+i && Number.isFinite(y.present))) throw Error('report')
      const next = termPanel(r,request,{...ui,same,validDate,validAnnual,tariff})
      output.replaceChildren(render(r))
      terms.replaceChildren(next)
      status.textContent = t('Comparison ready','Karşılaştırma hazır','Vergleich bereit')+' · '+offer.source+' · '+offer.date
    } catch {
      if (current(seq)) reject(run,t('Recheck the capacity proposal.', 'Kapasite önerisini yeniden incele.', 'Kapazitätsvorschlag erneut prüfen.'))
    } finally {
      if (current(seq)) run.disabled = false
    }
  })

  function annualBars(price, limit, scale) {
    const item = el('div')
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg')
    for (const [key,value] of Object.entries({width:'100%',height:12,viewBox:'0 0 1000 12',
      preserveAspectRatio:'none','aria-hidden':'true'})) svg.setAttribute(key,value)
    for (const [amount,cls] of [[price,'on-gap'],[limit,'on-covered']]) {
      const bar = svg.cloneNode()
      const rect = document.createElementNS(svg.namespaceURI,'rect')
      rect.setAttribute('class',cls)
      rect.setAttribute('width',scale ? String(1000*amount/scale) : '0')
      rect.setAttribute('height','12')
      bar.append(rect)
      const text = cls === 'on-gap' ? head : threshold
      const number = amount > 0 && amount < .0001 ? n(amount) : precise.format(amount)
      item.append(el('div','on-row',el('small','',text),el('b','',number+' '+year)),bar)
    }
    return item
  }
  const threshold = t('Break-even fee','Başabaş ücreti','Gebühr bei Kostengleichheit')
  const precise = new Intl.NumberFormat(lang,{maximumFractionDigits:4})
  function render(r) {
    const result = name('result',el('section'))
    const term = (k,v) => el('div','',el('dt','',k),el('dd','',v))
    const plan = p => p ? pct(p.share)+' · '+tariff[p.tariff]+' · '+money(p.cost) : '—'
    const price = Number(r.offer.annual)
    const scale = Math.max(price,...Object.values(r.markets).flatMap(m =>
      Object.values(m).map(row => row.breakEven ?? 0)))
    const before = t('Current best','Mevcut en düşük maliyet','Bisherige Bestlösung')
    const after = t('Before reservation fee','Rezervasyon ücreti hariç','Vor Reservierungsgebühr')
    const total = t('Including reservation','Rezervasyon dahil','Mit Reservierung')
    const saving = t('Present saving','Bugünkü tasarruf','Barwert der Ersparnis')
    const describe = v => v === null ? '—' : money(v)
    const card = (market,key) => {
      const row = r.markets[market][key]
      const box = name(market+'-'+key,el('section','on-side'))
      if (!Object.hasOwn(named,row.decision)) throw Error('decision')
      Object.assign(box.dataset,{decision:row.decision,ceiling:row.ceiling ?? '',saving:row.saving ?? ''})
      box.append(el('strong','',key==='best'?labels[market]:tariff[key]),
        el('div','on-cost',named[row.decision]),
        row.breakEven === null ? '' : annualBars(price,row.breakEven,scale),
        el('dl','',
          term(t('Highest fee without a loss','Zarar ettirmeyen en yüksek ücret','Höchstgebühr ohne Mehrkosten'),row.ceiling === null?'—':local(row.ceiling)+' '+year),
          term(before,plan(row.current)),term(after,plan(row.proposed)),
          term(total,describe(row.includingFee)),term(saving,describe(row.saving))))
      return box
    }
    result.append(el('div','on-lead',el('div','iv-tag',head+' · '+money(Number(r.offer.annual))),
      el('strong','',t('Present value of fees','Ücretlerin bugünkü değeri','Barwert der Gebühren')+' · '+money(r.present)),
      el('div','',t('Additional capacity','Ek kapasite','Zusatzkapazität')+' · '+n(r.extra)+' '+wet)),
      el('p','',t('The lowest cost across all eligible shares and both tariffs is shown for each electricity scenario. Bars use a common scale. The limit rounds down to a whole cent. A negative saving means higher cost.',
        'Her elektrik senaryosunda uygun paylar ve iki tarife arasından en düşük maliyet seçilir. Çubuklar aynı ölçektedir. Üst sınır tam sente aşağı yuvarlanır. Negatif tasarruf ek maliyettir.',
        'Je Stromszenario zählt die günstigste zulässige Kombination aus Anteil und Tarif. Alle Balken nutzen denselben Maßstab. Die Grenze wird auf Cent abgerundet. Negative Ersparnis bedeutet Mehrkosten.')),
      el('div','on-pair',card('base','best'),card('stress','best')))
    for (const market of ['base','stress']) result.append(el('details','',
      el('summary','',labels[market]+' · '+t('Compare tariffs','Tarifeleri karşılaştır','Tarife vergleichen')),
      el('div','on-pair',card(market,'delivered'),card(market,'split'))))
    result.append(name('ledger',el('details','',el('summary','',t('Annual payments','Yıllık ödemeler','Jahreszahlungen')),
      el('p','',t('Year · discount factor · present value','Yıl · iskonto çarpanı · bugünkü değer','Jahr · Abzinsungsfaktor · Barwert')),
      ...r.years.map(y => el('div','on-row',String(y.year),el('span','',n(y.factor)),el('b','',money(y.present)))))))
    const save = name('export',el('button','',t('Save offer comparison','Teklif karşılaştırmasını kaydet','Angebotsvergleich speichern')+' · JSON'))
    save.type = 'button'
    save.addEventListener('click',() => download(r))
    result.append(el('div','iv-actions',save),el('small','',t('Private inputs included. Reopen and recalculate in this same capacity study.',
      'Özel girdileri içerir. Aynı kapasite çalışmasında aç ve yeniden hesapla.', 'Enthält private Daten. In derselben Kapazitätsstudie öffnen und neu berechnen.')))
    return result
  }
  return el('div','',panel,terms)
}
