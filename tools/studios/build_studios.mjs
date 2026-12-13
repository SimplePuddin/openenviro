import {compileStudios} from './compile_studios.mjs';
import {studio as city} from './build_city_thermal.mjs';
import {studio as material} from './build_material_routing.mjs';
import {studio as connected} from './build_connected_workspace.mjs';

const [root,cityPath,materialPath,connectedPath,...extra] = process.argv.slice(2);
if (!root || !cityPath || !materialPath || extra.length) {
  throw Error('Usage: node tools/studios/build_studios.mjs ROOT CITY_HTML MATERIAL_HTML [CONNECTED_HTML]');
}
const jobs = [[city,cityPath],[material,materialPath]];
if (connectedPath) jobs.push([connected,connectedPath]);
const outputs = compileStudios(root,jobs);
console.log(JSON.stringify({status:'PASS',compilations:1,outputs}));
