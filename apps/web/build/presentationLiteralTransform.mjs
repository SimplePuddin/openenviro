/** Fixed presentation-only literal pools. Runtime expressions and control flow
 * remain in place; only complete primitive strings are represented differently.
 */
import ts from '../node_modules/typescript/lib/typescript.js';
import {readFileSync} from 'node:fs';
import {CATALOG_DECODER_MODULE,compilePresentationCatalog,encodeCatalogPayload,decodeCatalogPayload} from './presentationCatalogCodec.mjs';
import {PRESENTATION_KEYS_MODULE} from './presentationLabelTransform.mjs';

export const PRESENTATION_LITERAL_SOURCES=Object.freeze([
  'apps/web/src/App.tsx','apps/web/src/engineeringReview.ts',
  ...['GasLab','FleetManager','LandfillLab','CompostLab','CityLabGate','FleetComparisonPanel','PolicyComparison','EngineeringWorkspace','PopulationLab','EngineeringAcademy','DataExportPanel','FleetEconomicsPanel','WasteCharacterizationPanel','MunicipalReference','WasteAllocationPanel'].map(name=>'apps/web/src/components/'+name+'.tsx'),
]);
export const PRESENTATION_PROSE_SOURCES=Object.freeze(['packages/core/src/academyCatalog.ts','packages/core/src/challengeFeedback.ts']);
const catalog=readFileSync(new URL('../../../packages/core/src/presentationLabels.ts',import.meta.url),'utf8');
compilePresentationCatalog(catalog);
const keys=Object.keys(JSON.parse(catalog.slice(catalog.indexOf('Object.freeze(')+'Object.freeze('.length,catalog.lastIndexOf(');'))));
const keyIndices=new Map(keys.map((value,index)=>[value,index]));
const pathFor=id=>id.split('?')[0].replace(/\\/g,'/');
const allowed=(id,list)=>list.some(path=>id===path||id.endsWith('/'+path));
const expressionLiteral=node=>{
  let child=node,parent=node.parent;
  while(ts.isAsExpression(parent)||ts.isSatisfiesExpression(parent)||ts.isParenthesizedExpression(parent)){child=parent;parent=parent.parent;}
  return ts.isPropertyAssignment(parent)&&parent.initializer===child||
    ts.isArrayLiteralExpression(parent)||
    ts.isVariableDeclaration(parent)&&parent.initializer===child||
    ts.isCallExpression(parent)&&parent.expression.kind!==ts.SyntaxKind.ImportKeyword&&parent.arguments.includes(child)||
    ts.isNewExpression(parent)&&parent.arguments?.includes(child)||
    ts.isReturnStatement(parent)&&parent.expression===child||
    ts.isConditionalExpression(parent)&&(parent.whenTrue===child||parent.whenFalse===child)||
    ts.isBinaryExpression(parent)||
    ts.isJsxExpression(parent)&&parent.expression===child;
};
function collect(source,id,select){
  const file=ts.createSourceFile(id,source,ts.ScriptTarget.Latest,true,id.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
  if(file.parseDiagnostics.length)throw new Error('Invalid authored presentation literal source');
  const edits=[];
  const visit=node=>{
    if(ts.isTypeNode(node))return;
    if(ts.isStringLiteral(node)&&expressionLiteral(node)){const value=select(node.text);if(value!==undefined)edits.push({start:node.getStart(file),end:node.end,value});}
    ts.forEachChild(node,visit);
  };
  visit(file);return edits;
}
const bindingFor=(source,base)=>{while(source.includes(base))base+='_';return base;};
const replace=(source,edits,binding)=>{for(const edit of edits.slice().reverse())source=source.slice(0,edit.start)+binding+'['+edit.value+']'+source.slice(edit.end);return source;};

export function compilePresentationLabelValues(source,id){
  const path=pathFor(id);if(!allowed(path,PRESENTATION_LITERAL_SOURCES))return null;
  const edits=collect(source,path,value=>value.length>=10?keyIndices.get(value):undefined);if(!edits.length)return null;
  const binding=bindingFor(source,'__oePresentationValues');
  return {code:'import {presentationKeys as '+binding+'} from '+JSON.stringify(PRESENTATION_KEYS_MODULE)+';\n'+replace(source,edits,binding),map:null};
}
export function compilePresentationProse(source,id){
  const path=pathFor(id);if(!allowed(path,PRESENTATION_PROSE_SOURCES))return null;
  const strings=[],indices=new Map();
  const edits=collect(source,path,value=>{
    if(value.length<20||!value.includes(' '))return undefined;
    if(!indices.has(value)){indices.set(value,strings.length);strings.push(value);}return indices.get(value);
  });
  if(!edits.length)return null;
  const json=JSON.stringify(strings),payload=encodeCatalogPayload(json);
  if(decodeCatalogPayload(payload)!==json)throw new Error('Presentation prose did not reproduce exactly');
  const binding=bindingFor(source,'__oePresentationProse'),decoder=binding+'Decoder';
  return {code:'import {decodeCatalogPayload as '+decoder+'} from '+JSON.stringify(CATALOG_DECODER_MODULE)+';\nconst '+binding+'=JSON.parse('+decoder+'('+JSON.stringify(payload)+'));\n'+replace(source,edits,binding),map:null};
}
