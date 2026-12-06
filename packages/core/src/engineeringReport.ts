import type { EngineeringExport, ExportCell, ExportTable } from './dataExport.ts';

export type ReportLanguage = 'en' | 'tr' | 'de';
export type ReportDetail = 'summary' | 'full';
export type EngineeringReportOptions = { language: ReportLanguage; detail: ReportDetail };
export type EngineeringReportData = Pick<EngineeringExport, 'label' | 'calculationBasis' | 'schemaVersion' | 'gasAvailable' | 'tables' | 'scenario'>;

const locales = { en: 'en-US', tr: 'tr-TR', de: 'de-DE' } as const;
const copy = {
  en: { title:'Engineering screening report', summary:'Summary report', full:'Full technical report', city:'City', scenario:'Scenario', id:'Scenario ID', year:'Design year', basis:'Calculation basis', schema:'Results schema', scope:'Applied or saved city scenario recalculated on the fixed reference basis. Individual live lab settings are not included.', limits:'For education and preliminary engineering screening only. Not a professional design, regulatory approval, certified emissions inventory or whole-system life-cycle assessment.', format:'Values are displayed with up to 12 significant digits. A dash means unavailable or undefined, not zero. Canonical field names, units and engine diagnostics are retained in English; use results JSON for full-precision data.', yes:'Yes', no:'No', empty:'No rows available.', gas:'Gas results are unavailable; see the notes and warnings. No missing gas quantities are reported as zero.', appendix:'Annual data are split into column groups, repeating the year for readability.', summaryNote:'The summary excludes detailed inputs and annual tables. Select the full report for these appendices.', part:'Columns', names:['Summary','Inputs and assumptions','Annual waste','Airspace','Gas, energy and climate','Notes and warnings'] },
  tr: { title:'Mühendislik ön değerlendirme raporu', summary:'Özet rapor', full:'Tam teknik rapor', city:'Şehir', scenario:'Senaryo', id:'Senaryo kimliği', year:'Tasarım yılı', basis:'Hesaplama temeli', schema:'Sonuç şeması', scope:'Uygulanan veya kaydedilen şehir senaryosu sabit referans varsayımlarıyla yeniden hesaplanmıştır. Canlı laboratuvar ayarları dahil değildir.', limits:'Yalnız eğitim ve ön mühendislik değerlendirmesi içindir. Profesyonel tasarım, mevzuat onayı, doğrulanmış emisyon envanteri veya bütünsel yaşam döngüsü analizi değildir.', format:'Değerler en fazla 12 anlamlı basamakla gösterilir. Tire, sıfır değil, eksik veya tanımsız değer anlamına gelir. Standart alan adları, birimler ve motor uyarıları İngilizce korunur; tam hassasiyet için sonuç JSON dosyasını kullanın.', yes:'Evet', no:'Hayır', empty:'Kullanılabilir satır yok.', gas:'Gaz sonuçları mevcut değil; not ve uyarılara bakın. Eksik gaz miktarları sıfır olarak gösterilmez.', appendix:'Yıllık veriler okunabilirlik için yıl sütunu tekrar edilerek gruplara bölünmüştür.', summaryNote:'Özet, ayrıntılı girdileri ve yıllık tabloları içermez. Bu ekler için tam raporu seçin.', part:'Sütunlar', names:['Özet','Girdiler ve varsayımlar','Yıllık atık','Depolama hacmi','Gaz, enerji ve iklim','Notlar ve uyarılar'] },
  de: { title:'Technischer Vorprüfungsbericht', summary:'Kurzbericht', full:'Vollständiger technischer Bericht', city:'Stadt', scenario:'Szenario', id:'Szenario-ID', year:'Bemessungsjahr', basis:'Berechnungsgrundlage', schema:'Ergebnisschema', scope:'Das angewendete oder gespeicherte Stadtszenario wurde mit festen Referenzannahmen neu berechnet. Aktuelle einzelne Laboreinstellungen sind nicht enthalten.', limits:'Nur für Lehre und technische Vorprüfung. Keine professionelle Planung, behördliche Genehmigung, zertifizierte Emissionsbilanz oder vollständige Ökobilanz.', format:'Werte werden mit bis zu 12 signifikanten Stellen angezeigt. Ein Strich bedeutet nicht verfügbar oder undefiniert, nicht null. Standardfeldnamen, Einheiten und Engine-Hinweise bleiben englisch; vollständige Genauigkeit bietet der JSON-Ergebnisexport.', yes:'Ja', no:'Nein', empty:'Keine Zeilen verfügbar.', gas:'Gasergebnisse sind nicht verfügbar; siehe Hinweise und Warnungen. Fehlende Gasmengen werden nicht als null ausgewiesen.', appendix:'Jahresdaten werden zur Lesbarkeit in Spaltengruppen mit wiederholtem Jahr aufgeteilt.', summaryNote:'Der Kurzbericht enthält keine detaillierten Eingaben oder Jahrestabellen. Wählen Sie den vollständigen Bericht für diese Anhänge.', part:'Spalten', names:['Zusammenfassung','Eingaben und Annahmen','Jährlicher Abfall','Deponievolumen','Gas, Energie und Klima','Hinweise und Warnungen'] },
} as const;

const tableNames = ['Summary','Inputs','Annual waste','Airspace','Gas energy climate','Notes and warnings'] as const;
const contextHeaders = ['Scenario ID','Scenario label','Calculation basis'];
const escape = (value:string) => value.replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const css = `:root{color-scheme:light;font-family:system-ui,Arial,sans-serif;color:#15251e;background:#edf2ee;line-height:1.45}*{box-sizing:border-box}body{margin:0;padding:20px}main{max-width:1100px;margin:auto;background:#fff;padding:clamp(16px,4vw,44px);border:1px solid #ccd8d0}header{border-bottom:3px solid #17694e;padding-bottom:16px;margin-bottom:24px}.brand{font-weight:750;letter-spacing:.08em;color:#17694e;text-transform:uppercase;font-size:12px}h1{font-size:clamp(24px,4vw,38px);line-height:1.13;margin:8px 0}h2{font-size:20px;color:#17694e;margin:24px 0 8px}h3{font-size:14px;margin:12px 0 5px}p{margin:8px 0;overflow-wrap:anywhere}dl{display:grid;grid-template-columns:minmax(90px,1fr) minmax(0,2fr);gap:5px 16px;font-size:14px}dt{font-weight:650}dd{margin:0;overflow-wrap:anywhere}.note{border-left:4px solid #17694e;background:#eef5f0;padding:10px 12px}.warning{border-left-color:#a16207;background:#fff5de}table{width:100%;border-collapse:collapse;font-size:12px;table-layout:fixed;margin:0 0 12px}th,td{border:1px solid #cbd5ce;padding:6px 8px;vertical-align:top;overflow-wrap:anywhere;white-space:pre-wrap}th{background:#e1eee5;text-align:left;font-weight:650}td.num{text-align:right;font-variant-numeric:tabular-nums}tbody tr:nth-child(even){background:#f6f8f6}.table-wrap{overflow-x:auto}footer{border-top:1px solid #cbd5ce;margin-top:24px;padding-top:12px;font-size:12px;color:#43564a}a{color:inherit}@media(max-width:480px){body{padding:0}main{border:0}th,td{padding:4px;font-size:11px}}@page{size:A4 portrait;margin:13mm}@media print{:root,body,main{background:#fff!important;color:#111}body,main{padding:0;margin:0;border:0;max-width:none}h1{font-size:23pt}h2,h3{break-after:avoid}thead{display:table-header-group}tr{break-inside:avoid}th,td{font-size:8.5pt;padding:4px}section{break-inside:auto}.note{break-inside:avoid}table{margin-bottom:8px}.table-wrap{overflow:visible}header{break-inside:avoid}}`;

function validateTable(t: ExportTable, context: readonly string[]) {
  if (t.headers.length <= 3 || contextHeaders.some((h,i)=>t.headers[i]!==h)) throw new Error('Unexpected report table context: '+t.name);
  for (const row of t.rows) {
    if (row.length !== t.headers.length || context.some((v,i)=>row[i]!==v)) throw new Error('Inconsistent report row context: '+t.name);
    for (const value of row) {
      if (value !== null && typeof value !== 'string' && typeof value !== 'boolean' && (typeof value !== 'number' || !Number.isFinite(value))) throw new Error('Invalid report cell: '+t.name);
    }
  }
}

/** A standalone, script-free report. The canonical export remains the only calculation source. */
export function encodeEngineeringReport(data: EngineeringReportData, options: EngineeringReportOptions): string {
  if (!options || !Object.hasOwn(locales,options.language) || !['summary','full'].includes(options.detail)) throw new Error('Unsupported report options');
  const lang=options.language, c=copy[lang], full=options.detail==='full';
  const normal=new Intl.NumberFormat(locales[lang],{maximumSignificantDigits:12});
  const scientific=new Intl.NumberFormat(locales[lang],{notation:'scientific',maximumSignificantDigits:12});
  const format=(v:ExportCell):string=>v===null?'—':typeof v==='boolean'?(v?c.yes:c.no):typeof v==='number'?((v!==0&&Math.abs(v)<1e-6)||Math.abs(v)>=1e12?scientific:normal).format(v):v;
  const context=[data.scenario.id,data.label,data.calculationBasis];
  if (data.tables.length!==tableNames.length) throw new Error('Unexpected report table count');
  const tables=tableNames.map(name=>{
    const found=data.tables.filter(t=>t.name===name);
    if(found.length!==1)throw new Error('Missing or repeated report table: '+name);
    validateTable(found[0],context);
    return found[0];
  });
  if (!data.gasAvailable && tables[4].rows.length) throw new Error('Unavailable gas must not contain results');
  const formatCell=(t:ExportTable,row:ExportCell[],i:number)=>{
    const year=t.headers[i]==='Year'||(t.name==='Summary'&&i===4&&(row[5]==='year'||['Design year','First operating year','Last operating year','Gas model end year (planned)'].includes(String(row[3]))))||(t.name==='Inputs'&&i===4&&/Year$/.test(String(row[3])));
    return year&&typeof row[i]==='number'&&Number.isInteger(row[i])?String(row[i]):format(row[i]);
  };
  const renderTable=(t:ExportTable,cols:number[])=>`<div class="table-wrap"><table><thead><tr>${cols.map(i=>`<th scope="col">${escape(t.headers[i])}</th>`).join('')}</tr></thead><tbody>${t.rows.map(row=>`<tr>${cols.map(i=>`<td${typeof row[i]==='number'?' class="num"':''}>${escape(formatCell(t,row,i))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const sections=tables.map((t,i)=>{
    if (!full && i!==0 && i!==5) return '';
    const heading=`<section id="section-${i}"><h2>${escape(c.names[i])}</h2>`;
    if (!t.rows.length) return heading+`<p>${escape(c.empty)}</p></section>`;
    const cols=Array.from({length:t.headers.length-3},(_,j)=>j+3);
    if(i>=2 && i<=4 && cols.length>5){
      if(t.headers[3]!=='Year')throw new Error('Annual report is missing the year column');
      const groups:string[]=[];
      for(let j=1;j<cols.length;j+=4){const end=Math.min(j+4,cols.length);groups.push(`<h3>${escape(c.part)} ${j}–${end-1}</h3>`+renderTable(t,[3,...cols.slice(j,end)]));}
      return heading+`<p>${escape(c.appendix)}</p>`+groups.join('')+'</section>';
    }
    return heading+renderTable(t,cols)+'</section>';
  }).join('');
  const details: [string,ExportCell][]=[[c.city,`${data.scenario.city.name}, ${data.scenario.city.country}`],[c.scenario,data.scenario.name],[c.id,data.scenario.id],[c.year,String(data.scenario.designYear)],[c.basis,data.calculationBasis],[c.schema,data.schemaVersion]];
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${escape(c.title)} — ${escape(data.label)}</title><style>${css}</style></head><body><main><header><div class="brand">OpenEnviro · ${escape(full?c.full:c.summary)}</div><h1>${escape(c.title)}</h1><p><strong>${escape(data.label)}</strong></p><dl>${details.map(([k,v])=>`<dt>${escape(k)}</dt><dd>${escape(format(v))}</dd>`).join('')}</dl></header><p class="note">${escape(c.scope)}</p><p>${escape(c.format)}</p>${full?'':`<p>${escape(c.summaryNote)}</p>`}${data.gasAvailable?'':`<p class="note warning">${escape(c.gas)}</p>`}${sections}<footer>${escape(c.limits)}</footer></main></body></html>`;
}
