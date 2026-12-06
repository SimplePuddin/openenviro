import { useMemo, useState } from 'react';
import type { CityScenario } from '../../../../packages/core/src/cityScenario';
import { createEngineeringExport, exportFilename } from '../../../../packages/core/src/dataExport';
import { encodeEngineeringReport } from '../../../../packages/core/src/engineeringReport';
import type { ReportDetail, ReportLanguage } from '../../../../packages/core/src/engineeringReport';
import { requestEngineeringReportPrint } from '../../../../packages/core/src/engineeringReportPrint';
import './engineeringReport.css';
import '../scenarioStudio.css';
import { studioText } from '../scenarioStudio';

type Props={scenario:CityScenario; label:string; available:boolean; language:string; onDownload:(content:string,mime:string,filename:string)=>void};

export default function EngineeringReportPanel({scenario,label,available,language,onDownload}:Props){
  const lang:ReportLanguage=language==='tr'?'tr':language==='de'?'de':'en';
  const studio=studioText(lang);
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
  function printReport(){
    setMessage('');setError('');
    try{
      if(!available)throw Error('Scenario is not available');
      requestEngineeringReportPrint(createEngineeringExport(scenario,label),{language:lang,detail});
      setMessage(t('Print requested. Select Save as PDF in the browser dialog, or use Ctrl+P in the report tab.','Yazdırma istendi. Tarayıcı penceresinde PDF olarak kaydet seçeneğini kullanın veya rapor sekmesinde Ctrl+P tuşlarına basın.','Druck angefordert. Im Browserdialog Als PDF speichern wählen oder im Berichtstab Strg+P drücken.'));
    }catch(e){
      const msg=e instanceof Error?e.message:String(e);
      setError(msg==='PRINT_POPUP_BLOCKED'?t('The report window was blocked. Allow pop-ups for this site and retry, or download the HTML report and print it locally.','Rapor penceresi engellendi. Bu site için açılır pencerelere izin verip tekrar deneyin veya HTML raporunu indirip yerelde yazdırın.','Das Berichtsfenster wurde blockiert. Pop-ups für diese Website erlauben und erneut versuchen oder den HTML-Bericht herunterladen und lokal drucken.'):msg);
    }
  }
  return <section className="oe-report oe-studio-report" id="oe-report-studio" aria-labelledby="oe-report-title">
    <h4 id="oe-report-title">{t('Engineering Report Studio','Mühendislik Rapor Stüdyosu','Technisches Berichtsstudio')}</h4>
    <p>{t('Standalone HTML report using the same reference calculations as the results exports. Report headings and numbers follow the app language; canonical technical fields and warnings remain English.','Sonuç çıktılarıyla aynı referans hesaplarını kullanan bağımsız HTML raporu. Başlıklar ve sayılar uygulama diline uyar; teknik alan adları ve motor uyarıları İngilizce kalır.','Eigenständiger HTML-Bericht mit denselben Referenzberechnungen wie die Ergebnisexporte. Überschriften und Zahlen folgen der App-Sprache; technische Felder und Warnungen bleiben englisch.')}</p>
    <div className="oe-studio-report-source"><small>{studio.reportSource}</small><strong>{available?label:t("Choose a scenario","Bir senaryo seç","Szenario auswählen")}</strong>{available&&<span>{scenario.city.name} · {scenario.designYear} · {scenario.projection.startYear}–{scenario.projection.endYear}</span>}</div>
    <label htmlFor="oe-report-detail">{t('Report detail','Rapor kapsamı','Berichtsumfang')}</label>
    <select id="oe-report-detail" value={detail} onChange={e=>{setDetail(e.target.value==='full'?'full':'summary');setMessage('');setError('');}}>
      <option value="summary">{t('Summary','Özet','Kurzbericht')}</option>
      <option value="full">{t('Full technical report','Tam teknik rapor','Vollständiger technischer Bericht')}</option>
    </select>
    <p className="oe-library-muted">{detail==='summary'?studio.reportSummary:studio.reportFull}</p>
    <h5>{studio.reportPreview}</h5>
    <div className="oe-report-actions">
      <button type="button" disabled={!available} data-oe-report-action="preview" aria-controls="oe-report-preview" aria-expanded={visible&&available} onClick={()=>setVisible(v=>!v)}>{visible?t('Hide preview','Önizlemeyi kapat','Vorschau ausblenden'):t('Preview report','Raporu önizle','Berichtsvorschau')}</button>
      <button type="button" data-oe-report-action="download" disabled={!available} onClick={downloadReport}>{t('Download HTML report','HTML raporunu indir','HTML-Bericht herunterladen')}</button>
      <button type="button" disabled={!available} onClick={printReport}>{t('Print / Save as PDF','Yazdır / PDF olarak kaydet','Drucken / Als PDF speichern')}</button>
    </div>
    <p className="oe-report-print-help">{t('PDF uses the browser print dialog. Choose A4, 100% scale and Save as PDF; turn browser headers and footers off if duplicated.','PDF için tarayıcının yazdırma penceresi kullanılır. A4, %100 ölçek ve PDF olarak kaydet seçeneklerini seçin; yineleniyorsa tarayıcı üstbilgi ve altbilgilerini kapatın.','PDF nutzt den Druckdialog des Browsers. A4, 100 % Skalierung und Als PDF speichern wählen; doppelte Browser-Kopf- und Fußzeilen deaktivieren.')}</p>
    <div id="oe-report-preview" hidden={!preview?.html}>{preview?.html&&<iframe className="oe-report-preview" title={t('Engineering report preview','Mühendislik raporu önizlemesi','Technische Berichtsvorschau')} sandbox="" referrerPolicy="no-referrer" srcDoc={preview.html}/>}</div>
    {preview?.error&&<p role="alert">{preview.error}</p>}
    {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
  </section>;
}
