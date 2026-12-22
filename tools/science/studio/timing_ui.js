// A scan belongs to one rendered comparison. Disposing it cancels any pending reply.
export function timingPanel(study, request, ui) {
  const {element:el,t,n,pct,lang,labels,tariff,same,save,row,reason} = ui
  const {firstYear:first,endYear:last,inputs,term} = study
  const cash = new Intl.NumberFormat(lang,{minimumFractionDigits:2,maximumFractionDigits:2})
  const money = value => Math.abs(value)<.01 && Number(value)!==0 ? ui.money(value) : cash.format(value)+' €'
  const names = {
    annual:t('Annual','Yıllık','Jährlich'), upfront:t('Upfront','Peşin','Einmalig'),
    current:t('Current capacity','Mevcut kapasite','Bestand'),
    full:t('Full annual contract','Tüm dönem · yıllık','Gesamtlaufzeit · jährlich')
  }
  const none = t('No feasible plan','Uygun plan yok','Kein zulässiger Plan')
  const duration = study.years.filter(y=>y.covered).length
  const tag = (id,node)=>{ node.id = 'oy-'+id; return node }
  const button = (id,text,fn)=>{
    const b = tag(id,el('button','',text))
    b.type = 'button'
    b.addEventListener('click',fn)
    return b
  }
  const status = tag('status',el('p'))
  status.setAttribute('role','status')
  const out = el('div')
  const run = button('run',t('Compare start years','Başlangıç yıllarını karşılaştır','Startjahre vergleichen'),scan)
  run.setAttribute('aria-describedby','oy-hint')
  const box = tag('panel',el('section','',
    el('h4','',t('When should coverage begin?','Rezervasyon ne zaman başlamalı?','Wann soll der Vertrag beginnen?')),
    tag('hint',el('p','',t(
      'Keep both prices and the duration fixed. Check every complete period. Confirm alternative dates with the supplier.',
      'Süreyi ve fiyatları değiştirmeden çalışma dönemine sığan tüm başlangıçları incele. Farklı tarihler için tedarikçiden onay al.',
      'Beide Preise und die Dauer bleiben fest. Alle vollständigen Zeiträume prüfen. Andere Termine beim Anbieter bestätigen.'))),
    row(t('Years covered','Kapsanan yıl sayısı','Vertragsjahre'),String(duration)),
    row(names.annual,money(term.annual)),row(names.upfront,money(term.upfront)),
    el('div','iv-actions',run),status,out))

  async function scan() {
    if(run.disabled || !box.isConnected) return
    run.disabled = true
    out.replaceChildren()
    status.textContent = t('Checking start years…','Başlangıç yılları inceleniyor…','Startjahre werden geprüft…')
    try {
      const data = await request({op:'outlet-timing',...inputs,term})
      if(!box.isConnected) return
      if(data.schema!=='oe-outlet-timing/1'||!same(data.inputs,inputs)||!same(data.term,term)||
        data.timing!==study.timing||data.length!==duration||data.firstYear!==first||data.endYear!==last||
        data.projectWritten!==false||data.externalAcceptance!=='NOT_ASSERTED'||data.extra!==study.extra||
        data.upfrontPV!==study.fees.upfront||data.windows.length!==last-first-duration+2||
        !data.windows.every((w,i)=>w.start===first+i&&w.end===first+i+duration-1&&w.plans.length===5&&
          w.plans.every((p,j)=>p.share===study.plans[j].share&&p.feasible===(!p.blocked.length&&p.firstGap===null))))
        throw Error('scope')
      // Cross-check the entered period against the separately issued term comparison.
      const anchor = data.windows.find(w=>w.start===Number(term.start))
      for(const mode of ['base','stress']) {
        const plan = anchor.markets[mode]
        for(const k of ['annual','upfront']) {
          const entry = study.markets[mode].options[k]
          if(entry===null ? plan!==null : !plan||plan.share!==entry.share||plan.tariff!==entry.tariff||
            plan[k].total!==entry.total) throw Error('plan')
        }
      }
      out.append(render(data))
      status.textContent = t('Periods checked','İncelenen dönem sayısı','Geprüfte Zeiträume')+' · '+data.windows.length
    } catch {
      if(box.isConnected) status.textContent = t('Check the comparison and try again.',
        'Karşılaştırmayı kontrol edip tekrar dene.','Vergleich prüfen und erneut versuchen.')
    } finally {
      if(box.isConnected) run.disabled = false
    }
  }

  function render(data) {
    const result = tag('result',el('div'))
    const wet = t('wet t','yaş t','t Frischmasse')
    const idle = t('Idle years','Boş geçen yıl sayısı','Ungenutzte Jahre')
    const unused = t('Unused extra capacity','Kullanılmayan ek kapasite','Ungenutzte Zusatzkapazität')
    const span = w=>w.start+'–'+w.end
    const terms = ['annual','upfront']
    const modes = ['base','stress']
    function compare(mode) {
      const r = data.markets[mode]
      const column = tag(mode,el('section','on-side',el('strong','',labels[mode])))
      column.dataset.winners = r.winners.join(' ')
      if(r.reference) column.append(row(names[r.reference],money(r.referenceCost)))
      if(!r.winners.length) {
        column.append(el('p','on-warn',none))
        return column
      }
      for(const k of terms) {
        const years = r.starts[k]
        const w = data.windows.find(x=>x.start===years[0])
        const option = w.markets[mode]
        const plan = w.plans.find(p=>p.share===option.share)
        const item = tag(mode+'-'+k,el('div','on-plan',
          row(names[k],money(option[k].total)),
          el('div','on-cost',years.join(' · ')),
          el('small','',pct(option.share)+' · '+tariff[option.tariff]),
          row(unused,n(plan.unused)+' '+wet),row(idle,String(plan.idleYears)),
          row(option[k].saving<0 ? t('Extra cost','Ek maliyet','Mehrkosten') :
            t('Saving','Tasarruf','Ersparnis'),money(Math.abs(option[k].saving)))))
        item.dataset.starts = years.join(' ')
        if(r.winners.includes(k)) item.prepend(el('small','on-good',
          t('Lowest contract cost','En düşük sözleşmeli maliyet','Günstigster Vertrag')))
        column.append(item)
      }
      return column
    }
    result.append(el('div','on-lead',el('strong','',t('Best start years by payment option',
      'Ödeme biçimine göre en ucuz başlangıç yılları','Günstigste Startjahre je Zahlungsart')),
      el('div','',t('Present cost in real euros of','Maliyetlerin baz yılı (reel avro)','Barwert in realen Euro des Jahres')+' '+first),
      el('small','',t('Savings and extra costs are relative to the cheaper of current capacity and full annual coverage.',
        'Tasarruf ve ek maliyet, mevcut kapasite ile tam dönem sözleşmesinden daha ucuz olanına göre hesaplanır.',
        'Ersparnis und Mehrkosten beziehen sich auf die günstigere Variante aus Bestand und voller Laufzeit.'))),
      el('div','on-pair',...modes.map(compare)),
      el('p','',t('All tied years are listed. Plan details refer to the first tied year. Unused tonnes cover the entire term. An idle year uses none of the extra capacity.',
        'Maliyeti eşit olan tüm başlangıç yılları gösterilir. Plan ayrıntıları ilk yıla aittir. Kullanılmayan tonaj tüm dönemi kapsar. Boş yılda ek kapasite hiç kullanılmaz.',
        'Alle gleich günstigen Jahre sind aufgeführt. Plandetails gelten für das erste davon. Die Restmenge gilt für die gesamte Laufzeit. In ungenutzten Jahren bleibt die gesamte Zusatzkapazität frei.')))
    const ledger = tag('ledger',el('details','',el('summary','',
      t('Compare periods and exclusions','Dönemleri ve elenme nedenlerini karşılaştır','Zeiträume und Ausschlüsse vergleichen'))))
    for(const w of data.windows) {
      const item = el('section','on-plan',el('strong','',span(w)),
        row(t('Annual fees, present value','Yıllık ödemelerin bugünkü değeri','Barwert der Jahresgebühren'),money(w.annualPV)))
      item.dataset.start = w.start
      if(w.start===Number(term.start)) item.setAttribute('aria-current','true')
      for(const mode of modes) {
        const p = w.markets[mode]
        item.append(el('h4','',labels[mode]))
        if(p) item.append(el('small','',pct(p.share)+' · '+tariff[p.tariff]),
          ...terms.map(k=>row(names[k],money(p[k].total))))
        else item.append(el('p','on-warn',none))
      }
      for(const p of w.plans) {
        const line = el('div','',el('b','',pct(p.share)+' · '))
        line.dataset.share = p.share
        line.dataset.eligible = p.feasible
        if(p.feasible) line.append(unused+' '+n(p.unused)+' '+wet+' · '+idle+' '+p.idleYears)
        else {
          const issues = p.blocked.map(reason)
          if(p.firstGap!==null) issues.unshift(t('First gap','İlk açık','Erstes Defizit')+' '+p.firstGap+' · '+n(p.shortfall)+' '+wet)
          line.append(el('span','on-warn',t('Excluded','Elendi','Ausgeschlossen')+' · '+issues.join(' / ')))
        }
        item.append(line)
      }
      ledger.append(item)
    }
    result.append(ledger,el('div','iv-actions',button('export',t('Save start years','Başlangıç yıllarını kaydet','Startjahre speichern')+' · JSON',
      ()=>save(data,'OpenEnviro_Reservation_Timing.json'))),
      el('small','',t('Includes private inputs. Reopen under the same offer and run both comparisons again.',
        'Özel girdileri içerir. Aynı teklifle açıp iki karşılaştırmayı yeniden çalıştır.',
        'Enthält private Eingaben. Unter demselben Angebot öffnen und beide Vergleiche wiederholen.')))
    return result
  }
  return box
}
