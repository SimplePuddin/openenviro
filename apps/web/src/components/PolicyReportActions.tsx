import {useRef,useState} from 'react'
import {useOpenEnviroLanguage} from '../i18n/languageStore'
import type {AnyPolicyRecord} from '../../../../packages/core/src/policyProjection'
export default function PolicyReportActions({record}:{record:AnyPolicyRecord|null}){
 const lang=useOpenEnviroLanguage(),t=(en:string,tr:string,de:string)=>lang==='tr'?tr:lang==='de'?de:en
 const lock=useRef(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
 async function download(format:'html'|'xlsx'){
  if(!record||lock.current)return;const snapshot=record;lock.current=true;setBusy(true);setError('');let url:string|undefined,link:HTMLAnchorElement|undefined
  try{const report=await import('../../../../packages/core/src/policyReports');const content=format==='html'?report.encodePolicyHtml(snapshot):(await import('../../../../packages/core/src/xlsxExport')).encodeXlsx(report.policyReportTables(snapshot));url=URL.createObjectURL(new Blob([content],{type:format==='html'?'text/html;charset=utf-8':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));link=document.createElement('a');link.href=url;link.download=`openenviro-policy-comparison.${format}`;document.body.append(link);link.click()}
  catch(e){setError(e instanceof Error?e.message:String(e))}finally{link?.remove();if(url){const release=url;window.setTimeout(()=>URL.revokeObjectURL(release),1000)}lock.current=false;setBusy(false)}
 }
 return <><div className="lab-actions"><button type="button" data-oe-policy-report="html" disabled={!record||busy} onClick={()=>{void download('html')}}>{t('Download comparison HTML','Karşılaştırma HTML indir','Vergleichs-HTML laden')}</button><button type="button" data-oe-policy-report="xlsx" disabled={!record||busy} onClick={()=>{void download('xlsx')}}>{t('Download comparison Excel','Karşılaştırma Excel indir','Vergleichs-Excel laden')}</button></div><p>{t('Reports are English, static snapshots of the values when download is clicked.','Raporlar İngilizcedir; indirmeye basıldığı andaki değerlerin sabit kaydıdır.','Englische Berichte als statische Momentaufnahme beim Download.')}</p>{error&&<p role="alert">{error}</p>}</>
}
