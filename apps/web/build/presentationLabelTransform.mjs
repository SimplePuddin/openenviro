/** Remove repeated English label literals only at known imported oeText calls.
 * The immutable original catalog remains the single source of every string.
 */
import ts from '../node_modules/typescript/lib/typescript.js';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {compilePresentationCatalog} from './presentationCatalogCodec.mjs';

export const PRESENTATION_KEYS_MODULE='virtual:openenviro-presentation-label-keys';
export const PRESENTATION_LABEL_COMPONENTS=Object.freeze(['BiodegradabilityPanel','CityDashboard','CityLabGate','CompostLab','DataExportPanel','ElementalCompositionPanel','EngineeringAcademy','FleetComparisonPanel','FleetEconomicsPanel','FleetManager','GasLab','LandfillLab','PopulationLab','ScenarioComparison','ScenarioComparisonResults','ScenarioManager','WasteAllocationPanel','WasteCharacterizationPanel']);
const catalogUrl=new URL('../../../packages/core/src/presentationLabels.ts',import.meta.url);
const source=readFileSync(catalogUrl,'utf8');
compilePresentationCatalog(source); // The existing strict JSON-only grammar validates this authored file.
const start=source.indexOf('Object.freeze(')+'Object.freeze('.length;
const keys=Object.keys(JSON.parse(source.slice(start,source.lastIndexOf(');'))));
const indices=new Map(keys.map((key,index)=>[key,index]));
export function presentationKeysModule(){return 'import {DISPLAY_LABELS} from '+JSON.stringify(fileURLToPath(catalogUrl).replace(/\\/g,'/'))+';\nexport const presentationKeys=Object.freeze(Object.keys(DISPLAY_LABELS));\n';}

export function compilePresentationLabelCalls(source,id){
  const path=id.split('?')[0].replace(/\\/g,'/');
  if(!PRESENTATION_LABEL_COMPONENTS.some(name=>path.endsWith('/apps/web/src/components/'+name+'.tsx')||path==='apps/web/src/components/'+name+'.tsx'))return null;
  const file=ts.createSourceFile(path,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  if(file.parseDiagnostics.length)throw new Error('Invalid authored presentation component');
  let imported=0,shadowed=false;
  for(const statement of file.statements)if(ts.isImportDeclaration(statement)&&!statement.importClause?.isTypeOnly&&ts.isStringLiteral(statement.moduleSpecifier)){
    const bindings=statement.importClause?.namedBindings;
    if(bindings&&ts.isNamedImports(bindings))for(const item of bindings.elements)if(item.name.text==='oeText'){
      if(!item.isTypeOnly&&(item.propertyName?.text??item.name.text)==='oeText'&&/^\.\.\/i18n\/languageStore(?:\.ts)?$/.test(statement.moduleSpecifier.text))imported++;
      else shadowed=true;
    }
  }
  const edits=[];let binding='__oePresentationKeys';while(source.includes(binding))binding+='_';
  const visit=node=>{
    if(ts.isIdentifier(node)&&node.text==='oeText'&&node.parent?.name===node&&!ts.isImportSpecifier(node.parent))shadowed=true;
    if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==='oeText'&&node.arguments.length===1&&ts.isStringLiteral(node.arguments[0])){
      const argument=node.arguments[0],index=indices.get(argument.text);
      if(index!==undefined)edits.push({start:argument.getStart(file),end:argument.end,text:binding+'['+index+']'});
    }
    ts.forEachChild(node,visit);
  };
  visit(file);
  if(imported!==1||shadowed||!edits.length)return null;
  let code=source;
  for(const edit of edits.sort((a,b)=>b.start-a.start))code=code.slice(0,edit.start)+edit.text+code.slice(edit.end);
  return {code:'import {presentationKeys as '+binding+'} from '+JSON.stringify(PRESENTATION_KEYS_MODULE)+';\n'+code,map:null};
}
