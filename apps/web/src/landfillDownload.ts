/** Local, on-demand export; the caller passes the snapshot captured at click time. */
import type {LiveLandfillRecord} from '../../../packages/core/src/liveLandfillRecord'
import {encodeLiveLandfillHtml,encodeLiveLandfillJson} from '../../../packages/core/src/liveLandfillEncoding'
export type LandfillDownloadFormat='json'|'html'|'xlsx'
export async function downloadLandfillSnapshot(record:LiveLandfillRecord,type:LandfillDownloadFormat,name:string){
  let content:string|Uint8Array,mime:string
  if(type==='xlsx'){
    const [{encodeXlsx},{liveLandfillTables}]=await Promise.all([import('../../../packages/core/src/xlsxExport'),import('../../../packages/core/src/liveLandfillTables')])
    content=encodeXlsx(liveLandfillTables(record));mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  }else{content=type==='json'?encodeLiveLandfillJson(record):encodeLiveLandfillHtml(record);mime=type==='json'?'application/json;charset=utf-8':'text/html;charset=utf-8'}
  const url=URL.createObjectURL(new Blob([typeof content==='string'?content:new Uint8Array(content).buffer],{type:mime}))
  const link=document.createElement('a')
  try{link.href=url;link.download=name+'.'+type;document.body.append(link);link.click()}
  finally{link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000)}
}
