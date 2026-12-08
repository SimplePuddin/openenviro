import {useState} from 'react'
import type {OperationsProject,OperationsResult} from '../../../../packages/core/src/operationsProject'
import {engineeringCopy} from '../engineeringWorkspaceCopy'
import {operationsCopy,operationsLabel} from '../operationsWorkspaceCopy'
import {operationsBasisRows,operationsInputRows,operationsResultRows,type OperationsReviewRow,type OperationsResultSection} from '../operationsReview'
import {useOpenEnviroLanguage,oeLocale} from '../i18n/languageStore'
function useReviewText(){
 const language=useOpenEnviroLanguage(),t=engineeringCopy(language),o=operationsCopy(language),label=(key:string)=>operationsLabel(language,key)
 const value=(row:OperationsReviewRow)=>row.value===null?t.unknown:typeof row.value==='boolean'?row.value?t.yes:t.no:typeof row.value==='number'?row.value.toLocaleString(oeLocale(),{maximumSignificantDigits:12}):row.unit==='category'?label(row.value):row.value
 return {t,o,label,value}
}
export function OperationsInputReview({document,canonicalNote}:{document:OperationsProject;canonicalNote?:string}){
 const {t,o,label,value}=useReviewText()
 return <><p>{canonicalNote??o.canonical}</p>{(['fleet','economics','compost'] as const).map(section=><section key={section} data-oe-operations-input-group={section}><h4>{label(section)}</h4><p data-oe-operations-source={section} data-status={document.provenance[section].status}>{t.status}: {t[document.provenance[section].status]}</p><p>{document.provenance[section].note}</p><dl className="oe-project-import-values">{operationsInputRows(document,section).map(row=><div key={row.path} data-oe-operations-setting={row.path} data-value={row.value===null?'null':String(row.value)} data-unit={row.unit}><dt>{row.labels.map(label).join(' · ')}</dt><dd>{value(row)} <span>({row.unit})</span></dd></div>)}</dl></section>)}</>
}
export function OperationsResultReview({result}:{result:OperationsResult}){
 const {t,o,label,value}=useReviewText(),[stage,setStage]=useState<OperationsResultSection>('flows'),rows=operationsResultRows(result,stage)
 return <section data-oe-operations-results data-design-year={result.designYear}>
  <h4>{o.results} · {result.designYear}</h4><p>{o.ledger}</p><p>{o.economicsNote}</p>
  <details><summary>{o.basis}</summary><dl className="oe-project-import-values">{operationsBasisRows(result).map(row=><div key={row.path} data-oe-operations-basis={row.path} data-value={String(row.value)}><dt>{row.labels.map(label).join(' · ')}</dt><dd>{value(row)}</dd></div>)}</dl></details>
  <label htmlFor="oe-operations-stage">{o.stage}</label><select id="oe-operations-stage" data-oe-operations-stage value={stage} onChange={e=>setStage(e.target.value as OperationsResultSection)}>{(['flows','fleet','economics','compost'] as const).map(key=><option key={key} value={key}>{label(key)}</option>)}</select>
  <div className="oe-engineering-table oe-operations-table" tabIndex={0} role="region" aria-label={label(stage)}><table data-oe-operations-table={stage} data-row-count={rows.length}><caption>{label(stage)} · {t.row}: {rows.length}</caption><thead><tr><th scope="col">{t.parameter}</th><th scope="col">{t.value}</th><th scope="col">{t.unit}</th></tr></thead><tbody>{rows.map(row=><tr key={row.path} data-oe-operations-result={row.path} data-value={row.value===null?'null':String(row.value)} data-unit={row.unit}><th scope="row">{row.labels.map(label).join(' · ')}</th><td>{value(row)}</td><td>{row.unit}</td></tr>)}</tbody></table></div>
  <h4>{t.warnings}</h4><ul data-oe-operations-warnings>{result.warnings.filter(code=>!result.engineering.warnings.includes(code)).map(code=><li key={code} data-warning={code}>{Object.hasOwn(o,code)?o[code as keyof typeof o]:code}</li>)}</ul>
 </section>
}
