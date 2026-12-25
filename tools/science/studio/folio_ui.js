// Private draft. An opened report is data only. No imported HTML enters the document.
export function folioPanel({root,ui,box,row,h,p,small,pair,btn,title,t,n,apiDesk,message,reload,ref}){
  const label={
    title:'Site and investment report|Saha ve yatırım raporu|Standort und Investition',
    length:'Length|Uzunluk|Länge',width:'Width|Genişlik|Breite',floor:'Base elevation|Taban kotu|Sohlhöhe',
    allowance:'Liner allowance|Kaplama sipariş payı|Bestellzuschlag',error:'Vertical uncertainty ±|Düşey belirsizlik ±|Höhenunsicherheit ±',
    source:'Source|Kaynak|Quelle',datum:'Elevation reference|Kot referansı|Höhenbezug',
    asOf:'Source date|Kaynak tarihi|Quellendatum',focus:'Report year|Rapor yılı|Berichtsjahr',
    origin:'Origin of heights|Kotların kaynağı|Höhenherkunft',synthetic:'Synthetic|Sentetik|Synthetisch',
    declared:'Declared|Beyan|Angegeben',cut:'Cut|Kazı|Abtrag',fill:'Fill|Dolgu|Auftrag',
    sourceFile:'Original report · HTML|Özgün rapor · HTML|Originalbericht · HTML',
    rights:'I authorize export of quantities, terrain heights and source details.|Miktarların, kotların ve kaynak bilgilerinin aktarımına izin veriyorum.|Export von Mengen, Höhen und Quellen erlauben.',
    check:'Recalculate and compare file|Yeniden hesapla ve dosyayla karşılaştır|Neu berechnen und Datei vergleichen',
    match:'Report matches. Review the inputs before running.|Rapor eşleşti. Çalıştırmadan önce girdileri incele.|Bericht stimmt überein. Eingaben vor der Berechnung prüfen.',
    folioValue:'Check the value and its unit.|Değeri ve birimini kontrol et.|Wert und Einheit prüfen.',
    folioDate:'Use a valid source date no later than the first planning year.|Geçerli bir tarih gir. Kaynak ilk planlama yılından daha yeni olamaz.|Gültiges Datum bis zum ersten Planjahr angeben.',
    folioArea:'Length × width must match the approved floor area.|Uzunluk × genişlik onaylı taban alanına eşit olmalı.|Länge × Breite muss der freigegebenen Fläche entsprechen.',
    folioFile:'Choose the original HTML (up to 900 KiB) for this study and route profile.|Aynı çalışmaya ve yol profiline ait özgün HTML dosyasını seç (en fazla 900 KiB).|Original-HTML für diese Studie und dieses Straßenprofil wählen (max. 900 KiB).',
    folioRights:'Profile limited to local use. Export is unavailable.|Profil yalnızca yerel kullanıma açık. Aktarım kapalı.|Profil nur lokal nutzbar. Export gesperrt.',
    folioParity:'Calculation methods disagree.|Hesap yöntemleri uyuşmuyor.|Berechnungsmethoden weichen ab.'
  }
  const tr=k=>t(label[k]),el=(tag,...children)=>ui(tag,'',...children)
  const grid=(...items)=>ui('div','net-grid',...items)
  const named=(key,node)=>{node.id='fr-'+key;return node}
  const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
  const card=(name,v)=>ui('div','lc-card',small(name),el('strong',v))
  const blank=()=>({length:'',width:'',floor:'',datum:'',source:'',asOf:'',origin:'',allowance:'',error:'',grid:Array(9).fill(''),focus:''})
  let epoch=0,ctx,draft,result,accepted=false,matched
  function leave(){epoch++;ctx=draft=result=matched=null;accepted=false}
  async function start(){
    leave()
    const token=epoch,c=await apiDesk({op:'folio-context',...ref()})
    if(epoch!==token)return
    ctx=c;draft=blank();reload()
  }
  function error(code,key,why){
    const input=document.getElementById('fr-'+(code==='folioFile'?'file':key))
    if(input){input.setAttribute('aria-invalid','true');input.focus()}
    message(label[code]?tr(code):why,true)
  }
  function form(){
    const ok=named('ok',el('input'));ok.type='checkbox';ok.checked=accepted
    const check=btn('fr-check',tr('check'),async()=>{
      const saved=record
      if(!saved||saved.file!==file.files[0])throw Error('folioFile')
      const token=epoch
      const reply=await apiDesk({op:'folio-check',...ref(),data:saved.data,confirm:true})
      if(token!==epoch||saved!==record||!file.isConnected)return
      if(reply.sha256!==saved.sha)throw Error('folioFile')
      matched=reply;draft=reply.settings;accepted=false
      reload()
    })
    let record=null
    const file=named('file',el('input'));file.type='file';file.accept='.html,text/html'
    const note=named('note',el('p'));note.setAttribute('role','status')
    if(matched)note.textContent=tr('match')+' '+matched.language.toUpperCase()+' · '+matched.sha256
    check.disabled=true
    function reset(){
      epoch++
      accepted=ok.checked=false
      run.disabled=true
      note.textContent=''
      file.removeAttribute('aria-invalid')
      delete file.dataset.sha256
      record=matched=null
      check.disabled=true
      message('')
    }
    function edit(){reset();file.value=''}
    file.onchange=async()=>{
      reset()
      const token=epoch,item=file.files[0]
      if(!item)return
      const live=()=>token===epoch&&file.isConnected&&file.files[0]===item
      try{
        if(!item.size||item.size>921600)throw Error()
        const bytes=new Uint8Array(await item.arrayBuffer())
        if(!live())return
        if(bytes.length!==item.size)throw Error()
        const sha=await hash(bytes)
        if(!live())return
        let str=''
        for(let i=0;i<bytes.length;i+=16384)str+=String.fromCharCode(...bytes.subarray(i,i+16384))
        record={file:item,data:btoa(str),sha}
        file.dataset.sha256=sha
        note.textContent='SHA-256 · '+sha
        check.disabled=false
      }catch{
        if(live())error('folioFile')
      }
    }
    function field(key,unit='',i=null){
      const node=named(key,el('input'))
      const number=i!==null||['length','width','floor','error','allowance'].includes(key)
      if(key==='asOf')node.type='date'
      if(number&&i===null)node.inputMode='decimal'
      const text=i===null?tr(key):'Z'+(i+1)
      node.value=i===null?draft[key]:draft.grid[i]
      node.maxLength=number?20:120
      node.oninput=()=>{
        edit()
        node.removeAttribute('aria-invalid')
        const value=number?node.value.trim().replace(',','.'):node.value
        if(i===null)draft[key]=value
        else draft.grid[i]=value
      }
      return el('label',text+(unit?' · '+unit:''),node)
    }
    function select(k,options){
      const node=named(k,el('select'))
      node.add(new Option('—',''))
      for(const v of options)node.add(new Option(k==='origin'?tr(v):v,v))
      node.value=draft[k]
      node.onchange=()=>{edit();node.removeAttribute('aria-invalid');draft[k]=node.value}
      return el('label',tr(k),node)
    }
    const run=btn('fr-run',t('Build report|Raporu hazırla|Bericht erstellen'),async()=>{
      const token=epoch,v=await apiDesk({op:'folio-run',...ref(),settings:structuredClone(draft),confirm:accepted})
      if(token!==epoch)return
      if(matched&&matched.proof!==v.proof)throw Error('conflict')
      result=v;matched=null;accepted=false;reload()
    },'')
    run.disabled=!accepted
    ok.onchange=()=>{accepted=ok.checked;run.disabled=!accepted}
    const sample=btn('fr-example',t('Use synthetic slope|Sentetik eğimi kullan|Beispielhang laden'),()=>{
      reset();draft=structuredClone(ctx.example);reload()
    })
    const clear=btn('fr-clear',t('Clear inputs|Girdileri temizle|Eingaben löschen'),()=>{reset();draft=blank();reload()})
    root.append(box(h(t('01 · Rectangular base|01 · Dikdörtgen taban|01 · Rechteckige Sohle')),
      p(t('Enter the dimensions of the approved footprint. The allowance changes the order only.|Onaylı tabanın boyutlarını gir. Pay yalnızca sipariş miktarını değiştirir.|Abmessungen der freigegebenen Grundfläche eingeben. Der Zuschlag betrifft nur die Bestellung.')),
      row(sample,clear),grid(field('length','m'),field('width','m'),field('floor','m'),field('allowance','%'),
        select('focus',Array.from({length:ctx.last-ctx.first+1},(_,i)=>String(i+ctx.first)))),
      grid(field('datum'),field('source'),field('asOf'),select('origin',['synthetic','declared']),field('error','m'))))
    const points=ui('div','fr-points',...[6,7,8,3,4,5,0,1,2].map(i=>field('z'+i,'m',i)))
    root.append(box(h(t('02 · Terrain heights|02 · Arazi kotları|02 · Geländehöhen')),
      p(t('North at top. Z1 is southwest, Z9 northeast. Points are half a side apart. Enter ? for a missing height to withhold earthworks.|Kuzey üsttedir. Z1 güneybatı, Z9 kuzeydoğu köşesidir. Aralıklar kenarların yarısıdır. Eksik kot için ? girersen kazı ve dolgu hesaplanmaz.|Norden oben. Z1 liegt im Südwesten, Z9 im Nordosten. Abstand je halbe Seitenlänge. Bei fehlender Höhe ? eingeben, dann entfallen Erdmengen.')),
      points,ui('label','cap-approval',ok,t('I reviewed the dimensions, heights and sources.|Boyutları, kotları ve kaynakları inceledim.|Maße, Höhen und Quellen geprüft.')),row(run)))
    root.append(box(h(t('Check a saved report|Kayıtlı raporu doğrula|Bericht prüfen')),
      p(t('Select the original file, then compare. A match loads only the geometry inputs.|Özgün dosyayı seçip karşılaştır. Eşleştiğinde yalnız geometri girdileri yüklenir.|Originaldatei wählen und vergleichen. Bei Übereinstimmung werden nur Geometrieeingaben geladen.')),
      el('label',tr('sourceFile'),file),note,row(check)))
  }
  function review(){
    const {geometry:g,focus:y,settings:s}=result
    const year=String(y.year),unit=(x,u)=>n(x)+' '+u
    const picture=named('diagram',el('img'))
    picture.alt=t('Equal cells and south section. Dimensions follow.|Eşit hücreler ve güney kesiti. Ölçüler aşağıda.|Gleiche Zellen und Südschnitt. Maße folgen.')
    picture.src='data:image/svg+xml;base64,'+result.section
    const summary=box(h(t('Base and south section|Taban ve güney kesiti|Sohle und Südschnitt')),picture,
      pair(t('Cell width|Hücre genişliği|Zellenbreite'),unit(g.pitch,'m')),
      pair(t('Cell area|Hücre alanı|Zellenfläche'),unit(g.cellArea,'m²')),
      pair(t('Grid spacing|Ağ aralığı|Rasterweite'),n(g.dx)+' × '+unit(g.dy,'m')),
      pair(tr('datum'),s.datum+' · '+unit(g.floor,'m')),pair(tr('source'),s.source+' · '+s.asOf))
    summary.id='fr-summary'
    if(!g.earth)summary.append(ui('p','lc-alert',t('Missing heights. No cut or fill estimate.|Eksik kot var. Kazı ve dolgu hesabı yok.|Höhen fehlen. Keine Erdmengen.')+' '+g.missing.map(i=>'Z'+(i+1)).join(', ')))
    else for(const key of ['cut','fill']){
      const a=g.earth
      summary.append(pair(tr(key),unit(a.nominal[key],'m³')+' · '+n(Math.min(a.low[key],a.high[key]))+'–'+unit(Math.max(a.low[key],a.high[key]),'m³')))
    }
    summary.append(small(tr('error')+' '+unit(Number(s.error),'m')))
    root.append(summary,box(h(t('End of year|Yıl sonu|Jahresende')+' · '+year),
      pair(t('Liner order|Kaplama siparişi|Bestellmenge'),unit(y.order,'m²')),
      pair(t('Placed cover|Uygulanan örtü|Eingebaute Abdeckung'),unit(y.soil,'m³')),
      pair(t('Free space|Boş hacim|Freiraum'),unit(y.remaining,'m³')),
      pair(t('Design margin|Tasarım marjı|Planungsreserve'),unit(y.designMargin,'m³')),
      pair(t('Diverted mass|Yönlendirilen kütle|Umgeleitete Masse'),unit(y.blocked,'t')),
      pair(t('Base PV over the period|Dönemin baz bugünkü değeri|Barwert der Periode'),unit(result.costs.base,'€')),
      small(t('Service already covers transport. Fleet figures stay separate.|Hizmet bedeli taşımayı içerir. Filo verileri ayrı tutulur.|Transport ist im Service enthalten. Flottenwerte bleiben separat.'))))
    if(!ctx.canShare){root.append(ui('p','lc-alert',tr('folioRights')));return}
    const release=named('release',el('input'));release.type='checkbox'
    const buttons=['html','csv','dxf'].map(format=>{
      const text={html:'Report · HTML|Rapor · HTML|Bericht · HTML',csv:'Annual data · CSV|Yıllık veriler · CSV|Jahreswerte · CSV',dxf:'Metres · DXF|Metre · DXF|Meter · DXF'}
      const b=btn('fr-'+format,t(text[format]),async()=>{
        const token=epoch
        const v=await apiDesk({op:'folio-export',...ref(),format,language:document.documentElement.lang,
          settings:result.settings,proof:result.proof,confirm:true,release:release.checked})
        if(token!==epoch||!release.isConnected||!release.checked)return
        const bytes=Uint8Array.from(atob(v.data),x=>x.charCodeAt(0))
        const sha=await hash(bytes)
        if(token!==epoch||!release.isConnected||!release.checked)return
        if(sha!==v.sha256)throw Error('conflict')
        const uri=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}))
        const link=el('a');link.href=uri;link.download='OpenEnviro_Site_Report.'+format
        document.body.append(link);link.click();link.remove()
        setTimeout(()=>URL.revokeObjectURL(uri),30000);message('SHA-256 · '+sha)
      })
      b.disabled=true;return b
    })
    release.onchange=()=>{for(const b of buttons)b.disabled=!release.checked}
    root.append(box(h(t('Private files|Özel dosyalar|Private Dateien')),
      p(t('Open the HTML offline to print on A4 or save as PDF. Change the Studio language before saving another edition.|HTML dosyasını çevrimdışı açıp A4 yazdır veya PDF kaydet. Başka bir dilde kaydetmek için Stüdyo dilini değiştir.|HTML offline öffnen, auf A4 drucken oder als PDF speichern. Für eine andere Sprache vor dem Export die Sprache wechseln.')),
      ui('label','cap-approval',release,tr('rights')),row(...buttons),small('SHA-256 · '+result.proof)))
  }
  function render(name,revision){
    root.append(ui('div','desk-step',name+' · r'+revision+' · '+ctx.first+'–'+ctx.last),title(tr('title')))
    const tools=row(btn('fr-back',t('Back to fleet|Filoya dön|Zurück zum Fuhrpark'),()=>{leave();reload()}))
    if(result)tools.append(btn('fr-edit',t('Edit geometry|Geometriyi düzenle|Geometrie bearbeiten'),()=>{epoch++;result=null;accepted=false;reload()}))
    root.append(tools,ui('div','lc-cards',card(t('Approved area|Onaylı alan|Freigegebene Fläche'),n(ctx.area)+' m²'),
      card(t('Gross volume|Brüt hacim|Bruttovolumen'),n(ctx.space)+' m³'),card(t('Cells|Hücreler|Zellen'),String(ctx.cells))))
    if(result)review()
    else form()
  }
  return {start,render,leave,error,opened:()=>!!ctx}
}
