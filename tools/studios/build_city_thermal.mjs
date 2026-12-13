/** Reuse the accepted standalone AD compiler/import-map renderer. No PWA changes. */
import {readFileSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {renderWorkbench} from '../ad/build_project_workbench.mjs';
import {compileStudios} from './compile_studios.mjs';

export const studio = {
  name: 'city',
  roots: ['cityThermalAlternative', 'projectArchive', 'thermalRecord'],
  render({root, ts, temp}) {
    const read=path=>readFileSync(join(root,path),'utf8').replaceAll('\r\n','\n');
    const city=JSON.parse(read('data/projects/synthetic-medium.json'));city.title='Synthetic city / 10,000 people';city.location.city='Synthetic city';
    for(const [k,v] of Object.entries({baseYear:2030,startYear:2030,endYear:2034,designYear:2030,basePopulation:10000,baseWasteRate:1,annualPopulationGrowth:0,annualWasteRateGrowth:0,recyclingFraction:.2,compostFractionOfResidual:.5,compostRejectFraction:.25,daysInYear:365}))city.parameters[k].value=v;
    const vectors=JSON.parse(read('docs/models/thermal-reference-vectors.json')).vectors;
    const examples={city,pyrolysis:vectors.find(v=>v.id==='pyrolysis-wet-capacity'),gasification:vectors.find(v=>v.id==='gasification-one-kmol-steam'),license:read('LICENSE')};
    const result=renderWorkbench({compiled:temp,template:read('tools/studios/city-thermal.html'),controller:read('tools/studios/city-thermal.mjs'),examples,ts});
    const bytes=Buffer.byteLength(result.html);if(bytes>1024*1024)throw Error('Optional city thermal studio exceeds separate 1 MiB file limit');
    return {html:result.html, report:{status:'PASS',scope:'CITY_THERMAL_OPTIONAL_OFFLINE_HTML',modules:result.modules,bytes}};
  },
};

if (process.argv[1] && realpathSync(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [root,output,...extra]=process.argv.slice(2);
  if (!root || !output || extra.length) throw Error('Usage: node tools/studios/build_city_thermal.mjs ROOT NEW_HTML');
  const [report]=compileStudios(root, [[studio,output]]);
  console.log(JSON.stringify(report));
}
