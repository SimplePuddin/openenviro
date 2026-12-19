import type {calculateGasScenario,GasScenarioInput} from '../../../../packages/core/src/gasScenario'
import type {GasWasteSource} from '../../../../packages/core/src/gasWasteLink'
import type {ExpertStatus} from '../../../../packages/core/src/syntheticExpertDefaults'
import {methaneTrace} from '../methaneTrace'
import {oeLocale,useOpenEnviroLanguage} from '../i18n/languageStore'
import {useCityWorkspace} from './cityContext'

const copy={
  tr:['yıl','Kabul','Yaş atık','Üretim','Birikimli','Kabulü izleyen yıl üretim başlar. Yakalama ve elektrik ayrı hesaplanır.','Kabul yılına göre katkı','Toplam','Fark','Örnek','Tarihsel','Düzenlendi','Manuel','Depolama planı','Kapasite yetersiz','EPA farkı açık','Hesabı indir','İlk yaşlar 0,1–1,0 yıl. EPA 3.03 ve 3.1 NSPS formüllerinde 0,0–0,9 yıl. Aynı girdilerle bu formüllerin hesapladığı artış','Gaz varsayımları'],
  en:['yr','Intake','Wet waste','Generated','Cumulative','Generation starts the year after intake. Collection and electricity are separate.','Contribution by intake year','Sum','Residual','Synthetic','Historical','Edited','Manual','Landfill plan','Insufficient capacity','EPA discrepancy open','Download calculation','First ages 0.1–1.0 yr. EPA 3.03 and 3.1 NSPS formulas use 0.0–0.9 yr. Relative increase at equal inputs','Gas assumptions'],
  de:['Jahr','Annahme','Nassmasse','Bildung','Kumuliert','Die Bildung beginnt im Folgejahr. Erfassung und Strom werden getrennt berechnet.','Beitrag je Annahmejahr','Summe','Differenz','Beispiel','Historisch','Bearbeitet','Manuell','Deponieplan','Kapazität unzureichend','EPA-Abweichung offen','Berechnung herunterladen','Erste Alter 0,1–1,0 Jahre. EPA 3.03 und 3.1 NSPS verwenden 0,0–0,9 Jahre. Relative Zunahme bei gleichen Eingaben','Gasannahmen']
}

type Props={result:ReturnType<typeof calculateGasScenario>;year:number;source:GasWasteSource;
  assumptions:ExpertStatus;potential:GasScenarioInput['potentialMode'];capacity:boolean|null}

export default function MethaneTrace({result,year,source,assumptions,potential,capacity}:Props) {
  const [yr,accepted,wet,generated,cum,explain,caption,total,error,synthetic,historical,edited,
    manual,linked,warning,open,download,grid,parameters]=copy[useOpenEnviroLanguage()]
  const origin={SYNTHETIC:synthetic,HISTORICAL_REFERENCE:historical,EDITED_ASSUMPTIONS:edited}[assumptions]
  const {document:doc,state,revision}=useCityWorkspace()
  const project=state.mode==='connected'?{id:doc.id,revision:doc.revision,session:revision}:null
  const trace=methaneTrace(result.gas,year)
  const fraction=potential==='buswell'?result.potential.methaneFraction:result.gas.methaneFraction
  const {annual,cumulative,k,l0,cohorts,sum,residual}=trace
  const fmt=new Intl.NumberFormat(oeLocale(),{maximumSignificantDigits:8}).format
  const percent=new Intl.NumberFormat(oeLocale(),{maximumSignificantDigits:3,style:'percent'}).format
  const pct=(v:number|null)=>v===null||!Number.isFinite(v*100)?'—':percent(v)
  const peak=Math.max(0,...cohorts.map(c=>c.methane))
  const rate='m³ CH₄/'+yr
  function save(){
    const record={...trace,fraction,source,assumptions,potential,capacity,project}
    const url=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}))
    const a=document.createElement('a')
    a.href=url
    a.download='methane-'+year+'.json'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  return <>
    <div className="oe-sensitivity-top" aria-live="polite">
      <div><small>{generated} · {year}</small><strong id="methane-total">{fmt(annual)} {rate}</strong></div>
      <div><small>{cum} · {result.gas.startYear}–{year}</small><strong>{fmt(cumulative)} m³ CH₄</strong></div>
    </div>
    <p>{explain}</p>
    <p>{source==='manual'?manual:linked} {project&&project.id+' · r'+project.revision} {capacity===false&&warning} · {parameters} — {origin}</p>
    <p>k {fmt(k)} {yr}⁻¹ · L₀ {fmt(l0)} m³/Mg ({potential==='manual'?manual:'Buswell'}) · CH₄ {pct(fraction)}</p>
    {!!cohorts.length&&<div className="allocation-table-wrapper" role="region" tabIndex={0} aria-label={caption}>
      <table className="allocation-table"><caption>{caption} · {year}</caption>
        <thead><tr>{[accepted,rate,wet+' (Mg)','%'].map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead>
        <tbody>{cohorts.map(c=><tr key={c.year}><th scope="row">{c.year}</th><td>{fmt(c.methane)}
            {peak>0&&<span aria-hidden="true" style={{display:'block',width:c.methane/peak*100+'%',background:'var(--oe-accent)',height:3}}/>}
          </td><td>{fmt(c.mass)}</td><td>{pct(annual?c.methane/annual:null)}</td></tr>)}</tbody>
        <tfoot><tr><th scope="row">{total}</th><td colSpan={3}>{fmt(sum)} {rate}</td></tr></tfoot>
      </table>
    </div>}
    <p>{error} (CH₄ − Σ) {residual===0?'0':residual.toLocaleString(oeLocale(),{notation:'scientific',maximumFractionDigits:2})} {rate}</p>
    <p className="oe-sensitivity-warning">{trace.method} · {trace.guide} · {open}<br/>{trace.equation}<br/>{grid} {pct(trace.leftGridRelativeGap)}</p>
    <button type="button" id="methane-download" onClick={save}>{download} · JSON</button>
  </>
}
