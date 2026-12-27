import {acUnits,acTypes,acTasks,acNames,acNeed,acInt,acCase,acTopic,acControl,acProblem,acReadNumber,acGrade,acCheckAttempt,acDigest,acPack,acLoad,acPublic,acPilot,acObserve,acObservation} from './academy_core.mjs'
import {acStudent,acStudentPage} from './academy_task.mjs'

export function acApp(course,host=null){
 const state={tab:0,lesson:0,seed:0,param:null,typed:'',unit:0,hint:false,history:[],answer:null,
   search:'',kind:'all',teacher:{k:0,seed:42,param:null},preview:false,pilot:null,pending:null}
 let root,lang,version=0,alertBox
 const t=(tr,en,de)=>({tr,en,de})[lang],local=s=>t(...s.split('|'))
 const number=x=>x.toLocaleString(lang,{maximumFractionDigits:4})
 const el=(tag,cls,...kids)=>{
   const obj=document.createElement(tag)
   if(cls)obj.className=cls
   for(const k of kids)if(k!==null&&k!==undefined)obj.append(k)
   return obj
 }
 const div=(cls,...kids)=>el('div',cls,...kids)
 const row=(...parts)=>div('ac-row',...parts)
 const between=(...parts)=>div('ac-row ac-between',...parts)
 const text=s=>el('p','',s)
 const small=s=>el('small','',s)
 const strong=s=>el('strong','',s)
 const heading=s=>el('h2','',s)
 const section=(...parts)=>el('section','ac-panel',...parts)
 const badge=s=>el('span','ac-tag',s)
 const note=(s,warn=false)=>div('ac-notice'+(warn?' ac-warn':''),s)
 const trUnit=u=>u==='full'?t('Hacim tükendi','Out of space','Platz fehlt'):u==='reserve'?t('Rezerv','Reserve','Reserve'):u
 const id=(node,key)=>{node.id='ac-'+key;return node}
 const get=k=>root.querySelector('#ac-'+k)
 const say=msg=>{alertBox.hidden=!msg;alertBox.textContent=msg}
 const err=()=>say(t('Dosya veya girdi bu görevle uyumlu değil. Önceki kayıtlar korundu.','File or input does not match this task. Existing records are intact.','Datei oder Eingabe passt nicht. Vorhandene Einträge bleiben erhalten.'))
 const button=(key,caption,fn,cls='')=>{
   const b=id(el('button',cls,caption),key);b.type='button'
   b.onclick=async()=>{
     let epoch=version
     try{
       say('')
       const pending=fn()
       epoch=version
       await pending
     }catch{if(version===epoch&&b.isConnected)err()}
   }
   return b
 }
 const input=(key,value='',mode='decimal')=>{
   const a=id(el('input'),key);a.type='text';a.value=value;a.autocomplete='off';a.inputMode=mode;a.maxLength=16
   return a
 }
 const choice=(key,values,now,change)=>{
   const s=id(el('select'),key)
   for(const [k,label] of values)s.add(new Option(label,String(k)))
   s.value=String(now)
   if(change)s.onchange=()=>change(s.value)
   return s
 }
 const label=(title,ctrl)=>el('label','',title,ctrl)
 const box=(key,line)=>{
   const c=id(el('input'),key);c.type='checkbox'
   return el('label','ac-check',c,line)
 }
 const activate=(b,yes)=>{b.setAttribute('aria-pressed',String(yes));return b}
 const shell=(title,...kids)=>div('ac-section',heading(title),...kids)
 const list=pairs=>el('dl','ac-givens',...pairs.map(([k,v])=>div('',el('dt','',k),el('dd','',v))))
 const scrollTable=(heads,rows)=>{
   const table=el('table','',el('thead','',el('tr','',...heads.map(t=>el('th','',t)))),
     el('tbody','',...rows.map(a=>el('tr','',...a.map(x=>el('td','',x))))))
   const v=div('ac-scroll',table);v.tabIndex=0;v.setAttribute('role','region');v.setAttribute('aria-label',heads.join(' · '));return v
 }
 const dl=(name,body,html=false)=>{
   const a=el('a')
   a.href=URL.createObjectURL(new Blob([body],{type:html?'text/html;charset=utf-8':'application/json;charset=utf-8'}))
   a.download='OpenEnviro_'+name+(html?'.html':'.json')
   document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
 }
 const read=async(c,max)=>{
   const f=c.files?.[0]
   acNeed(f&&f.size>0&&f.size<=max)
   const b=await f.arrayBuffer()
   acNeed(c.isConnected&&c.files[0]===f&&f.size===b.byteLength)
   return b
 }
 const file=k=>{const f=id(el('input'),k);f.type='file';f.accept='.json';return f}
 const refresh=(focus=null)=>{
   render(root,lang)
   const target=focus&&get(focus)
   if(target)target.focus({preventScroll:true})
 }
 const clearDraft=()=>{state.answer=null;state.hint=false;state.typed='';state.unit=0}
 const chooseLesson=(k,seed=0,param=null)=>{
   Object.assign(state,{lesson:k,seed,param,tab:0});clearDraft();refresh('question')
   get('question')?.scrollIntoView({block:'nearest'})
 }
 const done=()=>new Set(state.history.filter(a=>acCheckAttempt(course,a)==='ok').map(a=>a[0]))
 const pTitle=id=>local(acTasks[acTopic(id)])+(id<3?'':' · '+String.fromCharCode(65+acCase(id)))
 const short=id=>id<3?['P1','P2','P2'][id]:t('Kompost','Compost','Kompost')+' '+String.fromCharCode(65+acCase(id))
 const contract=()=>t('Sözleşme','Contract','Vertrag')
 const teacher=()=>t('Eğitmen','Instructor','Lehrkraft')
 const hint=()=>t('İpucu','Hint','Hinweis')
 const progress=()=>t('İlerleme','Progress','Fortschritt')
 const retry=()=>t('Yeniden dene','Try again','Erneut versuchen')
 const cost=()=>t('Ek maliyet','Extra cost','Mehrkosten')
 const validSeed=raw=>{
   acNeed(/^(0|[1-9][0-9]{0,7})$/.test(raw));return Number(raw)
 }
 const seedTitle=()=>t('Tohum · 0–99999999','Seed · 0–99999999','Startwert · 0–99999999')
 const tpy=()=>t('t/yıl','t/year','t/Jahr')
 const aNum=(x,u)=>number(x)+' '+u
 function lesson(p){
   const k=p.k,a=p.inputs,ton=v=>aNum(v,tpy()),met=v=>aNum(v,'m')
   if(k===0)return {
     question:t('D tesisinin kuru ve bakiye çıkışlarını ayır. Kalan organik akış C ile birleşiyor. G alıcısına yılda kaç ton ulaşır?',
       'Remove the dry and residual streams from D. The remaining organics join C. How many tonnes reach G per year?',
       'Trocken- und Reststrom von D abziehen. Die Organik trifft auf C. Wie viele Tonnen erreichen G pro Jahr?'),
     rows:[[t('D girişi','D inlet','Zulauf D'),ton(a[0])],[t('Kuru','Dry','Trocken'),ton(a[1])],[t('Bakiye','Residual','Rest'),ton(a[2])],
       [t('C kaynağı','Source C','Quelle C'),ton(a[3])],[t('G kapasitesi','G capacity','Kapazität G'),ton(a[4])]],
     hint:t('Önce D dengesini kapat. C, D üzerinden geçmiyor.','Balance D first. C bypasses D.','Zuerst D bilanzieren. C umgeht D.'),
     formula:number(a[0])+' − '+number(a[1])+' − '+number(a[2])+' + '+number(a[3])+' = '+ton(p.expected),
     extra:t('G boş kapasitesi','Headroom at G','Freie Kapazität G')+' · '+ton(a[4]-p.expected)}
   if(k===1)return {
     question:t('Optik ayırıcı yalnız kapasitesine kadar çalışıyor. Kalan akım doğrudan geçiyor. Yılda kaç ton ürün kazanılır?',
       'The optical sorter treats up to its capacity. Excess bypasses it. How many tonnes are recovered each year?',
       'Der optische Sortierer verarbeitet bis zur Kapazität. Der Rest umgeht ihn. Wie viele Tonnen werden jährlich gewonnen?'),
     rows:[[t('Giriş','Feed','Zulauf'),ton(a[0])],[t('Kapasite','Capacity','Kapazität'),ton(a[1])],[t('Yakalama','Recovery','Erfassung'),number(a[2])+' %']],
     hint:t('Yakalama yüzdesini yalnız işlenen akışa uygula.','Apply recovery only to processed material.','Nur den behandelten Strom mit der Rate multiplizieren.'),
     formula:'min('+a[0]+', '+a[1]+') × '+a[2]+' / 100 = '+ton(p.expected),
     extra:'Bypass · '+ton(a[0]-a[1])+'   /   '+t('Toplam kalan','Total remaining','Gesamtrest')+' · '+ton(a[0]-p.expected)}
   if(k===2)return {
     question:t('Düz tabanlı hücrede son örtüyü ayırdıktan sonra kaç metreküp kullanılabilir?',
       'What volume remains usable in the flat cell after reserving the final cover?',
       'Welches Volumen bleibt in der ebenen Zelle nach Abzug der Endabdeckung?'),
     rows:[['X',met(a[0])],['Y',met(a[1])],[t('Dolgu yüksekliği','Fill height','Füllhöhe'),met(a[2])],
       [t('Son örtü','Final cover','Endabdeckung'),met(a[3]/10)]],
     hint:t('Örtü kalınlığı tüm alana uygulanır.','Allow for the cover across the whole plan area.','Die Abdeckung gilt für die gesamte Fläche.'),
     formula:a[0]+' × '+a[1]+' × ('+a[2]+' − '+number(a[3]/10)+') = '+aNum(p.expected,'m³'),
     extra:t('Brüt hacim','Gross volume','Bruttovolumen')+' · '+aNum(p.mistaken,'m³')}
   const s=p.study,r=p.row,b=r.before,c=r.after
   const q=[
     t('Alıcı hiç gelmezse ilk sözleşme yılında eleme artığı dahil sahaya kaç ton döner?','If there is no buyer, how many tonnes return to the site in the first contract year, including rejects?','Wie viele Tonnen gehen ohne Abnehmer im ersten Vertragsjahr einschließlich Siebresten zur Deponie?'),
     t('Alıcı olmadan ilk sözleşme yılında net gider kaç EUR artar?','By how many EUR does the net cost rise in the first contract year without a buyer?','Um wie viel EUR steigen die Nettokosten im ersten Vertragsjahr ohne Abnehmer?'),
     t('Alıcısız senaryoda tam maliyet farkı ilk hangi yıl hesaplanamaz? Nedenini seç.','In the no-buyer case, in which year is a complete cost difference first unavailable? Choose the reason.','In welchem Jahr fehlt ohne Abnehmer erstmals die vollständige Kostendifferenz? Grund wählen.')]
   const why=[
     t('Açılış stoku + brüt çıkış − kapanış stoku. Elek payını bir kez say.','Opening stock + gross output − closing stock. Count rejects once.','Anfangsbestand + Bruttoausgang − Endbestand. Siebreste einmal zählen.'),
     t('Kaybolan satışa ek taşıma ve bertarafı da kat.','Include lost sales, extra haulage and disposal.','Entgangenen Verkauf, Transport und Entsorgung addieren.'),
     t('Rezerv uyarısından sonra fiziksel boşluk kalabilir. Yıllık tabloyu incele.','Physical room can remain after the reserve warning. Inspect the annual ledger.','Nach der Reservewarnung kann Platz bleiben. Jahreswerte prüfen.')]
   const steps=[number(c.opening)+' + '+number(2625)+' − '+number(c.closing)+' = '+aNum(p.expected,'t'),
     [r.lostRevenue,r.extraHaul,r.extraDisposal].map(number).join(' + ')+' = '+aNum(p.expected,'EUR'),
     trUnit('reserve')+' · '+p.reserve+'   /   '+trUnit('full')+' · '+p.first]
   return {question:q[k-3],hint:why[k-3],formula:steps[k-3],extra:why[k-3],
     rows:[[contract(),s.start+'–'+s.end],[t('Stok sınırı','Stock limit','Lagergrenze'),aNum(s.store,'t')],
       [t('Açılış stoku','Opening stock','Anfangsbestand'),aNum(c.opening,'t')],
       [t('Ürün + elek','Product + rejects','Produkt + Siebrest'),number(2362.5)+' + '+aNum(262.5,'t')],
       [t('Önceki satış','Prior sales','Vorheriger Absatz'),aNum(b.sold,'t')+' × '+s.price+' EUR/t'],
       [t('Taşıma + bertaraf','Haul + disposal','Transport + Entsorgung'),'2 + 20 EUR/t']]}
 }
 function hintFor(code){
   return local({
    ok:'Doğru. Denge kapandı.|Correct. The balance checks out.|Richtig. Die Bilanz stimmt.',
    unit:'Birim uyuşmuyor. İstenen birime dönüştür, sonra sayıyı kontrol et.|Unit mismatch. Convert to the requested unit, then check the value.|Falsche Einheit. Zuerst umrechnen, dann den Wert prüfen.',
    factor:'1.000 çarpanını kontrol et.|Check the factor of 1,000.|Faktor 1.000 prüfen.',
    missingC:'D çıkışını buldun. G’ye doğrudan gelen C akımı eksik.|You found the outlet of D. The direct stream from C is missing.|Ausgang D stimmt. Der direkte Strom C fehlt.',
    bypass:'Kapasiteyi aşan bölüm ayırıcıdan geçmez.|Excess material bypasses the sorter.|Der Überschuss umgeht den Sortierer.',
    cover:'Brüt hacmi buldun. Örtünün kapladığı hacmi çıkar.|That is gross volume. Deduct the cover.|Das ist das Bruttovolumen. Abdeckung abziehen.',
    screen:'Elek artığını da sahaya gönder.|Include the screen rejects in the return.|Auch den Siebrest einrechnen.',
    sale:'Taşıma ve bertarafa kaybedilen satış gelirini ekle.|Add lost sales to transport and disposal.|Entgangenen Erlös zu Transport und Entsorgung addieren.',
    reserve:'Tasarım rezervi ve fiziksel tükenme ayrı eşiklerdir.|Design reserve and physical exhaustion are separate thresholds.|Reserve und physische Erschöpfung sind getrennte Grenzen.',
    retry:'Girdileri ve işlem sırasını incele.|Check the givens and order of operations.|Eingaben und Reihenfolge prüfen.'
   }[code])
 }
 function art(p){
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
   svg.setAttribute('viewBox','0 0 540 178');svg.setAttribute('class','ac-diagram')
   svg.setAttribute('role','img');svg.setAttribute('aria-label',pTitle(p.id)+' · '+lesson(p).rows.map(x=>x.join(' ')).join(', '))
   const draw=(key,attrs,value='')=>{
     const child=document.createElementNS(svg.namespaceURI,key)
     for(const [k,v] of Object.entries(attrs))child.setAttribute(k,v)
     child.textContent=value;svg.append(child);return child
   }
   const line=(d,c,width=8)=>draw('path',{d,stroke:c,'stroke-width':width,'stroke-linecap':'round','stroke-linejoin':'round',fill:'none'})
   const txt=(x,y,s,fill='#143e3f',size=15)=>draw('text',{x,y,fill,'font-size':size,'font-weight':680,'text-anchor':'middle'},s)
   const card=(x,y,w,s,bg='#fff',fg='#163d40')=>{
     draw('rect',{x,y,width:w,height:42,rx:9,fill:bg,stroke:'#abcfc3'})
     txt(x+w/2,y+27,s,fg)
   }
   const green='#158675',blue='#427caa',gold='#c17d38'
   for(let y=8;y<178;y+=16)for(let x=8;x<540;x+=16)draw('circle',{cx:x,cy:y,r:1,fill:'#c7dfd6'})
   if(p.k===0){
     const [b,c,d,e,f]=p.inputs
     line('M104 84 H146 Q160 84 160 66 V46 Q160 32 174 32 H211',blue)
     line('M104 84 H406',green,12)
     line('M104 84 H146 Q160 84 160 102 V126 Q160 140 174 140 H211',gold)
     line('M393 140 H385 Q374 140 374 129 V84 H409',green,7)
     card(14,63,105,'D · '+b+' t','#134e4a','#fff')
     card(192,11,151,t('Kuru','Dry','Trocken')+' · '+c+' t')
     card(192,119,151,t('Bakiye','Rest','Rest')+' · '+d+' t')
     card(193,63,150,t('Organik','Organics','Organik')+' · ?','#d0f3df')
     card(387,119,132,'C · '+e+' t')
     draw('circle',{cx:374,cy:84,r:7,fill:green})
     card(405,63,116,'G · ?','#134e4a','#fff');txt(461,48,'≤ '+f+' t')
     for(const [x,y,fill] of [[186,32,blue],[186,140,gold],[399,84,green]])draw('path',{d:'M'+(x-8)+' '+(y-8)+'l13 8-13 8Z',fill})
   }else if(p.k===2){
     const [w,d,h,z]=p.inputs
     const v=70*z/(h*10)
     for(const [points,fill] of [['80,63 312,91 448,45 216,17','#f7bf6d'],['80,63 312,91 312,161 80,133','#209780'],['312,91 448,45 448,115 312,161','#135f55']])
       draw('polygon',{points,fill,stroke:'#3c6859'})
     draw('polygon',{points:'80,63 312,91 448,45 448,'+(45+v)+' 312,'+(91+v)+' 80,'+(63+v),fill:'#d29045'})
     txt(191,117,w+' m','#fff',18);txt(384,119,d+' m','#fff',16);txt(488,82,h+' m')
     txt(262,58,'ΔZ · '+number(z/10)+' m');line('M457 46v70','#315956',2)
   }else{
     const plant=p.k===1
     line('M100 85H280 V42H400',green,12);line('M266 85H280V135H400',gold)
     card(10,64,110,plant?p.inputs[0]+' t':number(2625)+' t')
     card(154,64,140,plant?p.inputs[2]+' %':p.study.store+' t','#134e4a','#fff')
     card(341,21,183,plant?t('Ürün','Product','Produkt')+' · ?':t('Satış','Sales','Verkauf')+' · 0')
     card(341,114,183,plant?'Bypass · ?':t('Saha','Site','Deponie')+' · ?')
     txt(224,133,plant?'≤ '+p.inputs[1]+' t':t('Stok','Storage','Lager'))
   }
   return svg
 }
 const fold=x=>x.toLocaleLowerCase('tr').replaceAll('ı','i').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
 function catalog(){
   const search=input('search',state.search,'search');search.type='search';search.maxLength=72
   search.placeholder=t('Ders ara…','Find a lesson…','Lektion suchen…')
   search.setAttribute('aria-label',search.placeholder)
   const items=id(div('ac-items'),'lessons')
   const count=id(small(''),'count');count.setAttribute('role','status')
   const complete=done()
   const filter=choice('type',[['all',t('Tüm konular','All topics','Alle Themen')],['P1','P1 · '+local(acTypes[0])],['P2','P2 · '+t('Tesis ve saha','Plant and site','Anlage und Gelände')],['PR43R',contract()+' · PR43R']],state.kind,k=>{state.kind=k;paint()})
   filter.setAttribute('aria-label',t('Konu','Topic','Thema'))
   function paint(){
     items.replaceChildren()
     const words=fold(state.search).trim().split(/\s+/)
     for(let k=0;k<12;k++){
       const p=acProblem(course,k),group=k===0?'P1':k<3?'P2':'PR43R'
       const keywords=[group,short(k),pTitle(k),acTasks[p.k],lesson(p).question, p.k===0?'ağ network netz organik':k===1?'optik optical':k===2?'arazi hücre hacim volume geometry':'compost kompost '+p.study.start]
       if(state.kind!=='all'&&state.kind!==group||!words.every(s=>fold(keywords.join(' ')).includes(s)))continue
       const b=button('lesson-'+k,div('ac-entry',small(short(k)+'  ·  '+(k+1).toString().padStart(2,'0')+(complete.has(k)?'  ✓':'')),strong(pTitle(k))),()=>chooseLesson(k),'ac-lesson')
       items.append(activate(b,state.lesson===k))
     }
     const n=items.children.length
     count.textContent=n+' / 12'
     if(!n)items.append(note(t('Eşleşme yok. Aramayı temizle.','No matches. Clear your search.','Keine Treffer. Suche löschen.')))
   }
   search.oninput=()=>{state.search=search.value;paint()};paint()
   return el('aside','ac-panel ac-aside',between(heading(t('Dersler','Lessons','Lektionen')),count),search,filter,items)
 }
 function parameters(k,seed,param,apply,teacherMode=false){
   const p=acProblem(course,k,seed,param)
   const code=input('seed',String(seed),'numeric')
   const set=input('param',String(p.inputs[acControl(k)]),'numeric')
   const status=id(el('span','ac-inline'),'param-status')
   status.setAttribute('role','alert')
   const change=(next,value)=>{
     try{
       const result=acProblem(course,k,validSeed(next),value)
       apply(result)
     }catch{
       status.textContent=t('Sınır aşıldı. Tohumu veya tam sayı girdisini kontrol et.','Outside limits. Check seed or whole-number assumption.','Grenze überschritten. Startwert oder ganze Zahl prüfen.')
     }
   }
   const run=button('generate',t('Üret','Generate','Erzeugen'),()=>change(code.value,null))
   const edit=button('apply',t('Uygula','Apply','Anwenden'),()=>{
     if(!/^[1-9][0-9]{0,3}$/.test(set.value))return change('',null)
     change(String(seed),Number(set.value))
   })
   const touch=()=>{
     if(teacherMode){
       state.preview=false
       get('teacher-result')?.replaceChildren(note(t('Girdiyi uygula veya yeni bir görev üret.','Apply the input or generate a task.','Eingabe anwenden oder Aufgabe erzeugen.')))
     }
   }
   code.oninput=()=>{edit.disabled=code.value!==String(seed);touch()}
   set.oninput=touch
   return div('ac-tools',row(label(local(acNames[k]),set),edit),row(label(seedTitle(),code),run),status)
 }
 function learner(){
   const p=acProblem(course,state.lesson,state.seed,state.param),l=lesson(p)
   const q=id(heading(pTitle(p.id)),'question');q.tabIndex=-1
   const lessonBox=section(between(badge(short(p.id)+' · '+(p.study?'PR43R':'2031')),small(t('Sentetik örnek','Synthetic example','Synthetisches Beispiel'))),q,
     text(l.question),art(p))
   const details=el('details','',el('summary','',t('Girdiler ve kaynak','Inputs and source','Daten und Quelle')),list(l.rows),
     small(p.k<3?t('Yıllık öğretim örneği. Ölçülmüş saha verisi içermez.','Annual teaching example. No field measurements.','Jahresbeispiel ohne Felddaten.'):
       t('PR43R · Organics 02. Sabit 2031 EUR. Alıcı tüm dönem boyunca yok.','PR43R · Organics 02. Constant 2031 EUR. No buyer throughout.','PR43R · Organics 02. Konstante EUR 2031. Durchgehend kein Abnehmer.')))
   details.open=p.k>=3
   lessonBox.append(details)
   if(p.k===5){
     const d=el('details','',el('summary','',t('20 yıllık saha tablosu','20-year site ledger','20-Jahres-Tabelle')),
        scrollTable([t('Yıl','Year','Jahr'),trUnit('reserve')+' · m³',t('Boşluk','Remaining','Frei')+' · m³'],
        p.study.rows.map(y=>[y.year,number(y.after.designMargin),number(y.after.remaining)])))
     lessonBox.append(d)
   }
   if(p.k<3)lessonBox.append(parameters(p.k,p.seed,p.param,next=>{
     const previous=p.expected
     chooseLesson(next.id,next.seed,next.param)
     get('delta').textContent=t('Önceki sonuç','Previous result','Vorher')+' · '+number(previous)+' → '+number(next.expected)+' '+p.units[0]+'   /   '+lesson(next).formula
     get('delta').hidden=false
   }))
   const delta=id(note(''),'delta');delta.hidden=true;lessonBox.append(delta)
   const val=input('answer',state.typed)
   const unit=choice('unit',p.units.map((v,i)=>[i,trUnit(v)]),state.unit)
   const feedback=id(div(''),'feedback');feedback.setAttribute('role','status')
   const help=id(note(l.hint),'hint-box');help.hidden=!state.hint
   const update=()=>{state.typed=val.value;state.unit=Number(unit.value);state.answer=null;feedback.replaceChildren();delete feedback.dataset.result;val.removeAttribute('aria-invalid')}
   val.oninput=update;unit.onchange=update
   function submit(){
     update()
     if(state.history.length>=300){say(t('300 deneme doldu. Yedek alıp geçmişi temizle.','300 attempts reached. Back up and clear history.','300 Versuche. Sichern und Verlauf löschen.'));return}
     try{
       const a=[p.id,p.seed,p.param,acReadNumber(val.value),state.unit]
       const code=acCheckAttempt(course,a)
       state.history.push(a);state.answer=code;refresh('answer')
       get('feedback').scrollIntoView({block:'nearest'})
     }catch{
       val.setAttribute('aria-invalid','true');val.focus()
       feedback.append(note(p.k===5?'2031–2050':t('Gruplama olmadan pozitif sayı veya sıfır gir. En çok dört ondalık basamak.','Enter a non-negative number without grouping, up to four decimals.','Nichtnegative Zahl ohne Gruppierung mit höchstens vier Nachkommastellen eingeben.'),true))
     }
   }
   val.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();submit()}}
   if(state.answer){
     const code=state.answer
     feedback.dataset.result=code
     feedback.append(note(hintFor(code),code!=='ok'))
     if(code==='ok')feedback.append(strong(l.formula),text(l.extra))
     else feedback.append(el('details','',el('summary','',t('Hesabı gör','Show calculation','Rechnung zeigen')),strong(l.formula),text(l.extra)))
   }
   const hintButton=activate(button('hint',hint(),()=>{
     state.hint=!state.hint;help.hidden=!state.hint;activate(hintButton,state.hint)
   }),state.hint)
   const check=button('check',t('Kontrol et','Check answer','Prüfen'),submit,'ac-primary')
   const stats=state.history.filter(a=>a[0]===p.id).length
   lessonBox.append(div('ac-answer',between(strong(t('Tahminin','Your estimate','Deine Schätzung')+' · '+(p.k===5?'2031–2050':p.units[0])),small(t('Deneme','Attempts','Versuche')+' · '+stats)),
     row(label(p.k===5?t('Yıl','Year','Jahr'):t('Değer','Value','Wert'),val),
       label(p.k===5?t('Neden','Reason','Grund'):t('Birim','Unit','Einheit'),unit),check,hintButton),help,feedback))
   lessonBox.append(between(small((p.id+1)+' / 12'),button('next',t('Sonraki ders','Next lesson','Nächste Lektion')+' →',()=>chooseLesson((p.id+1)%12))))
   return div('ac-layout',catalog(),lessonBox)
 }
 function history(){
   const log=state.history
   const inp=file('import')
   const preview=id(div(''),'replace')
   const invalidate=()=>{version++;state.pending=null;preview.replaceChildren()}
   inp.onchange=invalidate
   const cancel=()=>{invalidate();say(t('İşlem iptal edildi.','Cancelled.','Abgebrochen.'))}
   const confirm=(rows,legacy,clear=false)=>{
     const ticket={rows,legacy,clear};state.pending=ticket
     const q=clear?t('Tüm denemeler bu sekmeden silinsin mi?','Erase attempts in this tab?','Alle Versuche dieses Tabs löschen?'):
       (legacy?'PR43R · ':'')+t('Mevcut kayıtlar değişecek','Replace current attempts','Bisherige Versuche ersetzen')
     preview.replaceChildren(note(q+' · '+log.length+' → '+rows.length,true),
       row(button('commit',clear?t('Silmeyi onayla','Confirm deletion','Löschen bestätigen'):t('Değiştirmeyi onayla','Confirm replacement','Ersetzen bestätigen'),()=>{
         acNeed(state.pending===ticket)
         state.history=rows;clearDraft();refresh('nav-2');say(t('İlerleme güncellendi.','Progress updated.','Fortschritt aktualisiert.'))
       },'ac-primary'),button('cancel',t('Vazgeç','Cancel','Abbrechen'),cancel)))
   }
   const restore=button('restore',t('Dosyayı incele','Review file','Datei prüfen'),async()=>{
     invalidate()
     const stamp=version
     const data=await acLoad(course,await read(inp,32768))
     if(stamp===version)confirm(data.history,data.legacy)
   })
   const save=button('save',t('İlerlemeyi indir','Download progress','Fortschritt speichern')+' · JSON',async()=>{
     const stamp=version,data=await acPack('oe-academy-progress/1',course.edition,log)
     if(stamp===version)dl('Academy_Progress',data)
   },'ac-primary')
   const panel=section(heading(progress()),text(t('Denemeler yalnız bu sekmede tutulur. Kapatmadan indir. En fazla 300 deneme. Eski PR43R kompost dosyaları da okunur.',
      'Attempts stay in this tab. Save before closing. Up to 300 attempts. PR43R compost backups are supported.',
      'Versuche bleiben im Tab. Vor dem Schließen speichern. Bis 300 Versuche. PR43R-Kompostdateien sind lesbar.')),
     between(row(badge(done().size+' / 12'),strong(log.length+' '+t('deneme','attempts','Versuche'))),row(save,button('erase',t('Geçmişi sil','Erase history','Verlauf löschen'),()=>{invalidate();confirm([],false,true)}))),
     row(label(t('Yedek','Backup','Sicherung'),inp),restore),preview)
   const title=t('Ders','Lesson','Lektion')
   if(log.length)panel.append(scrollTable(['#',title,t('Tohum','Seed','Startwert'),t('Yanıt','Answer','Antwort'),t('Geri bildirim','Feedback','Rückmeldung'),title],
      log.map(([i,seed,param,value,unit],j)=>[j+1,pTitle(i),i<3?seed:'–',number(value)+' '+trUnit(acUnits[acTopic(i)][unit]),
        hintFor(acCheckAttempt(course,log[j])),button('replay-'+j,t('Aç','Open','Öffnen'),()=>chooseLesson(i,seed,param))]).reverse()))
   return panel
 }
 function teacherPage(){
   const {k,seed,param}=state.teacher
   const p=acProblem(course,k,seed,param),l=lesson(p)
   const selector=choice('template',acTypes.map((v,i)=>[i,local(v)]),k,v=>{state.teacher={k:Number(v),seed,param:null};state.preview=false;refresh('template')})
   const controls=section(heading(t('Görev oluştur','Create a task','Aufgabe erstellen')),label(t('Şablon','Template','Vorlage'),selector),
     parameters(k,seed,param,x=>{state.teacher={k,seed:x.seed,param:x.param};state.preview=false;refresh('template')},true),
     small(t('Tohum 0 temel örneği seçer. Parametreyi ayrıca uygula. Yalnız öğrenci HTML dosyasını dağıt.',
       'Seed 0 selects the base example. Apply parameter edits separately. Distribute only the student HTML.',
       'Startwert 0 wählt das Grundbeispiel. Parameter separat anwenden. Nur Schüler-HTML verteilen.')))
   const output=id(section(),'teacher-result')
   const task=acPublic(p)
   const identity=async()=>acDigest(JSON.stringify(task))
   const studentDoc=code=>acStudent(task,lang,l.rows,pTitle(k),l.question,p.units[0],code)
   const preview=button('preview',state.preview?t('Eğitmene dön','Back to instructor','Zur Lehrkraft'):t('Öğrenci önizlemesi','Student preview','Schülervorschau'),()=>{state.preview=!state.preview;refresh('preview')})
   const send=button('student',t('Öğrenci dosyası','Student file','Schülerdatei')+' · HTML',async()=>{
     const stamp=version,code=await identity(),doc=await acStudentPage(studentDoc(code),lang)
     if(stamp===version&&send.isConnected)dl('Student_'+code.slice(0,12),doc,true)
   },'ac-primary')
   output.append(between(badge(t('Elenen aday','Excluded','Verworfen')+' · '+p.excluded),preview),send)
   if(state.preview){
     const box=div('ac-sheet')
     output.append(box)
     identity().then(code=>{
       if(!box.isConnected)return
       const template=document.createElement('template')
       template.innerHTML=studentDoc(code).form
       const part=template.content
       for(const n of part.querySelectorAll('[id]'))n.id='ac-student-'+n.id
       part.querySelector('label').htmlFor='ac-student-response'
       part.querySelector('button').disabled=true
       box.append(part)
     })
   }else{
     const key=button('key',t('Özel anahtar','Private key','Privater Schlüssel')+' · JSON',async()=>{
       const stamp=version,code=await identity()
       if(stamp===version&&key.isConnected)dl('Instructor_'+code.slice(0,12),JSON.stringify({format:'oe-academy-instructor/1',id:code,
         task,seed,param,excluded:p.excluded,expected:p.expected,explanation:l.formula}))
     })
     const upload=file('submission'),feedback=id(div(''),'mark')
     upload.onchange=()=>{version++;feedback.replaceChildren()}
     const mark=button('grade',t('Yanıtı karşılaştır','Check submission','Abgabe prüfen'),async()=>{
       feedback.replaceChildren()
       const stamp=++version
       const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await read(upload,1024))
       const result=JSON.parse(raw),code=await identity()
       if(stamp!==version||!upload.isConnected)return
       acNeed(raw===JSON.stringify({format:'oe-academy-response/1',id:code,value:result.value,unit:task.unit}))
       const value=acGrade(p,result.value,0)
       feedback.append(note(hintFor(value),value!=='ok'))
     })
     output.append(heading(pTitle(k)),text(l.question),list(l.rows),note(l.formula),text(l.extra),key,
       row(label(t('Öğrenci yanıtı','Student response','Schülerantwort'),upload),mark),feedback,
       small(t('Özel anahtarı paylaşma. Bu araç alıştırma içindir. Kimlik ve sınav güvenliği sağlamaz.',
         'Keep the key private. Practice tool only. Identity and exam security are outside its scope.',
         'Schlüssel privat halten. Übung ohne Identitätsprüfung oder Prüfungsschutz.')))
   }
   return div('ac-layout',controls,output)
 }
 function pilotPage(){
   const s=state.pilot
   const groups=[['student',t('Öğrenci','Student','Studierende')],['engineer',t('Mühendis','Engineer','Ingenieurwesen')]]
   const begin=t('Gözlemi başlat','Start observation','Beobachtung starten')
   const panel=section(heading(t('Pilot gözlemi','Pilot observation','Pilotbeobachtung')),
     text(t('Gözlemci için. Katılımcı ayrı bir oturumda özgün 2031 kompost görevini yapar. Beklenen yanıtı göstermeden ilk denemeyi ve sonraki denemeleri ayrı işaretle.',
       'Observer only. The participant uses the original 2031 compost task in a separate session. Keep the solution hidden and log each attempt separately.',
       'Für Beobachtende. Aufgabe Kompost 2031 in einer eigenen Sitzung. Lösung nicht zeigen und Versuche einzeln erfassen.')),
     note(t('Ad, kurum veya iletişim bilgisi toplanmaz. Süre ve performans yalnız bu sekmededir. Onayı geri çekmek kaydı siler. Önceden indirilen dosyalar ayrıca silinmelidir.',
       'No name, institution or contact details. Timing and performance stay in this tab. Withdrawal clears this session. Remove earlier downloads separately.',
       'Keine Namen, Institutionen oder Kontaktdaten. Zeit und Leistung bleiben im Tab. Widerruf löscht die Sitzung. Frühere Downloads separat löschen.')))
   if(!s){
     const group=choice('group',groups,'student')
     const exp=choice('experience',[['first',t('İlk kullanım','First use','Erstnutzung')],['some',t('Ara sıra','Occasional','Gelegentlich')],['regular',t('Düzenli','Regular','Regelmäßig')]],'first')
     const mode=choice('mode',[['rehearsal',t('Prova','Rehearsal','Probe')],['observation',t('İzinli gözlem','Consented observation','Beobachtung mit Einwilligung')]],'rehearsal')
     const consent=box('consent',t('Amaç ve ölçümler açıklandı. Gönüllü kayıt izni alındı. Provada gerçek kişi verisi kullanmıyorum.',
       'Purpose and measurements were explained and voluntary consent obtained. Rehearsals use no real participant data.',
       'Zweck und Messung erklärt. Freiwillige Einwilligung liegt vor. Proben ohne echte Personendaten.'))
     const start=button('begin',begin,()=>{
       state.pilot=acPilot(group.value,exp.value,mode.value,consent.querySelector('input').checked,performance.now());refresh()
     },'ac-primary')
     start.disabled=true;consent.onchange=e=>{start.disabled=!e.target.checked}
     panel.append(row(label(t('Grup','Group','Gruppe'),group),label(t('Deneyim','Experience','Erfahrung'),exp),label(t('Tür','Mode','Modus'),mode)),
       text(t('Ölçümler · ilk deneme, yardım, süre, adım, tekrar, hata, kaynak kontrolü, geri açma ve başarı. Sonuçlar otomatik olarak paylaşılmaz.',
         'Measures include first attempt, help, duration, actions, repeated entries, errors, source check, recovery and outcome. No automatic sharing.',
         'Erfasst werden Erstversuch, Hilfe, Zeit, Schritte, Wiederholungen, Fehler, Quelle, Wiederherstellung und Erfolg. Keine automatische Übertragung.')),
       consent,start)
   }else{
     const engine=s.group==='engineer'
     const undo=button('withdraw',t('İzni geri çek ve sil','Withdraw and erase','Widerrufen und löschen'),()=>{
       s.consented=false;s.records.splice(0);state.pilot=null;refresh('nav-3')
     })
     panel.append(between(row(badge(groups[engine?1:0][1]),badge(s.mode==='rehearsal'?t('Prova','Rehearsal','Probe'):t('Gözlem','Observation','Beobachtung'))),undo),
       text(t('Alıcıyı ve tesisi bul. Alıcıyı kaldır, ürünün akıbeti ve gider değişimini açıkla. Geri al, kaydet, tekrar aç ve kaynağı göster.',
         'Locate the buyer and facility. Remove the buyer and explain product fate and cost changes. Undo, save, reopen and find the source.',
         'Anlage und Abnehmer finden. Abnehmer entfernen, Stoffweg und Mehrkosten erklären. Rückgängig machen, speichern, öffnen und Quelle zeigen.')))
     if(engine)panel.append(text(t('Ayrıca rezerv uyarısı ile fiziksel kapasitenin tükenmesini ayırt et.',
       'Also distinguish reserve warnings from physical exhaustion.','Zusätzlich Reservewarnung von physischer Erschöpfung unterscheiden.')))
     const assist=button('assisted',t('Yardım verildi','Help provided','Hilfe gegeben'),()=>{s.assistance=true;assist.disabled=true})
     assist.disabled=s.assistance
     const actions=input('actions','','numeric'),entries=input('repeat','','numeric'),errors=input('errors','','numeric')
     panel.append(between(heading(t('Deneme','Attempt','Versuch')+' '+(s.records.length+1)),assist),
       row(label(t('Örneğe kadar adım','Actions to example','Schritte zum Beispiel'),actions),
         label(t('Yinelenen giriş','Repeat entries','Wiederholungen'),entries),label(t('Hata','Errors','Fehler'),errors)),
       box('core',t('Tesis, ürün ve maliyet açıklaması doğru.','Facility, fate and costs explained correctly.','Anlage, Stoffweg und Kosten korrekt.')),
       box('recovery',t('Geri aldı, kaydetti ve açtı.','Undid, saved and reopened.','Rückgängig gemacht, gespeichert und geöffnet.')),
       box('source',t('Kaynağı buldu.','Located source.','Quelle gefunden.')))
     if(engine)panel.append(box('reserve',t('İki kapasite sınırını ayırdı.','Distinguished both limits.','Grenzen unterschieden.')))
     const whole=input=>{acNeed(/^(0|[1-9][0-9]{0,2})$/.test(input.value));return Number(input.value)}
     const log=button('record',t('Denemeyi bitir','Finish attempt','Versuch beenden'),()=>{
       acObserve(s,performance.now(),{actions:whole(actions),entries:whole(entries),errors:whole(errors),
         source:get('source').checked,recovered:get('recovery').checked,completed:get('core').checked,reserve:engine&&get('reserve').checked})
       refresh()
     },'ac-primary')
     log.disabled=s.records.length>=20
     panel.append(log,small(t('Süre başlatmadan veya önceki kayıttan itibaren ölçülür. Yardım sonraki denemelerde de işaretli kalır.',
       'Timing starts at launch or the previous entry. Help remains marked for later attempts.',
       'Zeit ab Start oder letztem Eintrag. Hilfe bleibt für Folgeversuche vermerkt.')))
     if(s.records.length){
       const yes=x=>x?t('Evet','Yes','Ja'):t('Hayır','No','Nein')
       const allow=box('allow',t('Bu oturum için anonim dosya indirme izni var.','This session has permission for anonymous export.','Anonymer Export dieser Sitzung erlaubt.'))
       const save=button('pilot-save',t('Gözlemi indir','Download observation','Beobachtung speichern')+' · JSON',()=>{
         dl('Pilot_'+s.mode+'_'+s.group,JSON.stringify(acObservation(s,get('allow').checked),null,2))
       })
       save.disabled=true;allow.onchange=e=>{save.disabled=!e.target.checked}
       panel.append(scrollTable(['#',t('İlk','First','Erster'),'s',t('Yardım','Help','Hilfe'),t('Hata','Errors','Fehler'),t('Başarı','Success','Erfolg'),t('Yardımsız','Unaided','Ohne Hilfe')],
         s.records.map(x=>[x.attempt,yes(x.first),x.seconds,yes(x.assisted),x.errors,yes(x.success),yes(x.independent)])),
         allow,save)
     }
   }
   return panel
 }
 function render(container,language){
   version++
   root=container;lang=language;state.pending=null
   const ac=id(div('ac-school'),'app')
   ac.dataset.total='12';ac.dataset.tab=String(state.tab);ac.dataset.cases=String(course.series.length)
   const brand=el('h1','',t('Mühendislik Akademisi','Engineering Academy','Ingenieurakademie'))
   brand.id='deskTitle';brand.tabIndex=-1
   const top=between(div('',div('ac-kicker','OPENENVIRO    /    P3    ·    3 / 7'),brand),
     row(badge(done().size+' / 12 '+t('tamamlandı','completed','abgeschlossen'))))
   if(host){
     top.lastChild.append(button('offline',t('Çevrimdışı indir','Download offline','Offline speichern')+' · HTML',async()=>{
       const stamp=version,body=await host.download(lang)
       if(stamp===version&&root.isConnected){
         dl('Academy',body,true)
         say(t('HTML dosyasını internet olmadan tarayıcıda açabilirsin. İlerleme ayrıca kaydedilir.',
          'Open the HTML file offline. Save progress separately.','HTML offline öffnen. Fortschritt separat speichern.'))
       }
     },'ac-primary'))
     if(host.openPlant)top.lastChild.append(button('plant','P2 · '+t('Tesisler','Facilities','Anlagen')+' →',host.openPlant))
   }else{
     const select=choice('language',[['tr','TR'],['en','EN'],['de','DE']],lang,v=>{
       document.documentElement.lang=v;render(root,v);get('language').focus()
     })
     select.setAttribute('aria-label','Dil · Language · Sprache')
     top.lastChild.append(select)
   }
   const nav=el('nav','ac-nav');nav.setAttribute('aria-label','Academy')
   ;[t('Dersler','Lessons','Lektionen'),teacher(),progress(),t('Pilot gözlemi','Pilot observation','Pilotbeobachtung')].forEach((v,i)=>{
     nav.append(activate(button('nav-'+i,v,()=>{state.tab=i;state.preview=false;refresh('nav-'+i)}),i===state.tab))
   })
   alertBox=id(note(''),'notice');alertBox.hidden=true;alertBox.setAttribute('role','status')
   ac.append(top,nav,alertBox,[learner,teacherPage,history,pilotPage][state.tab](),
     small(t('Öğretim amaçlı sentetik veriler. Sekmeyi kapatmadan ilerlemeni indir.','Synthetic teaching data. Save progress before closing the tab.',
       'Synthetische Übungsdaten. Fortschritt vor dem Schließen sichern.')+' · '+course.edition.slice(0,10)))
   root.replaceChildren(ac)
 }
 return {render}
}
