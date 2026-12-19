import { useState } from 'react'
import { dashboardReport } from '../../../../packages/core/src/cityDashboard'
import { useOpenEnviroLanguage, oeLocale } from '../i18n/languageStore'
import { sendCity, isPaired } from '../studioHandoff'
import { useCityWorkspace } from './cityContext'
import { useDashboardReports } from './dashboardContext'
import './cityImpact.css'

type Amount = number | undefined
type Metric = [string,string,Amount,Amount]
const show = (n:Amount,sign=false) => n === undefined || !Number.isFinite(n) ? '—' :
  n.toLocaleString(oeLocale(),{maximumSignificantDigits:8,signDisplay:sign?'exceptZero':'auto'})

/** Pin only immutable outputs for the current tab. The owner remains the sole editor.
 * A report for a different workspace cannot stand in for one still computing. */
export default function CityImpact(){
  const {state,document,revision}=useCityWorkspace(), reports=useDashboardReports()
  const lang=useOpenEnviroLanguage()
  const t=(en:string,tr:string,de:string)=>lang==='tr'?tr:lang==='de'?de:en
  const fleet=dashboardReport(reports,state,'fleet'), compost=dashboardReport(reports,state,'compost')
  const landfill=dashboardReport(reports,state,'landfill')
  const now={
    revision, id:document.id, name:document.title,
    synthetic:Object.values(document.parameters).some(p=>p.source==='synthetic'),
    design:state.result.design.year, rows:state.result.schedule.rows,
    hcs:fleet?.status==='ready'?fleet.metrics.hcsVehicles??undefined:undefined,
    scs:fleet?.status==='ready'?fleet.metrics.scsVehicles??undefined:undefined,
    area:compost?.status==='ready'?compost.metrics.areaHa:undefined,
    volume:landfill?.status==='ready'?landfill.metrics.occupiedM3:undefined
  }
  const [base,pin]=useState<typeof now>()
  const [selection,select]=useState<number>()
  const [sent,setSent]=useState<{revision:number;status:'sending'|'sent'|'failed'}>()
  const year=now.rows.some(r=>r.year===selection)?selection:now.design
  const a=base?.rows.find(r=>r.year===year), b=now.rows.find(r=>r.year===year)!
  const header=(s:typeof now)=><span>{s.name} · <bdi>{s.id}</bdi> · r{s.revision}
    {s.synthetic?' · '+t('Synthetic inputs','Sentetik girdiler','Synthetische Eingaben'):''}</span>
  const annual:Metric[]=[
    ['generated',t('Generated','Oluşan','Aufkommen'),a?.annualGenerated,b.annualGenerated],
    ['recycled',t('Recycling','Geri dönüşüm','Recycling'),a?.annualRecycled,b.annualRecycled],
    ['feed',t('Compost feed','Kompost girdisi','Kompostzulauf'),a?.annualCompostFeed,b.annualCompostFeed],
    ['reject',t('Compost rejects','Kompost artığı','Kompostreste'),a?.annualCompostReject,b.annualCompostReject],
    ['retained',t('Compost retained','Kompostta kalan','Kompostanteil'),a?.annualCompostRetained,b.annualCompostRetained],
    ['direct',t('Direct disposal','Doğrudan bertaraf','Direkte Ablagerung'),a?.annualDirectLandfill,b.annualDirectLandfill],
    ['landfill',t('Total landfill','Toplam depolama','Deponie gesamt'),a?.annualLandfill,b.annualLandfill]
  ]
  const history=t('Pinned','Sabitlenen','Fixiert'), active=t('Active','Etkin','Aktiv')
  const table=(label:string,metrics:Metric[],same=true)=>
    <div className="oe-dash-table" role="region" tabIndex={0} aria-label={label}>
      <table id={metrics===annual?'city-impact-table':undefined}>
        <caption>{label}</caption>
        <thead><tr><th scope="col">{t('Measure','Ölçüt','Größe')}</th>
          <th scope="col">{history} · r{base?.revision}</th><th scope="col">{active} · r{revision}</th>
          <th scope="col">{t('Change','Fark','Änderung')}</th></tr></thead>
        <tbody>{metrics.map(([key,name,x,y])=>{
          const d=same&&x!==undefined&&y!==undefined?y-x:undefined
          return <tr key={key} data-row={key}><th scope="row">{name}</th>
            <td data-before={x}>{show(x)}</td><td data-after={y}>{show(y)}</td>
            <td data-change={d}>{show(d,true)}</td></tr>
        })}</tbody>
      </table>
    </div>
  const matching=base&&base.design===now.design&&base.rows[0].year===now.rows[0].year&&base.rows.at(-1)?.year===now.rows.at(-1)?.year
  const transfer=async()=>{
    setSent({revision,status:'sending'})
    try{await sendCity(document);setSent({revision,status:'sent'})}
    catch{setSent({revision,status:'failed'})}
  }
  return <section className="oe-impact-city" aria-labelledby="city-impact-open">
    <div className="oe-dash-muted">{active} · {header(now)}</div>
    <p>{t('Pin the applied city, change inputs and apply. Return here to see the impact. The pin lasts until reload.',
      'Uygulanan şehri sabitle, girdileri değiştir ve uygula. Etkisini burada gör. Sayfa yenilenince sabitleme kalkar.',
      'Aktive Stadt fixieren, Eingaben ändern und anwenden. Hier die Wirkung prüfen. Der Vergleich gilt bis zum Neuladen.')}</p>
    <div className="oe-dash-actions">
      <button type="button" id="city-impact-pin" onClick={()=>pin(now)}>
        {base?t('Replace baseline','Referansı değiştir','Referenz ersetzen'):t('Pin baseline','Referansı sabitle','Referenz fixieren')}
      </button>
      <a id="city-impact-edit" href="#city-scenario">{t('Edit city','Şehri düzenle','Stadt bearbeiten')} →</a>
      <a href="#oe-unified-entry">{t('Studio · Undo / Redo','Stüdyo · Geri al / Yinele','Studio · Rückgängig / Wiederholen')}</a>
      {base&&<button type="button" id="city-impact-clear" onClick={()=>{pin(undefined);select(undefined)}}>{t('Unpin','Sabitlemeyi kaldır','Lösen')}</button>}
    </div>
    {base&&<>
      <p className="oe-dash-muted" role="status">{history} · {header(base)}</p>
      <label>{t('Comparison year','Karşılaştırma yılı','Vergleichsjahr')}
        <select id="city-impact-year" value={year} onChange={e=>select(Number(e.target.value))}>
          {now.rows.map(r=><option key={r.year}>{r.year}</option>)}
        </select>
      </label>
      {a?<div className="ci-result" role="status">
        <span>{t('Annual landfill change','Yıllık depolama farkı','Änderung der Deponiemenge')} · {year}</span>
        <strong>{show(b.annualLandfill-a.annualLandfill,true)} t</strong>
      </div>:<p className="oe-dash-warning" role="status">{t('The pinned period excludes this year.','Sabitlenen dönem bu yılı kapsamıyor.','Jahr außerhalb der Referenzperiode.')}</p>}
      {table(t('City flows','Şehir akışları','Stoffströme')+' · '+year+' · t',annual)}
      <p className="oe-dash-muted">{t('Landfill includes rejects. Retained mass precedes conversion.',
        'Depolama artıkları içerir. Kompostta kalan miktar dönüşüm öncesidir.',
        'Deponiemenge inklusive Resten. Kompostanteil vor der Umwandlung.')}</p>
      <details><summary>{t('Connected facilities','Bağlı tesisler','Verbundene Anlagen')}</summary>
        {table(t('Design year','Tasarım yılı','Auslegungsjahr')+' · '+base.design+' / '+now.design,[
          ['hcs',t('HCS vehicles','HCS araçları','HCS-Fahrzeuge'),base.hcs,now.hcs],
          ['scs',t('SCS vehicles','SCS araçları','SCS-Fahrzeuge'),base.scs,now.scs],
          ['area',t('Compost site','Kompost alanı','Kompostfläche')+' · ha',base.area,now.area]
        ],base.design===now.design)}
        {table(t('Full period','Tüm dönem','Gesamtdauer')+' · '+[base,now].map(x=>x.rows[0].year+'–'+x.rows.at(-1)?.year).join(' / '),[
          ['volume',t('Occupied volume','Kullanılan hacim','Belegtes Volumen')+' · m³',base.volume,now.volume]
        ],!!matching)}
        <p className="oe-dash-muted">{t('HCS and SCS are alternatives. Dashes indicate missing results or different periods. Use Connected City and check lab settings before pinning.',
          'HCS ve SCS alternatiftir. Çizgi eksik sonuç veya farklı dönem demektir. Sabitlemeden önce Bağlı Şehir seç ve laboratuvar ayarlarını denetle.',
          'HCS und SCS sind Alternativen. Striche zeigen fehlende Ergebnisse oder andere Zeiträume. Vor dem Fixieren Stadt verbinden und Labore prüfen.')}</p>
      </details>
    </>}
    {isPaired()&&<>
      <button id="city-impact-send" type="button" onClick={transfer} disabled={sent?.status==='sending'}>
        {t('Preview city inputs only in local Studio','Yerel Studio’da yalnızca şehir girdilerini önizle','Nur Stadtdaten im lokalen Studio prüfen')}
      </button>
      <p role="status" id="city-impact-status">{sent&&(sent.revision!==revision?t('City changed. Send again.','Şehir değişti. Yeniden gönder.','Stadt geändert. Erneut senden.'):
        sent.status==='sending'?'…':sent.status==='sent'?t('Review in Studio','Studio’da incele','Im Studio prüfen'):
        t('Reconnect to Studio','Studio’ya yeniden bağlan','Studio neu verbinden'))}</p>
    </>}
  </section>
}
