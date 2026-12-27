import {acApp} from './academy_ui.mjs';
import {atlasPanel} from './p4_ui.mjs';
import {works} from './p2_ui.mjs';
import {facilityBoard} from './facility_board.js';
import {isMap} from './facility_map.mjs';
import {calendar,allocation} from './engineering_model.mjs';
import {linkEditor} from './link_ui.js';
import {networkPanel} from './dispatch_ui.js';
import {capacityAssistant} from './capacity_ui.js';
import {mountNeeds} from './needs_ui.js';
import {plantUI} from './plant_ui.js';
import {tailUI} from './tail_ui.js';
import {flowUI} from './flow_ui.js';
import {routingUI} from './route_ui.js';
// Loaded only on demand. The host owns decisions, revisions and issued results.
const root=$('cityDesk'), css=el('link');
css.rel='stylesheet'; css.href='/desk.css';
const styles=new Promise((ok,no)=>{css.onload=ok;css.onerror=()=>no(Error('Workspace stylesheet'));});
document.head.append(css);
const tr=(en,turkish,german)=>({en,tr:turkish,de:german})[lang];
const number=n=>n.toLocaleString(lang,n!==0&&Math.abs(n)<.0001?{maximumSignificantDigits:4}:{maximumFractionDigits:4});
const names={
 title:['Project name','Proje adı','Projektname'],city:['City','Şehir','Stadt'],country:['Country','Ülke','Land'],
 baseYear:['Reference year','Baz yıl','Basisjahr','year'],
 basePopulation:['Population','Nüfus','Bevölkerung','people','Whole people in the reference year.','Baz yıldaki kişi sayısı. Tam sayı gir.','Ganze Personen im Basisjahr.'],
 startYear:['First year','İlk yıl','Erstes Jahr','year'],endYear:['Last year','Son yıl','Letztes Jahr','year'],
 designYear:['Design year','Tasarım yılı','Auslegungsjahr','year','Select a year in this period.','Dönem içinden bir yıl seç.','Ein Jahr im Zeitraum wählen.'],
 daysInYear:['Days per year','Yıldaki gün sayısı','Tage pro Jahr','1–366'],
 baseWasteRate:['Daily waste per person','Kişi başı günlük atık','Abfall pro Kopf und Tag','kg/person/day','Wet mass before sorting.','Ayırma öncesi yaş kütle.','Feuchtmasse vor der Sortierung.'],
 annualPopulationGrowth:['Population growth','Nüfus artışı','Bevölkerungswachstum','%/yr'],
 annualWasteRateGrowth:['Waste rate growth','Kişi başı atık artışı','Anstieg pro Kopf','%/yr'],
 recyclingFraction:['Recycling','Geri dönüşüm','Recycling','%','Share of generated waste.','Oluşan atığın payı.','Anteil am Gesamtaufkommen.'],
 compostFractionOfResidual:['Sent to composting','Komposta giden','Zur Kompostierung','%','Share after recycling.','Geri dönüşümden sonra kalanın payı.','Anteil des Restes nach Recycling.'],
 compostRejectFraction:['Compost rejects','Kompost eleği artığı','Kompostierrest','%','Share of compost feed sent to landfill.','Kompost girdisinin depolamaya giden payı.','Anteil des Komposteinsatzes zur Deponie.'],
 note:['Source for changed values','Değişen değerlerin kaynağı','Quelle der Änderungen']
};
const label=k=>names[k]?.[['en','tr','de'].indexOf(lang)]??k;
const unit=k=>({'year':tr('year','yıl','Jahr'),'people':tr('people','kişi','Personen'),'%/yr':tr('%/yr','%/yıl','%/Jahr'),'kg/person/day':tr('kg/person/day','kg/kişi/gün','kg/Person/Tag')})[names[k][3]]??names[k][3]??'';
const groups=[
 [['Identity','Kimlik','Identität'],['title','city','country']],
 [['Population & waste','Nüfus ve atık','Bevölkerung und Abfall'],['basePopulation','baseWasteRate','annualPopulationGrowth','annualWasteRateGrowth']],
 [['Planning period','Planlama dönemi','Planungszeitraum'],['baseYear','startYear','endYear','designYear','daysInYear']],
 [['Where does it go?','Atık nereye gidiyor?','Wohin geht der Abfall?'],['recyclingFraction','compostFractionOfResidual','compostRejectFraction','note']]
];
const ui=(tag,cls,...children)=>{const n=el(tag,undefined,cls);n.append(...children);return n;};
const box=(...kids)=>ui('section','desk-area',...kids),row=(...kids)=>ui('div','desk-row',...kids);
const h=text=>el('h2',text), p=text=>el('p',text), small=text=>el('small',text);
const title=text=>{const x=el('h1',text);x.id='deskTitle';x.tabIndex=-1;return x;};
const btn=(id,text,fn,c='secondary')=>{const b=el('button',text,c);b.type='button';b.id='city-'+id;b.onclick=()=>execute(fn);return b;};
const apiDesk=q=>api('desk',q);
let state=null,recent=[],seed=null,raw=null,note='',preview=null,page='home',mode=0,step=0,search='',goal='city',compare=null,linked=null,error='',loading=false;
const current=()=>state?.view, key=()=>({id:current().doc.id,revision:current().doc.revision});
const p4=atlasPanel({root,ui,title,tr,apiDesk,current,key,go:(where,scroll=true)=>{page=where;draw(scroll)},btn,message,
  plant:async()=>{page='project';draw();await p2.enter(document.documentElement.dataset.p2Example===key().id&&key().revision===2)}});
const p2=works({startP4:settings=>p4.enter(settings),root,ui,title,tr,apiDesk,current,key,go:(where,scroll=true)=>{page=where;draw(scroll)},btn,message});
const short=v=>v.title+' · r'+v.revision+' · '+v.id;
const dt=()=>tr('t/day','t/gün','t/Tag'),yr=()=>tr('t/year','t/yıl','t/Jahr');
const storeKey='oe-city-draft/1';
const board=facilityBoard({root,ui,title,tr,current,key,apiDesk,select,message,btn,
  navigate:where=>{page=where;draw()},draw});
const links=linkEditor({root,ui,h,title,btn,tr,current,key,apiDesk,draw,select,message,
  navigate:where=>{page=where;draw()},history:()=>state});
const assistant=capacityAssistant({root,ui,box,row,h,p,small,pair,btn,title,label,unit,tr,current,key,
  apiDesk,draw,navigate:where=>{page=where;draw()},select,message});
const network=networkPanel({root,ui,box,row,h,p,small,pair,btn,title,tr,key,apiDesk,message,
  navigate:where=>{page=where;draw()}});
function retireLinked(){
  if(linked?.session===model?.session&&model){
    invalidate();
    runs=[];selected=null;model=null;draft=null;
    controls.clear();
    $('review').hidden=true;$('emptyReview').hidden=false;
    $('identity').hidden=true;$('identity').replaceChildren();
    renderResults();
    status(tr('Project changed. Send its new revision for a fresh calculation.',
      'Proje değişti. Yeni sürümü tekrar hesaplamaya gönder.',
      'Projekt geändert. Aktuelle Revision erneut zur Berechnung senden.'),true);
  }
  linked=null;
}
const updates=typeof BroadcastChannel==='function'?new BroadcastChannel('oe-city-update-v1'):null;
if(updates)updates.onmessage=({data})=>{
  if(linked?.id===data.id&&linked.revision<data.revision){retireLinked();}
  if(current()?.doc.id!==data.id||current().doc.revision>=data.revision)return;
  if(page==='atlas'||page==='works'||page==='capacity'||page==='dispatch'||page==='links'||page==='board'){
    network.leave();assistant.leave();if(page==='links')links.leave();page='home';recent=[];state=null;draw();
    home().then(()=>message(tr('Project changed. Reopen the current revision.',
      'Proje değişti. Güncel sürümü yeniden aç.','Projekt geändert. Aktuelle Revision öffnen.'),true)).catch(problem);
    return;
  }
  if(page==='project'||page==='impact'||page==='split'||page==='investment')home().then(()=>problem(Error('conflict'))).catch(problem);
  else if(page==='edit'||page==='preview'||page==='joint'||page==='routes'||page==='flow'||page==='tail'||page==='plant')problem(Error('conflict'));
};
function save(){
  try{sessionStorage.setItem(storeKey,JSON.stringify({raw,note,seed:seed?.ticket,source:current()?key():null,step,mode,goal}));}catch{message(tr('Tab storage unavailable.','Sekme kaydı kullanılamıyor.','Tab-Speicher nicht verfügbar.'),true);}
}
function clearDraft(){raw=null;note='';seed=null;search='';try{sessionStorage.removeItem(storeKey);}catch{}}
function saved(){try{return JSON.parse(sessionStorage.getItem(storeKey));}catch{return null;}}
function message(text,bad=false){
  const x=$('city-message');if(!x)return;x.textContent=text;x.setAttribute('role',bad?'alert':'status');
  if(bad)x.scrollIntoView({block:'nearest'});
}
function problem(e){
  if(page==='atlas')return p4.error(e);
  if(page==='works')return p2.error(e);
  const [code,k]=e.message.split(':');
  const why={
    module:tr('Module verification failed. The active version is unchanged.','Modül doğrulanamadı. Etkin sürüm korundu.','Modulprüfung fehlgeschlagen. Aktiver Stand bleibt erhalten.'),
    MISSING:tr('Required field.','Bu alan gerekli.','Pflichtfeld.'),
    missing:tr('Enter a value or identify its source.','Değeri veya kaynağını gir.','Wert oder Quelle angeben.'),
    number:tr('Enter one decimal separator, without grouping.','Binlik ayırıcı kullanmadan tek ondalık ayırıcıyla gir.','Dezimalzahl ohne Tausendertrennzeichen eingeben.'),
    range:tr('Check range and unit.','Aralığı ve birimi kontrol et.','Bereich und Einheit prüfen.'),
    ORDER:tr('Check year order and design year.','Yıl sırasını ve tasarım yılını kontrol et.','Reihenfolge und Auslegungsjahr prüfen.'),
    unchanged:tr('No changes yet.','Henüz değişiklik yok.','Noch keine Änderungen.'),
    conflict:tr('Another revision is active. Your draft is kept. Save a copy or reload the last revision.','Başka bir sürüm etkin. Taslağın korundu. Kopyasını kaydet veya son sürümü aç.','Andere Revision aktiv. Entwurf bleibt erhalten. Kopie speichern oder neu laden.'),
    copy:tr('Invalid recovery file. Check the version and checksum.','Kurtarma dosyası geçersiz. Sürümü ve bütünlüğü denetle.','Ungültige Sicherung. Version und Prüfsumme prüfen.'),
    size:tr('1 MiB limit. Use the individual exports for larger projects.','Sınır 1 MiB. Büyük projeler için ayrı dışa aktarma seçeneklerini kullan.','Grenze 1 MiB. Große Projekte einzeln exportieren.'),
    limit:tr('Eight copies open. Export before restarting.','Sekiz kopya açık. Yeniden başlatmadan önce dışa aktar.','Acht Kopien offen. Vor Neustart exportieren.'),
    HORIZON:tr('Up to 200 years.','En çok 200 yıl.','Bis zu 200 Jahre.')
  }[code]||e.message;
  if(page==='dispatch')return network.error(code,k,why);
  if(page==='capacity')return assistant.error(code,k,why);
  const field=code==='ORDER'?'designYear':k;
  if(code==='plantLink')return message(tr('Review removal of the compost unit before changing its receiver.',
    'Alıcıyı değiştirmeden önce kompost ünitesini kaldırmayı incele.',
    'Vor dem Wechsel des Abnehmers die Entfernung der Kompostanlage prüfen.'),true);
  if(code==='buyerHistory')return message(tr('No contract in this project history has the same inputs. Reopen a copy with a buyer.',
    'Geçmişte aynı girdilere sahip sözleşme yok. Alıcılı proje kopyasını aç.',
    'Kein Vertrag mit gleichen Eingaben im Verlauf. Kopie mit Abnehmer öffnen.'),true);
  if(code==='plantYear')return message(tr('Remove the compost unit before changing the price year. Review costs and buyer prices in the new year.',
    'Fiyat yılını değiştirmeden önce kompost ünitesini kaldır. Gider ve alıcı fiyatlarını yeni yıl için gözden geçir.',
    'Vor dem Wechsel des Preisjahres die Kompostanlage entfernen und die Preise für das neue Jahr prüfen.'),true);
  if(page==='plant'&&plants.error(code,field,why))return;
  if(code==='tailLink')return message(tr('Remove the downstream link before changing the sorting gate, material names or order.',
    'Ayırma tesisini, malzeme adlarını veya sırasını değiştirmeden önce kalıntı bağlantısını kaldır.',
    'Vor Änderungen an Anlage, Stoffnamen oder Reihenfolge die Reststoffverknüpfung entfernen.'),true);
  if(page==='tail'&&tails.error(code,field,why))return;
  if(code==='flowGate')return message(tr('Keep the linked gate in sorting mode or first review removal of the line.','Bağlı tesisi ayırma modunda tut veya önce hattı kaldırmayı incele.','Verknüpfte Anlage im Sortierbetrieb lassen oder Linie zuerst entfernen.'),true);
  if(page==='flow'&&flows.error(code,field,why))return;
  if(page==='routes'&&routes.error(code,field,why))return;
  if(page==='joint'&&$('city-joint-'+field)){
    const input=$('city-joint-'+field);
    input.setAttribute('aria-invalid','true');
    input.focus();input.scrollIntoView({block:'center'});
    message(caption(field)+' · '+why,true);return;
  }
  if(page==='edit'&&names[field]){
    error=field;search='';step=groups.findIndex(g=>g[1].includes(field));draw(false);
    const input=$('city-'+field);input.setAttribute('aria-invalid','true');
    $('help-'+field).textContent=why;input.focus();
  }
  message((names[field]?label(field)+' · ':'')+why,true);
}
async function execute(fn){
  if(loading||busy)return;
  loading=true;root.setAttribute('aria-busy','true');root.inert=true;$('lang').disabled=true;
  message(tr('Checking inputs…','Girdiler kontrol ediliyor…','Eingaben werden geprüft…'));
  try{error='';await fn();}catch(e){root.inert=false;problem(e);}
  finally{root.inert=false;loading=false;root.setAttribute('aria-busy','false');$('lang').disabled=false;}
}
async function read(v){return apiDesk({op:'read',id:v.id,revision:v.revision});}
async function home(){
  if(page==='links')links.leave();
  if(page==='dispatch')network.leave();
  if(page==='capacity')assistant.leave();
  recent=(await apiDesk({op:'list'})).recent;page='home';preview=null;draw();
}
function select(s){
  if(page==='dispatch')network.leave();
  if(page==='capacity')assistant.leave();
  updates?.postMessage({id:s.view.doc.id,revision:s.view.doc.revision});
  if(preview?.from==='joint'&&current()&&s.view.doc.id===current().doc.id&&s.view.doc.revision===current().doc.revision+1){
    drafts.delete(versionId(current()));joint=null;
  }
  if(preview?.from==='plant')plants.clear(current());
  if(preview?.from==='tail')tails.clear(current());
  if(preview?.from==='flow')flows.clear(current());
  if(preview?.from==='routes')routes.clear(current());
  state=s;recent=s.recent;compare=null;preview=null;clearDraft();page='project';
  if(linked&&linked.id===s.view.doc.id&&linked.revision!==s.view.doc.revision){
    retireLinked();
  }
  draw();
}
async function begin(value){
  state=null;seed=await apiDesk({op:'seed',seed:value});
  raw={...seed.fields};note='';step=0;search='';page='edit';save();draw();
}
async function resume(){
  const d=saved();
  if(d.source){
    seed=null;
    try{state=await read(d.source);}
    catch(e){
      if(e.message!=='conflict')throw e;
      state=await apiDesk({op:'recover',...d.source});
    }
  }
  else {state=null;seed=await apiDesk({op:'resume',ticket:d.seed});}
  raw={...d.raw};note=d.note;step=d.step;mode=d.mode;goal=d.goal;page='edit';draw();
}
function cover(){
  const art=svg('svg',{viewBox:'0 0 360 180','aria-hidden':'true'});
  for(let i=0;i<9;i++){
    const x=10+39*i,y=117-10*i+13*Math.sin(i);
    art.append(svg('rect',{x,y,width:26,height:162-y,rx:5,fill:i===8?'#f0c378':'#58ae96'}));
  }
  art.append(svg('path',{d:'M 4 86 Q 90 25 155 70 T 353 16',stroke:'#ddf7e6','stroke-width':3,fill:'none'}));
  return art;
}
let school
async function enterAcademy(){
  if(!school){
    const link=el('link')
    link.rel='stylesheet';link.href='/academy.css'
    const loaded=new Promise((ok,fail)=>{link.onload=ok;link.onerror=()=>fail(Error('stylesheet'))})
    document.head.append(link)
    const [data]=await Promise.all([apiDesk({op:'academy',language:lang}),loaded])
    const demo=document.documentElement.dataset.p2Example
    const openPlant=demo?()=>execute(async()=>{
      if(saved())throw Error('conflict')
      const s=await read({id:demo,revision:2})
      if(s.view.doc.id!==demo||s.view.doc.revision!==2||saved()||page!=='academy')throw Error('conflict')
      select(s)
      await p2.enter(true)
    }):null
    school=acApp(data,{openPlant,download:async language=>(await apiDesk({op:'academy-file',language})).html})
  }
  page='academy';draw()
}
function academy(){
  const holder=ui('div','')
  root.append(holder)
  school.render(holder,lang)
}
function welcome(){
  const goals=row();
  for(const [value,text] of [['city',tr('Waste forecast','Atık tahmini','Abfallprognose')],['facility',tr('Compare facilities','Tesisleri karşılaştır','Anlagen vergleichen')]]){
    const b=btn('goal-'+value,text,()=>{goal=value;draw(false);});b.setAttribute('aria-pressed',String(goal===value));goals.append(b);
  }
  const intro=ui('section','desk-cover',ui('div','',el('span',tr('LOCAL PROJECTS','YEREL PROJELER','LOKALE PROJEKTE'),'eyebrow'),
    title(tr('Plan a city. Test a change.','Şehrini planla. Bir değişikliği dene.','Stadt planen. Änderung prüfen.')),
    p(tr('Review a forecast before saving a local copy. Your original file stays intact.','Yerel kopyayı kaydetmeden önce tahmini incele. Kaynak dosyan korunur.','Prognose prüfen und eine lokale Kopie speichern. Die Quelldatei bleibt erhalten.')),
    btn('blank',tr('Start a blank project','Boş proje başlat','Leeres Projekt starten'),()=>begin('blank'))),cover());
  const library=box(h(tr('What would you like to explore?','Neyi incelemek istersin?','Was möchten Sie untersuchen?')),goals,
    p(tr('Choose a synthetic example or use your own data.','Sentetik bir örnek seç veya kendi verini kullan.','Synthetisches Beispiel wählen oder eigene Daten verwenden.')));
  if(integrated&&typeof BroadcastChannel==='function')library.prepend(btn('web',
    tr('Open connected Web dashboard ↗','Bağlı Web panosunu aç ↗','Verknüpftes Web öffnen ↗'),openWeb,''));
  if(integrated)library.append(small(tr(
    'To ask about an investment, approve a city with a compost receiver, compare investments and calculate the report.',
    'Yatırım hakkında soru sormak için kompost alıcısı olan bir şehri onayla, yatırımları karşılaştır ve raporu hesapla.',
    'Für Fragen zur Investition eine Stadt mit Kompostabnehmer freigeben, Investitionen vergleichen und Bericht berechnen.')));
  const examples=row();
  for(const [k,text] of [['rural',tr('Village','Köy','Dorf')],['small',tr('Town','Kasaba','Kleinstadt')],['medium',tr('City','Şehir','Stadt')],['large',tr('Large city','Büyükşehir','Großstadt')],['metro',tr('Metropolis','Metropol','Metropole')]])
    examples.append(btn(k,text,()=>begin(k)));
  library.append(h(tr('Offline lessons','Çevrimdışı dersler','Offline-Lektionen')),
    small(tr('Trace a compost contract with three sets of synthetic terms. The exercise contains no project data.',
      'Aynı tesiste üç sentetik sözleşmeyi incele. Alıştırma proje verilerini içermez.',
      'Drei synthetische Verträge in derselben Anlage untersuchen. Die Übung enthält keine Projektdaten.')),
    btn('academy',tr('Open Academy','Akademiyi aç','Akademie öffnen'),enterAcademy,''),
    btn('workshop',tr('Download the compost workshop · HTML','Kompost atölyesini indir · HTML','Kompostwerkstatt laden · HTML'),async()=>{
      const {html}=await apiDesk({op:'workshop',language:lang});
      const link=el('a');
      link.download='OpenEnviro_Compost.html';
      link.href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
      document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      message(tr('Open the downloaded HTML file in your browser.','İndirdiğin HTML dosyasını tarayıcıda aç.','Die HTML-Datei im Browser öffnen.'));
    },''));
  library.append(examples,
    h(tr('From sorting to landfill','Ayırmadan depolamaya','Von der Sortierung zur Deponie')),
    small(tr('Explore 20 years of sorting, airspace and leachate in a synthetic city. Review before saving.',
      'Sentetik bir şehirde 20 yıllık ayırma, depolama hacmi ve sızıntı suyu sonuçlarını kaydetmeden incele.',
      '20 Jahre Sortierung, Deponievolumen und Sickerwasser in einer synthetischen Stadt vor dem Speichern prüfen.')),
    row(btn('network-example',tr('Explore 100 t/day','100 t/gün örneğini incele','100 t/Tag erkunden'),()=>{
      state=null;return stage({op:'tail-example'});
    }),btn('compost-example',tr('Follow compost to a buyer','Kompostu alıcıya kadar izle','Kompost bis zur Abnahme verfolgen'),()=>{
      state=null;return stage({op:'plant-example'});
    })));
  const input=el('input');input.type='file';input.id='city-file';input.accept='.openenviro,.json';
  library.append(ui('label','',tr('Archive V1–V9 or facility profile','V1–V9 arşivi veya tesis profili','Archiv V1–V9 oder Anlagenprofil'),input),
    small(tr('Up to 1 MiB. Only city data is copied from archives. Keep the original for other labs.','En çok 1 MiB. Arşivden yalnızca şehir kopyalanır. Diğer laboratuvarlar için orijinali sakla.','Bis 1 MiB. Nur Stadtdaten werden kopiert. Original für weitere Labore behalten.')),
    row(btn('import',tr('Check file','Dosyayı denetle','Datei prüfen'),async()=>{state=null;await stage({op:'import',data:await file('city-file',1048576)});},'')));
  const copy=el('input');copy.type='file';copy.id='city-copy-file';copy.accept='.oecity';
  library.append(ui('label','',tr('Recovery file (.oecity)','Kurtarma dosyası (.oecity)','Sicherungsdatei (.oecity)'),copy),
    small(tr('City, facility inputs and up to 20 changes. Recalculate studies after reopening.','Şehir, tesis girdileri ve en çok 20 değişiklik. Açtıktan sonra çalışmaları yeniden hesapla.','Stadt, Anlageneingaben und bis zu 20 Änderungen. Studien danach neu berechnen.')),
    row(btn('restore',tr('Review recovery','Kurtarmayı incele','Wiederherstellung prüfen'),async()=>{
      const data=await file('city-copy-file',1048576);state=null;await stage({op:'restore-copy',data});
    })));
  const rec=box(h(tr('This session','Bu oturum','Diese Sitzung')),p(tr('Export a file before closing the local server.','Yerel sunucuyu kapatmadan önce dosyanı dışa aktar.','Vor dem Beenden des lokalen Servers exportieren.')));
  if(saved())rec.append(btn('resume',tr('Resume tab draft','Sekme taslağına dön','Tab-Entwurf fortsetzen'),resume,'desk-entry'));
  recent.forEach((x,i)=>{
    const b=btn('recent-'+i,x.title,async()=>select(await read(x)),'desk-entry');
    b.append(small('r'+x.revision+' · '+number(x.summary.dailyGenerated)+' '+dt()+' · '+x.id));rec.append(b);
  });
  if(!recent.length)rec.append(small(tr('No saved copies yet.','Henüz kayıtlı kopya yok.','Noch keine Kopien.')));
  root.append(intro,ui('div','desk-columns',library,rec));
}
function drawFields(){
  const host=$('city-fields');host.replaceChildren();
  const query=search.toLocaleLowerCase(lang).trim(),doc=seed?.doc??current().doc;
  groups.forEach(([heading,keys],i)=>{
    if(!query&&mode===0&&step!==i)return;
    const items=keys.filter(k=>[label(k),k,unit(k)].join(' ').toLocaleLowerCase(lang).includes(query));
    if(!items.length)return;
    const grid=ui('div','desk-fields');
    for(const k of items){
      const spec=doc.parameters[k],v=el('input');v.id='city-'+k;v.maxLength=spec?256:120;
      if(spec)v.inputMode='decimal';
      v.value=k==='note'?note:raw[k];
      const src=doc.sources.find(x=>x.id===spec?.sourceId);
      const hint=names[k].length>=7?tr(...names[k].slice(4)):k.includes('Growth')?tr('Enter 2 for 2% per year.','Yılda %2 için 2 gir.','2 für 2 % pro Jahr eingeben.'):k==='note'?tr('Required for new or changed numbers.','Yeni veya değişen sayılar için gerekli.','Pflicht bei neuen oder geänderten Zahlen.'):'';
      const aid=small(hint);aid.id='help-'+k;v.setAttribute('aria-describedby',aid.id);
      const source=small(''),update=()=>{
        if(spec)source.textContent=v.value.trim()===''?tr('Missing','Eksik','Fehlt'):v.value!==(seed?.fields??current().fields)[k]?tr('Draft','Taslak','Entwurf'):(src?.kind+' · '+src?.title);
      };
      v.oninput=()=>{if(k==='note')note=v.value;else raw[k]=v.value;update();save();v.removeAttribute('aria-invalid');aid.textContent=hint;};
      update();
      const lab=ui('label','',label(k),el('span',unit(k),'desk-unit'),v,aid,source);
      if(mode===2&&spec)lab.append(small(k+' · '+(src?.id??'—')));
      grid.append(lab);
    }
    host.append(el('h3',(i+1)+' / 4   '+tr(...heading),'desk-field-group'),grid);
  });
  if(!host.childElementCount)host.append(p(tr('No matching field.','Eşleşen alan yok.','Kein passendes Feld.')));
}
function editor(){
  const toolbar=row();
  [tr('Guided','Rehberli','Geführt'),tr('Project','Proje','Projekt'),tr('Expert','Uzman','Experte')].forEach((text,i)=>{
    const b=btn('mode-'+i,text,()=>{mode=i;search='';save();draw(false);});b.setAttribute('aria-pressed',String(mode===i));toolbar.append(b);
  });
  const find=el('input');find.type='search';find.id='city-search';find.value=search;find.oninput=()=>{search=find.value;drawFields();};
  const host=el('div');host.id='city-fields';
  const form=box(toolbar,ui('label','',tr('Find a field','Alan ara','Feld suchen'),find),host);
  const actions=row();actions.classList.add('desk-controls');
  const advance=i=>()=>{step=i;search='';save();draw();};
  if(mode===0&&step>0)actions.append(btn('back',tr('Back','Geri','Zurück'),advance(step-1)));
  if(mode===0&&step<3)actions.append(btn('next',tr('Next','İleri','Weiter'),advance(step+1),''));
  actions.append(btn('preview',tr('Review changes','Farkları incele','Änderungen prüfen'),()=>stage(seed?{op:'start',ticket:seed.ticket,fields:raw,note}:{op:'edit',...key(),fields:raw,note}),mode===0&&step<3?'secondary':''));
  actions.append(btn('discard',tr('Discard draft','Taslağı sil','Entwurf verwerfen'),()=>{clearDraft();if(state)select(state);else return home();}));
  if(state)actions.append(btn('branch',tr('Save edits as a variant','Değişiklikleri varyant olarak kaydet','Als Variante speichern'),()=>stage({op:'branch',...key(),fields:raw,note})));
  form.append(actions);
  const side=box(h(tr('Before saving','Kaydetmeden önce','Vor dem Speichern')),
    p(tr('Enter 0 explicitly. Use a decimal point or comma without thousands separators.','Sıfır için 0 yaz. Binlik ayırıcı kullanma. Ondalık nokta veya virgül kullanabilirsin.','Null als 0 eingeben. Dezimalpunkt oder Komma ohne Tausendertrennzeichen verwenden.')),
    p(tr('A local copy is created only after your approval.','Yerel kayıt ancak onay verdiğinde değişir.','Die lokale Kopie ändert sich erst nach Ihrer Bestätigung.')));
  if(mode===2)side.append(small((seed?.doc??current().doc).model.fingerprint));
  if(state)side.append(p(tr('Last saved revision','Son kayıtlı sürüm','Letzte gespeicherte Revision')),metrics(current()));
  root.append(title(raw.title||tr('New city','Yeni şehir','Neue Stadt')),ui('div','desk-columns',form,side));drawFields();
}
function pair(k,v){return ui('div','desk-kpi',el('span',k),el('strong',v));}
function chart(v){
  const a=v.series,max=Math.max(1,...a.map(r=>r[1]));
  const description=tr('Generated mass and landfill','Oluşan atık ve depolama','Abfall und Deponie')+' · '+yr();
  const g=svg('svg',{viewBox:'0 0 400 146',role:'img','aria-label':description,class:'desk-chart'});
  for(const y of [12,72,132])g.append(svg('line',{x1:4,x2:396,y1:y,y2:y,stroke:'#46716e','stroke-dasharray':'4 5'}));
  const width=392/a.length;
  a.forEach((r,i)=>{
    for(const [j,color] of [[1,'#7bd5ae'],[2,'#f6bf74']]){
      const n=r[j]/max*120;
      const rect=svg('rect',{x:4+i*width,y:132-n,width:width*.82,height:n,fill:color,rx:Math.min(width*.1,2)});
      rect.append(svg('title',{},r[0]+' · '+number(r[j])+' '+yr()));g.append(rect);
    }
  });
  return ui('div','',g,ui('div','desk-caption',el('span',String(a[0][0])),el('span',String(a[a.length-1][0]))),
    ui('div','desk-legend',el('span',tr('Total','Toplam','Gesamt')+' · '+yr()),el('span',tr('Landfill','Depolama','Deponie'))));
}
function metrics(v,prior){
  const x=v.row,a=ui('div','desk-area desk-dark',el('span',x.year+'   /   '+tr('GENERATED','OLUŞAN ATIK','AUFKOMMEN'),'eyebrow'));
  const total=el('div',number(x.dailyGenerated)+' '+dt(),'desk-metric');total.id='city-output';a.append(total);
  if(prior){
    const delta=x.dailyGenerated-prior.row.dailyGenerated;
    a.append(el('div',(delta>0?'+':'')+number(delta)+' '+dt()+' · '+prior.doc.title+' r'+prior.doc.revision,'desk-delta'));
  }
  a.append(chart(v),pair(tr('Generated','Toplam atık','Gesamt'),number(x.annualGenerated)+' '+yr()),
    pair(label('recyclingFraction'),number(x.annualRecycled)+' '+yr()),
    pair(tr('Compost feed','Kompost girdisi','Komposteinsatz'),number(x.dailyCompostFeed)+' '+dt()),
    pair(tr('Landfill','Depolama','Deponie'),number(x.annualLandfill)+' '+yr()),
    pair(label('basePopulation'),number(x.population)));
  return a;
}
const facilityMeta={
  directCapacity:['Direct capacity','Doğrudan depolama kapasitesi','Direktkapazität','t/d'],
  sortCapacity:['Sorting capacity','Ayırma kapasitesi','Sortierkapazität','t/d'],
  directCapital:['Direct investment','Depolama yatırımı','Direktinvestition','EUR'],
  sortCapital:['Sorting investment','Ayırma yatırımı','Sortierinvestition','EUR'],
  directFixed:['Direct fixed cost','Depolama sabit gideri','Fixkosten Deponie','EUR/a'],
  sortFixed:['Sorting fixed cost','Ayırma sabit gideri','Fixkosten Sortierung','EUR/a'],
  directVariable:['Direct variable cost','Depolama birim gideri','Variable Kosten Deponie','EUR/t'],
  sortVariable:['Sorting variable cost','Ayırma birim gideri','Variable Kosten Sortierung','EUR/t'],
  directKm:['Direct haul','Depolama mesafesi','Direktstrecke','km'],
  sortKm:['Haul to sorting','Ayırma mesafesi','Sortierstrecke','km'],
  freight:['Freight rate','Taşıma bedeli','Frachttarif','EUR/(t·km)'],
  yield:['Sorting yield','Ayırma verimi','Sortierausbeute','%'],
  price:['Product price','Ürün satış fiyatı','Produktpreis','EUR/t'],
  budget:['Investment ceiling','Yatırım sınırı','Investitionsgrenze','EUR'],
  landfill:['Total landfill limit','Toplam depolama sınırı','Deponiegrenze','t/d'],
  years:['Cost horizon','Maliyet dönemi','Kostenzeitraum','a'],
  discount:['Real discount rate','Reel iskonto oranı','Realer Diskontsatz','%'],
  source:['Facility data source','Tesis verilerinin kaynağı','Quelle der Anlagendaten']
};
const jointKeys=Object.keys(facilityMeta);
const cityKeys=['basePopulation','baseWasteRate','annualPopulationGrowth','annualWasteRateGrowth','designYear','daysInYear','note'];
const caption=k=>facilityMeta[k]?tr(...facilityMeta[k].slice(0,3)):label(k);
const symbol=k=>facilityMeta[k]?(facilityMeta[k][3]==='t/d'?dt():facilityMeta[k][3]??''):unit(k);
const provenance=kind=>kind==='synthetic'?tr('Synthetic example','Sentetik örnek','Synthetisches Beispiel'):tr('User declaration','Kullanıcı beyanı','Eigene Angaben');
let joint=null;
const drafts=new Map();
const versionId=v=>v.doc.id+'@'+v.doc.revision;
function beginJoint(v){
  const id=versionId(v);
  joint=drafts.get(id)??Object.fromEntries([...cityKeys,...jointKeys].map(k=>
    [k,v.fields[k]??v.facility?.raw[k]??(k==='source'?v.facility?.source:'')??'']));
  page='joint';draw();
}
function jointEditor(){
  const v=current(),id=versionId(v);
  const heading=title(tr('City and facility inputs','Şehir ve tesis girdileri','Stadt- und Anlagendaten'));
  root.append(btn('back',tr('Back to project','Projeye dön','Zum Projekt'),()=>{page='project';draw();}),
    heading,small(short(v.doc)));
  const panel=(name,keys)=>{
    const area=box(h(name)),form=ui('div','joint-grid');
    for(const k of keys){
      const e=el('input'),text=k==='note'||k==='source';
      e.id='city-joint-'+k;e.type='text';e.inputMode=text?'text':'decimal';
      e.maxLength=text?(k==='source'?200:120):256;
      e.value=joint[k];e.autocomplete='off';e.required=k!=='note';
      e.setAttribute('aria-describedby','city-message');
      e.oninput=()=>{
        joint[k]=e.value;drafts.set(id,joint);
        e.removeAttribute('aria-invalid');message('');
      };
      const field=ui('label',text?'joint-wide':'',caption(k)+(symbol(k)?' · '+symbol(k):''),e);
      if(k==='note')field.append(small(tr('Required for city changes.','Şehir değişirse gerekli.','Bei Stadtänderungen erforderlich.')));
      form.append(field);
    }
    area.append(form);return area;
  };
  const feed=panel(tr('1   City demand','1   Şehir yükü','1   Abfallaufkommen'),cityKeys);
  const sites=panel(tr('2   Two destinations','2   İki hedef','2   Zwei Ziele'),jointKeys.slice(0,10));
  const prices=panel(tr('3   Limits and costs','3   Sınırlar ve maliyetler','3   Grenzen und Kosten'),jointKeys.slice(10));
  const summary=box(h(provenance(v.facility?.kind)),
    p(tr('Enter a period or comma for decimals. Do not group thousands. Enter zero explicitly.',
      'Ondalık için nokta veya virgül kullan. Binlik ayırıcı ekleme. Sıfır değerlerini yaz.',
      'Punkt oder Komma als Dezimalzeichen. Keine Tausendertrennung. Null ausdrücklich eingeben.')),
    p(tr('The design day uses all generated waste. The city recycling and compost shares are a separate balance.',
      'Tasarım gününde oluşan atığın tamamı kullanılır. Şehrin geri dönüşüm ve kompost payları ayrı bir dengedir.',
      'Grundlage ist das gesamte Tagesaufkommen. Recycling und Kompostierung der Stadt sind eine eigene Bilanz.')),
    pair(tr('Approved load','Onaylı yük','Freigegebene Menge'),number(v.row.dailyGenerated)+' '+dt()),
    small(tr('Capacity must be positive. Yield and discount are 0–100%. Choose 1–100 whole cost years.',
      'Kapasite pozitif olmalı. Verim ve iskonto %0–100, maliyet dönemi 1–100 tam yıl.',
      'Positive Kapazität. Ausbeute und Diskontsatz 0–100 %. Kostenzeitraum 1–100 volle Jahre.')));
  const action=btn('joint-preview',tr('Review both changes','İki bölümü birlikte incele','Beide Bereiche prüfen'),()=>{
    const fields={...v.fields};
    for(const k of cityKeys)if(k!=='note')fields[k]=joint[k];
    return stage({op:'joint',...key(),fields,note:joint.note,source:joint.source,
      raw:Object.fromEntries(jointKeys.slice(0,-1).map(k=>[k,joint[k]]))});
  },'');
  const cancel=btn('joint-discard',tr('Discard draft','Taslağı sil','Entwurf verwerfen'),()=>{
    drafts.delete(id);joint=null;page='project';draw();
  });
  root.append(ui('div','desk-columns',ui('div','',feed,sites),ui('div','',summary,prices)),
    ui('div','desk-row desk-controls',action,cancel));
}
function facilityDiff(v,prior){
  const boxEl=box(h(tr('Facility changes','Tesis değişiklikleri','Anlagenänderungen')));
  const a=v.facility,b=prior?.facility;
  if(!a)return null;
  const before={...b?.raw,source:b?.source},after={...a.raw,source:a.source};
  for(const k of jointKeys)if(after[k]!==before[k])
    boxEl.append(pair(caption(k),(before[k]??'—')+' → '+after[k]+' '+symbol(k)));
  if(v.screen?.plan&&prior?.screen?.plan){
    const sameBasis=v.row.year===prior.row.year&&['discount','years'].every(k=>Number(a.raw[k])===Number(b.raw[k]))&&v.fields.daysInYear===prior.fields.daysInYear;
    const delta=v.screen.plan.cost-prior.screen.plan.cost;
    if(sameBasis)boxEl.append(pair(tr('Change in present cost','Bugünkü maliyet farkı','Änderung des Kostenbarwerts'),(delta>0?'+':'')+number(delta)+' EUR'));
    else boxEl.append(p(tr('Different periods, price years or discounts. Compare costs separately.',
      'Dönem, fiyat yılı veya iskonto farklı. Maliyetleri ayrı değerlendir.',
      'Andere Zeitbasis, Preisjahre oder Zinssätze. Kosten getrennt prüfen.')));
  }
  return boxEl.children.length>1?boxEl:null;
}
function statusName(status){
  return ({
    ok:tr('Within limits','Sınırlar içinde','Zulässig'),
    capacity:tr('Capacity exceeded','Kapasite aşıldı','Kapazität überschritten'),
    budget:caption('budget'),landfill:caption('landfill'),
    empty:tr('No feed','Girdi yok','Kein Zulauf'),
    over:tr('Over limit','Sınır aşıldı','Grenze überschritten'),
    outside:tr('Outside model range','Model aralığı dışında','Außerhalb des Modells')
  })[status]??status;
}
function csvStudy(v,annual){
  const study=v.screen.study;
  const columns=annual?
    ['year','feed_t_d','direct_t_d','sorting_t_d','product_t_d','landfill_t_d','direct_margin_t_d','sorting_margin_t_d','landfill_margin_t_d','status','limits']:
    ['direct_pct','sorting_pct','status','direct_t_d','sorting_t_d','product_t_d','landfill_t_d','capex_eur','opex_eur_a','sales_eur_a','npc_eur','selected'];
  const rows=annual?study.years.map(r=>[r.year,r.load,r.direct,r.sorting,r.product,r.landfill,r.directMargin,r.sortMargin,r.exitMargin,r.status,r.limits.join('|')]):
    study.options.map(r=>[r.directLots*5,r.sortLots*5,r.status,r.direct,r.sorting,r.product,r.landfill,r.capex,r.opex,r.sales,r.cost,Number(r.directLots===study.chosen)]);
  const meta=['revision','design_year','cost_years','discount_pct','city_sha256','profile_sha256'];
  const raw=[columns.concat(meta),...rows.map(r=>r.concat(v.doc.revision,v.row.year,Number(v.facility.raw.years),Number(v.facility.raw.discount),v.archiveHash,v.screen.profileHash))];
  const link=el('a');link.download=annual?'OpenEnviro_Capacity.csv':'OpenEnviro_Allocations.csv';
  link.href=URL.createObjectURL(new Blob([raw.map(r=>r.join(',')).join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}));
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),30000);message('');
}
function capacityPanel(v,approved){
  const {options,years,chosen,firstLimit}=v.screen.study;
  const panel=box(h(tr('Where can the waste go?','Atık nereye gidebilir?','Wohin mit dem Abfall?')));
  panel.id='city-capacity';
  const feasible=options.filter(x=>x.status==='ok');
  const summary=ui('div','joint-summary');
  summary.append(pair(tr('Feasible splits','Uygun dağılım','Zulässige Varianten'),feasible.length+' / 21'));
  const tally=new Map();
  for(const o of options)if(o.status!=='ok')tally.set(o.status,(tally.get(o.status)??0)+1);
  for(const [code,count] of tally)summary.append(pair(statusName(code),String(count)));
  panel.append(summary,small(tr('First blocking condition for each split. The lowest present cost uses constant design-day flows and sales at the stated price.',
    'Her dağılımın ilk engeli gösterilir. En düşük bugünkü maliyet, sabit tasarım günü yükü ve beyan edilen satış fiyatıyla hesaplanır.',
    'Erster Ablehnungsgrund je Aufteilung. Niedrigster Kostenbarwert bei konstanten Auslegungsmengen und angegebenem Verkaufspreis.')));
  if(chosen!==null){
    const o=options[chosen];
    const bar=svg('svg',{viewBox:'0 0 400 19','aria-hidden':'true',class:'joint-bar'});
    bar.append(svg('rect',{width:400,height:19,rx:5,fill:'#9cbcbc'}),svg('rect',{width:chosen*20,height:19,rx:4,fill:'#136451'}));
    panel.append(bar,ui('div','desk-caption',
      el('strong',tr('Direct','Doğrudan','Direkt')+' '+chosen*5+'%'),
      el('strong',tr('Sorting','Ayırma','Sortierung')+' '+o.sortLots*5+'%')));
    for(const [name,value,u] of [
      [tr('Product','Ürün','Produkt'),o.product,dt()],
      [tr('Operating cost','İşletme gideri','Betriebskosten'),o.opex,'EUR/a'],
      [tr('Product sales','Ürün satışı','Produktumsatz'),o.sales,'EUR/a']
    ])panel.append(pair(name,number(value)+' '+u));
    const first=years.find(r=>r.year===firstLimit);
    const unknown=years.filter(r=>r.status==='outside');
    const note=ui('div',first||unknown.length?'desk-warning':'desk-changes');
    note.id='city-first-limit';
    note.append(el('strong',first?tr('First limit exceeded','İlk sınır aşımı','Erste Überschreitung')+' · '+first.year:
      tr('No overload in covered years','Kapsanan yıllarda aşım yok','Keine Überlastung in den geprüften Jahren')));
    if(first)for(const k of first.limits){
      const margin=first[{directCapacity:'directMargin',sortCapacity:'sortMargin',landfill:'exitMargin'}[k]];
      note.append(pair(caption(k),'+'+number(-margin)+' '+dt()));
    }
    if(unknown.length)note.append(p(statusName('outside')+' · '+unknown.map(x=>x.year).join(', ')));
    panel.append(h(tr('Capacity over time','Yıllara göre kapasite','Kapazität im Zeitverlauf')),note,
      p(tr('Same split each year. Negative margins show extra capacity needed. This demand check does not update costs or approve a plan.',
        'Dağılım her yıl sabit. Eksi marjlar ek kapasite ihtiyacıdır. Bu yük kontrolü maliyetleri güncellemez veya plan onaylamaz.',
        'Gleiche Anteile pro Jahr. Negative Reserven zeigen Zusatzbedarf. Diese Lastprüfung ändert keine Kosten und erteilt keine Freigabe.')));
    const trend=svg('svg',{viewBox:'0 0 400 100',role:'img','aria-label':tr('Annual daily load','Yıllık günlük yük','Tageslast nach Jahr')});
    trend.classList.add('joint-trend');
    const peak=Math.max(...years.map(r=>r.load)),w=400/years.length;
    years.forEach((r,i)=>{
      const height=94*(r.load/peak);
      const mark=svg('rect',{x:w*i,y:98-height,width:w*.82,height,fill:r.status==='over'?'#be541d':r.status==='outside'?'#6d737a':'#167b65'});
      mark.append(svg('title',{},r.year+' · '+number(r.load)+' '+dt()+' · '+statusName(r.status)));trend.append(mark);
    });
    panel.append(trend,ui('div','desk-caption',small(String(years[0].year)),small(tr('Peak','Zirve','Spitze')+' '+number(peak)+' '+dt()),small(String(years.at(-1).year))));
    const annual=ui('details','',el('summary',tr('Annual margins','Yıllık marjlar','Jährliche Reserven')+' · '+dt()));
    annual.append(makeTable([unit('designYear'),tr('Load','Yük','Last'),tr('Direct','Doğrudan','Direkt'),tr('Sorting','Ayırma','Sortieren'),tr('Landfill','Depolama','Deponie'),tr('Status','Durum','Status')],
      years.map(r=>[String(r.year),...['load','directMargin','sortMargin','exitMargin'].map(k=>number(r[k])),statusName(r.status)])));
    panel.append(annual);
  }
  const table=ui('details','',el('summary',tr('All 21 splits','21 dağılımın tamamı','Alle 21 Varianten')));
  table.append(makeTable([tr('Sorting','Ayırma','Sortieren'),'CAPEX · EUR','OPEX · EUR/a',tr('Sales','Satış','Erlös')+' · EUR/a',tr('Present cost','Bugünkü maliyet','Barwert')+' · EUR',tr('Status','Durum','Status')],
    options.map(o=>[o.sortLots*5+'%',...['capex','opex','sales','cost'].map(k=>o.status==='ok'?number(o[k]):'—'),statusName(o.status)])));
  panel.append(table);
  if(approved){
    const buttons=row(btn('splits-csv',tr('Splits CSV','Dağılım CSV','Varianten CSV'),()=>csvStudy(v,false)));
    if(years.length)buttons.append(btn('years-csv',tr('Capacity CSV','Kapasite CSV','Kapazität CSV'),()=>csvStudy(v,true)));
    panel.append(buttons);
  }
  return panel;
}


function facility(v,approved=false){
  if(!v.facility)return null;
  const a=box(h(tr('Facility screening','Tesis ön incelemesi','Anlagenvergleich')),
    small(provenance(v.facility.kind)+' · '+v.facility.source),p(tr('21 allocations of design-day waste. Separate from the city allocation.','Tasarım günü için 21 dağılım. Şehir dağılımından ayrı hesaplanır.','21 Aufteilungen am Auslegungstag. Getrennt von der Stadtbilanz.')));
  const plan=v.screen?.plan;
  if(v.series.length!==Number(v.facility.raw.years))a.append(el('p',tr('Screening years / city years','Ön inceleme yılı / şehir dönemi','Prüfjahre / Stadtjahre')+' · '+v.facility.raw.years+' / '+v.series.length,'desk-warning'));
  if(plan)a.append(pair(tr('Lowest present cost','En düşük bugünkü maliyet','Niedrigster Kostenbarwert'),number(plan.cost)+' EUR'),
    pair('CAPEX',number(plan.capex)+' EUR'),pair(tr('Feed','Girdi','Zulauf'),number(plan.wet.input)+' '+dt()),
    pair(tr('To landfill','Depolamaya giden','Zur Deponie'),number(plan.wet.landfill)+' '+dt()));
  else a.append(p(v.screen?tr('No feasible split.','Uygun dağılım yok.','Keine zulässige Aufteilung.'):tr('Outside the screening range.','Ön inceleme aralığı dışında.','Außerhalb des Prüfbereichs.')));
  const sizes=ui('details','',el('summary',tr('Facility inputs','Tesis girdileri','Anlagendaten')));
  const units={directCapacity:dt(),sortCapacity:dt(),directCapital:'EUR',sortCapital:'EUR',directFixed:'EUR/a',sortFixed:'EUR/a',
    directVariable:'EUR/t',sortVariable:'EUR/t',directKm:'km',sortKm:'km',freight:'EUR/(t·km)',yield:'%',price:'EUR/t',budget:'EUR',landfill:dt(),years:'a',discount:'%'};
  for(const [k,value] of Object.entries(v.facility.raw))sizes.append(pair(caption(k),value+' '+units[k]));
  a.append(sizes);return v.screen?ui('div','',a,capacityPanel(v,approved)):a;
}
function changes(v,prior){
  const summary=box(h(tr('Review inputs','Girdileri incele','Eingaben prüfen')));
  summary.append(small(short(v.doc)));
  if(prior&&prior.row.year!==v.row.year)summary.append(el('p',tr('Different design years','Tasarım yılları farklı','Unterschiedliche Auslegungsjahre')+' · '+prior.row.year+' → '+v.row.year,'desk-warning'));
  for(const [k,value] of Object.entries(v.fields)){
    if(prior&&value===prior.fields[k])continue;
    summary.append(pair(label(k),(prior?prior.fields[k]+' → ':'')+value+' '+unit(k)));
  }
  const details=ui('details','',el('summary',tr('Sources and model','Kaynaklar ve model','Quellen und Modell')));
  details.append(small(v.doc.model.id+' · '+v.doc.model.fingerprint),small('SHA-256 · '+v.archiveHash));
  for(const s of v.doc.sources)details.append(p(s.kind+' · '+s.title),small([s.geography,s.period,s.note].filter(Boolean).join(' · ')));
  details.append(pair(tr('Computed','Hesaplanan','Berechnet'),v.modelRun.executed.join(', ')||'—'),
    pair(tr('Reused in preview','Önizlemede kullanılan','In Vorschau übernommen'),v.modelRun.reused.join(', ')||'—'));
  const annual=ui('details','',el('summary',tr('Annual series','Yıllık tablo','Jahreswerte')));
  annual.append(makeTable([unit('designYear'),tr('Generated','Oluşan','Gesamt')+' · '+yr(),tr('Landfill','Depolama','Deponie')+' · '+yr()],v.series.map(([y,a,b])=>[String(y),number(a),number(b)])));
  summary.append(details,annual);return summary;
}
async function stage(query){
  const result=await apiDesk(query);preview={...result,from:page};page='preview';draw();
}
function review(){
  const v=preview.view,prior=current();
  const action=box(h(tr('Local preview','Yerel önizleme','Lokale Vorschau')),p(tr('Check the values. Approval saves only a session copy.','Değerleri incele. Onay sadece oturum kopyasını kaydeder.','Werte prüfen. Die Freigabe speichert nur eine Sitzungskopie.')));
  if(preview.parent)action.append(small(tr('Source','Kaynak','Quelle')+' · '+short(preview.parent)));
  if(preview.parent?.fileSha256)action.append(small('SHA-256 · '+preview.parent.fileSha256),p(tr('Only the shared city is carried over from an archive.','Arşivden yalnızca ortak şehir aktarılır.','Aus dem Archiv wird nur die Stadt übernommen.')));
  if(preview.parent?.copySha256){
    const x=preview.parent;
    action.append(small('SHA-256 · '+x.copySha256),p(tr('Undo / redo','Geri al / yinele','Rückgängig / wiederholen')+' · '+x.undo+' / '+x.redo));
    if(x.id!==v.doc.id)action.append(p(tr('Already open. Restore to a new ID.','Proje açık. Yeni kimlikle kurtarılacak.','Bereits geöffnet. Neue Kennung wird vergeben.')));
  }
  if(preview.evidence)action.append(historyPlan(preview.evidence));
  if(preview.yearCase){
    action.append(h(prior.linkContext.year+' → '+v.linkContext.year),p(tr(
      'The original stays intact. Only network inputs are copied into a draft. Confirm the new year separately.',
      'Özgün proje korunur. Ağ girdileri taslak olarak kopyalanır. Yeni yılın tahsisini ayrıca onaylaman gerekir.',
      'Das Original bleibt erhalten. Netzeingaben werden als Entwurf kopiert. Das neue Jahr separat bestätigen.')))
  }
  action.append(row(btn('approve',tr('Save local copy','Yerel kopyayı kaydet','Lokale Kopie speichern'),async()=>{
    const source=preview.yearCase?prior.links:null
    const result=await apiDesk({op:'commit',ticket:preview.ticket,confirm:true})
    select(result)
    if(source)board.openScenario(source)
  },''),btn('cancel',tr('Cancel','İptal','Abbrechen'),async()=>{
    await apiDesk({op:'cancel',ticket:preview.ticket});page=preview.from;preview=null;draw();
  })));
  const left=ui('div','',action,changes(v,prior)),right=ui('div','',metrics(v,prior));
  if(v.facility){
    right.append(facility(v));
    const changes=facilityDiff(v,prior);
    if(changes)left.append(changes);
  }
  root.append(title(v.doc.title));
  if(v.flow||prior?.flow)root.append(action);
  conversion(v,prior,false);
  if(v.routing)root.append(routes.result(v,prior,false));
  root.append(ui('div','desk-columns',left,right));
}
function downloadCity(profile){
  const v=current(),raw=profile?v.profile:Uint8Array.from(atob(v.archive),c=>c.charCodeAt(0));
  const url=URL.createObjectURL(new Blob([raw],{type:profile?'application/json':'application/octet-stream'}));
  const a=el('a');a.href=url;a.download=profile?'OpenEnviro_City.oeprofile.json':'OpenEnviro_City.openenviro';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);message('');
}
function historyPlan(e){
  return ui('div','desk-changes',tr('Historical study reference. Recalculate this variant.','Geçmiş çalışma kaydı. Bu varyantı yeniden hesapla.','Historische Studie. Variante neu berechnen.'),
    pair(e.plan,number(e.npc)+' EUR'),small(e.binding));
}
function conversion(v,prior,approved){
  root.append(plants.result(v,prior,approved));
  if(v.plant)root.append(h(tr('Comparison · before composting','Karşılaştırma · kompost öncesi','Vergleich · vor der Kompostierung')),
    small(tr('The following alternatives share the same input. Compare their costs separately.',
      'Aşağıdaki seçenekler aynı atığı kullanır. Maliyetlerini ayrı karşılaştır.',
      'Die folgenden Varianten verwenden denselben Input. Kosten getrennt vergleichen.')));
  root.append(tails.result(v,prior,approved),flows.result(v,prior,approved));
}
// Read the current owner's calculated years without editing its design year.
const modes=new Map();
const browseYears=new Map()
function engineering(v){
  const ctx=v.linkContext,calendarRows=calendar(v),slot=versionId(v)
  const yearLabel=tr('View year','Görünüm yılı','Ansichtsjahr')
  const design=tr('Design year','Tasarım yılı','Auslegungsjahr')
  const picker=ui('select','')
  picker.id='eng-year'
  const text=tr('Engineering workspace','Mühendislik çalışma alanı','Technischer Arbeitsbereich')
  const rows=ui('div','eng-grid'),details=ui('div','eng-details'),alerts=ui('div','eng-alerts')
  const timeline=ui('div','eng-calendar'),reset=ui('button','secondary',design+' · '+ctx.year)
  reset.type='button';reset.id='eng-design'
  for(const r of calendarRows)picker.add(new Option(String(r.year),String(r.year)))
  picker.value=String(browseYears.get(slot)??ctx.year)
  if(picker.selectedIndex<0)picker.value=String(ctx.year)
  timeline.append(ui('label','',yearLabel,picker),reset)
  const head=ui('section','eng-work',
    ui('div','eng-title',h(text),timeline),rows,alerts,details)
  head.id='city-engineering'
  const foot=small('')
  foot.id='eng-context'
  alerts.id='eng-alerts';alerts.role='status'
  const steps=ui('div','eng-steps'),handover=ui('div','eng-next')
  steps.id='eng-steps';handover.id='eng-next'
  const options=ui('div','eng-modes')
  options.role='group';options.setAttribute('aria-label',text)
  for(const [kind,name] of [['guide',tr('Guide','Başlangıç','Einstieg')],['project',tr('Project','Proje','Projekt')],['expert',tr('Expert','Uzman','Experte')]]){
    const b=ui('button','secondary',name)
    b.id='eng-mode-'+kind;b.type='button'
    b.onclick=()=>{
      modes.set(v.doc.id,kind)
      if(modes.size>32)modes.delete(modes.keys().next().value)
      refresh()
    }
    options.append(b)
  }
  head.querySelector('.eng-title h2').after(options)
  rows.before(steps)
  head.append(handover,foot)
  const more=ui('div','eng-tools')
  for(const id of ['capacity-assistant','dispatch','impact','split','investment']){
    const action=$(id==='investment'||id==='split'?'desk-'+id:'city-'+id)
    if(action)more.append(action)
  }
  head.append(more)
  function shortcut(target,id,...parts){
    const b=ui('button','secondary',...parts)
    b.type='button';b.id='eng-'+id;b.disabled=target.disabled
    b.onclick=()=>{if(current()===v&&target.isConnected)target.click()}
    return b
  }
  const draft=board.draft(),data=allocation(v,draft)
  const names={
    edit:tr('City generation','Şehir üretimi','Stadtaufkommen'),route:tr('Routing','Yönlendirme','Verteilung'),
    flow:tr('Sorting feed','Ayırma beslemesi','Sortierzulauf'),tail:tr('Residual intake','Bakiye alımı','Reststoffannahme'),
    plant:tr('Compost feed','Kompost beslemesi','Kompostzulauf'),board:tr('Facility network','Tesis ağı','Anlagennetz')
  }
  const labels={
    review:tr('Check limits','Sınırları incele','Grenzen prüfen'),
    bypass:tr('Bypass','İşlem dışı','Bypass'),
    unresolved:tr('Unresolved','Belirsiz','Ungeklärt'),
    overflow:tr('Overflow','Taşma','Überlauf')
  }
  const mass=value=>Number.isFinite(value)?number(value)+' '+yr():'—'
  const source=(raw,value)=>!raw?tr('No study','Çalışma yok','Keine Studie'):
    value===null?tr('Year unavailable','Bu yıl yok','Jahr fehlt'):provenance(raw.kind)
  function navigateStudies(r,networkStatus){
    const selected=modes.get(v.doc.id)??'project'
    head.dataset.mode=selected
    for(const button of options.children)button.setAttribute('aria-pressed',String(button.id==='eng-mode-'+selected))
    steps.replaceChildren()
    if(selected==='project')return
    if(selected==='guide'){
      const list=ui('div','eng-guide')
      for(const [i,[target,name,detail]] of [
        ['edit',tr('Check inputs','Girdileri kontrol et','Eingaben prüfen'),ctx.year+' · '+ctx.days+tr(' days',' gün',' Tage')],
        ['board',tr('Assign flows','Akışları bağla','Ströme zuordnen'),networkStatus],
        ['backup',tr('Save revision','Sürümü kaydet','Revision sichern'),tr('Approved inputs only','Yalnız onaylı girdiler','Nur bestätigte Eingaben')]
      ].entries()){
        const control=$('city-'+target)
        if(control)list.append(shortcut(control,'step-'+target,ui('strong','',(i+1)+' · '+name+' ↗'),small(detail)))
      }
      steps.append(list)
      return
    }
    const sourceLabel=tr('Input sources','Girdi kaynakları','Eingabequellen')
    const group=ui('details','eng-sources',ui('summary','',sourceLabel+' · '+v.doc.id+' · r'+ctx.revision))
    for(const [field,input] of Object.entries(v.doc.parameters)){
      const src=v.doc.sources.find(x=>x.id===input.sourceId)
      group.append(pair(label(field)+' · '+(v.fields[field]||'—')+' '+(unit(field)||''),src?.title??'—'))
    }
    const trends=ui('details','eng-sources',ui('summary','',tr('Study years','Çalışma yılları','Studienjahre')+' · '+calendarRows.length))
    for(const year of calendarRows){
      const b=ui('button','secondary',ui('strong','',String(year.year)),ui('span','',names.edit+' · '+mass(year.generated)),
        ui('span','',names.flow+' · '+mass(year.feed)),ui('span','',labels.review+' · '+year.warnings.length))
      b.id='eng-view-'+year.year;b.type='button';b.setAttribute('aria-pressed',String(r.year===year.year))
      b.onclick=()=>{picker.value=String(year.year);picker.onchange();picker.focus()}
      trends.append(b)
    }
    steps.append(group,trends)
  }
  function actionPanel(r){
    handover.replaceChildren()
    const ok=isMap(v.links)&&!v.linkReport?.reason&&!data?.changed
    const named=ok&&!v.links.nodes.some(n=>n.material==='unspecified')
    const explanation=tr('P2 requires a current, approved network with named materials. Finish the draft or return to approved inputs.',
      'P2 için malzemeleri belirtilmiş güncel ve onaylı ağ gerekir. Taslağı tamamla veya onaylı girdilere dön.',
      'P2 benötigt das aktuelle bestätigte Netz mit Materialangaben. Entwurf abschließen oder zum bestätigten Stand zurückkehren.')
    if(!r.design){
      const scenario=btn('year-preview',tr('Preview a separate scenario','Ayrı senaryo önizle','Eigenes Szenario prüfen')+' · '+r.year,async()=>{
        const year=r.year
        if(current()!==v||Number(picker.value)!==year||!ok)throw Error('conflict')
        const item=await apiDesk({op:'year-preview',...key(),year})
        if(current()!==v||page!=='project'||!head.isConnected||item.view.linkContext.year!==year||
           item.view.links||item.parent.id!==v.doc.id||item.parent.revision!==ctx.revision){
          await apiDesk({op:'cancel',ticket:item.ticket});throw Error('conflict')
        }
        preview={...item,from:page,yearCase:true};page='preview';draw()
      })
      scenario.disabled=!ok
      handover.append(scenario,small(ok?tr('Creates a new city copy after review. Recheck network inputs separately.',
        'İnceleme sonrasında yeni şehir kopyası açılır. Ağ girdilerini ayrıca doğrula.',
        'Nach Prüfung entsteht eine eigene Kopie. Netzeingaben getrennt prüfen.'):explanation))
      return
    }
    const out=ui('div','eng-intake')
    const check=btn('p2-review',tr('Check P2 inputs','P2 girdilerini denetle','P2-Eingaben prüfen'),async()=>{
      if(!named||current()!==v||!head.isConnected)throw Error('conflict')
      out.replaceChildren()
      const ref=key()
      const a=await apiDesk({op:'p2-review',...ref})
      if(!out.isConnected||current()!==v||a.city!==ref.id||a.revision!==ref.revision||a.year!==ctx.year||
        a.basis!==v.links.basis||a.grams!==v.linkReport.total||a.receiverFeeCents!==v.linkReport.cents||
        a.routes.length!==v.links.edges.length||a.scope!=='INPUT_REPLAY_ONLY')throw Error('conflict')
      const save=btn('p2-copy',tr('Download P2 inputs','P2 girdilerini indir','P2-Eingaben speichern')+' · .oecity',async()=>{
        const file=await apiDesk({op:'p2-copy',...ref,sha256:a.fileSha256})
        if(!out.isConnected||current()!==v||file.sha256!==a.fileSha256)throw Error('conflict')
        const bytes=Uint8Array.from(atob(file.data),c=>c.charCodeAt(0))
        const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')
        if(digest!==a.fileSha256||!out.isConnected||current()!==v)throw Error('conflict')
        const anchor=el('a')
        anchor.href=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}))
        anchor.download='OpenEnviro_P2_'+a.year+'_r'+a.revision+'.oecity'
        document.body.append(anchor);anchor.click();anchor.remove()
        setTimeout(()=>URL.revokeObjectURL(anchor.href),30000);message('SHA-256 · '+digest)
      },'')
      const grams=g=>(g/1e6).toLocaleString(lang,{maximumFractionDigits:6})+' '+yr()
      out.append(ui('strong','',tr('Inputs replayed','Girdiler yeniden hesaplandı','Eingaben nachgerechnet')+' · '+a.year+' · r'+a.revision),
        small(a.source+' · '+a.origin+' · '+a.days+tr(' days',' gün',' Tage')+' · '+a.routes.length+tr(' routes',' hat',' Verbindungen')),
        pair(tr('Received','Alınan','Annahme'),grams(a.grams)+' · '+(a.receiverFeeCents/100).toLocaleString(lang,{maximumFractionDigits:2})+' EUR'))
      for(const row of a.receivers){
        const n=v.links.nodes.find(n=>n.id===row.id)
        out.append(pair(row.id+' · '+n.name,grams(row.grams)+' · '+tr('Free','Boş','Frei')+' '+grams(row.freeGrams)))
      }
      out.append(small('SHA-256 · '+a.fileSha256),save)
      message('');requestAnimationFrame(()=>save.isConnected&&save.focus({preventScroll:true}))
    },'')
    check.disabled=!named
    const work=btn('p2-open',tr('Open P2 study','P2 çalışmasını aç','P2-Studie öffnen'),()=>{
      if(!named||current()!==v||!head.isConnected)throw Error('conflict')
      return p2.enter(document.documentElement.dataset.p2Example===v.doc.id&&v.doc.revision===2)
    },'')
    work.disabled=!named
    const atlasButton=btn('p4-open',tr('Open P4 study','P4 çalışmasını aç','P4-Studie öffnen'),()=>{
      if(!named||current()!==v||!head.isConnected)throw Error('conflict')
      return p4.enter()
    },'')
    atlasButton.disabled=!named
    handover.append(work,atlasButton)
    handover.append(check,small(named?tr('Recheck all inputs, capacities and receiving fees before transfer.',
      'Aktarımdan önce tüm girdileri, kapasiteleri ve alım bedellerini yeniden hesapla.',
      'Eingaben, Kapazitäten und Annahmekosten vor Übergabe neu prüfen.'):explanation),out)
  }
  function refresh(){
    const r=calendarRows.find(q=>q.year===Number(picker.value))
    rows.replaceChildren();alerts.replaceChildren();details.replaceChildren()
    reset.disabled=r.design
    const step=(id,value,status)=>{
      const target=$('city-'+id)
      if(!target)return
      const b=shortcut(target,id,ui('span','',names[id]+' ↗'),ui('strong','',value),small(status))
      b.dataset.year=r.year
      if(r.warnings.some(w=>w.area===id))b.dataset.status='check'
      rows.append(b)
      return b
    }
    step('edit',mass(r.generated),'r'+ctx.revision+' · '+ctx.days+' '+tr('days','gün','Tage'))
    step('route',r.load===null?'—':number(r.load)+' '+dt(),source(v.routing,r.load))
    step('flow',mass(r.feed),source(v.flow,r.feed))
    step('tail',mass(r.accepted),source(v.tail,r.accepted))
    step('plant',mass(r.compost),source(v.plant,r.compost))
    const report=data??v.linkReport
    const state=report?.reason==='stale'?tr('Inputs changed','Girdiler değişti','Eingaben geändert'):
      report?.reason?tr('Check inputs','Girdileri denetle','Eingaben prüfen'):
      data?.changed?tr('Draft','Taslak','Entwurf'):v.links?tr('Approved','Onaylı','Bestätigt'):tr('Start','Başla','Beginnen')
    navigateStudies(r,state);actionPanel(r)
    const value=!r.design||report?.reason?'—':data?mass(data.current.total/1e6):mass(v.linkReport?.assigned)
    const b=step('board',value,r.design?state:design+' · '+ctx.year)
    if(b)b.dataset.status=r.design&&report?.reason?'blocked':r.design?'ready':'outside'
    for(const [i,w] of r.warnings.entries()){
      const title=names[w.area]+' · '+labels[w.kind]+(w.amount===null?'':' '+mass(w.amount))
      const button=$('city-'+w.area)
      if(button)alerts.append(shortcut(button,'alert-'+i,title+' ↗'))
    }
    if(!r.warnings.length)alerts.append(small(tr('No reported limits for the displayed studies.',
      'Gösterilen çalışmalarda sınır uyarısı yok.','Keine gemeldeten Grenzen in den angezeigten Studien.')))
    if(r.design&&data)details.append(board.reconcile(data))
    foot.textContent='r'+ctx.revision+' · '+r.year+' · '+(r.design?
      tr('Study amounts may overlap. Keep the network separate from city generation.',
        'Çalışma miktarları örtüşebilir. Ağı şehir üretimine ekleme.',
        'Studienmengen können sich überschneiden. Netz nicht zum Stadtaufkommen addieren.'):
      tr('Read-only year. The network and editors use the design year.',
        'Yalnızca bu görünüm yılı değişti. Ağ ve düzenleyiciler tasarım yılını kullanır.',
        'Nur das Anzeigejahr ändert sich. Netz und Editoren verwenden das Auslegungsjahr.'))
  }
  picker.onchange=()=>{
    browseYears.set(slot,Number(picker.value))
    if(browseYears.size>32)browseYears.delete(browseYears.keys().next().value)
    refresh()
  }
  reset.onclick=()=>{picker.value=String(ctx.year);picker.onchange();picker.focus()}
  refresh()
  return head
}
function project(){
  const v=current(),entry=key();
  const heading=title(v.doc.title);
  root.append(el('div',short(v.doc),'desk-step'),heading);
  const tools=row(btn('edit',tr('Edit inputs','Girdileri düzenle','Eingaben bearbeiten'),()=>{
    raw={...v.fields};note='';step=0;page='edit';save();draw();
  },''),btn('fork',tr('Copy scenario','Senaryoyu kopyala','Szenario kopieren'),()=>stage({op:'fork',...entry})));
  for(const [k,text] of [['undo',tr('Undo','Geri al','Rückgängig')],['redo',tr('Redo','Yinele','Wiederholen')]]){
    const b=btn(k,text,async()=>select(await apiDesk({op:k,...entry})));b.disabled=!state[k];tools.append(b);
  }
  tools.append(btn('backup',tr('Save recovery file','Kurtarma dosyası indir','Sicherung speichern'),async()=>{
    const {data,sha256}=await apiDesk({op:'save-copy',...entry});
    const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'application/octet-stream'}));
    const a=el('a');a.href=url;a.download='OpenEnviro_City.oecity';document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);message('SHA-256 · '+sha256);
  }));
  tools.append(btn('archive',v.links?tr('City only · V1','Yalnız şehir · V1','Nur Stadt · V1'):tr('Export city V1','Şehri dışa aktar V1','Stadt V1 exportieren'),()=>downloadCity(false)));
  if(v.profile)tools.append(btn('profile',tr('Export profile','Profili dışa aktar','Profil exportieren'),()=>downloadCity(true)));
  if(integrated&&v.plant)tools.prepend(btn('impact',tr('Compare buyer withdrawal','Alıcı çekilirse karşılaştır','Abnehmerausfall vergleichen'),openImpact,''));
  if(integrated&&v.plant){
    const split=btn('feed-split',tr('Compare compost and digestion','Kompost ve çürütmeyi karşılaştır',
      'Kompost und Vergärung vergleichen'),openSplit,'');
    split.id='desk-split';tools.prepend(split);
    const invest=btn('investment',tr('Compare investments','Yatırımları karşılaştır',
      'Investitionen vergleichen'),()=>openSplit('investment'),'');
    invest.id='desk-investment';tools.prepend(invest);
  }
  if(integrated&&!v.routing)tools.append(btn('connect-plant',
    tr('Preview synthetic sorting and compost network · 2031–2050','Sentetik ayırma ve kompost ağını önizle · 2031–2050',
       'Beispielnetz für Sortierung und Kompost prüfen · 2031–2050'),()=>stage({op:'connect-plant',...entry})));
  if(v.plant)tools.prepend(btn('dispatch',tr('Run connected facilities','Bağlı tesisleri çalıştır','Verbund berechnen'),network.start,''));
  if(v.routing)tools.prepend(btn('capacity-assistant',tr('Review annual capacity','Yıllık kapasiteyi incele','Jahreskapazität prüfen'),assistant.start,''));
  const mapped=isMap(v.links);
  board.overview(tools);
  if(!mapped)tools.prepend(btn('links',tr('Connect facilities','Tesisleri bağla','Anlagen verbinden'),links.start,''));
  const waiting=!mapped&&links.pending();
  if(waiting){
    const resume=btn('resume-links',tr('Resume draft','Taslağa dön','Entwurf fortsetzen'),links.start,'');
    const strip=ui('section','desk-draft-strip',ui('strong','',waiting),resume);
    strip.id='city-link-draft';root.append(strip);
  }
  if(v.links&&!mapped){
    const result=v.linkReport;
    const summary=p(result.reason?tr('Connections need review.','Bağlantıları yeniden incele.','Verbindungen erneut prüfen.'):
      tr('Receiver','Alıcı','Abnehmer')+' · '+v.links.receiver.name+' · '+number(result.assigned)+' / '+number(result.capacity)+' '+yr()+' · r'+result.revision);
    if(!result.reason&&result.secondary){
      const fmt=new Intl.NumberFormat(lang,{maximumFractionDigits:6});
      const load=(label,values)=>label+' · '+fmt.format(values.assigned)+' / '+fmt.format(values.capacity)+' '+yr();
      summary.textContent=[result.year+' · r'+result.revision,load('R '+v.links.receiver.name,result),
        load('S '+v.links.secondary.name,result.secondary),
        tr('Other','Diğer','Andere')+' '+fmt.format(result.other)+' '+yr(),fmt.format(result.costs.selection)+' EUR'].join('   ·   ');
    }
    summary.id='city-allocation-summary';root.append(summary);
  }
  if(v.tail)root.append(tools);
  conversion(v,compare,true);
  root.append(routes.result(v,compare,true));
  if(!v.tail)root.append(tools);
  const left=ui('div',''),right=ui('div','',metrics(v,compare));
  if(recent.length>1){
    const choice=el('select');choice.id='city-compare';
    choice.append(new Option('—',''));
    for(const o of recent)if(o.id!==entry.id)choice.append(new Option(short(o),o.id));
    choice.value=compare?.doc.id??'';
    choice.onchange=()=>execute(async()=>{compare=choice.value?(await read(recent.find(o=>o.id===choice.value))).view:null;draw(false);});
    left.append(box(ui('label','',tr('Compare with','Karşılaştır','Vergleichen mit'),choice)));
  }
  const path=box(h(tr('Next decision','Sonraki karar','Nächste Entscheidung')));
  const resume=drafts.has(versionId(v));
  path.append(btn('joint',resume?tr('Resume facility draft','Tesis taslağına dön','Anlagenentwurf fortsetzen'):
    tr('Edit city and facilities','Şehir ve tesisleri düzenle','Stadt und Anlagen bearbeiten'),()=>beginJoint(v),''));
  if(!v.facility){
    path.append(p(tr('Optionally test an explicit synthetic two-site example. Your city inputs stay the same.','İstersen iki tesisli sentetik örneği dene. Şehir girdilerin aynı kalır.','Optional ein synthetisches Beispiel mit zwei Anlagen prüfen. Stadtdaten bleiben gleich.')),
      btn('teach',tr('Preview example facilities','Örnek tesisleri incele','Beispielanlagen prüfen'),()=>stage({op:'teach',...entry}),goal==='facility'?'':'secondary'));
  }else{
    right.append(facility(v,true));
    if(compare){
      const delta=facilityDiff(v,compare);
      if(delta)left.append(delta);
    }
    if(v.facility.kind==='synthetic'&&v.series.length<=50){
      path.append(p(tr('Send this revision for a fresh review. Opening it clears earlier Studio runs. Download them first.','Bu sürümü incelemeye gönder. Açıldığında önceki Stüdyo sonuçları temizlenir. Önce indir.','Revision zur Prüfung senden. Vorherige Studio-Läufe werden geleert. Vorher herunterladen.')),
        btn('send',tr('Open in Scientific Studio','Bilimsel Stüdyo’da aç','Im Studio öffnen'),async()=>{
          const m=await apiDesk({op:'send',...entry});opened(m);linked={...entry,session:m.session};
          show(false);$('assumptions').scrollIntoView();
        },''));
    }else path.append(p(tr('Annual review requires synthetic facilities and up to 50 years.','Yıllık inceleme için sentetik tesisler ve en çok 50 yıl gerekir.','Jahresprüfung nur mit synthetischen Anlagen und bis zu 50 Jahren.')));
  }
  if(linked?.id===entry.id&&linked.revision===entry.revision&&linked.session===model?.session&&!dirty){
    const r=runs.find(x=>x.id===selected);
    for(const [i,plan] of (r?.plans??[]).entries()){
      path.append(btn('variant-'+i,tr('Review as variant','Varyant olarak incele','Als Variante prüfen')+' · '+plan.id+' · '+number(plan.metrics.npc)+' EUR',
        ()=>stage({op:'variant',...entry,session:model.session,run:r.id,plan:plan.id}),'desk-entry'));
    }
  }
  left.append(path,changes(v,compare));
  const history=box(h(tr('Revision history','Sürüm geçmişi','Versionsverlauf')));
  for(const item of [...state.log].reverse()){
    history.append(pair('r'+item.revision+' · '+item.origin,number(item.summary.dailyGenerated)+' '+dt()));
    if(item.parent)history.append(small(short(item.parent)));
    if(item.evidence)history.append(historyPlan(item.evidence));
  }
  right.append(history);
  root.append(ui('div','desk-columns',left,right));
  const shared=engineering(v)
  heading.after(shared)
  if(document.documentElement.dataset.localManager==='1')shared.append(modulePanel())
}
const lineTools={root,ui,el,btn,pair,box,h,p,small,row,title,number,tr,yr,versionId,current,key,
  stage,apiDesk,message,go:next=>{page=next;draw();},provenance,makeTable};
const flows=flowUI(lineTools),tails=tailUI(lineTools),plants=plantUI(lineTools);
const routes=routingUI({root,ui,el,btn,pair,box,h,p,small,row,title,number,tr,dt,caption,unit,
  cityKeys,versionId,short,current,key,stage,apiDesk,message,go:next=>{page=next;draw();},provenance,makeTable});
// Optional local React views share the authenticated Studio host and CityDesk.
let integrated=document.documentElement.dataset.engineering==='1'
const modulesBus=typeof BroadcastChannel==='function'?new BroadcastChannel('oe-session-modules/1'):null
if(modulesBus)modulesBus.onmessage=async()=>{
  if(document.documentElement.dataset.localManager!=='1')return
  try{
    const info=await api('session-modules',{op:'status'})
    integrated=info.active
    if(!loading&&['home','project'].includes(page))draw(false)
  }catch{/* A closed session cannot be resumed from a broadcast. */}
}
function modulePanel(){
  const box=ui('details','eng-sources',ui('summary','',tr('Offline modules','Çevrimdışı modüller','Offline-Module')+' · PR43S'))
  box.id='eng-modules'
  const panel=row()
  box.append(small(tr('Applies to all tabs in this preview. Installed files and city inputs stay in place.',
    'Bu önizlemenin tüm sekmelerini etkiler. Kurulu dosyalar ve şehir verileri korunur.',
    'Gilt für alle Tabs dieser Vorschau. Installierte Dateien und Stadteingaben bleiben erhalten.')),panel)
  async function request(op,state){
    const q={op}
    if(state)q.generation=state.generation
    if(['cancel','apply'].includes(op))q.ticket=state.ticket
    const info=await api('session-modules',q)
    integrated=info.active
    if(['apply','detach','undo'].includes(op)){
      modulesBus?.postMessage({generation:info.generation})
      if(box.isConnected){draw(false);$('eng-modules').open=true}
      return
    }
    message('')
    if(!box.isConnected)return
    const button=(id,...label)=>btn('module-'+id,tr(...label),()=>request(id,info))
    panel.replaceChildren(ui('strong','',info.active?tr('Active','Etkin','Aktiv'):tr('Detached','Devre dışı','Getrennt')),
      small('SHA-256 · '+info.pin.slice(0,16)+'…'))
    if(info.ticket){
      panel.append(small(info.size.toLocaleString(lang)+' B'),button('apply','Attach verified copy','Doğrulanmış kopyayı bağla','Geprüfte Kopie verbinden'),
        button('cancel','Cancel','İptal','Abbrechen'))
    }else{
      panel.append(button('check','Verify local copy','Yerel kopyayı doğrula','Lokale Kopie prüfen'))
      if(info.active)panel.append(button('detach','Detach from preview','Önizlemeden ayır','Von Vorschau trennen'))
      if(info.canUndo)panel.append(button('undo','Restore previous state','Önceki duruma dön','Vorigen Stand herstellen'))
    }
    if(op!=='status')requestAnimationFrame(()=>panel.querySelector('button')?.focus())
  }
  box.ontoggle=()=>{if(box.open)request('status').catch(problem)}
  return box
}
let inbox=null, impact=null, detached=null, slot=null, rendering=null;
function openWeb(){
  inbox?.close();
  const pair=crypto.randomUUID().replaceAll('-','');
  const port=inbox=new BroadcastChannel('oe-import/1/'+pair);
  port.onmessage=({data})=>{
    if(!data||data.schema!=='oe-import/1'||typeof data.request!=='string')return;
    const reply=ok=>port.postMessage({reply:data.request,ok});
    if(root.hidden||page!=='home'||busy||loading||port!==inbox||
      !(data.bytes instanceof Uint8Array)||!data.bytes.length||data.bytes.length>1048576)return reply(false);
    execute(async()=>{
      try{
        let body='';
        for(let i=0;i<data.bytes.length;i+=8192)body+=String.fromCharCode(...data.bytes.subarray(i,i+8192));
        const result=await apiDesk({op:'import',data:btoa(body)});
        if(result.parent.id!==data.id||result.parent.revision!==data.revision||page!=='home'||port!==inbox){
          await apiDesk({op:'cancel',ticket:result.ticket});
          throw Error('conflict');
        }
        state=null;preview={...result,from:'home'};page='preview';draw();reply(true);
      }catch(e){reply(false);throw e;}
    });
  };
  window.open('/openenviro/?oe='+pair,'_blank','noopener,noreferrer');
  message(tr('On the web dashboard, compare the city and send its inputs here for review.',
    'Web panosunda şehri karşılaştır ve incelemek için şehir girdilerini buraya gönder.',
    'Stadt im Web vergleichen und die Eingaben zur Prüfung hierher senden.'));
}
function releaseImpact(){
  rendering?.dispose();rendering=slot=impact=null;
}
async function loadImpact(preview=false){
  const ref=key();
  const result=await apiDesk({op:'buyer-impact',...ref,preview});
  if(result.id!==ref.id||result.revision!==ref.revision||result.schema!=='buyer-impact/1'||
     result.model!=='compost-receiver-v1'||page!=='project'&&page!=='impact'||current()?.doc.revision!==ref.revision)
    throw Error('conflict');
  impact=result;page='impact';draw(false);
}
async function loadModule(){
  if(!detached){
    const style=el('link');style.rel='stylesheet';style.href='/module/impact.css';
    const ready=new Promise((resolve,reject)=>{style.onload=resolve;style.onerror=reject;});
    document.head.append(style);
    const [mod]=await Promise.all([import('/module/impact.js'),ready]);
    detached=mod;
  }
}
async function openImpact(){
  await loadModule();
  await loadImpact();
  window.scrollTo(0,0);
}
async function dropPreview(){
  if(impact?.ticket)await apiDesk({op:'cancel',ticket:impact.ticket});
}
async function closeImpact(){
  await dropPreview();select(await read(current().doc));
}
async function decide(op){
  const old=impact;
  const next=await apiDesk(op==='commit'?{op,ticket:old.ticket,confirm:true}:{op,...key()});
  if(next.view.doc.id!==old.id||next.view.doc.revision!==old.revision+1)throw Error('conflict');
  state=next;recent=next.recent;compare=null;
  updates?.postMessage(key());
  if(linked?.id===old.id){retireLinked();}
  if(!current().plant){select(next);return;}
  try{await loadImpact();}
  catch(e){select(next);throw e;}
}
async function saveImpact(){
  const file=page==='investment'?'OpenEnviro_Investment.oecity':
    page==='split'?'OpenEnviro_Split.oecity':'OpenEnviro_Impact.oecity';
  const source=impact,copy=await apiDesk({op:'save-copy',...key()});
  const bytes=Uint8Array.from(atob(copy.data),c=>c.charCodeAt(0));
  const hex=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(hex!==copy.sha256||hex!==source.recovery||source!==impact)throw Error('conflict');
  const a=el('a');a.href=URL.createObjectURL(new Blob([bytes]));a.download=file;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  message('SHA-256 · '+hex);
}
async function openSplit(target='split'){
  const ref=key();
  await loadModule();
  const d=await apiDesk({op:'split-context',...ref});
  if(page!=='project'||d.id!==ref.id||d.revision!==ref.revision||
     current()?.doc.id!==ref.id||current()?.doc.revision!==ref.revision)throw Error('conflict');
  impact=d;page=target;draw();
}
let investmentView=0;
function splitView(){
  const generation=++investmentView;
  const study=page,invest=study==='investment';
  const schema=invest?'oe-investment/1':'oe-feed-split/1';
  const d=impact,wrap=ui('div','desk-compare');
  wrap.id='oe-compare';wrap.dataset.project=d.id;wrap.dataset.revision=d.revision;
  const action=(id,label,fn)=>{
    const b=btn(id,label,fn);b.id=(invest?'invest-':'split-')+id;return b;
  };
  const back=action('back',tr('← Project','← Proje','← Projekt'),async()=>select(await read(current().doc)));
  const save=action('save',tr('Save base project','Temel projeyi kaydet','Basisprojekt speichern'),saveImpact);
  const print=action('print',tr('Print / PDF','Yazdır / PDF','Drucken / PDF'),()=>window.print());
  const calculate=async settings=>{
    const {id,revision,basis}=d;
    const result=await apiDesk({op:invest?'investment':'feed-split',id,revision,basis,settings});
    if(page!==study||impact!==d||current()?.doc.id!==id||current()?.doc.revision!==revision||
       result.id!==id||result.revision!==revision||result.basis!==basis||result.schema!==schema||
       result.projectWritten!==false)throw Error('conflict');
    return result;
  };
  if(!slot){slot=ui('div','');rendering=invest?detached.mountInvestment(slot):detached.mountSplit(slot);}
  wrap.append(row(back,save,print),title(d.title),slot);root.append(wrap);
  if(!invest){rendering.render(d,lang,calculate);return;}
  const project={id:d.id,revision:d.revision,basis:d.basis};
  const check=()=>{
    if(page!==study||impact!==d||current()?.doc.id!==d.id||current()?.doc.revision!==d.revision)
      throw Error('conflict');
  };
  // Keep the question only while its reply is reachable in this view.
  // A matching numerical signature alone cannot authorize a different copy.
  const issued=new WeakMap(),stamp=/^[a-f0-9]{64}$/;
  const active=language=>{check();if(language!==lang||investmentView!==generation)throw Error('conflict');};
  rendering.render(d,lang,calculate,{
    async secondary(report,focus,language,outlet){
      active(language);
      if(report.id!==d.id||report.revision!==d.revision||report.basis!==d.basis||report.recovery!==d.recovery)
        throw Error('conflict');
      const query={...project,recovery:d.recovery,settings:report.settings,focus,outlet};
      const result=await apiDesk({op:'secondary-outlet',...query});
      active(language);
      const same=(a,b)=>b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]);
      if(result.schema!=='oe-secondary-outlet/1'||result.projectWritten!==false||
         result.scenario!=='SYNTHETIC_SCREENING'||result.externalAcceptance!=='NOT_ASSERTED'||
         !['id','revision','basis','recovery','focus'].every(k=>result[k]===query[k])||
         !same(report.settings,result.settings)||!same(outlet,result.outlet)||!same(report.winners,result.before)||
         result.firstYear!==report.firstYear||result.endYear!==report.endYear||
         !Array.isArray(result.plans)||result.plans.length!==5||
         !result.plans.every((p,i)=>p.share===report.plans[i].share&&p.wasFeasible===report.plans[i].feasible)||
         !Array.isArray(result.years)||result.years.length!==report.endYear-report.firstYear+1)
        throw Error('conflict');
      return result;
    },
    async quotes(delivered,language,freight){
      active(language);
      const {id,revision,basis,recovery,focus,settings,outlet}=delivered;
      if(id!==d.id||revision!==d.revision||basis!==d.basis||recovery!==d.recovery)
        throw Error('conflict');
      const r=await apiDesk({op:'outlet-quotes',id,revision,basis,recovery,settings,focus,outlet,freight});
      active(language);
      // Both objects come from the same local solver with its canonical output order.
      if(r.schema!=='oe-outlet-quotes/1'||r.projectWritten!==false||r.externalAcceptance!=='NOT_ASSERTED'||
         JSON.stringify(r.delivered)!==JSON.stringify(delivered)||!r.freight||
         Object.keys(r.freight).length!==4||Object.keys(freight).some(k=>freight[k]!==r.freight[k])||
         !Array.isArray(r.plans)||r.plans.length!==5||
         !r.plans.every((p,i)=>p.share===delivered.plans[i].share&&p.feasible===delivered.plans[i].feasible)||
         !Array.isArray(r.years)||r.years.length!==delivered.years.length||
         !r.years.every((y,i)=>y.year===delivered.years[i].year))throw Error('conflict');
      return r;
    },
    async ranges(quotes,language,ranges){
      active(language);
      const {id,revision,basis,recovery,focus,settings,outlet}=quotes.delivered;
      if(id!==d.id||revision!==d.revision||basis!==d.basis||recovery!==d.recovery)
        throw Error('conflict');
      // Submit only declared inputs. The host must reconstruct the same study and both quotes.
      const r=await apiDesk({op:'outlet-ranges',id,revision,basis,recovery,settings,focus,outlet,
        freight:quotes.freight,ranges});
      active(language);
      const shares=quotes.delivered.plans.filter(p=>p.feasible).map(p=>p.share);
      const metrics=['base','stress','regret'];
      const valid=row=>row&&metrics.every(k=>shares.length?shares.includes(row[k]):row[k]===null);
      const axis=a=>a&&valid(a.low)&&valid(a.high)&&Array.isArray(a.switches)&&
        a.switches.every(s=>metrics.includes(s.criterion)&&Number.isFinite(s.at)&&typeof s.exact==='string'&&
          shares.includes(s.atWinner)&&[s.before,s.after].every(x=>x===null||shares.includes(x)));
      if(r.schema!=='oe-outlet-ranges/1'||r.projectWritten!==false||r.externalAcceptance!=='NOT_ASSERTED'||
         JSON.stringify(r.quotes)!==JSON.stringify(quotes)||!r.ranges||Object.keys(r.ranges).length!==5||
         Object.keys(ranges).some(k=>r.ranges[k]!==ranges[k])||!axis(r.price)||!axis(r.distance)||
         !['delivered','split','mixed','tie','none','excluded'].includes(r.preferred)||
         (r.preferred==='excluded')===shares.includes(focus)||
         ![r.discountedWetT,r.splitMin,r.splitMax].every(v=>Number.isFinite(v)&&v>=0)||
         r.splitMin>r.splitMax||typeof r.touchesTie!=='boolean'||
         ![r.equalityMinKm,r.equalityMaxKm].every(v=>r.touchesTie?Number.isFinite(v):v===null)||
         ![r.deltaMin,r.deltaMax].every(v=>shares.includes(focus)?Number.isFinite(v):v===null)||
         r.deltaMin>r.deltaMax)throw Error('conflict');
      return r;
    },
    needs(node,baseline,language,labels,reason){
      const {quotes:{delivered,freight},ranges}=baseline;
      const {id,revision,basis,recovery,settings,focus,outlet,firstYear,endYear}=delivered;
      const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
      const validMass=x=>Number.isFinite(x)&&x>=0;
      const validYear=x=>x===null||(Number.isInteger(x)&&x>=firstYear&&x<=endYear);
      // Only the active study's inputs cross the bridge. Both sets of
      // invoices and all annual flows are recomputed by the host.
      return mountNeeds(node,baseline,language,labels,reason,async review=>{
        active(language);
        if(!node.isConnected||id!==d.id||revision!==d.revision||basis!==d.basis||recovery!==d.recovery)
          throw Error('conflict');
        const r=await apiDesk({op:'outlet-needs',id,revision,basis,recovery,settings,focus,outlet,
          freight,ranges,review});
        active(language);
        const gap=x=>review===null?x===null:validMass(x);
        if(!node.isConnected||r.schema!=='oe-outlet-needs/1'||r.projectWritten!==false||
           r.externalAcceptance!=='NOT_ASSERTED'||!same(r.baseline,baseline)||
           !Array.isArray(r.plans)||r.plans.length!==delivered.plans.length||
           !r.plans.every((p,i)=>p.share===delivered.plans[i].share&&validMass(p.required)&&
             validMass(p.extra)&&gap(p.remaining)&&validYear(p.firstYear)&&validYear(p.peakYear)&&
             validYear(p.firstRemaining)&&(p.minimum===null||typeof p.minimum==='string')&&
             Array.isArray(p.years)&&p.years.length===endYear-firstYear+1&&
             p.years.every((y,j)=>y.year===firstYear+j&&validMass(y.generated)&&
               validMass(y.required)&&validMass(y.shortfall)&&gap(y.remaining))&&
             p.shortYears===p.years.filter(y=>y.shortfall>0).length))
          throw Error('conflict');
        if(review===null){
          if(r.review!==null||r.proposed!==null)throw Error('conflict');
        }else{
          const next=r.proposed,offer=next?.quotes,study=offer?.delivered;
          if(r.review?.capacity!==review.capacity||r.review.source!==review.source||
             next?.schema!==baseline.schema||next.projectWritten!==false||next.externalAcceptance!=='NOT_ASSERTED'||
             !same(next.ranges,ranges)||!same(offer?.freight,freight)||study?.id!==id||
             study.revision!==revision||study.basis!==basis||study.recovery!==recovery||study.focus!==focus||
             !same(study.settings,settings)||!same(study.outlet,{...outlet,capacity:review.capacity})||
             study.plans.length!==r.plans.length||!study.plans.every((p,i)=>p.share===r.plans[i].share&&
               p.feasible===(p.violations.length===0)&&p.feasible===offer.plans[i].feasible&&
               (r.plans[i].remaining>0)===p.violations.some(v=>v.code===outlet.stream)))
            throw Error('conflict');
        }
        return r;
      },async query=>{
        active(language);
        const valid=()=>node.isConnected&&d.id===id&&d.revision===revision&&d.basis===basis&&d.recovery===recovery;
        if(!valid())throw Error('conflict');
        const receipt=await apiDesk(query);
        active(language);
        if(!valid())throw Error('conflict');
        return receipt;
      });
    },
    async ask(report,focus,year,language,question){
      active(language);
      if(report.id!==d.id||report.revision!==d.revision||report.basis!==d.basis||report.recovery!==d.recovery)
        throw Error('conflict');
      const settings=report.settings;
      const query={...project,recovery:report.recovery,settings,focus,year,lang:language,question};
      const result=await api('report-answer',query);
      active(language);
      const {context:c,preview:p}=result;
      if(result.schema!=='oe-report-answer/1'||!stamp.test(result.signature)||!Array.isArray(result.rows)||
         !c||Object.keys(query).some(k=>k!=='question'&&k!=='settings'&&query[k]!==c[k])||
         Object.keys(settings).length!==Object.keys(c.settings).length||
         Object.keys(settings).some(k=>settings[k]!==c.settings[k])||
         (p&&(result.kind!=='preview'||!stamp.test(result.binding)||!stamp.test(p.signature)||!Array.isArray(p.comparison))))
        throw Error('conflict');
      if(p)issued.set(result,{query,signature:result.signature,proposed:p.signature,binding:result.binding});
      return result;
    },
    async confirm(answer){
      const proof=issued.get(answer);
      if(!proof||answer.signature!==proof.signature||answer.preview?.signature!==proof.proposed)
        throw Error('conflict');
      issued.delete(answer);
      active(proof.query.lang);
      const result=await api('report-apply',{...proof,confirm:true});
      active(proof.query.lang);
      if(result.recovery!==d.recovery||result.winners.regret!==answer.preview.winner)throw Error('conflict');
      return result;
    },
    async save(settings,focus,language,kind,consent){
      check();
      const query={...project,settings,focus,lang:language};
      const result=await api('municipal-download',{query,kind,consent},true);
      check();
      if(!result.size||result.size>24*1024*1024)throw Error('package');
      return result;
    },
    async read(file){
      if(!file.size||file.size>24*1024*1024)throw Error('package');
      const bytes=new Uint8Array(await file.arrayBuffer());
      // A multiple of three permits concatenating independent base64 blocks.
      const parts=[];
      for(let i=0;i<bytes.length;i+=24576)parts.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))));
      check();
      const r=await api('municipal-restore',{project,archive:parts.join('')});
      check();
      if(r.id!==d.id||r.revision!==d.revision||r.basis!==d.basis||![0,25,50,75,100].includes(r.focus)||
         !/^[a-f0-9]{64}$/.test(r.signature))throw Error('package');
      return r;
    }
  });
}
function impactView(){
  const d=impact,wrap=ui('div','desk-compare');
  wrap.id='oe-compare';wrap.dataset.project=d.id;wrap.dataset.revision=d.revision;wrap.dataset.hasBuyer=d.hasBuyer;
  const action=(id,text,fn,primary=false)=>{
    const b=btn(id,text,fn,primary?'':'secondary');b.id='impact-'+id;return b;
  };
  const top=row(action('close',tr('← Project','← Proje','← Projekt'),closeImpact),
    small(d.id+' · r'+d.revision));
  const currentLabel=d.hasBuyer?tr('Buyer active','Alıcı etkin','Mit Abnehmer'):tr('Buyer removed','Alıcı kaldırıldı','Abnehmer entfernt');
  const status=d.ticket?tr('Preview only. Removing the buyer changes every year.','Önizleme. Alıcı bütün yıllardan kaldırılacak.','Vorschau. Der Abnehmer entfällt in allen Jahren.'):currentLabel;
  const notice=el('strong',status);notice.setAttribute('role','status');
  const bar=row(notice);
  if(d.ticket){
    bar.append(action('confirm',tr('Confirm removal','Kaldırmayı onayla','Entfernen bestätigen'),()=>decide('commit'),true),
      action('cancel',tr('Cancel','İptal','Abbrechen'),async()=>{await dropPreview();await loadImpact();}));
  }else{
    if(d.hasBuyer)bar.append(action('withdraw',tr('Remove buyer…','Alıcıyı kaldır…','Abnehmer entfernen…'),()=>loadImpact(true),true));
    for(const [op,text] of [['undo',tr('Undo','Geri al','Rückgängig')],['redo',tr('Redo','Yinele','Wiederholen')]]){
      const b=action(op,text,()=>decide(op));b.disabled=!d[op];bar.append(b);
    }
    bar.append(action('save',tr('Save project','Projeyi kaydet','Projekt speichern'),saveImpact));
    const print=action('print',tr('Print / PDF','Yazdır / PDF','Drucken / PDF'),()=>window.print());
    bar.append(print);
  }
  if(!slot){slot=ui('div','');rendering=detached.mount(slot);}
  wrap.append(top,title(d.title),bar,slot);root.append(wrap);
  rendering.render(d,lang);
}

function draw(scroll=true){
  if(page!=='board'&&root.dataset.page==='board')board.leave();
  if(page!=='links'&&root.dataset.page==='links')links.leave();
  if(page!=='links')delete root.dataset.linkBuffer;
  if(page!=='impact'&&page!=='split'&&page!=='investment'&&rendering)releaseImpact();
  root.replaceChildren();
  if(page!=='home'&&page!=='preview'&&page!=='impact'&&page!=='split'&&page!=='investment')root.append(btn('home',tr('All projects','Tüm projeler','Alle Projekte'),home));
  const msg=el('div','','desk-status');msg.id='city-message';msg.setAttribute('role','status');msg.setAttribute('aria-live','polite');root.append(msg);
  ({academy,atlas:p4.render,works:p2.render,board:board.render,links:links.render,dispatch:network.render,capacity:assistant.render,investment:splitView,split:splitView,impact:impactView,home:welcome,edit:editor,joint:jointEditor,routes:routes.editor,flow:flows.editor,tail:tails.editor,plant:plants.editor,preview:review,project})[page]();
  root.dataset.page=page;
  const doc=(page==='preview'?preview?.view:current())?.doc;
  root.dataset.project=doc?.id||'';root.dataset.revision=doc?.revision||'';
  if(scroll)requestAnimationFrame(()=>{if(!root.hidden){$('deskTitle').focus({preventScroll:true});window.scrollTo(0,0);}});
}
function show(desk){
  root.hidden=!desk;$('science').hidden=desk;describeDesk();
  if(!desk)$('citySwitcher').scrollIntoView();
}
export async function toggle(){
  if(loading||busy)return;
  await styles;
  if(!root.hidden){show(false);return;}
  show(true);
  await execute(async()=>{
    if(page==='home')await home();
    else if(page==='project'){
      try{select(await read(current().doc));}catch(e){await home();throw e;}
    }
    else draw();
  });
}
$('lang').addEventListener('change',()=>{if(!root.hidden)draw(false);});
document.addEventListener('keydown',e=>{
  if(!root.hidden&&e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)&&$('city-search')){
    e.preventDefault();$('city-search').focus();
  }
});
