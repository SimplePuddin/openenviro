/** Compile actual V5 replay modules into the existing portable import-map format. */
import {readFileSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {renderWorkbench} from '../ad/build_project_workbench.mjs';
import {compileStudios} from './compile_studios.mjs';

export const studio = {
  name: 'material',
  roots: ['materialArchive', 'projectArchiveFormat'],
  render({root, ts, temp}) {
    const read=path=>readFileSync(join(root,path),'utf8').replaceAll('\r\n','\n');
    const examples={archive:readFileSync(join(root,'data/material/material-analytic.openenviro')).toString('base64'),plan:JSON.parse(read('data/material/routing-analytic.plan.json')),license:read('LICENSE')};
    const result=renderWorkbench({compiled:temp,template:read('tools/studios/material-routing.html'),controller:read('tools/studios/material-routing.mjs')+'\n'+read('tools/studios/material-decision.mjs'),examples,ts});
    const bytes=Buffer.byteLength(result.html);if(bytes>1024*1024)throw Error('Optional material routing studio exceeds separate 1 MiB file limit');
    return {html:result.html, report:{status:'PASS',scope:'MATERIAL_ROUTING_OPTIONAL_OFFLINE_HTML',modules:result.modules,bytes}};
  },
};

if (process.argv[1] && realpathSync(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [root,output,...extra]=process.argv.slice(2);
  if (!root || !output || extra.length) throw Error('Usage: node tools/studios/build_material_routing.mjs ROOT NEW_HTML');
  const [report]=compileStudios(root, [[studio,output]]);
  console.log(JSON.stringify(report));
}
