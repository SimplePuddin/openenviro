import {WATER_MODEL_ID,WATER_MODEL_FINGERPRINT,type WaterSettings,type WaterStageResult} from '../../../packages/core/src/waterProject.ts'
import {waterInputRows,waterResultRows,waterReviewLabel,waterReviewValue} from './waterReview.ts'
import {waterText,type WaterLanguage} from './waterCopy.ts'
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
export function waterHtmlReport(settings:WaterSettings,result:WaterStageResult,language:WaterLanguage):string{
 if(!['en','tr','de'].includes(language))throw new RangeError('Unsupported water report language')
 const t=(k:string)=>waterText(language,k),rows=(data:ReturnType<typeof waterInputRows>)=>'<table><thead><tr><th>'+escape(t('parameter'))+'</th><th>'+escape(t('value'))+'</th><th>'+escape(t('unit'))+'</th></tr></thead><tbody>'+data.map(r=>'<tr><th scope="row">'+escape(waterReviewLabel(language,r.labels))+'</th><td>'+escape(waterReviewValue(language,r))+'</td><td>'+escape(r.unit)+'</td></tr>').join('')+'</tbody></table>'
 return '<!doctype html><html lang="'+language+'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>OpenEnviro — '+escape(t('hydrology'))+'</title><style>body{font:16px system-ui;max-width:1100px;margin:2rem auto;padding:1rem;color:#163031}table{border-collapse:collapse;width:100%;margin:1rem 0}th,td{padding:.4rem;border:1px solid #aaa;text-align:left;overflow-wrap:anywhere}th{font-weight:600}h2{break-after:avoid}@media print{body{margin:0;font-size:10pt}tr{break-inside:avoid}}</style><h1>OpenEnviro — '+escape(t('hydrology'))+'</h1><p>'+escape(t('scope'))+'</p><p>'+escape(t('assumptions'))+'</p><p>'+escape(t('sourceHint'))+'</p><p>'+escape(WATER_MODEL_ID)+' / '+escape(WATER_MODEL_FINGERPRINT)+'</p><h2>'+escape(t('details'))+'</h2>'+rows(waterInputRows(settings))+(['hydrology','quality','treatment','source'] as const).map(stage=>'<h2>'+escape(t(stage))+'</h2>'+rows(waterResultRows(result,stage))).join('')+'<h2>'+escape(t('citation'))+'</h2><p>US EPA, HELP Model Engineering Documentation (1994): https://nepis.epa.gov/Exe/ZyPURL.cgi?Dockey=300038SW.TXT</p><p>US EPA ECHO, Loading Calculations: https://echo.epa.gov/trends/loading-tool/resources/loading-calculations</p></html>'
}
function cell(value:string|number|boolean|null):string{
 let s=value===null?'':String(value)
 if(typeof value==='string'&&/^(?:[\t\r\n]|\s*[=+@-])/.test(s))s="'"+s
 return '"'+s.replace(/"/g,'""')+'"'
}
export function waterCsvReport(settings:WaterSettings,result:WaterStageResult):string{
 const groups=[...waterInputRows(settings).map(r=>({...r,path:'input.'+r.path})),...(['hydrology','quality','treatment','source'] as const).flatMap(stage=>waterResultRows(result,stage).map(r=>({...r,path:'result.'+r.path})))]
 return '\ufeff'+[['field','value','unit'],...groups.map(r=>[r.path,r.value,r.unit])].map(row=>row.map(v=>cell(v)).join(',')).join('\r\n')+'\r\n'
}
