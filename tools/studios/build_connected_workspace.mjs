/** Extended local variant of the accepted material studio. Existing hosted bytes remain pinned. */
import {readFileSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {renderWorkbench} from '../ad/build_project_workbench.mjs';
import {compileStudios} from './compile_studios.mjs';

export const studio = {
  name: 'connected',
  roots: ['materialArchive', 'projectArchiveFormat', 'mrf', 'mrfProjectIdentity'],
  render({root, ts, temp}) {
    const read=path=>readFileSync(join(root,path),'utf8').replaceAll('\r\n','\n');
    const examples={archive:readFileSync(join(root,'data/material/material-analytic.openenviro')).toString('base64'),plan:JSON.parse(read('data/material/routing-analytic.plan.json')),connected:JSON.parse(read('data/material/connected-mrf-analytic.plan.json')),routingRaw:readFileSync(join(root,'data/material/routing-analytic.plan.json')).toString('base64'),connectedRaw:readFileSync(join(root,'data/material/connected-mrf-analytic.plan.json')).toString('base64'),license:read('LICENSE')};
    let template=read('tools/studios/material-routing.html');const edit=(needle,value)=>{if(template.split(needle).length!==2)throw Error('Template anchor drift: '+needle);template=template.replace(needle,()=>value);};
    edit('<title>Material routing | OpenEnviro</title>','<title>Connected material workspace | OpenEnviro</title>');
    edit('</style>','.network-facility{border-top:2px solid var(--accent);padding:18px 0;margin:20px 0}.network-stage{border:1px solid var(--line);padding:clamp(10px,3vw,20px);margin:12px 0;border-radius:8px}.network-stage h4,#networkFlow h4,#networkLedger h4{font-size:1rem;margin:0 0 12px}.network-product{padding:0 0 12px;border-bottom:1px solid var(--line);margin-bottom:12px}.network-product fieldset{border:0;margin:0 0 12px;padding:0}.network-check{display:flex;align-items:center;gap:8px;min-height:44px}.network-check input{width:44px;height:44px;flex:0 0 44px}.network-link{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:5px 12px;padding:10px 0;border-bottom:1px solid var(--line)}.network-link .bar{grid-column:1/-1}.network-link strong{font-variant-numeric:tabular-nums}.network-stage>.grid{margin:10px 0}@media(max-width:520px){.network-link{grid-template-columns:1fr}} .study-source{margin-top:18px}.study-edit{padding:20px 0}.study-difference{display:grid;gap:4px}.study-row{display:grid;grid-template-columns:minmax(0,1.4fr) repeat(3,minmax(0,1fr));gap:10px;border-bottom:1px solid var(--line);padding:10px 0}.study-row small{display:block;opacity:.8}.study-row>div{font-variant-numeric:tabular-nums}@media(max-width:600px){.study-row{grid-template-columns:repeat(3,minmax(0,1fr))}.study-row>strong{grid-column:1/-1}}\n</style>');
    edit('<section><h2 data-t="step1">',read('tools/studios/connected-study.html')+'\n<section><h2 data-t="step1">');
    edit('<footer>',read('tools/studios/connected-workspace.html')+'\n<footer>');
    edit('compareMaterialPlans,replayMaterialDecision} from', 'compareMaterialPlans,replayMaterialDecision,inspectConnected,previewConnected,createConnectedEditor,createConnectedSession} from');
    edit('function invalidate(){','function invalidate(){networkReset();');
    edit("$('downloadPlan').disabled=$('downloadReport').disabled=false;}","$('downloadPlan').disabled=$('downloadReport').disabled=false;networkAvailable();}");
    edit('busy=false;controls();renderComparison();','busy=false;controls();renderComparison();networkRender();');
    edit('setDecisionMessage(decisionMessage,decisionDetail);}', 'setDecisionMessage(decisionMessage,decisionDetail);networkRender();studyRender();}');
    edit("$('lang').addEventListener('change',localize);",read('tools/studios/connected-workspace-ui.mjs')+'\n'+read('tools/studios/connected-study-ui.mjs')+"\n$('lang').addEventListener('change',localize);");
    const controller=['material-routing.mjs','material-decision.mjs','connected-material-engine.mjs','connected-material-editor.mjs','connected-session.mjs'].map(n=>read('tools/studios/'+n)).join('\n')+`\nimport {calculateMrf} from '../../packages/core/src/mrf.ts';\nimport {MRF_PROJECT_MODEL_FINGERPRINT} from '../../packages/core/src/mrfProjectIdentity.ts';\nexport const {inspectConnected,previewConnected}=createConnectedMaterialEngine({previewRouting,decodePlan,projectSha256,calculateMrf,MRF_PROJECT_MODEL_FINGERPRINT});\n`;
    const result=renderWorkbench({compiled:temp,template,controller,examples,ts});const bytes=Buffer.byteLength(result.html);if(bytes>1024*1024)throw Error('Connected workspace exceeds separate 1 MiB limit');
    return {html:result.html, report:{status:'PASS',scope:'CONNECTED_MATERIAL_OPTIONAL_OFFLINE_HTML',modules:result.modules,bytes,compiler:ts.version}};
  },
};

if (process.argv[1] && realpathSync(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [root,output,...extra]=process.argv.slice(2);
  if (!root || !output || extra.length) throw Error('Usage: node tools/studios/build_connected_workspace.mjs ROOT NEW_HTML');
  const [report]=compileStudios(root, [[studio,output]]);
  console.log(JSON.stringify(report));
}
