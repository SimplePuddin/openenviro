import {useState} from 'react'
import type {MaterialProject,MaterialResult} from '../../../../packages/core/src/materialProject'
import {engineeringCopy} from '../engineeringWorkspaceCopy'
import {materialsCopy} from '../materialsWorkspaceCopy'
import {materialsInputRows,materialsSourceRows,materialsResultRows,materialsLabel,type MaterialsResultStage,type MaterialsReviewRow} from '../materialsReview'
import {useOpenEnviroLanguage,oeLocale} from '../i18n/languageStore'
const labelCell={overflowWrap:'normal',wordBreak:'normal'} as const
const scalarCell={whiteSpace:'nowrap'} as const
function useText(){
 const language=useOpenEnviroLanguage(),t=engineeringCopy(language),copy=materialsCopy(language),label=(key:string)=>materialsLabel(language,key)
 const value=(row:MaterialsReviewRow)=>row.value===null?t.unknown:typeof row.value==='boolean'?row.value?t.yes:t.no:typeof row.value==='number'?row.value.toLocaleString(oeLocale(),{maximumSignificantDigits:12}):row.unit==='category'?label(row.value==='stream'?'streamKind':row.value):row.value
 return {t,copy,label,value}
}
export function MaterialsInputReview({document}:{document:MaterialProject}){
 const {t,copy,label,value}=useText()
 return <section data-oe-material-inputs><p>{copy.canonical}</p>{(['physical','elemental','biodegradability'] as const).map(stage=><section key={stage} data-oe-material-input-group={stage}><h4>{label(stage)}</h4><p data-oe-material-source={stage} data-status={document.provenance[stage].status}>{t.status}: {t[document.provenance[stage].status]}</p><p>{document.provenance[stage].note}</p><dl className="oe-project-import-values">{materialsInputRows(document,stage).map(row=><div key={row.path} data-oe-material-setting={row.path} data-value={String(row.value)} data-unit={row.unit}><dt>{row.labels.map(label).join(' · ')}</dt><dd>{value(row)} ({row.unit})</dd></div>)}</dl></section>)}</section>
}
function ResultTable({rows,stage,caption}:{rows:MaterialsReviewRow[];stage?:MaterialsResultStage;caption:string}){
 const {t,label,value}=useText()
 return <div className="oe-engineering-table oe-operations-table" tabIndex={0} role="region" aria-label={caption}><table data-oe-material-table={stage} data-row-count={rows.length}><caption>{caption} · {t.row}: {rows.length}</caption><thead><tr><th scope="col" style={labelCell}>{t.parameter}</th><th scope="col">{t.value}</th><th scope="col">{t.unit}</th></tr></thead><tbody>{rows.map(row=><tr key={row.path} data-oe-material-result={row.path} data-value={row.value===null?'null':String(row.value)} data-unit={row.unit}><th scope="row" style={labelCell}>{row.labels.map(label).join(' · ')}</th><td style={row.unit==='text'?labelCell:scalarCell}>{value(row)}</td><td style={scalarCell}>{row.unit}</td></tr>)}</tbody></table></div>
}
export function MaterialsResultReview({result}:{result:MaterialResult}){
 const {copy,label}=useText(),[stage,setStage]=useState<MaterialsResultStage>('physical')
 return <section data-oe-material-results data-design-year={result.designYear} data-represented-days={result.representedDays}><h4>{copy.results}</h4><p>{copy.designYear}: {result.designYear} · {copy.representedDays}: {result.representedDays}</p><p>{copy.boundary}</p>
  <ResultTable rows={materialsSourceRows(result)} caption={label('source')}/>
  <label htmlFor="oe-material-stage">{copy.stage}</label><select id="oe-material-stage" data-oe-material-stage value={stage} onChange={e=>setStage(e.target.value as MaterialsResultStage)}>{(['physical','elemental','biodegradability','streams'] as const).map(key=><option key={key} value={key}>{label(key)}</option>)}</select>
  <ResultTable rows={materialsResultRows(result,stage)} stage={stage} caption={label(stage)}/>
  <ul data-oe-material-warnings>{result.warnings.filter(code=>!result.transport.warnings.includes(code)).map(code=><li key={code} data-warning={code}>{Object.hasOwn(copy,code)?copy[code as keyof typeof copy]:code}</li>)}</ul>
 </section>
}
