// Local review from one selected investment schedule. Never persists coordinates.
import {folioPanel} from './folio_ui.js'
export function regionalPanel({root,ui,box,row,h,p,small,pair,btn,title,t,n,apiDesk,message,reload,ref}){
  let ctx,draft,result,year,focus,mode,ok=false,epoch=0
  const names={
    head:'Sites and fleet|Sahalar ve filo|Standorte und Fuhrpark',local:'Local|Yerel|Lokal',outside:'External|Dış hizmet|Extern',
    open:'Roads open|Yollar açık|Straßen offen',closed:'With closure|Kapanma halinde|Mit Sperrung',
    close:'Closed direction|Kapanan yön|Gesperrte Richtung',since:'Closed from|Kapanış yılı|Gesperrt ab',
    payload:'Payload|Faydalı yük|Nutzlast',days:'Operating days|Çalışma günü|Betriebstage',
    shift:'One daily shift|Günlük tek vardiya|Eine Schicht pro Tag',service:'Service per round trip|Sefer başına hizmet|Service je Umlauf',
    fleet:'Available vehicles|Mevcut araç|Verfügbare Fahrzeuge',maxSlope:'Maximum slope|En yüksek eğim|Maximale Neigung',
    loaded:'Loaded|Yüklü|Beladen',empty:'Empty|Boş|Leer',price:'Fuel price|Yakıt fiyatı|Kraftstoffpreis',
    factor:'Fuel emissions|Yakıt emisyonu|Kraftstoffemissionen',hourly:'Driver|Sürücü|Fahrpersonal',
    maintenance:'Maintenance|Bakım|Wartung',fixed:'Per active vehicle|Aktif araç başına|Je aktivem Fahrzeug',
    water:'Water buffer|Su tamponu|Gewässerpuffer',settlement:'Settlement buffer|Yerleşim tamponu|Siedlungspuffer',
    protected:'Protected zone|Koruma alanı|Schutzgebiet',slope:'Slope|Eğim|Neigung',road:'Roads|Yol ağı|Straßen',
    missing:'Missing layer|Eksik katman|Fehlende Ebene',idle:'No demand|Talep yok|Kein Bedarf',
    out:'No outbound path|Gidiş yolu yok|Keine Hinfahrt',back:'No return path|Dönüş yolu yok|Keine Rückfahrt',
    none:'No ranking|Sıralama yok|Keine Rangfolge',site:'Site|Saha|Standort',year:'Year|Yıl|Jahr',
    air:'Straight line|Kuş uçuşu|Luftlinie',fuel:'Fuel|Yakıt|Kraftstoff',cost:'Fleet cost|Filo gideri|Fuhrparkkosten',
    trips:'Trips|Sefer|Fahrten',hours:'Work|Çalışma|Arbeitszeit',emissions:'Emissions|Emisyon|Emissionen',
    total:'Annual requirement|Yıllık ihtiyaç|Jahresbedarf',scenario:'Scenario|Senaryo|Szenario'
  }
  const text=k=>t(names[k])
  const grid=(...kids)=>ui('div','net-grid',...kids)
  const card=(caption,value,...other)=>ui('div','lc-card',small(caption),el('strong',value),...other)
  const eur=x=>n(x)+' €',kg=x=>n(x)+' kg CO₂e',mass=x=>n(x)+' t',km=x=>n(x)+' km'
  const folio=folioPanel({root,ui,box,row,h,p,small,pair,btn,title,t,n,apiDesk,message,reload,
    ref:()=>({...ref(),regional:result.settings,regionalProof:result.proof})})
  const leave=()=>{folio.leave();epoch++;ctx=draft=result=null;ok=false}
  async function start(){
    leave()
    const token=epoch,v=await apiDesk({op:'regional-context',...ref()})
    if(token!==epoch)return
    ctx=v;reload()
  }
  function error(code,k,why){
    if(folio.opened())return folio.error(code,k,why)
    const field=$('rg-'+k)
    if(field){field.setAttribute('aria-invalid','true');field.focus()}
    const msg={
      regionalInput:'Check the value, unit and range.|Değeri, birimi ve aralığı kontrol et.|Wert, Einheit und Bereich prüfen.',
      regionalFile:'Check the file, dates, geometry and required fields.|Dosyayı, tarihleri, geometriyi ve zorunlu alanları kontrol et.|Datei, Daten, Geometrie und Pflichtfelder prüfen.',
      regionalCRS:'Use CRS84 longitude, latitude and closed rectangles.|CRS84 boylam, enlem ve kapalı dikdörtgen kullan.|CRS84 mit Länge, Breite und geschlossenen Rechtecken verwenden.',
      regionalRights:'Check local use and export rights.|Yerel kullanım ve aktarım izinlerini kontrol et.|Nutzungs- und Exportrechte prüfen.',
      regionalRegion:'Check area, period and price year.|Bölge, dönem ve fiyat yılını kontrol et.|Gebiet, Zeitraum und Preisjahr prüfen.',
      regionalUnit:'Use m or km, kg or t and EUR.|m veya km, kg veya t ve EUR kullan.|m oder km, kg oder t und EUR verwenden.',
      regionalBasis:'Use the same investment decision and original file.|Aynı yatırım kararını ve özgün dosyayı kullan.|Gleiche Investition und Originaldatei verwenden.',
      regionalRoad:'Check road endpoints, direction and length.|Yol uçlarını, yönü ve uzunluğu kontrol et.|Endpunkte, Richtung und Länge prüfen.',
      regionalParity:'Calculations disagree.|Hesaplar uyuşmadı.|Berechnungen weichen ab.'
    }
    message((names[k]?text(k)+' · ':'')+(msg[code]?t(msg[code]):why),true)
  }
  function revoke(){
    ok=false;message('')
    if($('rg-ok')){$('rg-ok').checked=false;$('city-rg-run').disabled=true}
  }
  function form(){
    const file=el('input');file.id='rg-file';file.type='file';file.accept='.geojson,.json';file.onchange=revoke
    const read=btn('rg-restore',t('Load for review|İncelemek için yükle|Zur Prüfung laden'),async()=>{
      revoke()
      const f=file.files[0],token=epoch,id=ref()
      if(!f||f.size>65536)throw Error('regionalFile')
      const data=btoa(Array.from(new Uint8Array(await f.arrayBuffer()),x=>String.fromCharCode(x)).join(''))
      if(token!==epoch)return
      const v=await apiDesk({op:'regional-restore',...id,data})
      if(token!==epoch)return
      draft=v;reload()
    })
    root.append(box(h(t('01 · Offline profile|01 · Çevrimdışı profil|01 · Offline-Profil')),
      p(t('Load a road profile or reopen your inputs. A profile alone leaves operating assumptions blank.|Bir yol profili yükle veya girdilerini yeniden aç. Tek başına profil işletme varsayımlarını boş bırakır.|Straßenprofil oder Eingaben öffnen. Ein Profil allein lässt Betriebswerte leer.')),
      row(btn('rg-example',t('Use synthetic network|Sentetik ağı kullan|Beispielnetz laden'),()=>{
        ok=false;draft=structuredClone(ctx.example);reload()
      },''),btn('rg-clear',t('Clear|Temizle|Leeren'),()=>{ok=false;draft=null;reload()})),
      ui('label','','GeoJSON / JSON · 64 KiB',file),row(read)))
    if(!draft)return
    const meta=draft.geo.profile,roads=draft.geo.features.filter(f=>f.properties.role==='road')
    const field=(k,unit)=>{
      const a=el(k==='close'?'select':'input')
      a.id='rg-'+k
      if(k==='close'){
        for(const r of roads)a.add(new Option(r.id+' · '+r.properties.start+' → '+r.properties.end,r.id))
        if(!roads.length)a.add(new Option(text('missing'),''))
      }else{a.type='text';a.maxLength=12;a.inputMode='decimal'}
      a.value=draft[k]
      a[k==='close'?'onchange':'oninput']=()=>{draft[k]=a.value;a.removeAttribute('aria-invalid');revoke()}
      return ui('label','',text(k),small(unit),a)
    }
    const check=el('input');check.type='checkbox';check.id='rg-ok';check.checked=ok
    const run=btn('rg-run',t('Compare routes|Rotaları karşılaştır|Routen vergleichen'),async()=>{
      const token=epoch,settings=structuredClone(draft)
      for(const k in settings)if(typeof settings[k]==='string')settings[k]=settings[k].trim().replace(',','.')
      const v=await apiDesk({op:'regional-run',...ref(),settings,confirm:ok})
      if(token!==epoch)return
      result=v;draft=structuredClone(v.settings);year=Number(draft.since);mode='closed'
      focus=v.scenarios.closed.best||v.scenarios.closed.options[0].site||v.external
      reload()
    },'')
    run.disabled=!ok
    check.onchange=()=>{ok=check.checked;run.disabled=!ok}
    const permission=meta.permission==='share'?t('Export by consent|Onayla aktarılabilir|Export nach Zustimmung'):
      t('Local use only|Yalnız yerel kullanım|Nur lokale Nutzung')
    const kind=meta.provenance==='synthetic'?t('Synthetic|Sentetik|Synthetisch'):t('Declared|Beyan|Angegeben')
    const span=ctx.first+'–'+ctx.last
    const geometry=ui('details','rg-geometry',el('summary',t('Inspect locations and roads|Konumları ve yolları incele|Orte und Straßen prüfen')))
    const roles={origin:t('Origin|Çıkış|Ursprung'),site:text('site'),external:text('outside'),
      junction:t('Junction|Kavşak|Knoten'),water:text('water'),settlement:text('settlement'),protected:text('protected')}
    for(const f of draft.geo.features){
      const a=f.properties,unit=' '+meta.distanceUnit
      if(a.role==='road')geometry.append(pair(f.id+' · '+a.start+' → '+a.end,n(a.length)+unit+' · '+a.minutes+' min'))
      else{
        const coords=f.geometry.coordinates
        const where=a.role==='protected'?[coords[0][0],coords[0][2]].map(x=>x.join(' / ')).join(' – '):coords.join(' / ')
        geometry.append(pair(f.id+' · '+roles[a.role],where+('buffer' in a?' · '+n(a.buffer)+unit:'')+
          (a.role==='site'?' · '+text('slope')+' '+(a.slopePct===null?'—':n(a.slopePct)+' %'):'')))
      }
    }
    root.append(box(h(kind+' · '+meta.title),
      p([meta.publisher,meta.sourceId,meta.version,meta.country,meta.region,meta.dataYear,meta.resolutionM+' m'].join(' · ')),
      small([meta.issued+' → '+meta.accessed,meta.credit,meta.licence,permission].join(' · ')),
      p([meta.crs,meta.distanceUnit+' → km',meta.payloadUnit+' → t',meta.priceYear+' EUR',meta.start+'–'+meta.end,text('road')+' × '+roads.length].join(' · ')),geometry,
      small(t('Local site screening requires water, settlement, protected areas, slopes and roads. Missing layers stop ranking.|Saha taraması için su, yerleşim, koruma alanı, eğim ve yol gerekir. Eksik katman sıralamayı durdurur.|Wasser, Siedlung, Schutzgebiet, Neigung und Straßen erforderlich. Fehlende Ebenen verhindern die Rangfolge.'))),
      box(h(t('02 · Access and shifts|02 · Erişim ve vardiya|02 · Zufahrt und Schichten')),
        grid(field('close',t('One direction|Tek yön|Eine Richtung')),field('since',span),field('maxSlope','0–100 %')),
        grid(field('payload',meta.payloadUnit==='kg'?'1–100 000 kg':'0.001–100 t'),field('days','1–365'),
          field('shift','1–1440 min'),field('service','0–1440 min'),field('fleet','0–1000')),
        small(t('Full round trips only. Each destination has its own vehicles. Count the last partial load.|Her hedefin araçları ayrı. Yalnız tam gidiş dönüş sayılır. Son kısmi yük de sefer gerektirir.|Eigene Fahrzeuge je Ziel. Nur vollständige Umläufe. Letzte Teilladung mitzählen.'))),
      box(h(t('03 · Operating assumptions|03 · İşletme varsayımları|03 · Betriebsannahmen')),
        small(t('All fleet values are assumptions. Travel times exclude service.|Tüm filo değerleri varsayımdır. Yol sürelerine hizmet dahil değildir.|Alle Flottenwerte sind Annahmen. Fahrzeiten ohne Service.')),
        grid(field('loaded','0–300 L/100 km'),field('empty','0–300 L/100 km'),field('price','0–100 €/L'),
          field('factor','0–50 kg CO₂e/L'),field('hourly','0–10 000 €/h'),field('maintenance','0–1000 €/km'),
          field('fixed',t('0–10⁷ €/year|0–10⁷ €/yıl|0–10⁷ €/Jahr'))),
        small(t('Whole kg, vehicles, minutes and days. Other rates up to three decimal places. All required.|kg, araç, dakika ve gün tam sayı. Diğer değerlerde en çok üç ondalık basamak. Tüm alanlar zorunlu.|Ganze kg, Fahrzeuge, Minuten und Tage. Sonst maximal drei Nachkommastellen. Alle Felder erforderlich.')),
        ui('label','cap-approval',check,t('I checked the source, rights, units and assumptions.|Kaynak, izin, birim ve varsayımları kontrol ettim.|Quelle, Rechte, Einheiten und Annahmen geprüft.')),row(run)))
  }
  function files(){
    if(draft.geo.profile.permission!=='share'){
      root.append(p(t('Local use only. Export disabled.|Yalnız yerel kullanım. Aktarım kapalı.|Nur lokale Nutzung. Export gesperrt.')))
      return
    }
    const release=el('input');release.type='checkbox';release.id='rg-release'
    const buttons=['geojson','json','csv'].map(format=>{
      const b=btn('rg-'+format,format==='geojson'?'GeoJSON':format==='json'?t('Inputs · JSON|Girdiler · JSON|Eingaben · JSON'):
        t('Annual routes · CSV|Yıllık rotalar · CSV|Jahresrouten · CSV'),async()=>{
          const token=epoch,r=result
          const out=await apiDesk({op:'regional-export',...ref(),confirm:true,settings:r.settings,proof:r.proof,
            format,release:release.checked})
          if(token!==epoch)return
          const raw=Uint8Array.from(atob(out.data),x=>x.charCodeAt(0))
          const sum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),v=>v.toString(16).padStart(2,'0')).join('')
          if(token!==epoch)return
          if(sum!==out.sha256)throw Error('conflict')
          const link=el('a'),url=URL.createObjectURL(new Blob([raw],{type:'application/octet-stream'}))
          link.href=url;link.download='OpenEnviro_Regional.'+format;document.body.append(link);link.click();link.remove()
          setTimeout(()=>URL.revokeObjectURL(url),30000);message('SHA-256 · '+sum)
        })
      b.disabled=true;return b
    })
    release.onchange=()=>{for(const b of buttons)b.disabled=!release.checked}
    root.append(box(h(t('Keep a private copy|Özel kopya sakla|Private Kopie speichern')),
      small('GeoJSON · SHA-256 · '+result.profileHash),
      ui('label','cap-approval',release,t('I authorize export including coordinates and source details.|Koordinatları ve kaynak ayrıntılarını içeren aktarıma izin veriyorum.|Export mit Koordinaten und Quellangaben erlauben.')),row(...buttons)))
  }
  function results(){
    const r=result,s=r.settings,{open,closed}=r.scenarios
    const label=k=>k==='fleet'?t('Too few vehicles|Araç yetersiz|Zu wenige Fahrzeuge'):
      k==='shift'?t('Shift too short|Vardiya kısa|Schicht zu kurz'):text(k)
    const issues=list=>list.map(k=>k.split('-').map(label).join(' · ')).join(' / ')
    const compare=box(h(t('Lowest fleet cost over the period|Dönemin en düşük filo gideri|Geringste Gesamtkosten des Fuhrparks')))
    compare.id='rg-summary'
    if(r.missing.length)compare.append(el('p',text('missing')+' · '+issues(r.missing),'lc-alert'))
    const cards=ui('div','lc-cards')
    for(const key of ['open','closed']){
      const group=r.scenarios[key],v=group.total
      const tag=text(key)+(key==='closed'?' · '+s.close+' / '+s.since:'')
      cards.append(v?card(tag,group.best+' · '+eur(v.euros),small(n(v.litres)+' L · '+kg(v.kg)),
        small(n(v.trips)+' '+text('trips')+' · '+km(v.loadedKm+v.emptyKm))):card(tag,text('none')))
    }
    compare.append(cards)
    if(open.total&&closed.total)compare.append(pair('Δ · '+text('cost'),eur(closed.total.euros-open.total.euros)),
      pair('Δ · '+text('emissions'),kg(closed.total.kg-open.total.kg)))
    compare.append(small(t('Constant euros, no discount. Each site stays fixed for the full period. Inspect constraints by site and year.|Sabit avro, iskonto yok. Her saha tüm dönem boyunca sabit. Sınırları saha ve yıl bazında incele.|Reale Euro, ohne Abzinsung. Fester Standort über den ganzen Zeitraum. Grenzen je Standort und Jahr prüfen.')))
    const select=(key,items,value,update)=>{
      const a=el('select');a.id='rg-'+key
      for(const [code,name] of items)a.add(new Option(name,code))
      a.value=String(value);a.onchange=()=>{update(a.value);draw()}
      return ui('label','',text(key),a)
    }
    const info=el('div');info.id='rg-info';info.setAttribute('aria-live','polite')
    const controls=grid(select('scenario',[['open',text('open')],['closed',text('closed')]],mode,x=>mode=x),
      select('site',open.options.map(a=>[a.site||r.external,(a.site||r.external)+(a.site?'':' · '+text('outside'))]),focus,x=>focus=x),
      select('year',open.options[0].annual.map(y=>[y.year,String(y.year)]),year,x=>year=Number(x)))
    function draw(){
      const opt=r.scenarios[mode].options.find(a=>(a.site||r.external)===focus)
      const y=opt.annual[year-ctx.first],site=r.sites[focus]
      info.replaceChildren(el('p',focus+' · '+(opt.total?eur(opt.total.euros):issues(opt.faults)),opt.total?'ci-lead':'lc-alert'))
      if(site){
        info.append(pair(text('slope'),(site.slope===null?'—':n(site.slope)+' %')+' / '+n(Number(s.maxSlope))+' %'),
          small(t('Clearance to buffer edge. Zero or less excludes a site.|Tampon sınırına uzaklık. Sıfır ve altı sahayı eler.|Abstand zum Pufferrand. Null oder weniger schließt aus.')))
        for(const [k,v] of Object.entries(site.gaps))info.append(pair(text(k),n(v)+' m'))
      }
      info.append(h(year+' · '+text(y.state)+(y.state==='closed'?' · '+s.close:'')))
      if(y.faults.length)info.append(el('p',issues(y.faults),'lc-alert'))
      info.append(pair(text('fleet')+' / '+text('total'),s.fleet+' / '+(y.required??'—')))
      const cols=ui('div','rg-cols')
      for(const [key,node] of [['local',opt.site],['outside',r.external]]){
        if(!node)continue
        const detail=y[key+'Trip'],route=r.routes[node],line=route[y.state]
        const col=ui('section','rg-route',el('strong',text(key)+' · '+r.origin+' → '+node+' · '+mass(y[key])),
          pair(text('air'),km(route.airKm)))
        const max=Math.max(1,line.out?.m||0,line.back?.m||0,route.airKm*1000)
        for(const [dir,caption] of [['out','loaded'],['back','empty']]){
          const leg=line[dir]
          if(!leg){col.append(el('p',text(dir),'lc-alert'));continue}
          const bar=el('meter');bar.max=max;bar.value=leg.m;bar.setAttribute('aria-hidden','true')
          col.append(pair(text(caption),km(leg.m/1000)+' · '+n(leg.minutes)+' min'),bar,small(leg.roads.join(' → ')))
        }
        if(detail.minutes)col.append(pair(text('service')+' + '+text('road'),detail.minutes+' min'))
        if(detail.daily)col.append(pair(t('Trips per shift|Vardiya başına sefer|Fahrten je Schicht'),detail.daily+''),
          pair(text('trips')+' / '+text('fleet'),n(detail.trips)+' / '+n(detail.vehicles)))
        if(detail.status==='idle')col.append(p(text('idle')))
        cols.append(col)
      }
      info.append(cols)
      const z=y.total
      if(z)info.append(pair(text('loaded')+' / '+text('empty'),km(z.loadedKm)+' / '+km(z.emptyKm)),
        pair(text('fuel'),n(z.litres)+' L · '+eur(z.fuel)),pair(text('hourly'),n(z.hours)+' h · '+eur(z.labour)),
        pair(text('maintenance'),eur(z.upkeep)),pair(text('fixed'),eur(z.fixed)),
        pair(text('cost'),eur(z.euros)),pair(text('emissions'),kg(z.kg)))
    }
    draw()
    root.append(compare,box(h(t('Inspect a site and year|Saha ve yılı incele|Standort und Jahr prüfen')),controls,info,
      small(t('Bars compare the two directions for each destination. A straight line never replaces a road. Figures for excluded sites are diagnostics only.|Çubuklar her hedefin iki yönünü karşılaştırır. Kuş uçuşu mesafe yol yerine kullanılamaz. Elenen sahaların değerleri yalnız inceleme içindir.|Balken vergleichen beide Richtungen je Ziel. Luftlinie ersetzt keine Straße. Werte ausgeschlossener Standorte nur zur Prüfung.'))))
    files()
  }
  function render(name,revision){
    if(folio.opened())return folio.render(name,revision)
    root.append(el('div',[name,'r'+revision,ctx.plan,ctx.region,ctx.first+'–'+ctx.last].join(' · '),'desk-step'),title(text('head')),
      p(t('Teaching study. Service already covers transport. Fleet cost and emissions stay separate. This screening grants no site approval.|Eğitim çalışması. Hizmet taşımayı içerir. Filo gideri ve emisyonu ayrı tutulur. Ön eleme saha onayı vermez.|Lehrbeispiel. Transport ist im Angebot enthalten. Flottenkosten und Emissionen bleiben getrennt. Keine Standortfreigabe.')))
    const tools=row(btn('rg-back',t('Back to investment|Yatırıma dön|Zurück zur Investition'),()=>{leave();reload()}))
    root.append(tools)
    if(result){
      tools.append(btn('rg-edit',t('Edit assumptions|Varsayımları düzenle|Annahmen ändern'),()=>{ok=false;result=null;reload()}))
      tools.append(btn('folio',t('Site and investment report|Saha ve yatırım raporu|Standort und Investition'),folio.start,''))
      results()
    }else{
      root.append(ui('div','lc-cards',card(text('local'),mass(ctx.local)),card(text('outside'),mass(ctx.outside))))
      form()
    }
  }
  return {start,leave,opened:()=>!!ctx,render,error}
}
