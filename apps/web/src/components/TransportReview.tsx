import {useState} from 'react'
import type {TransportProject,TransportResult} from '../../../../packages/core/src/transportProject'
import type {TransportMode} from '../../../../packages/core/src/transportRoutes'
import {engineeringCopy} from '../engineeringWorkspaceCopy'
import {transportCopy} from '../transportWorkspaceCopy'
import {transportInputRows,transportResultRows,transportLabel,type TransportReviewRow} from '../transportReview'
import {useOpenEnviroLanguage,oeLocale} from '../i18n/languageStore'
const labelCell={overflowWrap:'normal',wordBreak:'normal'} as const
const scalarCell={whiteSpace:'nowrap'} as const
function useText(){
 const language=useOpenEnviroLanguage(),t=engineeringCopy(language),copy=transportCopy(language),label=(key:string)=>transportLabel(language,key)
 const value=(row:TransportReviewRow)=>row.value===null?t.unknown:typeof row.value==='boolean'?row.value?t.yes:t.no:typeof row.value==='number'?row.value.toLocaleString(oeLocale(),{maximumSignificantDigits:12}):row.unit==='category'?label(row.value==='stream'?'streamKind':row.value):row.value
 return {t,copy,label,value}
}
export function TransportInputReview({document}:{document:TransportProject}){
 const {t,copy,label,value}=useText()
 return <section data-oe-transport-inputs><p>{copy.canonical}</p>{(['hcs','scs','transfer'] as const).map(mode=><section key={mode} data-oe-transport-input-group={mode}><h4>{label(mode)}</h4><p data-oe-transport-source={mode} data-status={document.provenance[mode].status}>{t.status}: {t[document.provenance[mode].status]}</p><p>{document.provenance[mode].note}</p><dl className="oe-project-import-values">{transportInputRows(document,mode).map(row=><div key={row.path} data-oe-transport-setting={row.path} data-value={String(row.value)} data-unit={row.unit}><dt>{row.labels.map(label).join(' · ')}</dt><dd>{value(row)} ({row.unit})</dd></div>)}</dl></section>)}</section>
}
export function TransportResultReview({result}:{result:TransportResult}){
 const {t,copy,label,value}=useText(),[mode,setMode]=useState<TransportMode>('hcs'),rows=transportResultRows(result,mode)
 return <section data-oe-transport-results data-design-year={result.designYear} data-represented-days={result.representedDays}><h4>{copy.catalog}</h4><p>{copy.designYear}: {result.designYear} · {copy.representedDays}: {result.representedDays}</p><p>{copy.boundary}</p><p>{copy.unknownFlow}</p>
  <div className="oe-engineering-table oe-operations-table" tabIndex={0} role="region" aria-label={copy.catalog}><table data-oe-transport-flows><caption>{copy.catalog}</caption><thead><tr><th scope="col" style={labelCell}>{copy.flow}</th><th scope="col">{copy.scopeColumn}</th><th scope="col">{copy.role}</th><th scope="col">{t.value}</th><th scope="col">{t.unit}</th><th scope="col">{copy.availability}</th></tr></thead><tbody>{result.flowCatalog.map(flow=><tr key={flow.id} data-oe-transport-flow={flow.id} data-scope={flow.scope} data-role={flow.role} data-value={flow.value===null?'null':flow.value} data-unit={flow.unit} data-source-field={flow.sourceField} data-availability={flow.availability}><th scope="row" style={labelCell}>{label(flow.sourceField)}</th><td>{label(flow.scope)}</td><td>{label(flow.role)}</td><td style={scalarCell}>{flow.value===null?t.unknown:flow.value.toLocaleString(oeLocale(),{maximumSignificantDigits:12})}</td><td style={scalarCell}>{flow.unit}</td><td>{copy[flow.availability]}</td></tr>)}</tbody></table></div>
  <h4>{copy.results}</h4><p>{copy.TRANSPORT_ROUTES_ARE_INDEPENDENT}</p><label htmlFor="oe-transport-stage">{copy.route}</label><select id="oe-transport-stage" data-oe-transport-stage value={mode} onChange={e=>setMode(e.target.value as TransportMode)}>{(['hcs','scs','transfer'] as const).map(key=><option key={key} value={key}>{label(key)}</option>)}</select>
  <div className="oe-engineering-table oe-operations-table" tabIndex={0} role="region" aria-label={copy.results}><table data-oe-transport-table={mode} data-row-count={rows.length}><caption>{label(mode)} · {t.row}: {rows.length}</caption><thead><tr><th scope="col" style={labelCell}>{t.parameter}</th><th scope="col">{t.value}</th><th scope="col">{t.unit}</th></tr></thead><tbody>{rows.map(row=><tr key={row.path} data-oe-transport-result={row.path} data-value={row.value===null?'null':String(row.value)} data-unit={row.unit}><th scope="row" style={labelCell}>{row.labels.map(label).join(' · ')}</th><td style={scalarCell}>{value(row)}</td><td style={scalarCell}>{row.unit}</td></tr>)}</tbody></table></div>
  <ul data-oe-transport-warnings>{result.warnings.filter(code=>!result.operations.warnings.includes(code)).map(code=><li key={code} data-warning={code}>{Object.hasOwn(copy,code)?copy[code as keyof typeof copy]:code}</li>)}</ul>
 </section>
}
