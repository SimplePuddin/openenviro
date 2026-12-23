// A fixed plan has one share, one tariff and the same payment dates in both markets.
import {ledgerPanel} from './ledger_ui.js'
import {briefPanel} from './brief_ui.js'
export function regretPanel(study, request, ui) {
  const {element:el,t,pct,lang,labels,tariff,same,save,row} = ui
  const {inputs,term,firstYear:first,endYear:last} = study
  const span = first+'–'+last
  const cash = new Intl.NumberFormat(lang,{minimumFractionDigits:2,maximumFractionDigits:2})
  const money = v=>v!==0 && Math.abs(v)<.01 ? ui.money(v) : cash.format(v)+' €'
  const names = {
    current:t('No reservation','Rezervasyonsuz','Ohne Reservierung'),
    full:t('Full term, annual','Tüm dönem, yıllık','Gesamtlaufzeit, jährlich'),
    annual:t('Annual','Yıllık','Jährlich'), upfront:t('Upfront','Peşin','Einmalig')
  }
  const modes = ['base','stress']
  const unavailable = t('No feasible plan','Uygun plan yok','Kein zulässiger Plan')
  const worst = t('Largest extra cost','En yüksek ek maliyet','Größte Mehrkosten')
  const extra = t('Extra cost','Ek maliyet','Mehrkosten')
  const tag = (id,node)=>{ node.id='og-'+id; return node }
  const button = (id,text,click)=>{
    const b=tag(id,el('button','',text))
    b.type='button'
    b.addEventListener('click',click)
    return b
  }
  const run = button('run',t('Compare fixed plans','Sabit planları karşılaştır','Feste Pläne vergleichen'),compare)
  run.setAttribute('aria-describedby','og-hint')
  const status = tag('status',el('p'))
  status.setAttribute('role','status')
  const out = el('div')
  const box = tag('panel',el('section','',
    el('h4','',t('One plan for both electricity prices','İki elektrik fiyatı için tek plan','Ein Plan für beide Strompreise')),
    tag('hint',el('p','',t(
      'Fix the contract, dates, digestion share and tariff before the price is known. Compare each plan with the cheapest feasible option at each price. Minimise the larger of those two extra costs.',
      'Fiyat belli olmadan sözleşmeyi, tarihleri, çürütme payını ve tarifeyi sabitle. Her planı iki fiyatta da o fiyatın en ucuz uygun seçeneğiyle karşılaştır. İki ek maliyetten büyük olanı en aza indir.',
      'Vertrag, Zeitraum, Vergärungsanteil und Tarif vorab festlegen. Jeden Plan mit dem günstigsten zulässigen Angebot je Strompreis vergleichen. Den höheren der beiden Mehrbeträge minimieren.'))),
    el('div','iv-actions',run),status,out))

  async function compare() {
    if(run.disabled || !box.isConnected) return
    run.disabled=true
    out.replaceChildren()
    status.textContent=t('Comparing…','Karşılaştırılıyor…','Vergleich läuft…')
    try {
      const r=await request({op:'outlet-regret',...inputs,term})
      if(!box.isConnected) return
      if(r.schema!=='oe-outlet-regret/1'||r.criterion!=='MINIMAX_REGRET_REAL_EUR'||r.timing!==study.timing||
        !same(r.inputs,inputs)||!same(r.term,term)||r.firstYear!==first||r.endYear!==last||r.extra!==study.extra||
        r.length!==study.years.filter(y=>y.covered).length||r.projectWritten!==false||r.externalAcceptance!=='NOT_ASSERTED'||
        r.rows.length>40||!Number.isInteger(r.evaluated)||r.evaluated<r.rows.length||
        (r.rows.length===0 ? r.minimum!==null : !r.rows[0].winner||r.minimum!==r.rows[0].worst)) throw Error('study')
      for(const p of r.rows) {
        if(!Object.hasOwn(names,p.contract)||!Object.hasOwn(tariff,p.tariff)||!study.plans.some(x=>x.share===p.share)||
          !Number.isFinite(p.worst)||p.worst<0||!p.binding.length||!p.binding.every(m=>modes.includes(m))||
          !modes.every(m=>Number.isFinite(p.cost[m])&&Number.isFinite(p.regret[m])&&p.regret[m]>=0&&
            Number.isFinite(r.minima[m])&&p.cost[m]>=r.minima[m])||
          (['annual','upfront'].includes(p.contract)!==(p.starts.length>0))||
          !p.starts.every((y,i)=>Number.isInteger(y)&&y>=first&&y+r.length-1<=last&&(!i||y>p.starts[i-1])))
          throw Error('option')
      }
      out.append(render(r))
      status.textContent=t('Feasible choices checked','İncelenen uygun seçim sayısı','Geprüfte zulässige Möglichkeiten')+' · '+r.evaluated
    } catch {
      if(box.isConnected) status.textContent=t('Check the study and compare again.',
        'Çalışmayı kontrol edip tekrar karşılaştır.','Studie prüfen und erneut vergleichen.')
    } finally {
      if(box.isConnected) run.disabled=false
    }
  }

  function render(r) {
    const result=tag('result',el('div'))
    const years=t('Selected duration (years)','Seçili süre (yıl)','Gewählte Laufzeit (Jahre)')
    const start=t('Start','Başlangıç','Beginn')
    const smallest=t('Lowest cost','En düşük maliyet','Geringste Kosten')
    const total=t('Plan cost','Plan maliyeti','Plankosten')
    function title(p) {
      const dates=p.starts.length ? start+' '+p.starts.join(', ') : p.contract==='full'?span:''
      return [names[p.contract],dates,pct(p.share),tariff[p.tariff]].filter(Boolean).join(' · ')
    }
    function card(p) {
      const item=el('section','on-plan',el('strong','',title(p)))
      item.dataset.option=[p.contract,p.share,p.tariff].join('-')
      item.dataset.winner=p.winner
      item.append(row(worst,money(p.worst)),
        row(t('Fee, present value','Ücretin bugünkü değeri','Barwert der Gebühr'),money(p.fee)))
      for(const mode of modes) {
        item.append(el('div','og-case',el('b','',labels[mode]),row(total,money(p.cost[mode])),
          row(extra,money(p.regret[mode]))))
      }
      item.append(el('small','',t('Largest gap at','En büyük fark','Größter Abstand')+' · '+
        p.binding.map(m=>labels[m]).join(' / ')))
      return item
    }
    if(r.rows.length) {
      const lead=tag('best',el('div','on-lead',el('div','iv-tag',t(
        'Smallest worst-case extra cost','En kötü durumda en düşük ek maliyet','Kleinster maximaler Mehrbetrag')),
        el('strong','',money(r.minimum))))
      const winners=r.rows.filter(p=>p.winner)
      for(const p of winners) lead.append(el('div','og-choice',title(p)))
      const summary=tag('reference',el('div','on-pair'))
      for(const mode of modes) summary.append(el('div','on-side',el('b','',labels[mode]),row(smallest,money(r.minima[mode]))))
      const show=v=>v===null?unavailable:money(v)
      result.append(lead,summary,
        el('h4','',t('Best protection in each group','Her grupta en düşük azami ek maliyet','Geringste maximale Mehrkosten je Gruppe')),
        tag('current',row(names.current,show(r.withoutReservation))),
        tag('reserved',row(t('With reservation','Rezervasyonlu','Mit Reservierung'),show(r.withReservation))),
        row(years,String(r.length)),
        el('small','',t('Present costs in real euros of','Reel avro baz yılı','Barwerte in realen Euro des Jahres')+' '+first+
          ' · '+t('No probabilities assumed','Olasılık varsayılmadı','Keine Wahrscheinlichkeiten angenommen')),
        el('h4','',t('Selected plans','En düşük farkı veren planlar','Ausgewählte Pläne')),
        tag('winners',el('div','on-pair',...winners.map(card))))
      const ledger=tag('ledger',el('details','',el('summary','',
        t('Compare all eligible plans','Tüm uygun planları karşılaştır','Alle zulässigen Pläne vergleichen')),
        el('p','',t(
          'Each row retains every equally cheap start for that plan. Higher fees for the same flows cost more at both prices. Equal tariffs remain visible even with no delivery.',
          'Her satırda o plan için en ucuz olan tüm başlangıçlar yer alır. Aynı miktar için daha yüksek ücret her iki fiyatta da maliyeti artırır. Teslimat yokken de eşit tarifeler gösterilir.',
          'Jede Zeile enthält alle gleich günstigen Startjahre. Höhere Gebühren bei gleicher Menge erhöhen beide Kosten. Gleichwertige Tarife bleiben auch ohne Lieferung sichtbar.')),
        el('div','on-pair',...r.rows.map(card))))
      result.append(ledger)
    } else {
      result.append(tag('none',el('p','on-warn',unavailable+' · '+t('Check the capacity limits and budget.',
        'Kapasite sınırlarını ve bütçeyi kontrol et.','Kapazitätsgrenzen und Budget prüfen.'))))
    }
    result.append(el('div','iv-actions',button('export',t('Save fixed plans','Sabit planları kaydet','Feste Pläne speichern')+' · JSON',
      ()=>save(r,'OpenEnviro_Reservation_Regret.json'))),el('small','',t(
        'Contains private inputs. Reopen the term on the same offer and repeat both comparisons.',
        'Özel girdileri içerir. Aynı teklifte dönem girdilerini açıp iki karşılaştırmayı tekrarla.',
        'Enthält private Eingaben. Laufzeit beim selben Angebot öffnen und beide Vergleiche wiederholen.')))
    if(r.rows.length)result.append(briefPanel(r,request,ui,title,money),ledgerPanel(r,request,ui,title,money))
    return result
  }
  return box
}
