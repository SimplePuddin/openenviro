import { useMemo, useState } from 'react';
import type { CityScenario } from '../../../../packages/core/src/cityScenario';
import { createEngineeringExport, exportFilename } from '../../../../packages/core/src/dataExport';
import { encodeEngineeringReport } from '../../../../packages/core/src/engineeringReport';
import type { ReportDetail, ReportLanguage } from '../../../../packages/core/src/engineeringReport';
import './engineeringReport.css';

type Props={scenario:CityScenario; label:string; available:boolean; language:string; onDownload:(content:string,mime:string,filename:string)=>void};

export default function EngineeringReportPanel({scenario,label,available,language,onDownload}:Props){
  const lang:ReportLanguage=language==='tr'?'tr':language==='de'?'de':'en';
  const t=(en:string,tr:string,de:string)=>lang==='tr'?tr:lang==='de'?de:en;
  const [detail,setDetail]=useState<ReportDetail>('summary');
  const [visible,setVisible]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const preview=useMemo(()=>{
    if(!visible||!available)return null;
    try{return {html:encodeEngineeringReport(createEngineeringExport(scenario,label),{language:lang,detail}),error:''};}
    catch(e){return {html:'',error:e instanceof Error?e.message:String(e)};}
  },[scenario,label,available,lang,detail,visible]);
  function downloadReport(){
    setMessage('');setError('');
    try{
      if(!available)throw Error('Scenario is not available');
      const html=encodeEngineeringReport(createEngineeringExport(scenario,label),{language:lang,detail});
      onDownload(html,'text/html;charset=utf-8',exportFilename(label,`report-${detail}-${lang}.html`));
      setMessage(t('Report download requested.','Rapor indirme isteği gönderildi.','Berichtsdownload angefordert.'));
    }catch(e){setError(e instanceof Error?e.message:String(e));}
  }
  return <section className="oe-report" aria-labelledby="oe-report-title">
    <h4 id="oe-report-title">{t('Engineering Report Studio','Mühendislik Rapor Stüdyosu','Technisches Berichtsstudio')}</h4>
    <p>{t('Standalone HTML report using the same reference calculations as the results exports. Report headings and numbers follow the app language; canonical technical fields and warnings remain English.','Sonuç çıktılarıyla aynı referans hesaplarını kullanan bağımsız HTML raporu. Başlıklar ve sayılar uygulama diline uyar; teknik alan adları ve motor uyarıları İngilizce kalır.','Eigenständiger HTML-Bericht mit denselben Referenzberechnungen wie die Ergebnisexporte. Überschriften und Zahlen folgen der App-Sprache; technische Felder und Warnungen bleiben englisch.')}</p>
    <label htmlFor="oe-report-detail">{t('Report detail','Rapor kapsamı','Berichtsumfang')}</label>
    <select id="oe-report-detail" value={detail} onChange={e=>{setDetail(e.target.value==='full'?'full':'summary');setMessage('');setError('');}}>
      <option value="summary">{t('Summary','Özet','Kurzbericht')}</option>
      <option value="full">{t('Full technical report','Tam teknik rapor','Vollständiger technischer Bericht')}</option>
    </select>
    <div className="oe-report-actions">
      <button type="button" disabled={!available} aria-expanded={visible&&available} onClick={()=>setVisible(v=>!v)}>{visible?t('Hide preview','Önizlemeyi kapat','Vorschau ausblenden'):t('Preview report','Raporu önizle','Berichtsvorschau')}</button>
      <button type="button" disabled={!available} onClick={downloadReport}>{t('Download HTML report','HTML raporunu indir','HTML-Bericht herunterladen')}</button>
    </div>
    {preview?.html&&<iframe className="oe-report-preview" title={t('Engineering report preview','Mühendislik raporu önizlemesi','Technische Berichtsvorschau')} sandbox="" referrerPolicy="no-referrer" srcDoc={preview.html}/>}
    {preview?.error&&<p role="alert">{preview.error}</p>}
    {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
  </section>;
}
