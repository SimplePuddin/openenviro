// CityDesk owns the revision. The panel caches one working copy and never writes to the project.
export function atlasPanel({root,ui:n,title,tr,apiDesk,current,key,go,btn,message,plant}){
 const css=document.createElement('link')
 css.rel='stylesheet';css.href='/p4.css'
 const loaded=new Promise((ok,no)=>{css.onload=ok;css.onerror=()=>no(Error('stylesheet'))})
 document.head.append(css)
 const L=q=>{const [t,e,d]=q.split('|');return e?tr(e,t,d):t}
 const fmt=x=>x==null?'—':typeof x!=='number'?x:x.toLocaleString(document.documentElement.lang,{maximumFractionDigits:6})
 const line=(...a)=>n('div','a-line',...a), grid=(...a)=>n('div','a-grid',...a)
 const note=x=>n('p','a-note',x),block=(x,...a)=>n('section','a-card',n('h2','',x),...a)
 const details=(x,...a)=>n('details','',n('summary','',x),...a)
 const act=(id,t,f,c)=>btn('p4-'+id,L(t),f,c)
 const table=(head,body)=>{
   const row=(a,tag)=>n('tr','',...a.map(x=>n(tag,'',fmt(x))))
   const box=n('div','a-scroll',n('table','',n('thead','',row(head,'th')),n('tbody','',...body.map(a=>row(a,'td')))))
   box.tabIndex=0;return box
 }
 const stat=(k,x,unit='')=>n('div','a-stat',n('small','',L(k)),n('strong','',typeof x==='number'?x.toLocaleString(document.documentElement.lang,{maximumFractionDigits:2}):fmt(x)),unit)
 const modes={base:'Normal|Normal|Normal',access:'Yük kısıtı|Load restriction|Lastbeschränkung',closed:'Kısıt + kapanma|Restriction + closure|Sperre + Beschränkung'}
 const cats={climate:'İklim|Climate|Klima',acid:'Asitleşme|Acidification|Versauerung',nutrient:'Ötrofikasyon|Eutrophication|Eutrophierung'}
 const labels={shift:'Vardiya|Shift|Schicht',service:'Hizmet|Service|Bedienung',opens:'Açılış|Open|Öffnung',closes:'Kapanış|Close|Schluss',start:'Başlangıç|Start|Start',
   payload:'Taşıma kapasitesi|Payload|Nutzlast',fleet:'Araç sayısı|Vehicles|Fahrzeuge',loaded:'Yüklü|Loaded|Beladen',empty:'Boş|Empty|Leer',price:'Fiyat|Price|Preis',hourly:'İşçilik|Labour|Personal',
   maintenance:'Bakım|Upkeep|Wartung',fixed:'Sabit|Fixed|Fest',source:'Kaynak|Source|Quelle',version:'Sürüm|Version|Version',credit:'Atıf|Credit|Urheber',licence:'Lisans|Licence|Lizenz',
   issued:'Yayım|Issued|Ausgabe',accessed:'Erişim|Accessed|Zugriff',distribution:'Dağıtım|Distribution|Weitergabe',region:'Bölge|Region|Region',year:'Yıl|Year|Jahr',date:'Fiyat tarihi|Price date|Preisdatum',
   currency:'Para|Currency|Währung',basis:'Temel|Basis|Basis',unit:'Birim|Unit|Einheit',name:'Ad|Name|Name',input:'Girdi|Input|Eingang',output:'Ürün|Product|Produkt',reject:'Artık|Reject|Rest',
   purity:'Saflık|Purity|Reinheit',threshold:'Alıcı eşiği|Buyer minimum|Mindestwert',energy:'Tüketim|Use|Verbrauch',permission:'Paylaşım|Sharing|Freigabe',use:'Kullanım|Use|Nutzung',
   electricity:'Elektrik|Electricity|Strom',material:'İkame|Substitution|Ersatz',water:'Su|Water|Wasser',liner:'Astar|Liner|Dichtung',cover:'Örtü|Cover|Abdeckung',diesel:'Dizel|Diesel|Diesel',ch4:'CH₄'}
 const name=k=>L(labels[k]||k)
 const reasons={return:'Dönüş yok|No return|Keine Rückfahrt',outbound:'Gidiş yok|No outbound route|Keine Hinfahrt',shift:'Vardiya aşıldı|Shift exceeded|Schicht überschritten',window:'Hizmet penceresi aşıldı|Outside service hours|Außerhalb der Öffnungszeit',fleet:'Araç yetersiz|Insufficient vehicles|Zu wenige Fahrzeuge',
   water:'Su tamponu|Water buffer|Wasserabstand',settlement:'Yerleşim tamponu|Settlement buffer|Siedlungsabstand',protected:'Koruma alanı|Protected area|Schutzgebiet',slope:'Eğim|Slope|Neigung',
   route:'Taşıma belirsiz|Haul unknown|Transport offen',factor:'Eksik faktör|Missing factor|Faktor fehlt',unit:'Birim uyuşmuyor|Unit mismatch|Einheitenkonflikt',excluded:'Dışarıda|Excluded|Ausgeschlossen',zero:'0',ok:'✓'}
 const why=k=>k?.startsWith('missing-')?L('Eksik|Missing|Fehlt')+' · '+L(reasons[k.slice(8)]||k):L(reasons[k]||k||'—')
 let state
 async function enter(p2=null){
   await loaded
   const v=current(),ref=key(),a=await apiDesk({op:'p2-review',...ref})
   if(current()!==v||a.city!==ref.id||a.revision!==ref.revision)throw Error('conflict')
   const id={...ref,sha256:a.fileSha256}
   if(state?.id.sha256===id.sha256&&p2){
     const result=await apiDesk({op:'p4-run',...id,settings:{...state.s,p2}})
     if(v!==current())throw Error('conflict')
     state={...state,last:result,s:structuredClone(result.settings),dirty:false,pending:null,prev:null}
   }else if(state?.id.sha256!==id.sha256){
     const result=await apiDesk({op:'p4-start',...id,p2})
     if(v!==current())throw Error('conflict')
     state={id,last:result,s:structuredClone(result.settings),tab:0,cat:'climate',map:true,dirty:false,pending:null}
   }
   go('atlas')
 }
 function error(e){
   const msg={balance:'Girdi, ürün ve artık toplamına eşit olmalı.|Input must equal product plus reject.|Eingang muss Produkt plus Rest entsprechen.',
     regionalRoad:'Yol uzunluklarını ve uçlarını kontrol et.|Check road lengths and endpoints.|Straßenlängen und Enden prüfen.',
     rights:'Kullanım veya paylaşım izni eksik.|Missing use or sharing permission.|Nutzungs- oder Freigaberecht fehlt.',
     provider:'Sağlayıcı, seri, dönem ve birimi kontrol et.|Check provider, series, period and unit.|Anbieter, Reihe, Zeitraum und Einheit prüfen.',
     copy:'Dosya, sürüm veya sağlama değeri uyuşmuyor.|File, version or checksum mismatch.|Datei, Version oder Prüfsumme stimmt nicht.'}
   const [code,k]=e.message.split(':')
   const x=Array.from(root.querySelectorAll('[data-field]')).find(b=>b.dataset.field===k)
   if(x){const parent=x.closest('details');if(parent)parent.open=true;x.setAttribute('aria-invalid','true');x.focus()}
   message(L(msg[code]||'Girdiyi ve sınırları kontrol et.|Check inputs and bounds.|Eingabe und Grenzwerte prüfen.')+' · '+(k||code),true)
 }
 function render(){
   const st=state,v=current(),s=st.s,r=st.last.report,f=s.fleet,g=f.geo,meta=g.profile
   if(!v||v.doc.id!==st.id.id||v.doc.revision!==st.id.revision)throw Error('conflict')
   const host=n('div',''),controls=n('div','a-stack'),out=n('div','a-stack'),status=n('div','a-status')
   host.id='p4';status.setAttribute('role','status')
   const guard=()=>{if(!host.isConnected||current()!==v||state!==st)throw Error('conflict')}
   const refresh=()=>{guard();go('atlas',false)}
   const accept=result=>{
     guard();st.last=result;st.s=structuredClone(result.settings);st.dirty=false;st.pending=null;refresh()
   }
   const run=async()=>{
     guard()
     const res=await apiDesk({op:'p4-run',...st.id,settings:s})
     if(JSON.stringify(s.fleet.geo)!==JSON.stringify(st.last.settings.fleet.geo))st.prev=st.last.settings
     accept(res)
   }
   const buttons=line(act('back','Proje|Project|Projekt',()=>go('project')),act('works','P2 · Tesis|P2 · Plant|P2 · Anlage',plant))
   const calculate=act('run','Yeniden hesapla|Recalculate|Berechnen',run,'')
   const undo=act('reset','Değişiklikleri geri al|Discard edits|Änderungen verwerfen',()=>accept(st.last))
   const tabs=line(),summary=n('div','a-stack')
   tabs.className='a-tabs'
   const list=['Güzergâh|Route|Strecke','Filo|Fleet|Flotte','Yaşam döngüsü|Life cycle|Lebenszyklus','Bölge ve fiyat|Region and prices|Region und Preise','Proses|Process|Prozess','Dosyalar|Files|Dateien']
   list.forEach((label,i)=>{
     const b=act('tab-'+i,label,()=>{st.tab=i;st.pending=null;refresh();requestAnimationFrame(()=>document.getElementById(b.id)?.focus({preventScroll:true}))})
     b.setAttribute('aria-pressed',String(i===st.tab));tabs.append(b)
   })
   root.append(host)
   host.append(n('div','a-top',n('div','',n('div','a-eyebrow','P4    /    07     ·     '+r.siteYear+'    /    r'+r.revision+'    ·    '+fmt(r.grams/1e6)+' t    ·    '+r.days+' '+L('gün|days|Tage')),
     title(L('LCA ve lojistik|LCA and logistics|LCA und Logistik'))),buttons),tabs,line(calculate,undo,status),summary,controls,out)
   const route=r.fleet.options[s.mode],t=route.totals
   const scenarios=Object.keys(modes).map(k=>[k,r.fleet.options[k]])
   const invalidate=()=>{
     st.dirty=true;st.pending=null;host.dataset.ready='no';delete host.dataset.trips;delete host.dataset.total
     status.textContent=L('Girdiler değişti. Sonuçlar ve indirme kapalı.|Inputs changed. Results and downloads paused.|Geändert. Ergebnisse und Downloads pausiert.')
     undo.hidden=false;host.querySelector('.a-map')?.remove();host.querySelectorAll('#city-p4-undo').forEach(x=>{x.disabled=true});summary.replaceChildren();out.replaceChildren();message('')
   }
   function field(id,obj,k,label=name(k),values=null,hook=null){
     const x=n(values?'select':'input','')
     x.id='a-'+id;x.dataset.field=k
     if(values){
       for(const [val,text] of (Array.isArray(values)?values.map(z=>[z,z||'—']):Object.entries(values)))x.add(new Option(L(text),val))
     }else{x.type='text';x.maxLength=180;x.autocomplete='off'}
     x.value=obj[k]??''
     const change=()=>{
       if(x.value===String(obj[k]))return
       obj[k]=x.value;x.removeAttribute('aria-invalid');invalidate();if(hook)hook(x.value)
     }
     x.oninput=change;x.onchange=change
     return n('label','',label,x)
   }
   const sharing={local:'Yalnız yerel|Local only|Nur lokal',share:'Paylaşılabilir|Shareable|Freigegeben'}
   const provenance=(obj,prefix,hook)=>details(L('Kaynak ve izinler|Source and permissions|Quelle und Rechte')+' · '+obj.source,
     grid(...['source','version','credit','licence','issued','accessed','use','distribution'].map(k=>field(prefix+k,obj,k,name(k),k==='distribution'?sharing:k==='use'?{allow:'İzin var|Allowed|Erlaubt',deny:'İzin yok|Denied|Verweigert'}:null,()=>hook?.(k)))))
   const mode=()=>field('mode',s,'mode',L('Senaryo|Scenario|Szenario'),modes)
   const roads=g.features.filter(a=>a.properties.role==='road'),sites=g.features.filter(a=>a.properties.role==='site')
   const traffic=()=>block(L('Yıllık taşıma|Annual haul|Jahrestransport'),
     table([L('Senaryo|Scenario|Szenario'),L('Sefer|Trips|Fahrten'),L('Araç|Vehicles|Fahrzeuge'),name('loaded')+' km',name('empty')+' km','h','L','EUR','kg CO₂e',L('Durum|Status|Status')],
       scenarios.map(([k,x])=>[L(modes[k]),x.trips,x.vehicles,x.totals?.loaded,x.totals?.empty,x.totals?.hours,x.totals?.litres,x.totals?.eur,x.totals?.emissions,x.issues.map(why).join(' · ')||'✓'])),
     note(L('Son sefer kısmi yükle de tam yolu gider. Engel veya yetersiz hizmet varsa yıllık toplam yok.|The last part-load travels both legs. A blocked or insufficient service has no annual total.|Auch die letzte Teillast fährt beide Strecken. Bei Hindernissen oder fehlender Kapazität keine Jahressumme.')))
   Object.assign(host.dataset,{tab:st.tab,year:r.siteYear,ready:'yes',trips:route.trips,refs:r.references.length,methods:Object.keys(route.impacts).length,total:route.impacts.climate.total??'',site:f.site})
   undo.hidden=true
   status.textContent=L('Ön inceleme|Screening|Vorprüfung')+'  ·  '+L(modes[s.mode])+'  ·  '+s.local.region+'    /    '+f.site
   if(st.tab<3)summary.append(grid(stat('Sefer|Trips|Fahrten',route.trips,L('sefer/yıl|trips/year|Fahrten/Jahr')),stat('Yakıt|Fuel|Kraftstoff',t?.litres,'L'),stat('Taşıma|Haul|Transport',t?.eur,'EUR'),stat(cats.climate,route.impacts.climate.total,'kg CO₂e · LCA')))
   if(route.issues.length)summary.append(n('div','a-warn',route.issues.map(why).join(' · ')))
   if(st.tab===0){
     const site=sites.find(x=>x.id===f.site)
     const [lon,lat]=site.geometry.coordinates
     const coords={lon,lat,slope:site.properties.slopePct}
     const move=()=>{
       const num=k=>{
         const v=String(coords[k]).replace(',','.')
         return /^-?\d+(\.\d+)?$/.test(v)?Number(v):null
       }
       site.geometry.coordinates=[num('lon'),num('lat')]
       site.properties.slopePct=num('slope')
       for(const e of roads)for(const [i,k] of ['start','end'].entries())if(e.properties[k]===site.id)e.geometry.coordinates[i]=site.geometry.coordinates
     }
     const choice=field('site',f,'site',L('Tesis|Site|Standort'),sites.map(x=>x.id),()=>refresh())
     const fields=grid(choice,mode(),field('lon',coords,'lon',L('Boylam|Longitude|Länge'),null,move),field('lat',coords,'lat',L('Enlem|Latitude|Breite'),null,move),
       field('slope',coords,'slope',L('Eğim|Slope|Neigung')+' %',null,move),field('maxSlope',f,'maxSlope',L('En yüksek eğim|Max slope|Max. Neigung')+' %'))
     const toggle=act('toggle',st.map?'Haritayı gizle|Hide map|Karte ausblenden':'Haritayı aç|Show map|Karte zeigen',()=>{st.map=!st.map;refresh()})
     const back=act('undo','Son konumu geri al|Undo last move|Position zurücksetzen',async()=>{
       const before=st.prev
       const result=await apiDesk({op:'p4-run',...st.id,settings:before})
       guard();st.prev=null;accept(result)
     })
     back.disabled=!st.prev||st.dirty
     const left=block(L('Tesis konumu|Facility location|Anlagenstandort'),fields,line(toggle,back),note(L('Haritadan seç veya koordinat gir. Yol uzunluğu ve süreleri sabit kalır. Taşıdıktan sonra değerleri gözden geçir.|Pick on the map or type coordinates. Review fixed lengths and times after moving.|Karte oder Koordinaten nutzen. Feste Längen und Zeiten nach dem Verschieben prüfen.')))
     const split=n('div','a-pair',left)
     controls.append(split)
     if(st.map&&!st.dirty){
       const map=drawMap(g,f,route,([x,y])=>{
         coords.lon=x;coords.lat=y;move();invalidate();back.disabled=true
         document.getElementById('a-lon').value=x;document.getElementById('a-lat').value=y
       },L)
       split.prepend(map)
     }
     controls.append(details(L('Yol uzunluğu ve serbest akış süresi|Road lengths and free-flow times|Straßenlängen und freie Fahrzeiten'),grid(...roads.flatMap(x=>['length','minutes'].map(k=>{
       const a={[k]:x.properties[k]}
       return field('road-'+x.id+k,a,k,x.id+' · '+(k==='length'?meta.distanceUnit:'min'),null,v=>{x.properties[k]=/^\d+([.,]\d+)?$/.test(v)?Number(v.replace(',','.')):null})
     })))))
     out.append(traffic(),block(L('Yer seçimi|Siting|Standortprüfung'),
       table([L('Tesis|Site|Standort'),'% ',why('water')+' · m',why('settlement')+' · m',L('Engeller|Exclusions|Ausschlüsse')],
       Object.entries(r.fleet.sites).map(([k,x])=>[k,x.slope,x.gaps.water,x.gaps.settlement,x.excluded.concat(r.fleet.missing.map(v=>'missing-'+v)).map(why).join(' · ')||'—'])),
       note([meta.crs,meta.title,meta.dataYear,meta.resolutionM+' m',meta.permission,meta.licence,meta.credit].join(' · '))))
   }
   if(st.tab===1){
     const ids=['',...roads.map(x=>x.id)]
     const forms=(keys,units)=>grid(...keys.split(' ').map((k,i)=>field(k,f,k,name(k)+(units[i]?' · '+units[i]:''))))
     controls.append(block(L('Erişim ve vardiya|Access and shift|Zugang und Schicht'),
       grid(mode(),field('restricted',f,'restricted',L('Yüklü araca kapalı|No loaded vehicles|Für beladene Fahrzeuge gesperrt'),ids),
       field('closed',f,'closed',L('Tümü için kapalı|Closed to all|Vollsperrung'),ids)),
       forms('payload fleet start shift opens closes service',['t','','min','min','min','min','min']),
       field('speeds',f,'speeds',L('Saatlik hız yüzdeleri · 00–23|Hourly speed percentages · 00–23|Geschwindigkeit in Prozent · 00–23')),
       note(L('Saatler gece yarısından itibaren dakika. Her saat için %10–150 arası tam sayı gir. Vardiya aynı gün biter.|Minutes from midnight. Enter 24 integer speeds from 10 to 150%. End within one day.|Minuten ab Mitternacht. 24 ganzzahlige Werte von 10 bis 150 %. Ende am selben Tag.'))),
       block(L('Filo giderleri|Fleet expenses|Flottenkosten'),forms('loaded empty price hourly maintenance fixed',['L/100 km','L/100 km','EUR/L','EUR/h','EUR/km','EUR/y'])))
     const b=r.fleet.benchmark
     out.append(traffic(),block(L('Vardiya çizelgesi|Shift schedule|Schichtplan')+' · '+L(modes[s.mode]),
       note(L('Araç başına sefer|Trips per vehicle|Fahrten pro Fahrzeug')+' ≤ '+route.dailyMax+' · '+why(route.limitedBy?.issue)),
       table(['#',name('start'),name('loaded'),'min',L('Bekleme|Waiting|Warten'),name('service'),name('empty'),'min',L('Bitiş|End|Ende'),L('Engel|Issue|Hindernis')],
         [...route.rounds,...(route.limitedBy?[route.limitedBy]:[])].map((x,i)=>[i+1,x.start,x.out?.roads.join(' → '),x.out?.minutes,x.wait,f.service,x.back?.roads.join(' → '),x.back?.minutes,x.finish,why(x.issue)])),
       ...(t?[table(['L × EUR/L','h × EUR/h','km × EUR/km',name('fixed')+' EUR','EUR'],[[t.costs.fuel,t.costs.labour,t.costs.upkeep,t.costs.fixed,t.eur]])]:[])),
       block(L('Yol uzunluğu deneyi|Road distance check|Straßenlängentest')+' · NPS Yellowstone',
         note(L('Norris → Canyon · Yalnız mesafeler gerçek. Kısıtlar kurgusal, proje dışında.|Norris → Canyon · Actual distances only. Hypothetical restrictions, outside project.|Norris → Canyon · Reale Entfernungen. Fiktive Sperrungen, getrennt vom Projekt.')),
         table([L('Kapalı|Closed|Gesperrt'),L('Gidiş|Path|Weg'),'km'],b.map((x,i)=>[['—','NC','NC + NM'][i],x?.roads.join(' → ')||why('outbound'),x?.km]))))
   }
   if(st.tab===2){
     const h=s.scope,a=s.factors,c=st.cat,x=route.impacts[c]
     const toggle=line(...Object.keys(cats).map(k=>{
       const b=act('cat-'+k,cats[k],()=>{st.cat=k;refresh()})
       b.setAttribute('aria-pressed',String(k===c));return b
     }))
     controls.append(block(L('Fonksiyonel birim ve sınır|Functional unit and boundary|Funktionelle Einheit und Grenze'),
       grid(mode(),field('unit',h,'unit',L('Yaş girdi|Wet input|Feuchte Masse'),['t','kg']),
       field('boundary',h,'boundary',L('Dahil edilenler|Included|Einbezogen'),{direct:'Doğrudan|Direct|Direkt',supply:'+ Tedarik|+ Supply|+ Bezug',fleet:'+ Tedarik ve taşıma|+ Supply and haul|+ Bezug und Transport'},v=>{
         if(v==='direct'){h.allocation='cutoff';document.getElementById('a-allocation').value='cutoff'}
         document.getElementById('a-allocation').disabled=v==='direct'
       }),field('allocation',h,'allocation',L('Tahsis|Allocation|Allokation'),{cutoff:'Kesme|Cut-off|Abschneiden',substitute:'İkame|Substitution|Ersatz'}),
       field('share',h,'share',L('İkame payı|Substitution share|Ersatzanteil')+' %')),
       note(L('Ham girdi sabittir. İkame yalnız ürün için uygulanır. Artan elektriğe kredi verilmez. P2 açık akışı|Fixed input. Substitution applies to products only. No surplus power credit. Open P2 flow|Fester Eingang. Nur Produkte erhalten Gutschriften. Kein Strombonus. Offener P2-Strom')+' · '+fmt(r.outstanding)+' t · '+L('Arıtma dışı|Bypass|Bypass')+' '+fmt(r.bypass)+' m³')),toggle)
     document.getElementById('a-allocation').disabled=h.boundary==='direct'
     const amend=()=>{
       if(a.source==='OpenEnviro'&&a.version==='S1'){
         a.source='OpenEnviro + user';a.version='S1-edit';a.credit='OpenEnviro • edited scenario'
         for(const k of ['source','version','credit'])document.getElementById('a-f-'+k).value=a[k]
       }
     }
     const group=k=>table([k==='flow'?L('Madde|Flow|Stoff'):L('Süreç|Process|Prozess'),name('fixed'),L('Dönemli|Dated|Zeitbezogen')],
       Object.entries(x.groups[k]).map(([id,v])=>[name(id),x.groups[k+'Fixed'][id],v]))
     const factorBox=block(L('Karakterizasyon faktörleri|Characterization factors|Charakterisierungsfaktoren')+' · '+x.method+' · '+x.unit,
       note(L('Boş alan eksik katsayıdır. Örnek yöntemler sentetiktir. Bölge ve başlangıç yılı yalnız elektriği etkiler.|Blank means missing. Synthetic methods. Region and start year affect electricity only.|Leer bedeutet fehlend. Synthetische Methoden. Region und Beginn betreffen nur Strom.')),
       grid(...Object.entries(a.rates).map(([k,v])=>field(k+'-'+c,v,c,name(k)+' · /'+v.unit,null,amend)),
        field('grid-'+c,a.grid,c,L('Bölgesel elektrik|Regional power|Regionalstrom')+' · /kWh',null,amend),field('region',a,'region',name('region'),null,amend),
        field('since',a,'since',L('İlk yıl|First year|Ab Jahr'),null,amend)),provenance(a,'f-'))
     controls.append(factorBox)
     out.append(block(L('Etki karşılaştırması|Impact comparison|Wirkungsvergleich')+' · '+a.version,
       note(L('Bölgesel elektrik|Regional power|Regionalstrom')+' · '+(x.regionalGrid?a.region+' ≥ '+a.since:L('Sabit katsayı kullanıldı|Fixed rate used|Fester Faktor verwendet'))+' · '+fmt(x.denominator)+' '+h.unit),
       table([L('Kategori|Category|Kategorie'),name('unit'),L('Kapsam|Coverage|Abdeckung'),name('fixed'),L('Dönemli|Dated|Zeitbezogen'),'Δ','/'+h.unit,L('Bilinen|Known|Bekannt')],
         Object.keys(cats).map(k=>[k,route.impacts[k]]).map(([k,y])=>[L(cats[k]),y.unit,y.covered+'/'+y.active+(y.active?' · '+fmt(100*y.covered/y.active)+'%':''),y.fixed,y.total,y.delta,y.intensity,y.subtotal])),
       table([L('Senaryo|Scenario|Szenario'),x.method+' · '+x.unit,'/'+h.unit],scenarios.map(([k,y])=>[L(modes[k]),y.impacts[c].total,y.impacts[c].intensity]))),
       block('LCI → LCIA · '+L(cats[c]),table([L('Süreç|Process|Prozess'),L('Madde|Flow|Stoff'),name('unit'),L('Miktar|Quantity|Menge'),L('Dahil|Included|Enthalten'),name('fixed')+' ×',L('Dönemli|Dated|Zeitbezogen')+' ×',name('fixed'),x.unit,L('Durum|Status|Status')],
         x.rows.map(y=>[y.process,name(y.flow),y.unit,y.physical,y.eligible,y.fixedRate||'—',y.rate||'—',y.fixed,y.value,why(y.reason)])),
       n('div','a-pair',group('process'),group('flow'))))
   }
   if(st.tab===3){
     const q=s.local
     controls.append(block(L('Yerel profil|Local profile|Lokales Profil'),grid(field('kind',q,'kind',L('Dayanak|Evidence|Nachweis'),{measured:'Ölçüm beyanı|Declared measurement|Messangabe',estimate:'Tahmin|Estimate|Schätzung',scenario:'Senaryo|Scenario|Szenario'}),
       field('localRegion',q,'region'),field('year',q,'year'),field('rate',q,'rate','kg / '+L('kişi / gün|person / day|Person / Tag')),field('source',q,'source'),field('permission',q,'permission',name('permission'),sharing)),
       note(L('Yerel oran ve bölgesel seri bağımsızdır. P2 kütlesini değiştirmez. Yol profiliyle aynı bölge kodunu kullan.|Local rate and regional series are independent. P2 mass stays fixed. Match the road region.|Lokaler Wert und Reihe sind unabhängig. P2-Masse bleibt fest. Gleiche Straßenregion verwenden.'))))
     s.markets.forEach((m,i)=>{
       const prefix='m'+i+'-'
       const amend=k=>{
         if(m.source==='EIA DPGAL 2024'&&k!=='source'&&!['distribution','use'].includes(k)){
           Object.assign(m,{source:'User scenario',credit:'User',version:'1',licence:'',distribution:'local'})
           for(const t of ['source','credit','version','licence','distribution'])document.getElementById('a-'+prefix+t).value=m[t]
           document.getElementById('a-'+prefix+'licence').closest('details').open=true
         }
       }
       const opts={currency:['TRY','EUR','USD'],unit:['L','USgal'],basis:{real:'Reel|Real|Real',nominal:'Nominal'}}
       controls.append(block(L('Dizel piyasası|Diesel market|Dieselmarkt')+' · '+(1+i),grid(...['region','date','price','unit','currency','basis'].map(k=>field(prefix+k,m,k,name(k),opts[k],()=>amend(k)))),provenance(m,prefix,amend)))
     })
     out.append(block(L('Ayrı fiyat duyarlılıkları|Separate price sensitivities|Getrennte Preissensitivitäten'),
       table([name('region'),name('date'),name('basis'),name('currency'),'/ L',fmt(t?.litres)+' L'],s.markets.map((m,i)=>[m.region,m.date,m.basis,m.currency,route.markets[i].perL,route.markets[i].amount])),
       note(L('EIA değerleri 2024 yıllık ortalamasıdır. Kur çevrimi yapılmaz. Filo fiyatı ayrı girilir.|EIA uses 2024 annual means. No FX conversion. Fleet price is separate.|EIA-Jahresmittel 2024. Kein Währungstausch. Flottenpreis separat.'))),
       block(L('Belediye ve bölge kayıtları|Municipal and regional records|Kommunale und regionale Daten'),
       table([name('source'),name('region'),name('year'),L('Seri|Series|Reihe'),L('Değer|Value|Wert'),name('unit'),name('licence')],
        [[q.source,q.region,q.year,q.kind,r.localAnnual,'kg/person/year',q.permission],...s.observations.map((z,i)=>[z.provider,z.region,z.year,r.observations[i].series,r.observations[i].annual,r.observations[i].unit,z.licence])]),
       ...s.observations.map(z=>details(z.provider+' · '+z.indicator,n('pre','',JSON.stringify(z,null,2)))),
       details(L('Çevrimdışı sağlayıcılar|Offline providers|Offline-Quellen'),...Object.entries(r.providers).map(([k,a])=>note([k,...a].join(' · '))))))
   }
   if(st.tab===4){
     const p=s.process,b=r.process
     const enabled=n('input','');enabled.type='checkbox';enabled.id='a-apply';enabled.checked=s.applyProcess
     enabled.onchange=()=>{s.applyProcess=enabled.checked;invalidate()}
     controls.append(block(L('İkincil işleme|Secondary processing|Nachbearbeitung')+' · '+p.schema,
       n('label','a-check',enabled,L('P2 ürününün bir kısmını işle|Process part of P2 product|Teil des P2-Produkts verarbeiten')+' · ≤ '+fmt(r.material)+' t'),
       grid(field('name',p,'name'),field('source',p,'source'),field('energy',p,'energy',name('energy')+' · kWh/t'),field('purity',p,'purity',name('purity')+' %'),field('threshold',p,'threshold',name('threshold')+' %')),
       grid(...['input','output','reject'].map(k=>n('div','a-stack',field(k,p,k),field(k+'Unit',p,k+'Unit',name(k)+' · '+name('unit'),['t/y','kg/d'])))),
       note(L('Girdi = ürün + artık. Saflık eşiğin altındaysa tümü artığa gider. Günlük değerler işletme günü ile çarpılır.|Input = product + reject. Below threshold all goes to residual. Daily values use operating days.|Eingang = Produkt + Rest. Unter Mindestwert alles zum Rest. Tageswerte je Betriebstag.'))))
     out.append(grid(stat('Hedef|Destination|Ziel',b.route),stat(labels.output,b.product,'t'),stat(labels.reject,b.residual,'t'),stat(labels.energy,b.kwh,'kWh')),
       block(L('14 referans proses|14 reference processes|14 Referenzprozesse')+' · SWOLF-Py',
       note(L('100 t yaş girdiyle bağımsız örnekler. Sütunlar sınırı ve açık farkı gösterir. Eşdeğerlik sınanmadı.|Independent wet 100 t examples. Boundaries and gaps shown. Equivalence untested.|Unabhängige 100-t-Beispiele. Grenzen und Lücken. Gleichwertigkeit ungeprüft.')),
       table(['ID','OpenEnviro',L('Sınır|Boundary|Grenze'),L('Açık fark|Gap|Lücke'),'A · t','B · t'],r.references)))
   }
   if(st.tab===5){
     const kinds={study:'Çalışma|Study|Studie',geo:'GeoJSON',process:'Proses|Process|Prozess',observation:'Gösterge|Observation|Beobachtung',factors:'Faktörler|Factors|Faktoren'}
     const upload=n('input','');upload.type='file';upload.id='a-file';upload.accept='.json,.geojson'
     const pick=n('select','');pick.id='a-kind'
     for(const [k,l] of Object.entries(kinds))pick.add(new Option(L(l),k))
     const preview=n('div','a-stack')
     const clear=()=>{st.pending=null;preview.replaceChildren()}
     pick.onchange=upload.onchange=clear
     const stage=async(kind,data)=>{
       clear()
       const result=await apiDesk({op:'p4-import',...st.id,settings:s,kind,file:data})
       guard();st.pending=result
       const arr=result.settings.observations
       const row=result.previous&&arr.find(z=>['provider','region','year'].every(k=>z[k]===result.previous[k]))
       const compare=kind==='observation'?[result.previous,row||arr.at(-1)]:kind==='geo'?[s.fleet.geo,result.settings.fleet.geo]:kind==='study'?[s,result.settings]:[s[kind],result.settings[kind]]
       const acceptButton=act('apply','Değişikliği uygula|Apply change|Änderung übernehmen',()=>{
         if(result!==st.pending)throw Error('conflict')
         st.prev=null;accept(result)
       })
       preview.append(n('div','a-warn',L('Önizleme · uygulanmadı|Preview · not applied|Vorschau · nicht übernommen')+' · '+L(kinds[kind])),
         n('div','a-pair',...compare.map((x,i)=>block(L(i?'Yeni|New|Neu':'Mevcut|Current|Aktuell'),n('pre','',JSON.stringify(x,null,2)||'—')))),
         line(acceptButton,act('cancel','Vazgeç|Cancel|Abbrechen',()=>{clear();message('')})))
       message('')
     }
     const read=act('read','Denetle ve karşılaştır|Check and compare|Prüfen und vergleichen',async()=>{
       clear()
       const file=upload.files[0]
       if(!file||file.size>150000)throw Error('size')
       const bytes=new Uint8Array(await file.arrayBuffer())
       let data=''
       for(const b of bytes)data+=String.fromCharCode(b)
       await stage(pick.value,btoa(data))
     })
     const provider=n('select','');provider.id='a-provider'
     const template=n('pre','')
     for(const k of Object.keys(r.providers))provider.add(new Option(k,k))
     provider.onchange=()=>{
       const k=provider.value,[indicator,unit,source]=r.providers[k]
       template.textContent=JSON.stringify({schema:'oe-observation/1',provider:k,indicator,unit,source,region:'',year:k==='TUIK'?'2022':'',value:'',version:'',credit:'',issued:'',accessed:'',licence:'',use:'',distribution:'local'},null,2)
     }
     provider.onchange()
     controls.append(block(L('Girdileri yeniden aç|Reopen inputs|Eingaben öffnen'),
       note(L('JSON · En çok 150 kB. Çalışma için aynı şehir kopyası gerekir. Uygulama bu sekmedeki girdileri değiştirir.|JSON · 150 kB max. Same city copy required for study. Applying replaces working inputs.|JSON · Maximal 150 kB. Studie braucht gleiche Stadtkopie. Übernahme ersetzt Arbeitseingaben.')),
       line(n('label','',L('Tür|Type|Typ'),pick),n('label','',L('Dosya|File|Datei'),upload),read),preview,
       details(L('Gösterge şablonu|Observation template|Beobachtungsvorlage'),n('label','',L('Sağlayıcı|Provider|Anbieter'),provider),
       note(L('Tarih YYYY-MM-DD. Yalnız izinle use = allow. Paylaşılabilen kayıt için distribution = share.|Date YYYY-MM-DD. Set use = allow only with permission. Shareable records use distribution = share.|Datum YYYY-MM-DD. Nur mit Erlaubnis use = allow setzen. Weitergabe mit distribution = share.')),template)))
     if(!st.dirty){
       const consent=n('input','');consent.type='checkbox';consent.id='a-consent'
       const save=line()
       for(const [kind,l] of Object.entries({...kinds,network:'P1 · Ağ|P1 · Network|P1 · Netz',impact:'LCI / LCIA · CSV'})){
         const b=act('save-'+kind,l,async()=>{
           if(!consent.checked||st.dirty||!r.share)throw Error('rights')
           const result=await apiDesk({op:'p4-export',...st.id,kind,settings:s,signature:st.last.signature,consent:true})
           const bytes=Uint8Array.from(atob(result.data),x=>x.charCodeAt(0))
           const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')
           guard()
           if(result.digest!==digest||st.dirty||!consent.checked)throw Error('conflict')
           const a=document.createElement('a')
           a.download='OpenEnviro_P4_'+kind+'.'+({impact:'csv',geo:'geojson'}[kind]||'json')
           a.href=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}))
           document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
           message('SHA-256 · '+digest)
         })
         b.disabled=true;save.append(b)
       }
       consent.disabled=!r.share
       consent.onchange=()=>{for(const b of save.children)b.disabled=!consent.checked||!r.share}
       out.append(block(L('Yerel kopya|Local copy|Lokale Kopie'),n('label','a-check',consent,L('İzinleri denetledim. İndirmeyi onaylıyorum.|I checked permissions and approve downloading.|Rechte geprüft. Download erlauben.')),
         note(L(r.share?'Gösterge son kaydı indirir. Ağ ve CSV yalnız çıktı. Kapsam P4 çalışma kopyasıdır.|Observation exports the last record. Network and CSV are output only. P4 working copy.|Letzte Beobachtung. Netz und CSV nur Ausgabe. P4-Arbeitskopie.':'Yalnız yerel izinli kayıt var. İndirme kapalı.|Local-only data. Download disabled.|Nur lokale Nutzung. Download gesperrt.')),save,note('SHA-256 · '+st.last.signature)))
     }
   }
   if(st.dirty)invalidate()
   host.append(note(L('Varsayımlar ve örnek katsayılarla ön inceleme. Projeye yazılmaz. Teknik ayrıntılar ZIP içinde source/docs/development/P4.md dosyasında.|Screening with assumptions and sample rates. No project changes. See source/docs/development/P4.md in the ZIP.|Vorprüfung mit Annahmen und Beispielwerten. Projekt bleibt unverändert. Siehe source/docs/development/P4.md im ZIP.')))
 }
 return {render,enter,error}
}

function drawMap(geo,f,route,move,L){
 const art=(tag,attrs,parent)=>{
   const a=document.createElementNS('http://www.w3.org/2000/svg',tag)
   for(const [k,v] of Object.entries(attrs))a.setAttribute(k,v)
   if(parent)parent.append(a)
   return a
 }
 const box=document.createElement('div');box.className='a-map'
 const svg=art('svg',{viewBox:'0 0 560 312',id:'a-map',role:'img','aria-label':L('Yönlü yol ağı · koordinatlarla da düzenlenir|Road graph · editable via coordinates|Straßennetz · über Koordinaten bearbeitbar')},box)
 const points=geo.features.filter(e=>e.geometry.type==='Point')
 const coords=[...points.map(a=>a.geometry.coordinates),...geo.features.filter(e=>e.geometry.type==='Polygon').flatMap(a=>a.geometry.coordinates[0])]
 const bound=i=>{const v=coords.map(a=>a[i]);return [Math.min(...v),Math.max(...v)]}
 const [west,east]=bound(0),[south,north]=bound(1)
 const m=(south+north)/2,x0=(west+east)/2,c=Math.max(.001,Math.cos(m*Math.PI/180))
 const scale=Math.min(464/(east-west||.001)/c,224/(north-south||.001))
 const xy=([lon,lat])=>[280+(lon-x0)*scale*c,156+(m-lat)*scale]
 for(let i=0;i<560;i+=28)art('path',{d:'M'+i+' 0v312M0 '+i+'h560',stroke:'#dbe8e5','stroke-width':.7},svg)
 for(const a of geo.features.filter(e=>e.geometry.type==='Polygon'))art('polygon',{points:a.geometry.coordinates[0].map(xy).join(' '),fill:'#f4d9b5',stroke:'#b8641f','stroke-dasharray':'5 3'},svg)
 for(const a of points.filter(e=>e.properties.buffer)){
   const [cx,cy]=xy(a.geometry.coordinates)
   art('circle',{cx,cy,r:a.properties.buffer*(geo.profile.distanceUnit==='km'?1:.001)/111.195*scale,fill:a.properties.role==='water'?'#b7ddf8':'#e8d2ef','fill-opacity':.72},svg)
 }
 const out=route.first?.out?.roads||[],back=route.first?.back?.roads||[]
 for(const a of geo.features.filter(e=>e.geometry.type==='LineString').sort((a,b)=>+out.includes(a.id)-+out.includes(b.id))){
   const [[x,y],[u,v]]=a.geometry.coordinates.map(xy),angle=Math.atan2(v-y,u-x)
   const color=out.includes(a.id)?'#007765':back.includes(a.id)?'#474d9a':'#94aaa8'
   const group=art('g',{transform:'translate('+x+' '+y+') rotate('+angle*180/Math.PI+') translate(0 -3)'},svg)
   const distance=Math.hypot(v-y,u-x)
   art('line',{x2:distance,stroke:color,'stroke-width':color==='#94aaa8'?2:4},group)
   art('path',{d:'M-5 -6L6 0 -5 6Z',transform:'translate('+distance*.55+' 0)',fill:color},group)
 }
 for(const a of points){
   const [cx,cy]=xy(a.geometry.coordinates),selected=a.id===f.site
   if(selected)art('circle',{cx,cy,r:19,fill:'#87dcc6'},svg)
   const color={water:'#226caa',site:'#006254',settlement:'#854c8c',origin:'#142e3b'}[a.properties.role]||'#4c6269'
   art('circle',{cx,cy,r:13,fill:color,stroke:'white','stroke-width':2},svg)
   art('text',{x:cx,y:cy+4,'text-anchor':'middle',fill:'white','font-size':a.id.length>2?9:13,'font-weight':700},svg).textContent=a.id
 }
 art('text',{x:18,y:26,fill:'#325856','font-size':13},svg).textContent='↑ N    /    CRS84'
 svg.onclick=e=>{
   const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse())
   move([+(x0+(p.x-280)/scale/c).toFixed(6),+(m-(p.y-156)/scale).toFixed(6)])
 }
 const caption=document.createElement('div')
 caption.textContent=L('Gidiş|Outbound|Hinfahrt')+'   '+(out.join(' → ')||'—')+'     /     '+L('Dönüş|Return|Rückfahrt')+'   '+(back.join(' → ')||'—')+'     ·     '+L('Turuncu alan koruma altında|Orange zone protected|Orange Zone geschützt')
 box.append(caption)
 return box
}
