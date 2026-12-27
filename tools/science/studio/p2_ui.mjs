import {scene} from './p2_view.mjs'
const words={
 years:'İşletme yılı|Operating years|Betriebsjahre',growth:'Talep|Demand|Bedarf',ramp:'Kapasite|Capacity|Kapazität',
 adShare:'Organikten çürütmeye|Organic to digester|Organik zur Vergärung',conversion:'Biyolojik dönüşüm|Biological conversion|Biol. Umsatz',
 return:'Geri dönüş|Return|Rückführung',loss:'Artık su kaybı|Tail water loss|Wasserverlust im Rest',
 sieve:'Elekte hedef kaybı|Target loss at screen|Zielverlust im Sieb',optical:'Optik yakalama|Optical recovery|Optische Erfassung',
 manual:'Elle yakalama|Manual recovery|Manuelle Erfassung',capS:'Elek|Screen|Sieb',capO:'Optik|Optical|Optik',capM:'Elle ayırma|Manual|Handsortierung',
 purity:'En az saflık|Min. purity|Min. Reinheit',dirt:'En çok kirlilik|Max. contamination|Max. Störanteil',
 sale:'Ürün satış fiyatı|Sales price|Verkaufspreis',sortFee:'Brüt ayırma|Gross sorting|Bruttosortierung',
 sortPower:'Ayırma elektriği|Sorting power|Sortierstrom',hotCap:'Ortak ısıl kapasite|Common thermal capacity|Thermische Kapazität',
 width:'Hücre alanı X|Cell field X|Feld X',depth:'Hücre alanı Y|Cell field Y|Feld Y',top:'Üst kot|Top elevation|Oberkante',
 hallW:'Tesis X|Hall X|Halle X',hallD:'Tesis Y|Hall Y|Halle Y',hallH:'Tesis yüksekliği|Hall height|Hallenhöhe',
 slopeLimit:'Eğim uyarısı|Slope alert|Neigungswarnung',density:'Yoğunluk|Density|Dichte',cover:'Günlük örtü|Daily cover|Tagesabdeckung',
 capDepth:'Son örtü|Final cap|Endabdeckung',after:'Bakım yılı|Aftercare years|Nachsorgejahre',rain:'Yağış|Rain|Niederschlag',
 evap:'Buharlaşma talebi|ET demand|ET-Bedarf',cod:'KOİ|COD|CSB',nitrogen:'Amonyak azotu|Ammonia N|Ammonium-N',
 capacity:'Arıtma|Treatment|Aufbereitung',capture:'Metan toplama|Methane collection|Methanerfassung',k:'Bozunma k|Decay k|Abbau k',
 l0:'Metan potansiyeli|Methane potential|Methanpotenzial',closure:'Kapanış|Closure|Abschluss',care:'Bakım|Aftercare|Nachsorge',
 monitor:'İzleme|Monitoring|Überwachung',treatFee:'Arıtma bedeli|Treatment fee|Behandlung',gasFee:'Gaz toplama|Gas collection|Gaserfassung',
 placeFee:'Depolama|Placement|Einbau',invest:'Yatırım|Investment|Investition',discount:'İskonto|Discount|Diskont',
 densityCH4:'CH₄ yoğunluğu|CH₄ density|CH₄-Dichte',gwp:'CH₄ etki çarpanı|CH₄ impact factor|CH₄-Wirkungsfaktor',
 electricPrice:'Satın alınan elektrik|Bought power|Stromeinkauf',order:'Ekipman sırası|Machine order|Maschinenfolge',
 datum:'Düşey referans|Vertical datum|Höhenbezug',survey:'Ölçüm kaynağı|Survey source|Geländequelle',
 source:'Varsayımlar ve fiyat kaynağı|Assumptions and price reference|Annahmen und Preisquelle',
 elevations:'Taban kotları|Bed elevations|Sohlhöhen',dry:'Kuru|Dry|Trocken',organic:'Organik|Organic|Organik',residual:'Bakiye|Residual|Rest',mixed:'Karışık|Mixed|Gemischt',
 cake:'Digestat keki|Digestate cake|Gärrest fest',liquid:'Sıvı digestat|Liquid digestate|Gärrest flüssig',side:'NH₃ ve H₂S yan akımı|NH₃ and H₂S side stream|NH₃- und H₂S-Nebenstrom',
 bottom:'Taban külü|Bottom ash|Rostasche',apc:'Arıtma kalıntısı|Cleaning residue|Reinigungsrest',dust:'Toz|Dust|Staub',stack:'Baca gazı|Stack gas|Abgas',
 char:'Karbonlu katı|Char|Koks',organicCondensate:'Kondensat|Condensate|Kondensat',noncondensableGas:'Yoğuşmayan gaz|Non-condensing gas|Permanentgas',
 aqueous:'Sulu faz|Aqueous phase|Wasserphase',solidResidue:'Katı artık|Solid residue|Fester Rest',tar:'Katran|Tar|Teer',rawGas:'Ham gaz|Raw gas|Rohgas',
 wte:'Yakma|Combustion|Verbrennung',pyrolysis:'Piroliz|Pyrolysis|Pyrolyse',gasification:'Gazlaştırma|Gasification|Vergasung',
 placement:'Depolama|Placement|Einbau',gas:'Gaz|Gas|Gas',water:'Su arıtma|Water treatment|Wasserbehandlung',
 receiver:'Alıcı|Receiver|Abnehmer',sorting:'Ayırma|Sorting|Sortierung',products:'Yan ürünler|By-products|Nebenprodukte',
 revenue:'Satış geliri (−)|Sales (−)|Erlös (−)',electricity:'Elektrik|Electricity|Strom'
}
const orders=['SOM','SMO','OSM','OMS','MSO','MOS']
const routes=['cake','liquid','side','bottom','apc','stack','dust','char','organicCondensate','noncondensableGas','aqueous','solidResidue','tar','rawGas']
const groups=['Özet|Overview|Übersicht','Akışlar|Flows|Ströme','Ayırma|Sorting|Sortierung','Isıl işlem|Thermal|Thermik','Yan ürünler|By-products|Nebenprodukte','Arazi|Terrain|Gelände','Depolama|Landfill|Deponie','Yıllık hesap|Ledger|Jahresbilanz']
const opts={years:'1–20',growth:'%/a',ramp:'%/a',capS:'t/d',capO:'t/d',capM:'t/d',sale:'EUR/t',sortFee:'EUR/t',sortPower:'kWh/t',hotCap:'t/d',
 width:'m',depth:'m',top:'m',hallW:'m',hallD:'m',hallH:'m',density:'t/m³',capDepth:'m',after:'1–30',rain:'mm/a',evap:'mm/a',cod:'mg/L',nitrogen:'mg/L',capacity:'m³/d',k:'1/a',l0:'Nm³/t',
 closure:'EUR/m²',care:'EUR/a',monitor:'EUR/a',treatFee:'EUR/m³',gasFee:'EUR/Nm³',placeFee:'EUR/t',invest:'EUR',densityCH4:'kg/Nm³',gwp:'kg CO₂e/kg CH₄',electricPrice:'EUR/kWh',elevations:'m',order:'',datum:'',survey:'',source:''}
export function works({startP4,root,ui,title,tr,apiDesk,current,key,go,btn,message}){
 const t=(a,b,c)=>tr(b,a,c), local=s=>t(...s.split('|')), name=k=>local(words[k]||[k,k,k].join('|'))
 const css=document.createElement('link')
 css.rel='stylesheet';css.href='/p2.css'
 const loaded=new Promise((ok,fail)=>{css.onload=ok;css.onerror=()=>fail(Error('stylesheet'))})
 document.head.append(css)
 let state
 const sessions=new Map()
 const fmt=(x,d=2)=>x==null?'—':x.toLocaleString(document.documentElement.lang,{maximumFractionDigits:d})
 const n=(tag,cls,...parts)=>ui(tag,cls,...parts)
 const line=(...ch)=>n('div','pw-line',...ch)
 const between=(...ch)=>n('div','pw-line pw-split',...ch)
 const block=(label,...ch)=>n('section','pw-box',n('h2','',label),...ch)
 const tag=s=>n('small','',s)
 const text=s=>n('p','',s)
 const note=(s,bad=false)=>n('div',bad?'pw-bad':'pw-note',s)
 const stat=(k,v)=>n('div','pw-stat',tag(k),n('b','',v))
 const grid=(...children)=>n('div','pw-grid',...children)
 const detail=(label,...children)=>n('details','',n('summary','',label),...children)
 const table=(heading,data,warn=()=>false)=>{
   const table=n('table',''),top=n('tr',''),body=n('tbody','')
   for(const h of heading) {
     const th=n('th','',h);th.scope='col';top.append(th)
   }
   for(const [i,row] of data.entries()){
     const tr=n('tr',warn(i)?'pw-bad':'')
     for(const x of row)tr.append(n('td','',x==null?'—':typeof x==='number'?fmt(x,4):x))
     body.append(tr)
   }
   table.append(n('thead','',top),body)
   const box=n('div','pw-scroll',table);box.tabIndex=0;box.setAttribute('role','region');box.setAttribute('aria-label',heading.join(' · '))
   return box
 }
 const machine=k=>name('cap'+k)
 const order=o=>[...o].map(machine).join(' → ')
 function error(e){
   const [why,k]=e.message.split(':')
   const desc={
     loop:t('Artık → Besleme çevrimi kapanmadı. Geri dönüş oranını düşür. Sonuç durduruldu.','Residue → feed did not converge. Reduce the return rate. Results withheld.','Rest → Zulauf konvergiert nicht. Rückführung senken. Ergebnis gesperrt.'),
     mix:t('Her karışımda dört yüzde toplamı 100 olmalı.','Four percentages must add up to 100 in each mix.','Vier Anteile müssen 100 % ergeben.'),
     receiver:t('Aynı alıcı için tek kapasite ve tarife kullan.','Use one capacity and rate per receiver.','Pro Ziel nur eine Kapazität und einen Tarif verwenden.'),
     copy:t('Dosya bu revizyonla eşleşmiyor.','This file does not match this revision.','Datei gehört nicht zu dieser Revision.'),
     adInventory:t('Organik kuru madde, çürütme varsayımı için yetersiz.','Not enough organic solids for the digester assumption.','Zu wenig organische Substanz für die Vergärung.'),
     elevations:t('Tabanı üst kotun en az 0,1 m altında tanımla.','Bed must be at least 0.1 m below the top.','Sohle mindestens 0,1 m unter Oberkante.'),
     conflict:t('Proje değişti. Güncel revizyonu yeniden aç.','Project changed. Reopen the current revision.','Projekt geändert. Aktuellen Stand öffnen.')
   }
   const field=document.getElementById('pw-'+(k||why))
   if(field){
     const parent=field.closest('details')
     if(parent)parent.open=true
     field.setAttribute('aria-invalid','true')
     requestAnimationFrame(()=>field.focus())
   }
   message(desc[why]||t('Girdiyi, birimi ve sınırları kontrol et.','Check input, units and limits.','Eingabe, Einheit und Grenzen prüfen.')+' · '+(k||why),true)
 }
 async function enter(example=false){
   await loaded
   const ref=key(),v=current()
   const a=await apiDesk({op:'p2-review',...ref})
   if(current()!==v||a.city!==ref.id||a.revision!==ref.revision)throw Error('conflict')
   const hash=a.fileSha256
   if(!sessions.has(hash)){
     const query={...ref,sha256:hash}
     const result=await apiDesk({op:example&&hash==='84e87a5f9e55da9baf95329c8ec8d1fd131bc5c4a2a5ce48a04600d8fb565458'?'p2-start':'p2-defaults',...query})
     if(current()!==v||root.dataset.page!=='project')throw Error('conflict')
     sessions.set(hash,{query,info:a,settings:result.settings,report:result.report||null,tab:0,index:0,dirty:false})
     if(sessions.size>24)sessions.delete(sessions.keys().next().value)
   }
   state=sessions.get(hash)
   go('works')
 }
 function render(){
   const st=state,v=current()
   if(!st||v?.doc.id!==st.query.id||v.doc.revision!==st.query.revision)throw Error('conflict')
   const a=st.info,s=st.settings,r=st.report
   const host=n('div','')
   host.id='pw'
   host.dataset.ready=r?'yes':'no'
   host.dataset.tab=String(st.tab)
   host.dataset.basis=a.fileSha256
   const yr=t('Yıl','Year','Jahr'),days=t('gün','days','Tage')
   const annual='t/'+t('yıl','year','Jahr')
   const sub=t('SENTETİK ÖN İNCELEME','SYNTHETIC SCREENING','SYNTHETISCHE VORPRÜFUNG')
   const refresh=()=>{if(host.isConnected&&current()===v&&st===state)go('works',false)}
   const selectTab=i=>{st.tab=i;refresh();requestAnimationFrame(()=>document.getElementById('pw-tab-'+i)?.focus({preventScroll:true}))}
   const simple=(id,label,fn)=>{
     const b=n('button','',label);b.type='button';b.id='pw-'+id;b.onclick=fn;return b
   }
   const run=btn('pw-run',t('Hesapla','Calculate','Berechnen'),async()=>{
     const next=await apiDesk({op:'p2-study',...st.query,settings:s,export:'view'})
     if(current()!==v||!host.isConnected||a.fileSha256!==next.source.fileSha256)throw Error('conflict')
     st.report=next;st.dirty=false;st.index=Math.min(st.index,next.operation.length-1);refresh()
   },'pw-main')
   const back=btn('pw-back','← '+t('Proje','Project','Projekt'),()=>go('project'))
   const activeYear=n('select','')
   activeYear.id='pw-year'
   for(const [i,y] of (r?.operation||[a]).entries())activeYear.add(new Option(String(y.year)+(i?' · '+t('Senaryo','Scenario','Szenario'):''),String(i)))
   activeYear.value=String(r?st.index:0)
   activeYear.disabled=!r
   activeYear.onchange=()=>{st.index=Number(activeYear.value);refresh();document.getElementById('pw-year').focus()}
   const intro=n('div','pw-lead',n('div','',n('div','pw-kicker','P2    ·    2 / 7    ·    '+sub),title(t('Tesisler ve saha','Facilities and site','Anlagen und Gelände')),
     tag(a.year+'  ·  r'+a.revision+'  ·  '+fmt(a.grams/1e6,6)+' '+annual+'  ·  '+a.days+' '+days+'  ·  '+a.routes.length+' '+t('hat','routes','Verbindungen'))),line(back,n('label','',yr,activeYear),run))
   const nextP4=btn('pw-atlas',t('Tasarım yılını P4’e aktar','Use design year in P4','Auslegungsjahr in P4 übernehmen'),()=>{
     if(!r||st.report!==r||current()!==v)throw Error('conflict')
     return startP4(structuredClone(st.settings))
   })
   nextP4.disabled=!r||!r.geometry.ready
   intro.append(nextP4)
   const tabs=n('div','pw-switch')
   for(const [i,l] of groups.entries()){
     const b=simple('tab-'+i,local(l),()=>selectTab(i))
     b.setAttribute('aria-pressed',String(st.tab===i));tabs.append(b)
   }
   const toast=note('',true)
   toast.id='pw-dirty';toast.setAttribute('role','status')
   const controls=n('div',''),output=n('div','')
   output.id='pw-output';output.className='pw-data'
   const feedback=()=>{
     toast.hidden=!!st.report
     toast.textContent=t('Varsayımları kontrol edip Hesapla’ya bas. Değişiklikler onaylı şehri etkilemez.',
       'Check the teaching assumptions, then calculate. The approved city stays unchanged.',
       'Beispielannahmen prüfen und berechnen. Die bestätigte Stadt bleibt unverändert.')
   }
   feedback()
   host.append(intro,tabs,toast,controls,output)
   root.append(host)
   const bind=(k,label=name(k),unit=opts[k]??'%')=>{
     const field=n(k==='order'?'select':k==='elevations'?'textarea':'input','')
     if(k==='order')for(const val of orders)field.add(new Option(order(val),val))
     if(field.tagName==='INPUT')field.autocomplete='off'
     if(unit&&!['dry','organic','mixed','residual','elevations'].includes(k))field.inputMode='decimal'
     field.id='pw-'+k;field.value=s[k]
     const update=()=>{
       if(field.value===s[k])return
       s[k]=field.value
       field.removeAttribute('aria-invalid')
       st.dirty=true;st.report=null;nextP4.disabled=true;host.dataset.ready='no'
       activeYear.disabled=true;output.replaceChildren();save.replaceChildren();feedback();message('')
     }
     field.oninput=update;field.onchange=update
     return n('label','',label+(unit?' · '+unit:''),field)
   }
   const form=keys=>n('div','pw-grid pw-forms',...keys.split(' ').map(k=>bind(k)))
   const edit=(label,keys,...more)=>controls.append(block(label,form(keys),...more))
   const badge=(...args)=>output.append(grid(...args.map(([l,x])=>stat(l,x))))
   const section=(...args)=>output.append(block(...args))
   const file=(format,label,ext=format)=>{
     return btn('pw-'+format,label,async()=>{
       if(!st.report||st.report!==r||current()!==v)throw Error('conflict')
       const result=await apiDesk({op:'p2-study',...st.query,settings:s,export:format})
       const bytes=Uint8Array.from(atob(result.data),x=>x.charCodeAt(0))
       const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')
       if(hash!==result.sha256||result.key!==r.key||!host.isConnected||st.report!==r||current()!==v)throw Error('conflict')
       const a1=document.createElement('a')
       a1.download='OpenEnviro_P2_'+a.year+'_r'+a.revision+'.'+ext
       a1.href=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}))
       document.body.append(a1);a1.click();a1.remove();setTimeout(()=>URL.revokeObjectURL(a1.href),30000)
       message('SHA-256 · '+hash)
     },'')
   }
   const doc=n('input','');doc.type='file';doc.accept='.json';doc.id='pw-import'
   const restore=btn('pw-reopen',t('Girdileri geri yükle','Restore inputs','Eingaben öffnen'),async()=>{
     if(!doc.files[0]||doc.files[0].size>49152)throw Error('copy')
     const file=btoa(String.fromCharCode(...new Uint8Array(await doc.files[0].arrayBuffer())))
     let result
     try{result=await apiDesk({op:'p2-restore',...st.query,file})}catch{throw Error('copy')}
     if(!host.isConnected||current()!==v||result.report.source.fileSha256!==a.fileSha256)throw Error('conflict')
     Object.assign(st,result,{dirty:false,index:0});refresh()
   })
   const follow=()=>selectTab(5)
   const geom=()=>{const box=block(t('Hücre sahası ve tesis','Cell field and plant','Zellen und Anlage'));scene(box,r.geometry,t,fmt);return box}
   const source=t('Girdi kaynağı','Input source','Eingabequelle')
   const revenue=t('Gelir','Revenue','Erlös')
   const stage=t('Kademe','Stage','Stufe')
   const ton=x=>fmt(x)+' t'
   const item=t('Akım','Stream','Strom')
   const to=t('Hedef','Destination','Ziel')
   const unit=t('Tutar','Cost','Kosten')
   const free=t('Açık','Unassigned','Offen')
   const used=t('Kabul','Accepted','Angenommen')
   const limit=t('Kapasite','Capacity','Kapazität')
   const discard=t('Ret','Rejected','Abgewiesen')
   const balance=t('Kütle dengesi','Mass balance','Massenbilanz')
   const parts=[t('Hedef katı','Target solids','Zielstoff'),t('Organik katı','Organic solids','Organische Feststoffe'),t('Su','Water','Wasser'),t('İnert','Inert','Inert')]
   const index=st.index
   const y=r?.operation[index],mix=y?.line,ad=y?.ad,g=r?.geometry,annualRow=r?.ledger?.[index]
   const demand=t('Talep','Demand','Bedarf')
   const price=t('Tarife','Rate','Tarif')
   const process=t('İşlem','Process','Prozess')
   const openSite=t('Eksik kot var. Alanın tümü için hacim, depolama ve maliyet hesabı durdu. ? yerine ölçülmüş kot gir.',
     'Missing elevation. Full volume, landfill and cost are withheld. Replace ? with a surveyed value.',
     'Fehlende Höhe. Volumen, Deponie und Kosten gesperrt. ? durch Messwert ersetzen.')
   const bars=(l,v,max,unit='t')=>{
     const meter=document.createElement('progress');meter.className='pw-track';meter.max=Math.max(max,.0001);meter.value=v;meter.setAttribute('aria-label',l)
     return n('div','pw-bar',between(n('strong','',l),n('span','',fmt(v)+' '+unit)),meter)
   }
   const loss=t('Buharlaşma','Evaporation','Verdunstung')
   const feed=t('Besleme','Feed','Zulauf')
   const sold=t('Satış','Sold','Verkauf')
   const net=t('Net elektrik','Net power','Nettostrom')
   const outlet=t('Çıkış','Output','Ausgang')
   const post=t('Kapanış sonrası','After closure','Nach Abschluss')
   const sorting=t('Ayırma hattı','Sorting line','Sortierlinie')
   const sum=v=>v.reduce((a,b)=>a+b,0)
   const destinations=rows=>table([item,'t',to,limit+' · t','Σ t',used+' · t',free+' · t','EUR/t','EUR'],
     rows.map(o=>[name(o.stream),o.tonnes,o.destination||'—',o.capacity,o.combined,o.assigned,o.unassigned,o.price,o.cost]),
     i=>rows[i].unassigned>1e-8||rows[i].cost===null)
   const scale=t('Tasarım yılı','Only the design year is replayed','Nur das Entwurfsjahr wird übernommen')
   const scenario=scale+' · '+a.year+'. '+t('Sonraki yıllar aynı hatların talep ve kapasite senaryosudur. İlk darboğaz akışları orantılı sınırlar.',
     'Later years project demand and capacity on the same routes. The first bottleneck limits all flows proportionally.',
     'Folgejahre simulieren Bedarf und Kapazität für dieselben Wege. Der erste Engpass beschränkt alle Ströme proportional.')
   const kg=t('Yük','Load','Last')
   const subcost=t('Kısmi hesap. Açık miktar, belgesiz bedel veya arıtma aşımı var.','Partial costs. Unassigned mass, missing rates or treatment overflow.','Teilkosten. Offene Menge, fehlender Preis oder Überlauf.')
   const controlsByGroup=[
     ()=>{},
     ()=>edit(scenario,'years growth ramp',detail(t('Bileşim varsayımları','Mix assumptions','Stoffannahmen'),
       text(parts.join(' / ')+' · % · '+t('Boşlukla ayır, toplam 100.','Separate by spaces, total 100.','Mit Leerzeichen trennen, Summe 100.')),
       form('dry organic residual mixed'))),
     ()=>edit(sorting,'order return loss purity dirt sale',detail(t('Makine ayarları','Machine settings','Maschinendaten'),form('capS capO capM sieve optical manual sortFee sortPower'))),
     ()=>edit(t('Ortak besleme sınırı','Common feed limit','Gemeinsame Einsatzgrenze'),'hotCap',
       text(t('Üç alternatif aynı yaş tonajı ve örnek bileşimi kullanır. Nem %60, kuru alt ısıl değer 20 MJ/kg. Kimyasal enerji satışa veya elektriğe çevrilmez. Bu alternatifler yıllık ana hesaba eklenmez.',
       'All three alternatives use the same wet tonnes and teaching assay. Moisture 60%, dry LHV 20 MJ/kg. Chemical energy earns no sales or electricity. These alternatives are excluded from the main ledger.',
       'Drei Alternativen mit identischer Nassmasse und Beispielanalyse. 60 % Wasser, trockener Heizwert 20 MJ/kg. Chemische Energie ohne Erlös oder Strom. Varianten außerhalb der Jahresbilanz.'))),
     ()=>edit(t('Çürütme ve çıkışlar','Digestion and outlets','Vergärung und Ziele'),'adShare conversion source',
       text(t('Boş hedef veya kapasite açık kalır. Aynı kimliğe tek tarife ve kapasite gir. Birlikte çıkan akımlar aynı kapasiteyi orantılı paylaşır.',
         'A blank destination or capacity stays open. Use one price and capacity per ID. Simultaneous streams share capacity proportionally.',
         'Leeres Ziel oder Kapazität bleibt offen. Je ID ein Preis und eine Kapazität. Gleichzeitige Ströme teilen sie anteilig.')),
       detail(t('Alıcıları düzenle','Edit receivers','Ziele bearbeiten'),...routes.map(k=>n('div','pw-grid pw-forms pw-sub',
         bind(k+'To',name(k)+' → '+to,''),bind(k+'Cap',limit,annual),bind(k+'Price',price,'EUR/t'))))),
     ()=>edit(t('Yerel metre koordinatları','Local coordinates in metres','Lokale Meterkoordinaten'),'width depth top datum survey',
       detail(t('25 kot ve tesis boyutları','25 elevations and plant dimensions','25 Höhen und Anlagenmaße'),
        text(t('Satırlarda Y, sütunlarda X artar. 5 × 5 değer gir. Eksik kot için ? kullan.','Y increases down, X across. Enter 5 × 5 readings. Use ? for gaps.','Y nimmt nach unten, X nach rechts zu. 5 × 5 Werte eingeben. ? bei Lücken.')),
        bind('elevations'),form('hallW hallD hallH slopeLimit'))),
     ()=>edit(t('Dört hücre ve bakım süresi','Four cells and care period','Vier Zellen und Nachsorge'),'density cover capDepth after',
       detail(t('Su, arıtma ve metan','Water, treatment and methane','Wasser, Behandlung und Methan'),form('rain evap cod nitrogen capacity capture k l0'))),
     ()=>edit(t('Hesap dayanağı','Calculation basis','Berechnungsgrundlage'),'discount source densityCH4 gwp',
       detail(t('Maliyet girdileri','Cost assumptions','Kostenannahmen'),form('invest closure care monitor treatFee gasFee placeFee electricPrice')))
   ]
   controlsByGroup[st.tab]()
   const save=n('div','pw-line');save.id='pw-save'
   const footer=block(t('Çalışma dosyaları','Study files','Studiendateien'),save,
     tag(t('JSON yalnızca bu şehir revizyonundaki girdileri taşır. Geri yüklerken sonuçlar yeniden hesaplanır. Sekmeyi kapatmadan dosyayı kaydet.',
       'JSON keeps inputs for this city revision. Restoring recalculates results. Save before closing the tab.',
       'JSON für diesen Stadtstand speichert Eingaben. Beim Öffnen wird neu gerechnet. Vor Schließen speichern.')),
     line(n('label','',t('Girdi dosyası','Input file','Eingabedatei'),doc),restore),
     n('div','pw-target',a.city+' · r'+a.revision+' · SHA-256 '+a.fileSha256))
   host.append(footer)
   if(!r)return
   save.append(file('json',t('Girdiler','Inputs','Eingaben')+' · JSON','oep2.json'))
   if(g.ready)save.append(file('csv',local(groups[7])+' · CSV'),file('dxf',t('Ölçekli çizim','Scale drawing','Maßzeichnung')+' · DXF'))
   Object.assign(host.dataset,{orders:r.comparison.length,models:y.thermal.models.length,volume:g.ready?g.fine.volume:'',after:r.ledger?.filter(x=>x.after).length??0,year:y.year})
   if(!g.ready)output.append(note(openSite,true))
   const left=t('Kalan','Remaining','Rest')
   const digits=(x,u)=>fmt(x)+' '+u
   const gate=()=>note(t('Hesap eğitim amaçlıdır. Fiyatlar, saha ölçümleri ve alıcılar için dış doğrulama gerekir.',
       'Teaching study. Prices, survey and receivers require independent confirmation.',
       'Lehrbeispiel. Preise, Gelände und Ziele extern prüfen.'))
   if(st.tab===0){
     badge([feed+' · '+y.year,ton(y.input)],[sold,ton(y.product)],[net,annualRow?digits(annualRow.power,'kWh'):'—'],
       [t('Brüt hacim','Gross volume','Bruttovolumen'),g.ready?digits(g.fine.volume,'m³'):'—'])
     const panel=block(t('Ana akışlar','Main streams','Hauptströme'),tag(scenario),
       bars(sorting,sum(mix.feed),y.input),bars(t('Çürütme','Digestion','Vergärung'),ad.wet,y.input),
       bars(name('placement')+' · '+sorting,y.toSite,y.input),
       line(simple('open-flow',local(groups[1])+' →',()=>selectTab(1)),simple('open-geo',local(groups[5])+' →',follow)))
     output.append(g.ready?n('div','pw-pair',geom(),panel):panel)
     if(annualRow)output.append(note((annualRow.incomplete?subcost+' ':'')+free+' · '+ton(annualRow.unresolved)+'   /   '+unit+' · '+digits(annualRow.expense,'EUR'),annualRow.incomplete))
     section(balance+' · t',table([feed,'t',outlet,'t'],[
       [sorting,sum(mix.feed),sold,y.product],['AD',ad.wet,name('placement'),y.toSite],
       [t('Ek su','Added water','Zusatzwasser'),ad.addedWater,loss,mix.evaporated],
       ['—',null,'AD · '+name('gas'),ad.gasMass],['—',null,'AD · '+name('side'),ad.sideMass],
       ['—',null,'AD · '+name('cake')+' + '+name('liquid'),ad.digestate],
       ['Σ',y.input+ad.addedWater,'Σ',y.product+y.toSite+mix.evaporated+ad.gasMass+ad.sideMass+ad.digestate]]),gate())
   }
   if(st.tab===1){
     badge([demand,ton(y.offered)],[used,ton(y.input)],[free,ton(y.held)],[name('receiver'),digits(y.receiverCost,'EUR')])
     section(t('Ortak kapasite','Shared capacity','Gemeinsame Kapazität')+' · '+y.year,
       table([to,t('Hat','Route','Weg'),demand+' · t',limit+' · t',t('Aşım','Excess','Überlast')+' · t',used+' · t','EUR/t'],
       y.loads.map(v=>[v.id,v.inputs,v.offer,v.capacity,v.excess,v.accepted,v.fee]),i=>y.loads[i].excess>0))
     section(t('Hat bileşimi','Route composition','Stoffströme')+' · '+y.year+' · '+annual,
       text(t('Alıcı karışımlarından geriye doğru paylaştırılır. Ara tesis geçişlerini toplama ekleme.','Allocated backwards from receiver mixes. Do not add intermediate transfers to totals.','Aus Zielmischungen rückverteilt. Zwischenstufen nicht addieren.')),
       table([item,t('Malzeme','Material','Material'),annual,...parts],
         r.routes.map(v=>[v.start+' / '+v.port+' → '+v.end,name(v.material),v.grams/1e6*y.factor,...v.vector.map(x=>x*y.factor)]).concat([['Σ',used,y.input,...r.blend.map(x=>x*y.factor)]])),
       tag(source+' · '+a.source+' · '+r.settingsSource))
   }
   if(st.tab===2){
     badge([[name('return'),t('adım','steps','Schritte')].join(' · '),fmt(mix.iterations)],[t('Brüt','Gross','Brutto'),ton(mix.gross)],
       [name('return'),ton(sum(mix.returned))],[revenue,digits(mix.income,'EUR')])
     section(order(mix.order)+' · '+y.year,table([stage,kg+' · t',limit+' · t',used+' · t','Bypass · t',outlet+' · t','%'],
       mix.loads.map(e=>[machine(e.machine),e.load,e.capacity,e.processed,e.excess,e.separated,e.efficiency==null?null:e.efficiency*100]),i=>mix.loads[i].excess>0),
       tag(t('Elek altı artığa gider. Kapasite fazlası sonraki kademeye geçer.','Fines go to residue. Excess bypasses the overloaded machine.','Feinkorn zum Rest. Überschuss umgeht die überlastete Maschine.')))
     section(t('Balya partileri','Bale lots','Ballenchargen'),table(['ID','t',name('purity')+' %',name('dirt')+' %',to,'EUR'],
       mix.lots.map(v=>[v.id,v.tonnes,v.purity,v.dirt,v.sold?sold:discard+' → '+name('placement'),v.revenue]),i=>!mix.lots[i].sold))
     section(balance+' · t',table([item,...parts],[ [feed,...mix.feed],[sold,...mix.accepted],[discard,...mix.rejected],
       [name('residual'),...mix.purge],[loss,0,0,mix.evaporated,0],['Δ',...mix.error.map(x=>x.toExponential(1))]]),
       tag('Δmax · '+mix.gap.toExponential(2)+' t   /   ε · '+mix.tolerance+' t'))
     section(name('order')+' · '+a.year,table([stage,sold+' · t',discard+' · t',name('placement')+' · t','EUR'],
       r.comparison.map(q=>[order(q.order),q.blocked?'×':q.sold,q.reject,q.toSite,q.income]),i=>!!r.comparison[i].blocked))
   }
   if(st.tab===3){
     const h=y.thermal
     badge([feed,ton(h.available)],[used,ton(h.tonnes)],['Bypass',ton(h.bypass)],[days,fmt(h.days)])
     section(t('Enerji karşılaştırması','Energy comparison','Energievergleich')+' · kWh · '+y.year,table([process,feed,t('Ek ısı','Heat in','Wärmezufuhr'),t('Ürün kimyasal','Chemical in products','Chemische Produkte'),t('Yardımcı','Auxiliary','Eigenbedarf'),net,t('Faydalı ısı','Useful heat','Nutzwärme')],
       h.models.map(m=>[name(m.process),m.inputEnergy,m.heatIn,m.chemical,m.aux,m.net,m.heat])))
     for(const m of h.models)section(name(m.process),tag(balance+' · '+ton(h.tonnes)+' + '+ton(m.added)+' = '+ton(sum(Object.values(m.streams)))),destinations(m.outlets))
   }
   if(st.tab===4){
     badge([feed,ton(ad.wet)],['CH₄',digits(ad.methane,'Nm³')],[net,digits(ad.netElectric,'kWh')],[free,ton(sum(y.outputs.map(x=>x.unassigned)))])
     section(t('Çürütme çıkışları','Digester outlets','Gärausgänge')+' · '+y.year,destinations(y.outputs),tag(source+' · '+r.settingsSource))
     section('CH₄ · Nm³',table([item,'Nm³'],[[name('gas'),ad.methane],[name('capture'),ad.captured],['CHP',ad.chp],
       [t('Meşale','Flare','Fackel'),ad.flare],[t('Kaçak','Fugitive','Leckage'),ad.fugitive],[t('Yanma kaybı','Slip','Schlupf'),ad.slip],
       [t('Salım','Emitted','Emission'),ad.emitted],['Δ',ad.methaneError]]),text('CHP · '+digits(ad.grossElectric,'kWh')+' − '+digits(ad.auxElectric,'kWh')+' = '+digits(ad.netElectric,'kWh')))
   }
   if(st.tab===5){
     const vol=t('Hacim','Volume','Volumen')
     badge([t('Adım','Grid spacing','Rasterweite'),g.step.map(x=>fmt(x)).join(' × ')+' m'],
       [t('Eksik alan','Missing area','Fehlfläche'),digits(g.missingArea,'m²')],[t('Bilinen hacim','Known volume','Bekanntes Volumen'),digits(g.knownVolume,'m³')],
       ['ΔZ +0,10 m',digits(-g.sensitivity,'m³')])
     if(g.ready){
       output.append(n('div','pw-pair',geom(),block(vol+' · m³',
         table([stage,vol,'∫'],[['5 × 5',g.fine.volume,g.fine.integral],['3 × 3',g.coarse,null],['Δ',g.delta,null],
           [t('Tesis','Plant','Anlage'),g.hall.volume,g.hall.integral]]),
         note(t('En dik yüzey','Steepest face','Steilste Fläche')+' · '+digits(g.slope,'%')+' / '+s.slopeLimit+' %',g.slopeExceeded),
         text(g.datum+' · '+g.survey+' · '+fmt(g.area)+' m²'),
         tag('DXF 1:1 · m · SCALE 10 m · SECTION Y = '+fmt(g.depth/2)+' m'))))
       section(t('Orta kesit','Centre section','Mittelschnitt')+' · m',table(['X','Y','Z',name('top'),'ΔZ'],
         g.bed.slice(10,15).map((z,i)=>[i*g.width/4,g.depth/2,z,g.top,g.top-z])))
     }
   }
   if(st.tab===6&&g.ready){
     const rows=r.site,z=rows[index],water=z.water
     const treated=t('Arıtılan','Treated','Behandelt'),drain=t('Drenaj','Drainage','Dränage'),store=t('Stok','Storage','Speicher')
     const states={active:t('Açık','Open','Offen'),closed:t('Kapalı','Closed','Zu'),unused:'–'}
     badge([[name('closure'),yr].join(' · '),String(r.closed)],[used,ton(z.placed)],[left,digits(z.remaining,'m³')],[free,ton(z.blocked)])
     section(t('Hücreler ve örtü','Cells and cover','Zellen und Abdeckung'),
       tag(t('Yıl içi durum, yıl sonunda serilen örtü. Hacim son örtü payı düşüldükten sonra kalan fiziksel boşluktur.',
       'Operating state during the year, cover applied at year end. Remaining physical space excludes the final cap.',
       'Betrieb im Jahr, Abdeckung zum Jahresende. Restvolumen ohne Endabdeckung.')),
       table([yr,'1 / 2 / 3 / 4',used+' · t',free+' · t',t('Aktif','Active','Aktiv')+' m²',t('Taban','Liner','Dichtung')+' m²',
         name('cover')+' m³',name('capDepth')+' m³',left+' m³'],rows.map(x=>[String(x.year),x.states.map(k=>states[k]).join(' / '),x.placed,x.blocked,x.activeArea,x.liner,x.dailyCover,x.capAdded,x.remaining]),i=>rows[i].blocked>0))
     const months=r.months.filter(x=>x.year===y.year)
     section(t('Su dengesi','Water balance','Wasserbilanz')+' · '+y.year+' · m³',
       table([t('Ay','Month','Monat'),name('rain'),t('Yüzey','Runoff','Abfluss'),loss,drain,t('Kaçak','Leakage','Leckage'),store,'Δ '+store,treated,'Bypass','Δ'],
         months.map(x=>[x.month,x.rain,x.runoff,x.evap,x.drainage,x.leakage,x.stored,x.stored-x.initial,x.treated,x.bypass,x.waterError]),i=>months[i].bypass>0),
       table([kg+' · kg',feed,'Bypass',t('Geri kazanım','Recovered','Rückgewinnung'),t('Konsantre','Concentrate','Konzentrat'),name('residual'),'Δ'],
         ['cod','nh3n'].map(k=>[k==='cod'?name(k):'NH₃-N',...['In','Bypass','Recovered','Concentrate','Residual','Error'].map(v=>water[k+v])])))
     section('CH₄ · Nm³',table([yr,name('gas'),name('capture'),t('Motor','Engine','Motor'),t('Meşale','Flare','Fackel'),
       t('Oksitlenen','Oxidized','Oxidiert'),t('Yakılan','Destroyed','Verbrannt'),t('Salım','Emitted','Emission'),net+' kWh','Δ'],
       rows.map(x=>[String(x.year),...['generated','collected','toEngine','toFlare','oxidized','destroyed','emitted','netKwh','gasError'].map(k=>x.gas[k])])))
     section(post+' · EUR',table([yr,treated+' · m³',name('water'),name('gas'),name('monitor'),name('care')],
       r.ledger.filter(x=>x.after).map(x=>[String(x.year),x.treated,x.costs.water,x.costs.gas,x.costs.monitor,x.costs.care])))
   }
   if(st.tab===7&&g.ready){
     badge([[unit,String(y.year)].join(' · '),digits(annualRow.expense,'EUR')],[free,ton(annualRow.unresolved)],
       [t('Bugünkü değer','Present value','Barwert')+' · '+a.year,digits(r.present,'EUR')],[post,r.ledger.filter(x=>x.after).length+' '+yr])
     if(r.partialCost)output.append(note(subcost,true))
     section(t('Yıllık akışlar','Annual flows','Jahresströme'),
       text(t('Ayırma, çürütme ve depo. CH₄ salımındaki C kütlesi ile sadece CH₄ kaynaklı iklim etkisi ayrı sütunlarda. Fazla elektriğe gelir yazılmaz.',
       'Sorting, digestion and landfill. Carbon in emitted CH₄ and CH₄-only climate impact are separate. No income for surplus power.',
       'Sortierung, Vergärung und Deponie. C im emittierten CH₄ und reine CH₄-Klimawirkung getrennt. Kein Erlös für Stromüberschuss.')),
       table([yr,feed+' · t',name('placement')+' · t',free+' · t',name('water')+' · m³',net+' · kWh','kg CH₄','kg C','kg CO₂e','EUR','PV · EUR'],
        r.ledger.map(x=>[String(x.year),x.received,x.placed,x.unresolved,x.treated,x.power,x.methaneKg,x.carbon,x.co2e,x.expense,x.present]),i=>r.ledger[i].incomplete))
     section(unit+' · EUR',table([yr,...Object.keys(annualRow.costs).map(name)],r.ledger.map(x=>[String(x.year),...Object.values(x.costs)])),
       tag(source+' · '+s.source+' · '+s.survey+' · '+s.datum),gate())
   }
 }
 return {enter,render,error}
}
