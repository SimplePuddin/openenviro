
(()=>{
'use strict';
const make=t=>document.createElement(t),$=id=>document.getElementById(id);
const labels={
offline:'Offline HTML|Çevrimdışı HTML|Offline-HTML',
'project-heading':'Project files|Proje dosyaları|Projektdateien',
intro:'Compare .oecity revisions.|.oecity sürümlerini karşılaştır.|.oecity-Versionen vergleichen.',
pick:'1 · Choose .oecity (≤ 1 MiB)|1 · .oecity seç (≤ 1 MiB)|1 · .oecity wählen (≤ 1 MiB)',
check:'Preview inputs|Girdileri incele|Eingaben ansehen',
help:'No upload. Copies are unencrypted and may be lost. Keep originals.|Yükleme yok. Kopyalar şifresizdir, silinebilir. Aslını sakla.|Kein Upload. Kopien unverschlüsselt und löschbar. Original behalten.',
recent:'Browser copies (max 12)|Tarayıcı kopyaları (en çok 12)|Browserkopien (max. 12)',
refresh:'List copies|Kopyaları listele|Kopien auflisten',
open:'Open|Aç|Öffnen',remove:'Delete|Sil|Löschen',sure:'Delete the chosen browser copy?|Seçili tarayıcı kopyası silinsin mi?|Gewählte Browserkopie löschen?',
erase:'Delete copy|Kopyayı sil|Kopie löschen',cancel:'Cancel|İptal|Abbrechen',
tag:'2 · Input preview only|2 · Girdi önizlemesi|2 · Eingabevorschau',
history:'Compare with|Karşılaştır|Vergleich mit',
review:'Checksum OK. Recalculate in Scientific Studio. Profile excludes routes.|Özet doğru. Hesap için Scientific Studio’yu aç. Profil dağılımı içermez.|Prüfsumme OK. In Scientific Studio rechnen. Profil ohne Routen.',
keep:'Save in browser|Tarayıcıda sakla|Im Browser speichern',export:'Download .oecity|.oecity indir|.oecity herunterladen',
profile:'Download profile|Profili indir|Profil herunterladen',clear:'Close preview|Önizlemeyi kapat|Vorschau schließen'
};
const msg={
bad:'Invalid file.|Geçersiz dosya.|Ungültige Datei.',
db:'Check browser storage.|Tarayıcı deposunu denetle.|Browserspeicher prüfen.',
ok:'Copy saved.|Kopya kaydedildi.|Kopie gespeichert.',
gone:'Copy deleted.|Kopya silindi.|Kopie gelöscht.',
ready:'Inputs loaded.|Girdiler açıldı.|Eingaben geladen.',
empty:'No copies|Kopya yok|Keine Kopien',now:'Current|Güncel|Aktuell',
past:'Undo|Geri al|Rückgängig',future:'Redo|Yinele|Wiederholen'
};
const names={
basePopulation:'Population|Nüfus|Bevölkerung',baseWasteRate:'kg/person/day|kg/kişi/gün|kg/Person/Tag',
baseYear:'Base year|Baz yıl|Basisjahr',startYear:'Start|Başlangıç|Beginn',endYear:'End|Bitiş|Ende',
designYear:'Design year|Tasarım yılı|Auslegungsjahr',daysInYear:'Days/year|Gün/yıl|Tage/Jahr',
annualPopulationGrowth:'Growth %/yr|Nüfus artışı %/yıl|Wachstum %/Jahr',
annualWasteRateGrowth:'Waste growth %/yr|Atık artışı %/yıl|Abfallanstieg %/Jahr',
recyclingFraction:'Recycling %|Geri dönüşüm %|Recycling %',
compostFractionOfResidual:'Compost / residual %|Kompost / kalan %|Kompost / Rest %',
compostRejectFraction:'Compost rejects %|Kompost artığı %|Kompostierrest %'
};
const tr=s=>s.split('|')[$('vl').selectedIndex];
const text=(id,s)=>{$(id).textContent=s};
const show=k=>{$('notice').dataset.code=k;text('notice',k?tr(msg[k]):'')};
const ok=x=>{if(!x)throw Error()};
const sum=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),n=>n.toString(16).padStart(2,'0')).join('');
const fields=(o,s)=>ok(o&&Object.keys(o).sort().join(' ')===s);
const texts=(o,n)=>ok(Object.values(o).every(x=>typeof x==='string'&&x.length<=n));
const kind=k=>['declared','synthetic'].includes(k);
const plant='budget directCapacity directCapital directFixed directKm directVariable discount freight landfill price sortCapacity sortCapital sortFixed sortKm sortVariable years yield';
async function inspect(bytes){
ok(bytes instanceof Uint8Array&&bytes.length<=1048576&&bytes.length>75);
const decode=b=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b);
const body=bytes.subarray(75);
const head=decode(bytes.subarray(0,75));
const raw=decode(body);
const stack=[];
for(const m of raw.matchAll(/"(?:[^"\\]|\\.)*"|[{}]/g)){
const token=m[0];
if(token==='{'){stack.push('');ok(stack.length<=36)}
else if(token==='}')stack.pop();
else if(raw[m.index+token.length]===':'){
const key=JSON.parse(token);
ok(/^[A-Za-z]+$/.test(key)&&key>stack[stack.length-1]);
stack[stack.length-1]=key
}else ok(!/\s/.test(raw[m.index+token.length]))
}
const data=JSON.parse(raw,(k,v)=>{
ok(!['__proto__','constructor','prototype'].includes(k));return v
});
fields(data,'current future past');
const {current,past,future}=data;
ok(Array.isArray(past)&&Array.isArray(future)&&past.length+future.length<=20);
const rows=[current,...past.slice().reverse(),...future.slice().reverse()],seen=new Set();
ok(head==='OE-CITY/'+(rows.some(x=>'tail'in x)?4:rows.some(x=>'flow'in x)?3:rows.some(x=>'routing'in x)?2:1)+'\n'+await sum(body)+'\n');
for(const row of rows){
const r=row.routing;
fields(row,'tail'in row?'doc facility flow routing tail':'flow'in row?'doc facility flow routing':r?'doc facility routing':'doc facility');
if('flow'in row){
const f=row.flow;
fields(f,'availability bypass distance excess fee gate hours kind limit parts purity receiver reject source speed target version');
ok(r&&f.version===1&&Object.keys(f).every(k=>k==='parts'||k==='version'||typeof f[k]==='string'&&f[k].length<=160));
ok(kind(f.kind)&&/^[A-F]$/.test(f.gate)&&r.sites['ABCDEF'.indexOf(f.gate)].mode==='sort');
ok(Array.isArray(f.parts)&&f.parts.length>=2&&f.parts.length<=8&&/^[0-7]$/.test(f.target)&&f.parts[f.target]);
for(const p of f.parts){
fields(p,'C H N O P S bio name pick share water');
texts(p,48)
}
}
if('tail'in row){
const {version,kind:k,gate,names,allowed,water,...inputs}=row.tail;
fields(inputs,'bypass capacity cover days density distance end excess fallback fee maxCN minCN moisture receiver reject reserve source space specific spill start tariff');texts(inputs,160);
ok(version===1&&kind(k)&&gate===row.flow.gate&&Array.isArray(allowed)&&allowed.some(Boolean)&&allowed.every(x=>typeof x==='boolean')&&allowed.length===row.flow.parts.length&&JSON.stringify(names)===JSON.stringify(row.flow.parts.map(c=>c.name)));
if(water!==null){
fields(water,'area capacity cod collection days drain evap external fee initial rain recovery removal runoff specific storage tariff transfer');texts(water,32)
}
}
if(r){
fields(r,'capacity days freight kind priceYear rate sites source version');
ok(r.version===1&&kind(r.kind)&&typeof r.source==='string'&&r.source.trim()&&r.source.length<=160&&['days','freight','priceYear','capacity','rate'].every(k=>typeof r[k]==='string'&&r[k].length<=32)&&Array.isArray(r.sites)&&r.sites.length>=3&&r.sites.length<=6);
for(const a of r.sites){
fields(a,'capacity days fee km mode onward share yield');
ok(['sort','transfer','reject','unknown'].includes(a.mode));texts(a,32)
}
}
const d=row.doc;
fields(d,'id kind location model parameters revision schemaVersion sources title');
fields(d.location,'city country');fields(d.model,'fingerprint id');
ok(d.model.id==='city-planning-v1'&&Array.isArray(d.sources)&&typeof d.location.city==='string'&&typeof d.location.country==='string');
ok(d.kind==='openenviro-project'&&d.schemaVersion===1&&typeof d.title==='string'&&typeof d.id==='string'&&d.id===current.doc.id);
ok(Number.isSafeInteger(d.revision)&&d.revision>0&&d.revision<=current.doc.revision&&!seen.has(d.revision));
seen.add(d.revision);
fields(d.parameters,Object.keys(names).sort().join(' '));
for(const p of Object.values(d.parameters)){
fields(p,'source sourceId value');ok(Number.isFinite(p.value)&&typeof p.source==='string')
}
const v=k=>d.parameters[k].value;
for(const k of ['baseYear','startYear','endYear','designYear'])ok(Number.isInteger(v(k))&&v(k)>0&&v(k)<=9999);
for(const k of ['recyclingFraction','compostFractionOfResidual','compostRejectFraction'])ok(v(k)>=0&&v(k)<=1);
ok(Number.isSafeInteger(v('basePopulation'))&&v('basePopulation')>=0&&v('baseWasteRate')>=0&&Number.isInteger(v('daysInYear'))&&v('daysInYear')>0&&v('daysInYear')<=366);
if(row.facility!==null){
fields(row.facility,'kind raw source');ok(typeof row.facility.source==='string');
fields(row.facility.raw,plant);
ok(kind(row.facility.kind));texts(row.facility.raw,256)
}
}
return {bytes,rows,n:past.length,key:await sum(bytes),title:current.doc.title.slice(0,100)+' · r'+current.doc.revision};
}
let sel=null,locked=false;
function draw(){
$('preview').hidden=!sel;
if(!sel)return;
const {rows,n,key,title}=sel,{doc,facility}=rows[0],select=$('revision'),index=+select.value||0;
const ref=rows[index]||rows[0];
select.length=0;
rows.forEach((r,i)=>select.add(new Option(tr(!i?msg.now:i<=n?msg.past:msg.future)+' · r'+r.doc.revision,i)));
select.value=String(index);
text('name',title);
text('identity',doc.id+' · SHA-256 · '+key);
text('source',[doc.location.city,doc.location.country,doc.model.id].filter(Boolean).join(' · '));
$('profile').hidden=!facility;
const facts=$('facts');facts.textContent='';
for(const k in names){
const a=ref.doc.parameters[k],b=doc.parameters[k];
const value=p=>k.endsWith('Year')?String(p.value):p.value.toLocaleString($('vl').value,{style:names[k].includes('%')?'percent':'decimal',maximumSignificantDigits:17});
fact(tr(names[k]),value(a),value(b),b.source+' · '+b.sourceId)
}
function fact(label,a,b,source){
const row=make('div'),v=make('b');
row.className='fact';
v.textContent=(index&&a!==b?a+' → ':'')+b;
if(source){
const s=make('small');s.textContent=source;v.append(s)
}
row.append(label,v);facts.append(row)
}
const route=r=>r?r.kind+' · '+r.source+' · '+r.sites.map((s,i)=>'ABCDEF'[i]+' '+s.share+'%').join(' / '):'—';
if(ref.routing||rows[0].routing)fact(tr('Routing|Dağılım|Verteilung'),route(ref.routing),route(rows[0].routing));
const line=f=>f?f.kind+' · '+f.gate+' → '+f.receiver+' · '+f.parts.map(c=>c.name+' '+c.share+'%').join(' / '):'—';
if(ref.flow||rows[0].flow)fact(tr('Sorting line|Ayırma hattı|Sortierlinie'),line(ref.flow),line(rows[0].flow));
const destination=t=>t?t.kind+' · '+t.receiver+' · '+t.capacity+' t/d · '+t.space+' m³'+(t.water?' · '+t.water.capacity+' m³/d':''):'—';
if(ref.tail||rows[0].tail)fact(tr('Residuals|Kalıntılar|Reststoffe'),destination(ref.tail),destination(rows[0].tail),rows[0].tail?.source);
const old=ref.facility;
if(!facility&&!old)return;
const from=f=>f?f.kind+' · '+f.source:'—';
fact(tr('Facility|Tesis|Anlage'),from(old),from(facility));
const labels=tr('Investment limit,Direct capacity,Direct investment,Direct fixed,Direct haul,Direct variable,Discount,Freight,Total landfill,Product price,Sorting capacity,Sorting investment,Sorting fixed,Sorting haul,Sorting variable,Cost years,Sorting yield|Yatırım sınırı,Depolama kapasitesi,Depolama yatırımı,Depolama sabit gideri,Depolama mesafesi,Depolama birim gideri,İskonto,Taşıma,Toplam depolama sınırı,Ürün fiyatı,Ayırma kapasitesi,Ayırma yatırımı,Ayırma sabit gideri,Ayırma mesafesi,Ayırma birim gideri,Maliyet dönemi (yıl),Ayırma verimi|Budget,Direktkapazität,Direktinvestition,Direkt fix,Direktstrecke,Direkt variabel,Zins,Fracht,Deponie gesamt,Produktpreis,Sortierkapazität,Sortierinvestition,Sortierung fix,Sortierstrecke,Sortierung variabel,Kostenjahre,Sortierausbeute').split(',');
plant.split(' ').forEach((k,i)=>{
const get=f=>f?f.raw[k]||'∅':'—';
fact(labels[i]+' '+['€','t/d','€','€/a','km','€/t','%','€/(t·km)','t/d','€/t','t/d','€','€/a','km','€/t','','%'][i],get(old),get(facility))
})
}
function dbOp(op,key){
return new Promise((ok,no)=>{
const req=indexedDB.open('oe-project-copies-v1',1);
req.onupgradeneeded=()=>req.result.createObjectStore('files');
req.onerror=req.onblocked=()=>no(Error());
req.onsuccess=()=>{
const db=req.result;
try{
const t=db.transaction('files',op==='list'||op==='read'?'readonly':'readwrite');
const store=t.objectStore('files');let out;
t.oncomplete=()=>ok(out);t.onabort=()=>no(Error());
if(op==='list')store.getAllKeys().onsuccess=e=>out=e.target.result;
if(op==='read')store.get(key).onsuccess=e=>out=e.target.result;
if(op==='delete')store.delete(key);
if(op==='save')store.count().onsuccess=e=>{
if(e.target.result>=12)t.abort();else store.add(sel.bytes,key)
}
}catch(e){no(e)}finally{db.close()}
}
})
}
async function refresh(preferred){
const list=$('saved');list.length=0;
const keys=await dbOp('list');
for(const key of keys){
let label=tr(msg.bad);
try{
const o=await inspect(await dbOp('read',key));
if(o.key===key)label=o.title
}catch{}
list.add(new Option(label+' · '+String(key).slice(0,8),key))
}
if(!keys.length)list.add(new Option(tr(msg.empty),''));
if(preferred)list.value=preferred
}
function sync(){
const key=$('saved').value;
$('remove').disabled=$('open').disabled=!key;
$('keep').disabled=!sel||[...$('saved').options].some(o=>o.value===sel.key);
$('confirm').hidden=true
}
function see(item){
sel=item;$('revision').length=0;draw()
}
function bind(id,run){
$(id).onclick=async()=>{
if(locked)return;
locked=true;
const controls=Array.from($('vault').querySelectorAll('input,select,button')).filter(e=>!e.disabled);
controls.forEach(e=>e.disabled=true);
try{show('');await run()}
catch{show(id==='check'?'bad':'db')}
finally{controls.forEach(e=>e.disabled=false);sync();locked=false}
}
}
$('vf').onchange=()=>{see(null);show('');sync()};
bind('check',async()=>{
const f=$('vf').files[0];
ok(f&&f.size<=1048576);
see(await inspect(new Uint8Array(await f.arrayBuffer())));show('ready')
});
bind('keep',async()=>{
await dbOp('save',sel.key);await refresh(sel.key);show('ok')
});
bind('refresh',()=>refresh());
bind('open',async()=>{
const key=$('saved').value,o=await inspect(await dbOp('read',key));
ok(o.key===key);see(o);show('ready')
});
bind('erase',async()=>{
const key=$('saved').value;
await dbOp('delete',key);
if(sel&&sel.key===key)see(null);
await refresh();show('gone')
});
$('remove').onclick=()=>{$('confirm').hidden=false;$('cancel').focus()};
$('cancel').onclick=()=>{sync();$('remove').focus()};
$('saved').onchange=sync;
$('revision').onchange=draw;
$('clear').onclick=()=>{see(null);$('vf').value='';show('');sync()};
function download(blob,name){
const a=make('a');
a.href=URL.createObjectURL(blob);a.download='OpenEnviro_City.'+name;
document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('export').onclick=()=>download(new Blob([sel.bytes]),'oecity');
$('profile').onclick=()=>{
const {doc:base,facility:draft}=sel.rows[0];
download(new Blob([JSON.stringify({base,draft,schemaVersion:1})+'\n'],{type:'application/json'}),'oeprofile.json')
};
function locale(){
document.documentElement.lang=$('vl').value;
for(const id in labels)text(id,tr(labels[id]));
show($('notice').dataset.code);draw();sync()
}
$('vl').onchange=locale;
function start(){
const lang=location.hash.slice(1);
$('vl').value=['tr','de'].includes(lang)?lang:'en';
locale();

}
if(location.protocol==='file:')$('links').hidden=true;
window.addEventListener('hashchange',start);
start()
})();
