// The host supplies only the fixed, matching buyer-impact/1 cases and the digest of this edition.
const $ = id => document.getElementById(id)
const languages = ['en','tr','de']
let language = document.documentElement.lang
const t = s => s.split('|')[languages.indexOf(language)]
const n = v => v.toLocaleString(language,{maximumFractionDigits:4})
let seed=0, task=0, year=2031, question=0, log=[], removed=false, pending=null, epoch=0, candidate=null
const current = () => series[seed]
const row = () => current().rows[year-2031]
const focusYear = (i,j) => j===2 ? 2045 : series[i].start
const miss = s => s.rows.find(r=>r.after.net===null).year
const warning = s => s.rows.find(r=>r.after.designMargin<0).year
const title = () => ['Product flow|Ürün akışı|Produktstrom','Net cost|Net maliyet|Nettokosten','Site capacity|Saha hacmi|Standortkapazität'].map(t)
const units = [['t','kg'],['EUR','kEUR'],['full','reserve']]
function answer(i,j){
  const s=series[i], a=s.rows[focusYear(i,j)-2031]
  return [a.after.returned,a.change,miss(s)][j]
}
// The requested unit is part of the exercise. Converted input needs correction.
const correct = ([i,j,x,u]) => u===0 && x===answer(i,j)
const score = history => new Set(history.filter(correct).map(([i,j])=>i*3+j)).size
const done = j => log.some(a=>a[0]===seed && a[1]===j && correct(a))
const button=(id,label,cl='')=>`<button type="button" class="${cl}" id="${id}">${label}</button>`
const options=(pairs,v)=>pairs.map(([a,b])=>`<option value="${a}"${String(v)===String(a)?' selected':''}>${b}</option>`).join('')
const dl=(pairs,cls='ledger')=>`<dl class="${cls}">${pairs.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`
const line=(k,x)=>`<div class="line"><span>${k}</span><strong class="amount">${x}</strong></div>`
function bind(id,fn){if($(id)) $(id).onclick=fn}
function announce(msg){
  $('notice').textContent=msg
  clearTimeout(announce.timer)
  announce.timer=setTimeout(()=>$('notice').textContent='',4200)
}
function invalidate(){
  epoch++
  pending=null
  candidate=null
}
const brief = () => t('What if the buyer leaves?|Alıcı çekilirse ne olur?|Was, wenn der Käufer aussteigt?')
const art = `<svg class="art" aria-hidden="true" viewBox="0 0 475 254" xmlns="http://www.w3.org/2000/svg">
<defs>
<pattern id="dots" x="0" y="0" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#76b7a1" opacity=".4"/></pattern>
<g id="tree"><path d="M0 0V-16" stroke="#edb37a" stroke-width="3"/><path fill="#399775" d="M0-57L-14-10 0-5Z"/><path fill="#81d2a2" d="M0-57L14-12 0-5Z"/></g>
<g id="pile"><path d="M0 0l75-36 11 1 15 14-75 36Z" fill="#944927"/><path d="M0 0l10-14 69-33 7 12-68 33-2 8Z" fill="#e08d47"/><path d="M10-14l69-33 9 3 13 23-14-14-67 33Z" fill="#f8bd66"/></g></defs>
<rect width="475" height="254" fill="url(#dots)"/>
<path d="M12 167 237 61 470 181 244 296Z" fill="#245f53"/><path d="M13 157 237 51 470 171 244 286Z" fill="#68b995"/>
<path d="M35 158l196-91 202 102-190 95Z" fill="#d9e3be"/>
<path d="M71 170l95-45 131 65-99 47Z" fill="#78a899"/>
<use href="#tree" x="93" y="119"/><use href="#tree" x="123" y="111"/><use href="#tree" x="379" y="130"/><use href="#tree" x="408" y="149"/>
<path d="M141 103V64l42-21 90 44v46l-41 20Z" fill="#d8f0d2"/>
<path d="M141 64l90 44 1 45-91-50Z" fill="#5e9587"/><path d="M231 108l21-30 21 9v46l-42 20Z" fill="#f3f2d3"/>
<path d="M134 67l27-35 95 45-28 36Z" fill="#5bd6b2"/><path d="M161 32l25 11 92 44-22-10Z" fill="#bcf4c6"/>
<path d="M242 116l22-11v30l-22 11ZM150 78l70 34v11l-70-35Z" fill="#164640"/>
<path d="M164 42l-16 21 76 37 17-21ZM188 54l-16 21m42-9-16 21" stroke="#94d6ba" stroke-width="2" fill="#266362"/>
<use href="#pile" x="270" y="154"/><use href="#pile" x="304" y="171"/>
<path d="M93 163l68-31 110 55" fill="none" stroke="white" stroke-width="2" stroke-dasharray="7 6"/>
<g transform="translate(133 152)"><path d="M0 0l27-13 61 30-27 14Z" fill="#795535"/><path d="M0 0v24l61 30V31Z" fill="#f9a440"/><path d="M60 31l27-14v27L60 54Z" fill="#c66b2c"/><path d="M60 34l27-13 20 10 5 16v9L85 69 60 57Z" fill="#fdf5db"/><path d="M85 45l22-11 4 12-23 11Zm-20-9 14 7 4 13-18-9Z" fill="#185350"/><g fill="#132f2d" stroke="#7fa091" stroke-width="3"><ellipse cx="14" cy="34" rx="7" ry="9"/><ellipse cx="49" cy="51" rx="7" ry="9"/><ellipse cx="75" cy="63" rx="7" ry="9"/></g></g>
<use href="#tree" x="366" y="219"/><use href="#tree" x="396" y="207"/>
<path stroke="#9ce1c5" stroke-width="1.6" d="M323 99v-33l22-16h59m-218-5V20h-70" fill="none"/>
<circle cx="323" cy="99" r="4" fill="#ffd37e"/><circle cx="186" cy="45" r="4" fill="#ffd37e"/>
</svg>`
function prediction(){
  const s=current(), when=focusYear(seed,task)
  const prompt = [
    `${when} · ${t('With no sales, how much goes to the common site?|Satış olmazsa ortak sahaya ne kadar gider?|Wie viel geht ohne Verkauf zur gemeinsamen Deponie?')}`,
    `${when} · ${t('How much does net cost rise without the buyer?|Alıcı çekilince net maliyet ne kadar artar?|Wie viel höher sind die Nettokosten ohne Käufer?')}`,
    t('In which year is the first cost difference unavailable, and why?|İlk hangi yıl maliyet farkı hesaplanamaz? Neden?|Ab welchem Jahr fehlt die Kostendifferenz und warum?')
  ][task]
  const guide=[
    t('Count the screen rejects as well as product that cannot fit in the store. Use wet mass.|Depoya sığmayan ürünle birlikte elek reddini de say. Yaş kütleyi kullan.|Siebrest und Überlauf zusammenzählen. Mit Feuchtmasse rechnen.'),
    t('Compare sales revenue, extra haulage and disposal. Both contracts use constant 2031 euros.|Kaybedilen geliri, ek taşımayı ve bertarafı karşılaştır. İki durumda da 2031 avrosunu kullan.|Erlösausfall, Mehrtransport und Entsorgung vergleichen. Preisbasis ist 2031.'),
    t('Follow the years without a buyer. A reserve warning can precede physical exhaustion.|Alıcısız yılları izle. Rezerv uyarısı fiziksel hacim tükenmeden önce gelebilir.|Die Jahre ohne Käufer verfolgen. Eine Reservewarnung kann vor der Erschöpfung eintreten.')
  ][task]
  const labels=[t('Return mass (t)|Dönen kütle (t)|Rücklauf (t)'),t('Cost increase (EUR)|Maliyet artışı (EUR)|Mehrkosten (EUR)'),t('Year|Yıl|Jahr')]
  const choices=task===2?[t('No space|Hacim tükendi|Platz fehlt'),t('Reserve|Rezerv|Reserve')]:units[task]
  return `<section class="card stack" aria-labelledby="prompt">
    <div class="line"><span class="kicker">${t('Your estimate|Tahminin|Ihre Schätzung')} · 0${task+1}</span>
      <span id="solved" class="badge">${done(task)?t('Solved|Çözüldü|Gelöst'):t('Try first|Önce sen dene|Selbst versuchen')}</span></div>
    <h2 id="prompt" tabindex="-1">${prompt}</h2><p>${guide}</p>
    ${dl([[t('Annual product|Yıllık ürün|Produkt pro Jahr'),n(2362.5)+' t'],[t('Screen rejects|Elek reddi|Siebrest'),n(262.5)+' t'],
          [t('Storage limit|Depo sınırı|Lagergrenze'),n(s.store)+' t'],[t('Buyer limit|Alım sınırı|Abnahmelimit'),n(s.limit)+' t'],
          [t('Pickup period|Alım dönemi|Abnahmezeitraum'),s.start+'–'+s.end],[t('Sale price|Satış fiyatı|Verkaufspreis'),s.price+' EUR/t']],'facts')}
    <form id="answerForm" class="stack" novalidate>
      <div class="answer"><label>${labels[task]}<input autocomplete="off" id="guess" aria-describedby="format" inputmode="decimal" maxlength="14"></label>
      <label>${task===2?t('Reason|Neden|Grund'):t('Unit|Birim|Einheit')}<select id="unit">${options(choices.map((c,i)=>[i,c]),0)}</select></label></div>
      <small id="format">${task===2?t('2031–2050 · whole year|2031–2050 · tam yıl|2031–2050 · ganze Jahre'):t('No thousands separators. Use a dot or comma for decimals.|Binlik ayırıcı kullanma. Ondalık için nokta veya virgül kullan.|Keine Tausenderzeichen. Punkt oder Komma als Dezimalzeichen.')}</small>
      <div class="row"><button type="submit" id="check" class="primary">${t('Check answer|Yanıtı denetle|Antwort prüfen')}</button>${button('hint',t('Get a hint|İpucu al|Hinweis'))}</div>
      <p id="feedback" role="status" class="feedback"></p>
      <div id="advance" hidden>${button('next',t('Next exercise →|Sonraki alıştırma →|Nächste Übung →'))}</div>
    </form>
    <details id="method"><summary>${t('Source and equations|Kaynak ve denklemler|Quelle und Gleichungen')}</summary>
    <div class="stack fine"><p>${t('Synthetic example|Sentetik örnek|Synthetisches Beispiel')} · Organics 02 → Grower 03 · <code>plant-example / buyer-impact/1</code> · 2031–2050</p>
    <p>${t('Wet feed|Yaş girdi|Feuchtinput')} ${n(4500)} t × 50% × (1 − 0.4 × 0.75) ÷ 0.6 = ${n(2625)} t · ${t('10% screened out|%10 elek reddi|10% Siebrest')}.</p>
    <p>${t('Empty at start. Add opening stock to product, subtract pickup, then fill the store. Return overflow and rejects.|Başlangıçta depo boş. Ürüne açılış stokunu ekle, alımı çıkar, depoyu doldur. Taşan ürünü ve elek reddini sahaya gönder.|Lager anfangs leer. Anfangsbestand plus Produkt abzüglich Abnahme einlagern. Überlauf und Siebrest zurückführen.')}</p>
    <p>${t('Extra return|Fazladan dönüş|Zusätzlicher Rücklauf')} × (20 km × ${n(0.1)} EUR/t·km + 20 EUR/t) + ${t('lost sales|kaybedilen satış geliri|Erlösausfall')}.</p>
    <p>${t('Annual site use|Yıllık hacim kullanımı|Jährlicher Verbrauch')} = (${n(23240)} t + ${t('return|dönüş|Rücklauf')}) × ${n(1.375)} m³/t. ${t('Subtract cumulative use from 500,000 m³. For reserve, multiply cumulative use by 1.1 first.|500.000 m³ hacimden birikimli kullanımı çıkar. Rezerv için önce birikimli kullanımı 1,1 ile çarp.|Kumulierten Verbrauch von 500.000 m³ abziehen. Für die Reserve den Verbrauch zuerst mit 1,1 multiplizieren.')}</p>
    <code>SHA-256 · ${edition}</code></div></details>
  </section>`
}
const unitName=u=>t('Unit|Birim|Einheit')+' · '+u
function valid(j,x){
  return typeof x==='number' && Number.isFinite(x) && x>=0 && x<=1e9 &&
    (j!==2? /^(0|[1-9][0-9]{0,9})(\.[0-9]{1,4})?$/.test(String(x)):Number.isInteger(x)&&x>=2031&&x<=2050)
}
function reply(msg,state){
  const box=$('feedback')
  box.textContent=msg
  box.dataset.result=state
  $('advance').hidden=state!=='correct'
}
function check(e){
  e.preventDefault()
  const raw=$('guess').value.trim(),x=Number(raw.replace(',','.')),u=Number($('unit').value)
  if(!/^[0-9]{1,10}([.,][0-9]{1,4})?$/.test(raw)||!valid(task,x)||!['0','1'].includes($('unit').value)){
    $('guess').setAttribute('aria-invalid','true')
    $('guess').focus()
    reply(t('Enter a number in the indicated format.|Belirtilen biçimde bir sayı gir.|Eine Zahl im angegebenen Format eingeben.'),'wrong')
    return
  }
  const a=[seed,task,x,u], r=current().rows[focusYear(seed,task)-2031],target=answer(seed,task)
  if(log.filter(([i,j])=>i===seed&&j===task).length===6){
    const tries=log.map(([i,j],k)=>i===seed&&j===task?k:-1).filter(k=>k>=0)
    log.splice(tries[1],1)
  }
  log.push(a)
  if(correct(a)){
    reply(t('Correct. Compare both ledgers and trace each term.|Doğru. İki dökümü karşılaştır ve her kalemi izle.|Richtig. Beide Bilanzen vergleichen und die Posten verfolgen.'),'correct')
  }else if(task<2 && (u===1 || (x===target*1000||x===target/1000))){
    reply(unitName(units[task][0])+' · '+t('Use the requested base unit. Check the factor of 1,000.|İstenen temel birimi kullan. 1.000 katsayısını kontrol et.|Die verlangte Basiseinheit nutzen. Faktor 1.000 prüfen.'),'wrong')
  }else if(task===0 && x===r.after.overflow){
    reply(t('That covers overflow only. Include the screen rejects.|Bu yalnızca taşan ürün. Elek reddini de ekle.|Das ist nur der Überlauf. Siebrest hinzurechnen.'),'wrong')
  }else if(task===1 && x===r.lostRevenue){
    reply(t('That is lost revenue. What else do the extra tonnes cost?|Bu kayıp gelir. Ek tonlar için hangi giderler var?|Das ist der Erlösausfall. Was kosten die zusätzlichen Tonnen?'),'wrong')
  }else if(task===2 && (u===1||x===warning(current()))){
    reply(t('A reserve warning alone does not block costs. Check physical space.|Sadece rezerv uyarısı maliyet hesabını engellemez. Fiziksel hacmi denetle.|Die Reservewarnung allein sperrt keine Kosten. Restvolumen prüfen.'),'wrong')
  }else{
    reply(t('Check the year and the opening stock. Follow the source equations.|Yılı ve açılış stokunu kontrol et. Kaynaktaki denklemleri izle.|Jahr und Anfangsbestand prüfen. Die Gleichungen verfolgen.'),'wrong')
  }
  progress()
}
function progress(){
  $('count').textContent=score(log)+' / 9 '+t('solved|çözüldü|gelöst')
  $('meter').value=score(log)
  for(let j=0;j<3;j++)$('num'+j).textContent=done(j)?'✓':String(j+1)
  $('solved').textContent=done(task)?t('Solved|Çözüldü|Gelöst'):t('Try first|Önce sen dene|Selbst versuchen')
  $('kept').textContent=log.length
  $('attempts').innerHTML=log.length ? dl(log.map(a=>{
    const [i,j,x,u]=a
    const label=j===2?(u?t('Reserve|Rezerv|Reserve'):t('No space|Hacim tükendi|Platz fehlt')):units[j][u]
    const grade=correct(a)?t('Correct|Doğru|Richtig'):t('Retry|Tekrar dene|Erneut versuchen')
    return ['0'+(i+1)+' · '+title()[j],(j===2?x:n(x))+' '+label+' · '+grade]
  })) : t('No attempts yet.|Henüz deneme yok.|Noch keine Versuche.')
}
function flow(l){
  const show=[l.sold,l.closing,l.overflow],total=l.opening+2362.5
  let start=0
  const bars=show.map((m,i)=>{
    const x=start
    start+=m
    return `<rect class="${['sale','store','spill'][i]}" x="${x}" y="0" width="${m}" height="10"/>`
  })
  return `<div class="trace">
    ${line(t('Opening + product|Açılış + ürün|Anfang + Produkt'),n(l.opening)+' + '+n(2362.5)+' t')}
    <svg aria-hidden="true" class="bar" preserveAspectRatio="none" viewBox="0 0 ${total} 10">${bars.join('')}</svg>
    <div class="legend">${[t('Sold|Satış|Verkauf'),t('Stock|Stok|Lager'),t('Overflow|Taşma|Überlauf')].map((v,i)=>`<span><i class="mark ${['sale','store','spill'][i]}"></i>${v} ${n(show[i])} t</span>`).join('')}</div>
    ${dl([[t('Overflow + rejects|Taşma + elek reddi|Überlauf + Siebrest'),n(l.overflow)+' + '+n(262.5)+' t'],
          [t('Common site|Ortak saha|Deponie'),n(l.returned)+' t'],
          [t('Space left|Kalan hacim|Restvolumen'),n(l.remaining)+' m³'],
          [t('Net cost|Net maliyet|Nettokosten'),money(l.net)]])}</div>`
}
function money(x){return x===null?t('Unavailable|Hesaplanamaz|Nicht verfügbar'):n(x)+' EUR'}
function bridge(r){
  return `<section class="stack" id="bridge">
  <h3>${t('Change without a buyer|Alıcısız durumda fark|Änderung ohne Käufer')}</h3>
  ${dl([[t('Lost revenue|Kayıp gelir|Erlösausfall'),money(r.lostRevenue)],
    [t('Additional haulage|Ek taşıma|Mehrtransport'),money(r.extraHaul)],
    [t('Additional disposal|Ek bertaraf|Mehrentsorgung'),money(r.extraDisposal)]])}
  <div id="difference" class="note">${line(t('Net difference|Net fark|Nettodifferenz'),money(r.change))}</div>
  ${r.change===null?`<p>${t('The site cannot take all material. Individual charges are partial. Never substitute zero.|Saha tüm malzemeyi alamıyor. Kalemler kısmi. Eksik toplamı sıfır sayma.|Die Deponie kann nicht alles aufnehmen. Einzelposten sind unvollständig. Nie null einsetzen.')}</p>`:''}
  </section>`
}
const prompts=['Preview buyer withdrawal|Alıcının çekilmesini incele|Ausstieg prüfen','Explain the returns|Dönüşü açıkla|Rücklauf erklären','Explain the difference|Farkı açıkla|Differenz erklären','Explain the reserve|Rezervi açıkla|Reserve erklären','Request field validation|Saha doğrulaması iste|Felddaten anfordern']
function response(r){
  const a=r.after,b=r.before,s=current()
  if(question===0){
    return `<div class="stack" id="proposal">
    <h3>${t('Proposal · training copy|Öneri · eğitim kopyası|Vorschlag · Übungskopie')}</h3>
    <p>${t('Remove Grower 03 for the whole contract. Same facility, same feed, no city writes.|Grower 03 sözleşmesini dönem boyunca kaldır. Tesis ve girdi aynı kalır. Şehre yazılmaz.|Grower 03 über die Vertragslaufzeit entfernen. Gleiche Anlage und Menge. Keine Änderung der Stadt.')}</p>
    ${line('Grower 03 · '+s.start+'–'+s.end,n(s.limit)+' → 0 t')}
    ${line(year+' · '+t('Return|Dönüş|Rücklauf'),n(b.returned)+' → '+n(a.returned)+' t')}
    ${bridge(r)}
    <div class="row">${button('apply',t('Apply to exercise|Alıştırmaya uygula|Auf Übung anwenden'),'primary')}${button('cancel',t('Cancel|İptal|Abbrechen'))}</div></div>`
  }
  const explanations = [
    '',
    `${t('Without pickup|Alım yokken|Ohne Abnahme')} · ${n(a.opening)} + ${n(2362.5)} − ${n(a.closing)} + ${n(262.5)} = ${n(a.returned)} t`,
    r.change===null?t('No complete cost. See remaining volume.|Tam maliyet yok. Kalan hacme bak.|Unvollständige Kosten. Restvolumen prüfen.'):
      `${n(b.sold)} t × ${s.price} EUR/t + ${n(a.returned-b.returned)} t × 22 EUR/t = ${money(r.change)}`,
    `${t('Without pickup · first reserve warning|Alım yokken · ilk rezerv uyarısı|Ohne Abnahme · erste Reservewarnung')} ${warning(s)} · ${t('first shortfall|ilk hacim açığı|erstes Defizit')} ${miss(s)}. ${year} · ${n(a.designMargin)} m³ / ${n(a.remaining)} m³ ${t('with / without reserve|rezervli / rezervsiz|mit / ohne Reserve')}.`,
    t('Refused. No field data or external review. Only the synthetic ledger is available.|İstek reddedildi. Saha verisi ve dış inceleme yok. Yalnızca sentetik döküm mevcut.|Abgelehnt. Keine Felddaten oder externe Prüfung. Nur die synthetische Bilanz liegt vor.')
  ]
  return `<p class="note" id="explanation">${explanations[question]}</p>`
}
function panel(){
  const s=current(), r=row()
  const source=`<small>buyer-impact/1 · ${t('Case|Örnek|Fall')} 0${seed+1} · ${year} · ${t('No external service|Harici hizmet yok|Kein externer Dienst')}</small>`
  return `<section aria-labelledby="traceTitle" class="card stack">
  <div class="line"><h2 id="traceTitle" tabindex="-1">${t('Follow the tonnes|Tonları izle|Mengen verfolgen')}</h2>
  <span id="mode" class="badge" data-withdrawn="${removed}">${removed?t('Buyer removed|Alıcı kaldırıldı|Ohne Käufer'):t('Contract kept|Sözleşme korundu|Mit Vertrag')}</span></div>
  <div class="line"><strong>Organics 02</strong>
    <label class="row">${t('Ledger year|Döküm yılı|Bilanzjahr')}<select id="year">${options(s.rows.map(a=>[a.year,a.year]),year)}</select></label></div>
  ${flow(removed?r.after:r.before)}
  ${removed?bridge(r)+button('undo',t('Undo withdrawal|Geri al|Ausstieg rückgängig')):''}
  <h3>${t('Local assistant|Yerel asistan|Lokale Hilfe')}</h3>
  <label>${t('Choose a question|Bir soru seç|Frage wählen')}<select id="question">${options(prompts.map((v,i)=>[i,t(v)]).slice(removed?1:0),question)}</select></label>
  <div class="row">${button('ask',question===0?t('Review proposal|Öneriyi incele|Vorschlag ansehen'):t('Explain|Açıkla|Erklären'),'primary')}${source}</div>
  ${pending?`<div id="review" tabindex="-1">${response(r)}</div>`:''}
  </section>`
}
// Progress is an untrusted list of learner attempts. It carries no grades, HTML or project state.
function replay(){
  return `<section class="footer stack" aria-labelledby="progressTitle">
    <div class="line"><h2 id="progressTitle" tabindex="-1">${t('Take your progress with you|İlerlemeni yanında götür|Lernstand mitnehmen')}</h2>
    <span class="badge"><span id="kept">${log.length}</span> ${t('session attempts|oturumdaki deneme|Versuche in der Sitzung')}</span></div>
    <p class="fine">${t('Each exercise keeps the first and last five answers in this tab. Export before closing. The file contains your answers, no identity. Only open your own files.|Her alıştırmanın ilk ve son beş yanıtı bu sekmede tutulur. Kapatmadan önce indir. Dosyada yanıtların bulunur, kimlik bilgisi yoktur. Yalnızca kendi dosyanı aç.|Erster und fünf letzte Versuche pro Aufgabe bleiben in diesem Tab. Vor dem Schließen speichern. Die Datei enthält Antworten ohne Identität. Nur eigene Dateien öffnen.')}</p>
    <div class="row">${button('save',t('Save answers · JSON|Yanıtları kaydet · JSON|Antworten speichern · JSON'))}
      <label>${t('Reopen answers · up to 8 KiB|Yanıtları aç · en çok 8 KiB|Antworten öffnen · bis 8 KiB')}<input id="progressFile" type="file" accept=".json,application/json"></label>
    </div>
    <details><summary>${t('Review retained answers|Yanıt geçmişini incele|Antworten prüfen')}</summary><div id="attempts"></div></details>
    <div id="importStatus" role="status"></div>
  </section>`
}
async function digest(text){
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')
}
async function encodeLog(attempts){
  const body={format:'oe-compost-progress/1',edition,attempts}
  return JSON.stringify({...body,sha256:await digest(JSON.stringify(body))})+'\n'
}
async function decodeLog(bytes){
  if(!bytes.byteLength || bytes.byteLength>8192)throw Error()
  const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
  const {attempts}=JSON.parse(raw)
  if(!Array.isArray(attempts)||attempts.length>54)throw Error()
  const counts=Array(9).fill(0)
  for(const a of attempts){
    if(!Array.isArray(a)||a.length!==4)throw Error()
    const [i,j,x,u]=a
    if(![0,1,2].includes(i)||![0,1,2].includes(j)||![0,1].includes(u)||
       !valid(j,x)||++counts[i*3+j]>6)throw Error()
  }
  if(await encodeLog(attempts)!==raw)throw Error()
  return attempts
}
async function readProgress(e){
  const id=++epoch, file=e.target.files[0]
  candidate=null
  const out=$('importStatus')
  out.replaceChildren()
  if(!file)return
  const fresh=()=>id===epoch&&e.target.files[0]===file&&out.isConnected
  try{
    if(file.size>8192)throw Error()
    const b=await file.arrayBuffer()
    if(b.byteLength!==file.size)throw Error()
    const history=await decodeLog(b)
    if(!fresh())return
    candidate={history,id,file}
    out.innerHTML=`<div id="reviewFile" class="stack note" tabindex="-1">
      <strong>${t('Replace answers in this tab?|Bu sekmedeki yanıtlar değiştirilsin mi?|Antworten dieses Tabs ersetzen?')}</strong>
      ${line(t('Attempts|Deneme|Versuche'),log.length+' → '+history.length)}
      ${line(t('Solved|Çözüldü|Gelöst'),score(log)+' → '+score(history))}
      <span>${t('Recalculates scores and returns to the original contract.|Puanları yeniden hesaplar ve ilk sözleşmeye döner.|Bewertet erneut und stellt den ursprünglichen Vertrag her.')}</span>
      <div class="row">${button('acceptFile',t('Replace and recalculate|Değiştir ve hesapla|Ersetzen und berechnen'),'primary')}${button('rejectFile',t('Keep mine|Mevcutları koru|Beibehalten'))}</div></div>`
    bind('acceptFile',()=>{
      if(!fresh()||candidate?.id!==id)return
      $('guess').value=''
      $('unit').value='0'
      log=history
      removed=false
      question=0
      change('progressTitle')
      announce(t('Answers rechecked.|Yanıtlar denetlendi.|Antworten geprüft.'))
    })
    bind('rejectFile',()=>change('progressFile'))
    $('reviewFile').focus()
  }catch{
    if(fresh()){
      out.innerHTML=`<p class="note" role="alert">${t('File refused. Use an original progress file from this edition. Answers are unchanged.|Dosya reddedildi. Bu sürümün özgün ilerleme dosyasını kullan. Yanıtlar korunuyor.|Datei abgelehnt. Originaldatei dieser Ausgabe verwenden. Antworten unverändert.')}</p>`
    }
  }
}
async function save(){
  try{
    const id=epoch,raw=await encodeLog(log)
    if(id!==epoch)return
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([raw],{type:'application/json'}))
    a.download='OpenEnviro_Compost_Progress.json'
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(()=>URL.revokeObjectURL(a.href),60000)
  }catch{announce(t('No download. Check browser support for SHA-256.|İndirme olmadı. Tarayıcının SHA-256 desteğini denetle.|Kein Download. SHA-256 im Browser prüfen.'))}
}
function change(focus){
  invalidate()
  render(focus)
}
function choose(i,j){
  seed=i
  task=j
  removed=false
  question=0
  year=focusYear(seed,task)
  change('prompt')
}
function render(focus){
  const same=$('prompt')&&$('prompt').dataset.key===seed+'-'+task
  const saved=same?[$('guess').value,$('unit').value,$('method').open]:null
  document.title='OpenEnviro · '+brief()
  document.documentElement.lang=language
  const names=['First contract|İlk sözleşme|Erster Vertrag','Larger store|Büyük depo|Größeres Lager','Late pickup|Geç alım|Späte Abnahme'].map(t)
  $('sheet').innerHTML=`
    <a id="jump" href="#prompt">${t('Skip to question|Soruya geç|Zur Frage')}</a>
    <header><div class="row brand"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M2 9 16 2l14 7-14 7z" fill="#168468"/><path d="M2 14l14 7 14-7v5l-14 7L2 19z" fill="#54b5a0"/><path d="M2 23l14 7 14-7" fill="none" stroke="currentColor" stroke-width="3"/></svg>OpenEnviro</div>
    <select id="locale" aria-label="${t('Language|Dil|Sprache')}">${options([['tr','Türkçe'],['en','English'],['de','Deutsch']],language)}</select></header>
    <div class="hero"><section><p class="tag">${t('Compost workshop|Kompost atölyesi|Kompostwerkstatt')} · ${t('Synthetic|Sentetik|Synthetisch')}</p>
    <h1>${brief()}</h1><p>${t('Follow compost from the plant to storage and disposal. Predict the cost of a lost contract.|Kompostun tesisten depoya ve bertarafa yolunu izle. Kaybedilen sözleşmenin maliyetini tahmin et.|Kompost vom Werk bis zu Lager und Deponie verfolgen. Die Kosten eines verlorenen Vertrags schätzen.')}</p></section>${art}</div>
    <div class="line ribbon">
      <label>${t('Case|Örnek|Fall')}<select id="seed">${options(names.map((v,i)=>[i,'0'+(i+1)+' · '+v]),seed)}</select></label>
      <div class="row count"><span id="count"></span><meter id="meter" min="0" max="9" aria-labelledby="count" value="0"></meter></div>
    </div>
    <nav aria-label="${t('Lessons|Dersler|Lektionen')}">${title().map((s,j)=>`<button id="lesson${j}"${j===task?' aria-current="step"':''}><b id="num${j}"></b>${s}</button>`).join('')}</nav>
    <main>${prediction()}${panel()}</main>${replay()}
    <footer>OpenEnviro · ${t('Local exercise only. No field measurements, participant evaluation or certification.|Yerel alıştırma. Saha ölçümü, katılımcı değerlendirmesi veya sertifika içermez.|Lokale Übung ohne Messdaten, Teilnehmerstudie oder Zertifikat.')}</footer>`
  $('prompt').dataset.key=seed+'-'+task
  if(saved){
    $('guess').value=saved[0]
    $('unit').value=saved[1]
    $('method').open=saved[2]
  }
  progress()
  $('locale').onchange=e=>{
    if(languages.includes(e.target.value)){language=e.target.value;change('locale')}
  }
  $('seed').onchange=e=>choose(e.target.selectedIndex,0)
  title().forEach((_,i)=>bind('lesson'+i,()=>choose(seed,i)))
  $('year').onchange=e=>{year=Number(e.target.value);change('year')}
  $('question').onchange=e=>{question=Number(e.target.value);change('question')}
  bind('next',()=>choose(task===2?(seed+1)%3:seed,(task+1)%3))
  bind('ask',()=>{
    invalidate()
    pending={seed,year,task,question,language,epoch}
    render('review')
  })
  const offer=pending
  bind('apply',()=>{
    if(!offer||offer!==pending||offer.epoch!==epoch||question!==0||removed||
       seed!==offer.seed||task!==offer.task||year!==offer.year||language!==offer.language)return
    removed=true
    question=1
    change('traceTitle')
  })
  bind('cancel',()=>change('ask'))
  bind('undo',()=>{removed=false;question=0;change('traceTitle')})
  function clearFile(){
    epoch++
    candidate=null
    $('progressFile').value=''
    $('importStatus').replaceChildren()
    if(pending){pending=null;$('review')?.remove()}
  }
  $('answerForm').oninput=()=>{
    clearFile()
    $('guess').removeAttribute('aria-invalid')
    reply('','')
  }
  $('answerForm').onsubmit=e=>{clearFile();check(e)}
  bind('hint',()=>{
    $('method').open=true
    $('method').querySelector('summary').focus()
  })
  bind('save',save)
  $('progressFile').onchange=e=>{
    pending=null
    $('review')?.remove()
    readProgress(e)
  }
  if(focus)$(focus).focus()
}
render()
