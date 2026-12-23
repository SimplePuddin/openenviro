// This panel reads the local scientific host. It never changes a study or a gas model.
;(function () {
  const byId = id => document.getElementById('mg-' + id)
  const root = byId('body')
  const node = (tag, text, id) => {
    const el = document.createElement(tag)
    if (text != null) el.textContent = text
    if (id) el.id = 'mg-' + id
    return el
  }
  const tr = (en, turkish, de) => ({en, tr:turkish, de})[document.documentElement.lang] || en
  const fmt = (x, n=2) => new Intl.NumberFormat(document.documentElement.lang, {maximumFractionDigits:n}).format(x)
  const named = []
  function label(el, ...words) {
    named.push([el, words])
    el.textContent = tr(...words)
    return el
  }
  const p = (...words) => label(node('p'), ...words)
  label(byId('title'), 'LandGEM · Compare methane generation', 'LandGEM · Metan oluşumunu karşılaştır', 'LandGEM · Methanbildung vergleichen')
  root.append(p(
    'Compare the same intake at the beginning and end of each tenth of a year. This local check leaves your project unchanged.',
    'Aynı atık kabulünü yılın onda birlik dilimlerinin başında ve sonunda hesapla. Bu yerel kontrol projenizi değiştirmez.',
    'Vergleiche dieselbe Abfallmenge am Anfang und Ende jedes Zehnteljahres. Das Projekt bleibt unverändert.'))
  const mode = node('select',null,'mode')
  for (const [value,...words] of [
    ['','Select a source','Kaynak seçin','Quelle wählen'],
    ['example','EPA 3.02 · Example 2 (2021)','EPA 3.02 · Örnek 2 (2021)','EPA 3.02 · Beispiel 2 (2021)'],
    ['published','Alpha Ridge · Published annual series','Alpha Ridge · Yayımlanan yıllık seri','Alpha Ridge · Veröffentlichte Jahresreihe'],
    ['trace','City methane file · oe-methane/1','Şehir metan dosyası · oe-methane/1','Methandatei der Stadt · oe-methane/1'],
    ['custom','My annual intake','Kendi yıllık atık verilerim','Eigene Jahresmengen']
  ]) {
    const item = label(node('option'),...words)
    item.value=value
    mode.append(item)
  }
  function field(input, en, turkish, de) {
    const box=node('label')
    box.htmlFor=input.id
    box.append(label(node('span'), en, turkish, de),input)
    return box
  }
  const exampleNote = p('The guide does not restate the parameters or output unit in this example. This check assumes k = 0.05/year, L₀ = 170 m³/Mg and annual m³ of methane.',
    'Kılavuzdaki örnekte parametreler ve çıktı birimi tekrarlanmıyor. Burada k = 0,05/yıl, L₀ = 170 m³/Mg ve yılda m³ metan varsayılıyor.',
    'Im Beispiel fehlen Angaben zu Parametern und Ausgabeeinheit. Annahmen hier sind k = 0,05/Jahr, L₀ = 170 m³/Mg und jährliche m³ Methan.')
  const referenceNote = p('The Maryland report gives k = 0.05/year and L₀ = 170 m³/Mg. The figures are LandGEM 3.02 model results, including projections. Compare the printed precision.',
    'Maryland raporunda k = 0,05/yıl ve L₀ = 170 m³/Mg veriliyor. Seri, ileriye dönük tahminler içeren LandGEM 3.02 model sonuçlarıdır. Basılı hassasiyette karşılaştırın.',
    'Der Bericht aus Maryland nennt k = 0,05/Jahr und L₀ = 170 m³/Mg. Die Modellwerte von LandGEM 3.02 umfassen Prognosen. Vergleiche die Druckgenauigkeit.')
  const custom=node('div',null,'custom')
  custom.className='formgrid'
  for (const [id,en,turkish,de] of [
    ['start','First intake year','İlk kabul yılı','Erstes Annahmejahr'],
    ['end','Last year to show (up to 140 years later)','Son hesap yılı (en fazla 140 yıl sonrası)','Letztes Berechnungsjahr (bis zu 140 Jahre später)'],
    ['k','Decay rate · k (0–1/year)','Bozunma hızı · k (0–1/yıl)','Zerfallsrate · k (0–1/Jahr)'],
    ['l0','Methane potential · L₀ (0–1,000 m³/Mg)','Metan potansiyeli · L₀ (0–1.000 m³/Mg)','Methanpotenzial · L₀ (0–1.000 m³/Mg)'],
    ['masses','Wet mass · Mg per year (one line per year)','Yaş kütle · Mg/yıl (her yıla bir satır)','Feuchtmasse · Mg pro Jahr (eine Zeile je Jahr)'],
    ['source','Source and date','Kaynak ve tarih','Quelle und Datum']
  ]) {
    const input=node(id==='masses'?'textarea':'input',null,id)
    if(id==='masses')input.rows=4
    if(id!=='source')input.inputMode=['start','end'].includes(id)?'numeric':'decimal'
    input.maxLength=id==='source'?180:id==='masses'?3200:36
    input.autocomplete='off'
    custom.append(field(input,en,turkish,de))
  }
  const rules=p('Enter 1–80 consecutive years. Use 0 for a year without intake. Later intake is zero. Maximum 10⁹ Mg/year. Use plain decimals without grouping. Minimum positive quantity is 10⁻¹².',
    '1–80 ardışık yıl girin. Kabul olmayan yıla 0 yazın. Son satırdan sonraki kabul sıfırdır. Üst sınır 10⁹ Mg/yıl. Binlik ayırıcı kullanmayın. En küçük pozitif değer 10⁻¹².',
    '1–80 aufeinanderfolgende Jahre. Ohne Annahme 0 eintragen. Danach ist die Annahme null. Bis 10⁹ Mg/Jahr. Keine Tausendertrennzeichen. Kleinster positiver Wert 10⁻¹².')
  rules.id='mg-help'
  for(const input of custom.querySelectorAll('input,textarea'))input.setAttribute('aria-describedby',rules.id)
  custom.append(rules)
  const file=node('input',null,'file')
  file.type='file'
  file.accept='.json,application/json'
  const trace=field(file,'Original gas export · JSON (≤64 KiB)','Özgün gaz dışa aktarımı · JSON (≤64 KiB)','Ursprünglicher Gasexport · JSON (≤64 KiB)')
  trace.append(p('The saved year is checked in both engines before comparison. Limits are 80 intake years and a 140-year projection. This file stays on this computer.',
    'Karşılaştırmadan önce kayıtlı yıl iki hesap motorunda incelenir. En çok 80 kabul yılı ve 140 yıllık hesap dönemi kullanılır. Dosya bu bilgisayarda kalır.',
    'Das gespeicherte Jahr wird vor dem Vergleich in beiden Rechenkernen geprüft. Bis zu 80 Annahmejahre und 140 Jahre Vorschau. Die Datei bleibt auf diesem Gerät.'))
  const run=label(node('button',null,'run'),'Compare methods','Yöntemleri karşılaştır','Methoden vergleichen')
  run.type='button'
  const summary=node('p',null,'message')
  summary.setAttribute('role','status')
  const results=node('div',null,'results')
  const actions=node('div')
  actions.className='actions'
  actions.append(run,summary)
  root.append(field(mode,'Study source','Çalışma kaynağı','Datenquelle'),exampleNote,referenceNote,custom,trace,actions,results)
  let current=null, revision=0, pending=false
  const release=()=>{results.replaceChildren()}
  function update() {
    exampleNote.hidden=mode.value!=='example'
    referenceNote.hidden=mode.value!=='published'
    custom.hidden=mode.value!=='custom'
    trace.hidden=mode.value!=='trace'
    run.disabled=pending || !mode.value || (mode.value==='trace'&&!file.files.length)
  }
  function invalidate(){
    revision++
    current=null
    pending=false
    summary.textContent=''
    release()
    update()
  }
  mode.addEventListener('change',invalidate)
  custom.addEventListener('input',e=>{e.target.removeAttribute('aria-invalid');invalidate()})
  file.addEventListener('change',invalidate)
  document.getElementById('lang').addEventListener('change',()=>{
    for(const [el,words] of named)el.textContent=tr(...words)
    summary.textContent=''
    if(current)draw(current)
    update()
  })
  function invalid(el) {
    el.setAttribute('aria-invalid','true')
    el.focus()
    throw Error('draft')
  }
  function decimal(s,field,max) {
    const token=s.trim().replace(',','.')
    if(!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(token))invalid(field)
    const n=Number(token)
    if(n>max || (n!==0&&n<1e-12) || (n===0&&/[1-9]/.test(token)))invalid(field)
    return n
  }
  function inputs(){
    const year=id=>{
      const input=byId(id)
      if(!/^[1-9]\d{0,3}$/.test(input.value.trim()))invalid(input)
      return Number(input.value)
    }
    const start=year('start'),end=year('end')
    if(end<=start||end-start>140)invalid(byId('end'))
    const k=decimal(byId('k').value,byId('k'),1)
    const l0=decimal(byId('l0').value,byId('l0'),1000)
    const rows=byId('masses')
    const masses=rows.value.trimEnd().split('\n').map(v=>decimal(v,rows,1e9))
    if(masses.length>80||start+masses.length-1>end)invalid(rows)
    const source=byId('source').value.trim()
    if(!source)invalid(byId('source'))
    return {start,end,k,l0,masses,source}
  }
  run.onclick=async()=>{
    const ticket=++revision
    const which=mode.value
    pending=true
    current=null
    release()
    update()
    summary.textContent=tr('Checking…','Denetleniyor…','Prüfung läuft…')
    try{
      const q={mode:which}
      if(which==='custom')q.inputs=inputs()
      if(which==='trace'){
        const source=file.files[0]
        if(!source||!source.size||source.size>65536)throw Error('trace')
        q.record=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await source.arrayBuffer())
      }
      if(ticket!==revision)return
      const data=await api('methane-compare',q)
      if(ticket!==revision)return
      draw(data)
      current=data
      summary.textContent=tr('Comparison ready','Karşılaştırma hazır','Vergleich fertig')
    }catch(e){
      if(ticket!==revision)return
      release()
      summary.textContent=which==='trace'?tr('File could not be verified. Check the original JSON and limits.','Dosya doğrulanamadı. Özgün JSON dosyasını ve sınırları kontrol edin.','Datei konnte nicht geprüft werden. Original-JSON und Grenzen kontrollieren.'):
        e.message==='draft'?tr('Check the highlighted field and limits.','İşaretli alanı ve sınırları kontrol edin.','Markiertes Feld und Grenzen prüfen.'):
        tr('Comparison unavailable. Check the local host and inputs.','Karşılaştırma yapılamadı. Yerel sunucuyu ve girdileri kontrol edin.','Vergleich nicht verfügbar. Lokalen Dienst und Eingaben prüfen.')
    }finally{if(ticket===revision){pending=false;update()}}
  }
  update()

  function download(id,title,data,name,mime){
    const button=node('button',title,id)
    button.type='button'
    button.className='secondary'
    button.onclick=()=>{
      if(!button.isConnected||!current)return
      const url=URL.createObjectURL(new Blob([data],{type:mime}))
      const a=node('a')
      a.href=url
      a.download=name
      a.click()
      setTimeout(()=>URL.revokeObjectURL(url),30000)
    }
    return button
  }
  function table(id,title,columns,rows){
    const wrap=node('div',null,id),table=node('table')
    wrap.className='tablewrap'
    wrap.tabIndex=0
    wrap.setAttribute('role','region')
    wrap.setAttribute('aria-label',title)
    table.append(node('caption',title))
    const head=table.createTHead().insertRow()
    for(const col of columns){const cell=node('th',col);cell.scope='col';head.append(cell)}
    const body=table.createTBody()
    for(const values of rows){
      const row=body.insertRow()
      const key=node('th',String(values[0]))
      key.scope='row'
      row.append(key)
      for(const item of values.slice(1))row.append(node('td',String(item)))
    }
    wrap.append(table)
    return wrap
  }
  function chart(rows){
    const ns='http://www.w3.org/2000/svg'
    function shape(tag,attrs,text){
      const el=document.createElementNS(ns,tag)
      for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v)
      if(text!=null)el.textContent=text
      return el
    }
    const svg=shape('svg',{viewBox:'0 0 680 148',role:'img','aria-labelledby':'mg-plot-caption'})
    const max=Math.max(...rows.map(x=>x.delta),0)
    const w=650/rows.length
    for(const h of [10,62,114])svg.append(shape('line',{x1:14,x2:666,y1:h,y2:h,stroke:'var(--line)'}))
    rows.forEach((x,i)=>{
      const value=max?104*Math.max(0,x.delta)/max:0
      const rect=shape('rect',{x:15+i*w,y:114-value,height:value,width:Math.max(1,w-1.3),rx:1.3,fill:'var(--accent)'})
      rect.append(shape('title',{},x.year+' · '+fmt(x.delta,5)))
      svg.append(rect)
    })
    for(const [i,anchor] of [[0,'start'],[1,'end']]){
      svg.append(shape('text',{x:i?665:15,y:137,fill:'var(--ink)','font-size':17,'text-anchor':anchor},rows.at(i?-1:0).year))
    }
    const peak=rows.find(x=>x.delta===max)
    const description=node('h3',tr('Annual difference','Yıllık fark','Jahresdifferenz')+' · m³ CH₄'+
      (peak&&max>0?' · '+tr('peak','en yüksek','Maximum')+' '+peak.year+' / '+fmt(max):''),'plot-caption')
    results.append(description,svg)
  }
  function draw(data) {
    release()
    const {years,rows,trace}=data
    const legacy=tr('Current model','Mevcut model','Aktuelles Modell')
    const left=tr('Start of interval','Dilim başı','Intervallanfang')
    const difference=tr('Difference','Fark','Differenz')
    const source=data.inputs||data
    results.append(node('h3',source.source),node('p','k = '+fmt(source.k,12)+' / '+tr('year','yıl','Jahr')+' · L₀ = '+fmt(source.l0,12)+' m³ CH₄/Mg'))
    if(trace)results.append(node('p',trace.snapshotYear+' · '+tr('Numerical replay passed. Source authenticity unverified.','Sayısal kontrol geçti. Kaynağın gerçekliği doğrulanmadı.','Zahlen nachgerechnet. Herkunft nicht bestätigt.')+' · SHA-256 '+trace.sha256))
    const grid=node('div',null,'totals')
    grid.className='basis'
    const card=(title,amount,sub)=>{
      const box=node('div')
      box.append(node('small',title),node('strong',amount),node('small',sub))
      grid.append(box)
    }
    const y=years.find(x=>x.year===trace?.snapshotYear)||years.at(-1)
    const unit='m³ CH₄ / '+tr('year','yıl','Jahr')
    const rate=x=>fmt(x,5)+' %'
    const published=tr('Published','Yayımlanan','Veröffentlicht')
    if(data.schema==='oe-methane-example/1'){
      const a=rows.at(-1)
      card(published+' · 2021',fmt(a.published),unit+'  ± '+fmt(a.rounding))
      card(legacy,fmt(a.legacy),rate(a.legacyPercent))
      card(left,fmt(a.worksheet),rate(a.worksheetPercent))
      results.append(grid,node('p',tr('Percentages use the published value. The start-of-interval estimate lies within the printed rounding interval.','Yüzdeler yayımlanan değere göredir. Dilim başı hesabı basılı yuvarlama aralığındadır.','Die Prozente beziehen sich auf den veröffentlichten Wert. Der Intervallanfang liegt im Rundungsbereich.')))
      results.append(table('benchmark','EPA · 2021 · '+unit,[tr('Run','Hesap','Lauf'),published,'±',legacy,left],rows.map((x,i)=>[i===2?tr('Total','Toplam','Gesamt'):String(i+1),...['published','rounding','legacy','worksheet'].map(k=>fmt(x[k]))])))
    }else if(data.benchmark){
      const b=data.benchmark
      card(tr('Years compared','Karşılaştırılan yıllar','Verglichene Jahre'),b.first+'–'+b.last,tr('Nonzero reference rows','Sıfır olmayan satırlar','Zeilen mit Wert')+' · '+b.count)
      card(legacy,b.legacyMatches+' / '+b.count,tr('Within rounding','Yuvarlama içinde','Im Rundungsbereich'))
      card(left,b.worksheetMatches+' / '+b.count,tr('Within rounding','Yuvarlama içinde','Im Rundungsbereich'))
      results.append(grid,node('p',tr('Compare four significant digits, based on printed intake values. This test compares two model outputs.','Basılı kabul miktarlarıyla dört anlamlı basamak karşılaştırılır. Bu test iki modelin sonuçlarını karşılaştırır.','Vier signifikante Stellen anhand der gedruckten Annahmemengen. Hier werden zwei Modellergebnisse verglichen.')))
      results.append(node('p',tr(
        'Allowing ±0.5 Mg per intake leaves 40 years unambiguous. For 2010, 2014 and 2022 input rounding can change the comparison.',
        'Yıllık kabulde ±0,5 Mg belirsizlikle 40 yıl aralık içinde kalır. 2010, 2014 ve 2022 sonuçları girdi yuvarlamasına duyarlıdır.',
        'Bei ±0,5 Mg je Annahme bleiben 40 Jahre eindeutig. In den Jahren 2010, 2014 und 2022 kann die Eingaberundung das Ergebnis ändern.')))
    }else{
      card(legacy+' · '+y.year,fmt(y.legacy,5),unit)
      card(left+' · '+y.year,fmt(y.worksheet,5),unit)
      card(difference,fmt(y.delta,5),y.legacy?rate(100*y.delta/y.legacy)+' · '+legacy:unit)
      results.append(grid)
    }
    results.append(node('p',tr(
      'The current method samples ages 0.1–1.0 in the first production year. The 3.03 and 3.1 NSPS worksheets use 0.0–0.9. The difference is the second estimate minus the first.',
      'İlk üretim yılında mevcut hesap 0,1–1,0 yıl, 3.03 ve 3.1 NSPS sayfaları 0,0–0,9 yıl yaşlarını kullanır. Fark, dilim başı sonucundan mevcut sonuç çıkarılarak bulunur.',
      'Im ersten Produktionsjahr verwendet die bisherige Methode 0,1–1,0 Jahre, die Blätter 3.03 und 3.1 NSPS verwenden 0,0–0,9. Differenz gleich Intervallanfang minus aktuelles Modell.')))
    const notice=node('p',tr('Generated methane only. The original 3.02 workbook and field performance still need independent verification.','Yalnızca oluşan metan hesaplanır. Özgün 3.02 çalışma kitabı ve saha sonuçları bağımsız doğrulama bekliyor.','Nur gebildetes Methan. Die Originaldatei 3.02 und Felddaten müssen noch unabhängig geprüft werden.'))
    notice.className='notice'
    results.append(notice)
    chart(years)
    const columns=['year','accepted','legacy','worksheet','delta']
    const titles=[tr('Year','Yıl','Jahr'),tr('Intake','Kabul','Annahme')+' · Mg',legacy,left,difference]
    if(data.benchmark){columns.push('published','rounding');titles.push(published,'±')}
    const csv=[['year','wet_Mg','oe_right_m3_CH4_yr','nsps_left_m3_CH4_yr','left_minus_right_m3_CH4_yr',...data.benchmark?['published_m3_CH4_yr','half_unit']:[]].join(',')]
    const lines=years.map(x=>{
      csv.push(columns.map(k=>x[k]??'').join(','))
      return columns.map(k=>k==='year'?x[k]:x[k]==null?'—':fmt(x[k],5))
    })
    const links=node('div')
    links.className='actions'
    links.append(download('json',tr('Comparison · JSON','Karşılaştırma · JSON','Vergleich · JSON'),JSON.stringify(data,null,2)+'\n','openenviro-methane-comparison.json','application/json'),
      download('csv',tr('Annual rows · CSV','Yıllık döküm · CSV','Jahreswerte · CSV'),csv.join('\r\n')+'\r\n','openenviro-methane-annual.csv','text/csv'))
    results.append(links,table('annual',tr('Annual generation','Yıllık oluşum','Jahresbildung')+' · '+unit,titles,lines))
  }
})()
