import { encodeEngineeringReport } from './engineeringReport.ts';
import type { EngineeringReportData, EngineeringReportOptions } from './engineeringReport.ts';

// Keep the HTML and PDF data paths identical; only trusted CSS is appended.
const printCss = `
@page{size:A4 portrait;margin:14mm 13mm 17mm;
  @bottom-left{content:"OpenEnviro";font:9pt Arial,sans-serif;color:#43564a}
  @bottom-right{content:counter(page) " / " counter(pages);font:9pt Arial,sans-serif;color:#43564a}
}
@media print{
  :root{font-size:10pt;line-height:1.4;print-color-adjust:exact;-webkit-print-color-adjust:exact}
  h1{font-size:22pt}h2{font-size:14pt;margin:16pt 0 6pt}h3{font-size:10pt;margin:8pt 0 4pt}
  p{orphans:3;widows:3}dl{font-size:10pt}header{margin-bottom:12pt;padding-bottom:9pt}
  th,td{font-size:9pt;padding:4pt 5pt;vertical-align:middle;overflow-wrap:anywhere}
  #section-0 th:nth-child(1){width:41%}#section-0 th:nth-child(2){width:24%}#section-0 th:nth-child(3){width:17%}
  #section-1 th:first-child{width:54%}#section-5 th:first-child{width:22%}
  #section-2 th:first-child,#section-3 th:first-child,#section-4 th:first-child{width:12%}
  thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}
  .table-wrap{overflow:visible}footer{font-size:9pt;break-inside:avoid}
}`;

/** Deterministic, script-free printable document, using the same canonical report data. */
export function encodeEngineeringPrintReport(data: EngineeringReportData, options: EngineeringReportOptions): string {
  const html = encodeEngineeringReport(data, options);
  return html.replace('</style>', printCss + '</style>');
}

// Small injectable boundary for testing without a browser or triggering a real print job.
export type ReportPrintWindow = Pick<Window, 'opener' | 'focus' | 'print' | 'close'> & {
  document: Pick<Document, 'open' | 'write' | 'close'>;
};
export type ReportWindowOpener = () => ReportPrintWindow | null;

/** Call synchronously from a user click. A blocked popup must not be reported as success. */
export function requestEngineeringReportPrint(
  data: EngineeringReportData,
  options: EngineeringReportOptions,
  openWindow: ReportWindowOpener = () => window.open('', '_blank'),
): void {
  // Validate and generate before opening a window, so invalid scenarios leave no blank tabs.
  const html = encodeEngineeringPrintReport(data, options);
  const popup = openWindow();
  if (!popup) throw new Error('PRINT_POPUP_BLOCKED');
  try {
    // The encoder escapes all user content and emits a restrictive CSP and no scripts.
    // Never expose this function to arbitrary HTML or enable scripts in the preview iframe.
    popup.opener = null;
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    // Native print waits for document loading to finish. Keep the tab open on return/cancel.
    popup.print();
  } catch (error) {
    try { popup.close(); } catch { /* Best-effort cleanup of the new report window only. */ }
    throw error;
  }
}
