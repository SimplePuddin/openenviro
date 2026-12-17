'use strict';
// Deferred after studio.js. A finance run owns an independent, frozen copy of
// a planner or size query. Stored results are never used as calculation inputs.
const financeDrafts=new Map();
const financeCopy={
 title:['09 · Investment and sales','09 · Yatırım ve satışlar','09 · Investition und Verkauf'],
 stage:['Review cash flows','Nakit akışını incele','Zahlungsströme prüfen'],
 replace:['Replace finance inputs','Finans girdilerini değiştir','Finanzeingaben ersetzen'],
 empty:['Copy a solved schedule from step 07 or 08, or reopen a finance file.','07 veya 08’de hesaplanan planı buraya kopyala ya da finans dosyası aç.','Berechneten Plan aus 07 oder 08 übernehmen oder Finanzdatei öffnen.'],
 scope:['Separate snapshot. Compare fixed schedules with the same residual intake. Sales do not change dispatch or upstream income.','Bağımsız kopya. Aynı kalıntı miktarına ait sabit planları karşılaştır. Satışlar tesis akışlarını veya önceki aşamaların gelirini değiştirmez.','Separate Kopie. Feste Pläne mit demselben Reststoffeingang vergleichen. Verkäufe ändern weder Verteilung noch vorgelagerte Erlöse.'],
 example:['Load synthetic example','Sentetik örneği yükle','Synthetisches Beispiel laden'],
 reset:['Start with blank assumptions','Boş varsayımlarla başla','Mit leeren Annahmen beginnen'],
 source:['Source, scope and date','Kaynak, kapsam ve tarih','Quelle, Umfang und Datum'],
 kind:['Input type','Girdi türü','Art der Eingabe'],
 SYNTHETIC:['Synthetic example','Sentetik örnek','Synthetisches Beispiel'],
 DECLARED:['Declared assumptions','Beyan edilen varsayımlar','Angegebene Annahmen'],
 currency:['Sale currency (3 letters)','Satış para birimi (3 harf)','Verkaufswährung (3 Buchstaben)'],
 fxEUR:['EUR per sale currency unit','1 satış parası birimi için EUR','EUR je Währungseinheit'],
 fxSource:['Exchange rate source and date','Kur kaynağı ve tarihi','Kursquelle und Datum'],
 inflation:['General inflation / year (−0.2 to 0.5)','Yıllık enflasyon (−0,2 ile 0,5)','Inflation pro Jahr (−0,2 bis 0,5)'],
 gateEURt:['Intake fee income (EUR/t of residual)','Kabul geliri (EUR/t kalıntı)','Annahmeerlös (EUR/t Reststoff)'],
 stress:['Stress scenario · multipliers','Stres senaryosu · çarpanlar','Stressszenario · Faktoren'],
 stressInfo:['1 keeps the assumption. 0.8 means 20% less. Quality changes the eligible share, never the physical output.','1 aynı değeri korur. 0,8 değeri %20 azaltır. Kalite çarpanı satışa uygun payı değiştirir. Fiziksel üretim sabit kalır.','1 ist unverändert. 0,8 entspricht 20 % weniger. Qualität ändert den verkäuflichen Anteil bei gleicher Produktion.'],
 priceFactor:['Price ×','Fiyat ×','Preis ×'],demand:['Purchase limit ×','Alım sınırı ×','Abnahmegrenze ×'],yield:['Saleable yield ×','Satılabilir verim ×','Verkäuflicher Anteil ×'],
 lastYear:['Last active year (inclusive)','Son işletme yılı (dahil)','Letztes Betriebsjahr (inklusive)'],
 maintenanceEUR:['Extra maintenance (EUR/year)','Ek bakım (EUR/yıl)','Zusätzliche Wartung (EUR/Jahr)'],
 closureEUR:['Closure (EUR)','Kapatma (EUR)','Stilllegung (EUR)'],salvageEUR:['Residual value (EUR)','Kalan değer (EUR)','Restwert (EUR)'],
 finance:['Cash flow basis','Nakit akışı esasları','Zahlungsgrundlage'],
 life:['Operation and retirement','İşletme ve kapatma','Betrieb und Stilllegung'],
 lifeInfo:['Capital, renewals, fixed and variable costs come from the schedule. Enter only additional costs. Use 0 for explicitly excluded items.','Yatırım, yenileme, sabit ve değişken giderler plandan gelir. Yalnızca ek giderleri gir. Kapsam dışında bıraktığın tutarlara 0 yaz.','Investition, Ersatz, fixe und variable Kosten aus dem Plan. Nur zusätzliche Kosten eintragen. Ausgeschlossene Beträge mit 0 angeben.'],
 markets:['Products and buyers','Ürünler ve alıcılar','Produkte und Abnehmer'],
 marketInfo:['Off by default. Unsold material follows its original route after any temporary storage. Unsold energy expires. Only net AD and WtE energy is available.','Satış başlangıçta kapalıdır. Satılamayan malzeme geçici depolama sonrası mevcut rotasını izler. Kullanılmayan enerjiye gelir yazılmaz. Yalnızca çürütme ve yakmanın net enerjisi kullanılabilir.','Verkauf anfangs aus. Ungenutztes Material folgt nach Zwischenlagerung seinem bisherigen Weg. Keine Erlöse für ungenutzte Energie. Nur Nettoenergie aus Vergärung und Verbrennung.'],
 'compost.product':['Compost','Kompost','Kompost'],'ad.cake':['Digestate cake','Katı çürütme kalıntısı','Fester Gärrest'],
 'pyrolysis.char':['Pyrolysis char','Piroliz kömürü','Pyrolysekohle'],'pyrolysis.organicCondensate':['Organic condensate','Organik kondensat','Organisches Kondensat'],
 'gasification.rawGas':['Raw gas as material','Malzeme olarak ham gaz','Rohgas als Stoff'],
 electricity:['Net electricity','Net elektrik','Nettostrom'],heat:['Useful heat','Faydalı ısı','Nutzwärme'],
 add:['Add terms','Koşul ekle','Konditionen hinzufügen'],remove:['Remove terms','Koşulu kaldır','Konditionen entfernen'],
 buyer:['Buyer or internal user','Alıcı veya iç kullanıcı','Abnehmer oder interne Nutzung'],
 quality:['Acceptance specification','Kabul ölçütü','Annahmekriterium'],
 price:['Unit price in sale currency','Satış para biriminde fiyat','Preis in Verkaufswährung'],
 annualLimit:['Annual purchase limit','Yıllık alım sınırı','Jährliche Abnahmegrenze'],
 qualified:['Eligible share after internal use (0–1)','İç kullanım sonrası uygun pay (0–1)','Geeigneter Restanteil (0–1)'],
 internal:['Internal share (0–1)','İç kullanım payı (0–1)','Eigenverbrauch (0–1)'],
 deliveryEUR:['Delivery (EUR/unit sold)','Teslimat (EUR/satılan birim)','Lieferung (EUR/verkaufte Einheit)'],
 bufferShare:['Stored share of unsold (0–1)','Satılmayanın depolanan payı (0–1)','Lageranteil am Rest (0–1)'],
 bufferEUR:['Temporary storage (EUR/t)','Geçici depolama (EUR/t)','Zwischenlagerung (EUR/t)'],
 growth:['Real price change / year (−1 to 0.5)','Yıllık reel fiyat değişimi (−1 ile 0,5)','Reale Preisänderung pro Jahr (−1 bis 0,5)'],
 ack:['I reviewed the prices, disabled sales, outlet costs and remaining values. Run locally before tax and financing.','Fiyatları, kapalı satışları, çıkış giderlerini ve kalan değerleri inceledim. Vergi ve finansman öncesi yerel hesabı çalıştır.','Preise, deaktivierte Verkäufe, Verbleibskosten und Restwerte geprüft. Lokal vor Steuern und Finanzierung berechnen.'],
 solve:['Compare investments','Yatırımları karşılaştır','Investitionen vergleichen'],
 save:['Download finance record','Finans kaydını indir','Finanzdatei herunterladen'],
 restore:['Reopen assumptions','Varsayımları yeniden aç','Annahmen wieder öffnen'],
 bad:['Check this field','Bu alanı kontrol et','Eingabe prüfen'],
 winner:['Highest present value','En yüksek bugünkü net değer','Höchster Kapitalwert'],
 loss:['Even the leading schedule has a negative NPV.','İlk sıradaki planın da bugünkü net değeri negatif.','Auch der führende Plan hat einen negativen Kapitalwert.'],
 blocked:['No ranking. Check feasibility, retirement and solve status.','Sıralama yok. Uygulanabilirliği, kapanış yılını ve çözüm durumunu incele.','Keine Rangfolge. Zulässigkeit, Stilllegung und Lösungsstatus prüfen.'],
 base:['Base market','Temel piyasa','Basismarkt'],noBuyer:['No buyer','Alıcı yok','Ohne Abnehmer'],
 gross:['Original cost','Önceki maliyet','Bisherige Kosten'],
 expense:['Cost PV after salvage','Kalan değer sonrası gider BD','Kostenbarwert nach Restwert'],
 gate:['Fee PV','Kabul geliri BD','Gebührenbarwert'],
 revenue:['Sales PV','Satış geliri BD','Verkaufsbarwert'],
 rank:['Order','Sıralama','Rangfolge'],run:['Case','Seçenek','Fall'],
 net:['Net present value','Bugünkü net değer','Kapitalwert'],rate:['Discount rate','İskonto oranı','Diskontsatz'],
 cash:['Annual cash flow','Yıllık nakit akışı','Jährliche Zahlungen'],
 cost:['Gross EUR/t','Brüt EUR/t','Brutto EUR/t'],needed:['Break-even fee EUR/t','Başabaş kabul ücreti EUR/t','Kostendeckung EUR/t'],
 recovery:['Payback (years)','Geri ödeme (yıl)','Amortisation (Jahre)'],
 discounted:['Discounted payback','İskontolu geri ödeme','Diskontierte Amortisation'],
 initial:['Start of year','Yıl başı','Jahresanfang'],end:['End of year','Yıl sonu','Jahresende'],
 sales:['Sales','Satış','Verkauf'],unsold:['Unsold','Satılmayan','Unverkauft'],
 sold:['Sold','Satılan','Verkauft'],quantity:['Production','Üretim','Produktion'],
 routed:['Unsold cost','Satılamayanın gideri','Restkosten'],
 info:['EUR in the study price year. Per tonne of incoming residual. IRR is withheld for ambiguous cash flows. Payback requires sustained recovery.','Çalışmanın fiyat yılına ait EUR ve gelen kalıntı tonu kullanılır. Belirsiz nakit akışında tek bir iç kârlılık oranı verilmez. Geri ödeme için birikmiş nakdin pozitif veya sıfır kalması gerekir.','EUR im Bezugsjahr je Tonne Reststoff. Kein eindeutiger interner Zins bei mehrdeutigen Zahlungsströmen. Amortisation erfordert dauerhafte Deckung.'],
 changed:['The leading case changes under stress.','Stres altında ilk sıradaki seçenek değişiyor.','Im Stressszenario wechselt der führende Fall.'],
 expand:['Stage capacity increase','Kapasite artışını tarihlendir','Ausbau zeitlich planen'],
 undoExpand:['Use full size at opening','Açılışta tam kapasiteye dön','Volle Größe ab Eröffnung'],
 expansionInfo:['For a larger option, pay the base investment first. Add only upgrade cost at the start of the chosen year. Earlier flows must fit the base size.','Büyük seçenekte önce ilk yatırım bedeli ödenir. Seçilen yılın başında yalnızca artış maliyeti eklenir. Önceki akışlar ilk kapasiteye sığmalıdır.','Bei größerer Option zuerst Grundinvestition, dann nur Ausbaukosten am Jahresanfang. Frühere Mengen müssen zur Grundkapazität passen.'],
 expansionYear:['First expanded year','Artırılmış kapasitenin ilk yılı','Erstes Ausbaujahr'],
 expansionCost:['Incremental capital (EUR)','Ek yatırım (EUR)','Ausbaukosten (EUR)'],
 EXPANSION_CONFLICT:['Incompatible expansion year or capacity','Artış yılı veya kapasite uyumsuz','Ausbaujahr oder Kapazität unvereinbar'],
 RETIREMENT_CONFLICT:['Flow after retirement','Kapanışla çelişen akış','Menge nach Stilllegung'],
 INFEASIBLE:['Infeasible','Uygulanamaz','Unzulässig'],NONOPTIMAL:['Unconfirmed','Doğrulanamadı','Unbestätigt'],
};
function fin(k){return financeCopy[k]?.[['en','tr','de'].indexOf(lang)]??k;}
function financeState(run){
 if(!financeDrafts.has(run.id))financeDrafts.set(run.id,{q:null,out:null,open:false,ack:false,restore:false});
 return financeDrafts.get(run.id);
}
function financeSetup(run,query,example=false){
 const design=structuredClone(query);design.acknowledged=false;
 const fixed=design.planner??design,techs=Object.keys(fixed.routes),end=run.plans[0].annual.at(-1).year;
 const life={},markets={};
 for(const k of techs)life[k]=example?{lastYear:end,maintenanceEUR:0,closureEUR:0,salvageEUR:0}:{};
 for(const k of ['compost.product','ad.cake','pyrolysis.char','pyrolysis.organicCondensate','gasification.rawGas']){
  if(techs.includes(k.split('.')[0]))markets[k]=null;
 }
 if(techs.includes('wte')||techs.includes('ad')){markets.electricity=null;markets.heat=null;}
 const q={technology:'portfolio-finance',design,life,markets,stress:{},priceYear:run.priceYear,kind:'DECLARED',acknowledged:false};
 if(example){
  Object.assign(q,{kind:'SYNTHETIC',source:'Teaching case',currency:'EUR',fxEUR:1,fxSource:'EUR',inflation:.02,gateEURt:0,stress:{price:.1,demand:.5,yield:.75}});
  const k=Object.hasOwn(markets,'gasification.rawGas')?'gasification.rawGas':Object.keys(markets)[0];
  if(k)markets[k]={buyer:'Teaching buyer',quality:'Declared feedstock',source:'Teaching quote',price:200,annualLimit:1000,qualified:1,internal:0,deliveryEUR:0,bufferShare:0,bufferEUR:0,growth:0};
 }
 Object.assign(financeState(run),{q,out:null,open:true,ack:false});
 renderResults();$('fin-panel').scrollIntoView({block:'start'});status(t('ready'));
}
function financeStage(run,query,id){
 return sizeAction(id,fin(financeState(run).q?'replace':'stage'),()=>financeSetup(run,query));
}


function renderFinance(parent,run){
 const s=financeState(run),q=s.q,box=el('details',undefined,'decision-section');
 box.id='fin-panel';box.open=s.open;box.ontoggle=()=>{if(box.isConnected)s.open=box.open;};
 parent.append(box);box.append(el('summary',fin('title')));
 const result=el('div');result.id='fin-result';result.setAttribute('aria-live','polite');
 const ack=el('input');ack.id='fin-ack';ack.type='checkbox';ack.checked=s.ack;
 const invalidate=()=>{s.ack=false;ack.checked=false;s.out=null;result.replaceChildren();};
 const readers=[];
 function field(grid,obj,key,id,label=key,unit='',text=false){
  const name=fin(label)+(unit?' · '+unit:''),l=el('label',name),e=el('input');
  l.htmlFor=e.id='fin-'+id+key;e.type='text';e.value=obj[key]??'';e.autocomplete='off';e.maxLength=text?500:32;
  if(!text)e.inputMode=key==='lastYear'?'numeric':'decimal';
  e.oninput=()=>{obj[key]=e.value;e.removeAttribute('aria-invalid');invalidate();};
  l.append(e);grid.append(l);
  readers.push(()=>{
   const str=e.value.trim(),token=str.replace(',','.'),v=Number(token);
   const bad=text?(!str||(key==='currency'&&!/^[A-Z]{3}$/.test(str))):
    (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(token)||!Number.isFinite(v)||
     (v===0&&/[1-9]/.test(token.split(/e/i)[0]))||(v!==0&&Math.abs(v)<1e-12)||
     (key==='lastYear'&&(!Number.isInteger(v)||v<run.plans[0].annual[0].year||v>run.plans[0].annual.at(-1).year))||
     (['internal','qualified','bufferShare'].includes(key)&&v>1)||
     (key==='inflation'?(v<-.2||v>.5):key==='growth'?(v< -1||v>.5):v<0)||
     (key==='fxEUR'&&(v<=0||(q.currency==='EUR'&&v!==1)))||(id==='shock-'&&v>5));
   if(bad){
    e.setAttribute('aria-invalid','true');
    for(let a=e.parentElement;a;a=a.parentElement)if(a.tagName==='DETAILS')a.open=true;
    setTimeout(()=>e.focus(),0);throw Error(fin('bad')+' · '+name);
   }
   obj[key]=text?str:v;
  });
 }
 if(!q)box.append(el('p',fin('empty'),'empty'));
 else{
  const plan=q.design.planner??q.design;
  box.append(el('p',fin('scope')),el('small',plan.source+' · EUR '+q.priceYear+' · '+fin('rate')+' '+fmt(100*run.realDiscount)+'%'));
  const snapshot=el('details');
  snapshot.append(el('summary',sizeLabels[lang].base+' · '+plan.template.plan),el('p',plan.boundary),el('small',run.binding));
  const a=accountingLabels[lang],p=plannerText[lang],w=sizeLabels[lang];
  const inputs=[];
  for(const route of plan.template.routes){
   const k=route.technology,option=q.design.options?.[k];
   const base={...plan.routes[k],...plan.investment[k],capacityTDay:route.capacityTDay};
   for(const x of option?[base,{...base,...option}]:[base]){
    inputs.push([cn(k)+' · '+route.material,x.capacityTDay,x.capitalEUR,x.fixedEURYear,x.variableEURt,x.lifeYears,x.replacementEUR,x.source??plan.source]);
   }
  }
  snapshot.append(makeTable([a.tech,w.capacity,a.capitalEUR,a.fixedEURYear,a.variableEURt,p.lifeYears,p.replacementEUR,fin('source')],inputs));
  snapshot.append(makeTable([a.dest,...accountDestKeys.map(k=>a[k])],Object.entries(plan.destinations).map(([k,d])=>[cn(k),...accountDestKeys.map(j=>d[j])])));
  box.append(snapshot);
  const actions=el('div',undefined,'actions');
  actions.append(sizeAction('fin-example',fin('example'),()=>financeSetup(run,q.design,true)),sizeAction('fin-reset',fin('reset'),()=>financeSetup(run,q.design)));
  box.append(actions);
  const g=section(fin('finance')+' · '+fin(q.kind),box);
  for(const k of ['source','currency','fxEUR','fxSource','inflation','gateEURt'])field(g,q,k,'',k,'',['source','currency','fxSource'].includes(k));
  box.append(el('h3',fin('stress')),el('small',fin('stressInfo')));
  const stress=el('div',undefined,'formgrid');box.append(stress);
  for(const k of ['price','demand','yield'])field(stress,q.stress,k,'shock-',k==='price'?'priceFactor':k);
  const life=el('details');life.open=true;
  life.append(el('summary',fin('life')),el('small',fin('lifeInfo')));box.append(life);
  for(const [key,obj] of Object.entries(q.life)){
   const grid=section(cn(key),life);
   for(const k of ['lastYear','maintenanceEUR','closureEUR','salvageEUR'])field(grid,obj,k,key+'-');
   const option=q.design.options?.[key],old=plan.template.routes.find(r=>r.technology===key);
   if(option&&option.capacityTDay>old.capacityTDay&&plan.objective==='grossCost'&&plan.limits.grossCost===undefined&&plan.limits.climate===undefined){
    const id='fin-'+key+'-expand';
    life.append(sizeAction(id,fin(obj.expansion?'undoExpand':'expand')+' · '+cn(key),()=>{
     if(obj.expansion)delete obj.expansion;else obj.expansion={};
     invalidate();s.open=true;renderResults();$(obj.expansion?id+'-year':id).focus();
    }));
    if(obj.expansion){
     life.append(el('small',fin('expansionInfo')));
     const ex=section(cn(key)+' · '+fmt(old.capacityTDay)+' → '+fmt(option.capacityTDay)+' t/d',life);
     field(ex,obj.expansion,'year',key+'-expand-','expansionYear');
     field(ex,obj.expansion,'capitalEUR',key+'-expand-','expansionCost');
    }
   }
  }
  box.append(el('h3',fin('markets')),el('p',fin('marketInfo')));
  for(const [key,obj] of Object.entries(q.markets)){
   const power=['electricity','heat'].includes(key),unit=power?'kWh':'t',id=key.replace('.','-')+'-';
   const line=el('div',undefined,'finance-product');
   const action=sizeAction('fin-'+id+'toggle',fin(obj?'remove':'add'),()=>{
    q.markets[key]=obj?null:(power?{bufferShare:0,bufferEUR:0}:{});
    invalidate();s.open=true;renderResults();$('fin-'+id+(obj?'toggle':'buyer')).focus();
   });
   action.setAttribute('aria-label',fin(obj?'remove':'add')+' · '+fin(key));
   line.append(el('strong',fin(key)+' · '+unit),action);box.append(line);
   if(obj){
    const grid=section(fin(key),box);
    for(const k of ['buyer','quality','source','price','annualLimit','qualified','internal','growth','deliveryEUR',...(power?[]:['bufferShare','bufferEUR'])]){
     field(grid,obj,k,id,k,k==='price'?'/'+unit:k==='annualLimit'?unit:'',['buyer','quality','source'].includes(k));
    }
   }
  }
  const label=el('label',undefined,'consent');label.htmlFor=ack.id;label.append(ack,el('span',fin('ack')));
  ack.onchange=()=>{s.ack=ack.checked;if(!s.ack)invalidate();};
  box.append(label,sizeAction('fin-solve',fin('solve'),()=>task(async()=>{
   if(!s.ack)throw Error(t('agree'));
   for(const read of readers)read();
   s.out=null;result.replaceChildren();
   const query=structuredClone({...q,acknowledged:true});
   s.out=await api('process',{session:model.session,id:run.id,query});
   draw();status(t('ready'));result.scrollIntoView({block:'start'});
  }),true));
 }
 const rest=el('details'),upload=el('input'),l=el('label',fin('restore'));
 rest.open=s.restore;rest.ontoggle=()=>{if(rest.isConnected)s.restore=rest.open;};
 upload.type='file';upload.id='fin-file';upload.accept='.json';l.htmlFor=upload.id;l.append(upload);
 rest.append(el('summary',fin('restore')),l,sizeAction('fin-restore',fin('restore'),()=>task(async()=>{
  const imported=await api('process-restore',{session:model.session,id:run.id,record:await file('fin-file',2*1024*1024)});
  if(imported.technology!=='portfolio-finance')throw Error(fin('restore'));
  Object.assign(s,{q:imported,ack:false,out:null,open:true,restore:true});renderResults();status(accountingLabels[lang].restored);
 })));
 box.append(rest,result);
 function draw(){
  result.replaceChildren();if(!s.out)return;
  const r=s.out.record.result,ranking=r.ranking,winner=ranking.base[0],best=r.cases[winner];
  const label=i=>'#'+(i+1),name=c=>label(c.index)+' · '+(c.alternatives.map(k=>cn(k)+' '+fmt(c.capacities[k])+' t/d').join(' + ')||sizeLabels[lang].base);
  result.append(el('h3',best?fin('winner')+' · '+name(best):fin('blocked')),el('small',fin(q.kind)+' · '+q.source+' · EUR '+q.priceYear));
  if(best){
   const chosen=best.scenarios.base.metrics,g=el('div',undefined,'basis');
   for(const [k,v] of [['net',chosen.npvEUR],['revenue',chosen.salesPV],['needed',chosen.breakEvenEURt]]){
    const item=el('div');item.append(el('small',fin(k)),el('strong',fmt(v)));g.append(item);
   }
   result.append(g);
   if(chosen.npvEUR<0)result.append(el('p',fin('loss'),'notice'));
   if(winner!==ranking.stress[0])result.append(el('p',fin('changed'),'notice'));
   result.append(makeTable([fin('run'),fin('rank')],Object.entries(ranking).map(([k,v])=>[fin(k),v.map(label).join(' → ')])));
  }
  const modes=['base','stress','noBuyer'];
  result.append(makeTable([fin('run'),fin('gross'),...modes.map(k=>fin(k)+' · NPV')],r.cases.map(c=>[name(c),c.grossPV,...modes.map(k=>c.scenarios[k]?.metrics.npvEUR??fin(c.status))])));
  result.append(el('p',fin('info')),el('small',fin('rate')+' · '+fmt(100*r.realRate)+'% / '+fmt(100*r.nominalRate)+'% (nom.)'));
  for(const c of r.cases.filter(c=>c.status==='EVALUATED')){
   const group=el('details');group.append(el('summary',name(c)));
   group.append(makeTable([fin('run'),fin('expense'),fin('gate'),fin('cost'),fin('needed'),'IRR %',fin('recovery'),fin('discounted')],modes.map(k=>{
    const m=c.scenarios[k].metrics;return [fin(k),m.costPV,m.gatePV,m.grossEURt,m.breakEvenEURt,m.irr===null?m.irrStatus:100*m.irr,m.paybackYears,m.discountedPaybackYears];
   })));
   for(const mode of modes){
    const a=c.scenarios[mode].annual,details=el('details');
    details.append(el('summary',fin('cash')+' · '+fin(mode)+' · EUR'));
    details.append(makeTable([t('year'),'CAPEX','OPEX',fin('sales'),fin('routed'),fin('initial'),fin('end'),'PV'],a.map(x=>[String(x.year),x.capitalEUR+x.expansionEUR+x.replacementEUR,x.operatingEUR,x.salesEUR,x.unsoldEUR,-x.investmentEUR,x.endCashEUR,x.pvEUR])));
    details.append(makeTable([t('year'),fin('markets'),fin('quantity'),fin('sold'),fin('unsold'),fin('sales')+' EUR',fin('routed')+' EUR'],a.flatMap(x=>Object.entries(x.products).filter(([,m])=>m.output>0).map(([k,m])=>[String(x.year),fin(k)+(['heat','electricity'].includes(k)?' (kWh)':' (t)'),m.output,m.sold,m.unsold,m.revenueEUR,m.unsoldEUR]))));
    group.append(details);
   }
   result.append(group);
  }
  result.append(sizeAction('fin-export',fin('save'),()=>task(async()=>{
   const blob=await api('process-download',{session:model.session,id:run.id,process:s.out.id},true);
   save(blob,'OpenEnviro_Portfolio_Finance.json');status(t('ready'));
  })),sizeAction('fin-csv','CSV · '+fin('cash'),()=>{
   const columns=['year','inletT','processedT','capitalEUR','expansionEUR','replacementEUR','investmentEUR','fixedEUR','variableEUR','maintenanceEUR','originalFreightEUR','originalReceivingEUR','displacedEUR','unsoldEUR','bufferEUR','deliveryEUR','operatingEUR','salesEUR','gateEUR','closureEUR','salvageEUR','endCashEUR','netEUR','nominalInvestmentEUR','nominalEndCashEUR','pvEUR'];
   const rows=[['case','scenario','priceYear',...columns]];
   for(const c of r.cases)for(const k of modes)for(const a of c.scenarios[k]?.annual??[])rows.push([c.index+1,k,r.priceYear,...columns.map(col=>a[col])]);
   save(new Blob([rows.map(row=>row.join(',')).join('\r\n')+'\r\n'],{type:'text/csv'}),'OpenEnviro_Annual_Finance.csv');
  }));
 }
 function save(blob,name){
  const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 draw();
}
