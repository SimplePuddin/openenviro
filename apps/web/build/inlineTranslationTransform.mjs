/** Build-only packing of three authored literal arguments at known UI t calls.
 * Function calls and their evaluation order remain intact. Nothing is evaluated
 * at build time; dynamic arguments, property calls and other files are excluded.
 */
import ts from '../node_modules/typescript/lib/typescript.js';
import {CATALOG_DECODER_MODULE,encodeCatalogPayload,decodeCatalogPayload} from './presentationCatalogCodec.mjs';

export const INLINE_TRANSLATION_COMPONENTS=Object.freeze(['MunicipalObserved','PopulationCsvImport','PolicyComparison','LandfillTransfer','MunicipalReference','PopulationXlsxImport','EngineeringReportPanel','LiveLandfillReport']);
export function compileInlineTranslations(source,id){
  const path=id.split('?')[0].replace(/\\/g,'/');
  if(!INLINE_TRANSLATION_COMPONENTS.some(name=>path==='apps/web/src/components/'+name+'.tsx'||path.endsWith('/apps/web/src/components/'+name+'.tsx')))return null;
  const file=ts.createSourceFile(path,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  if(file.parseDiagnostics.length)throw new Error('Invalid authored inline translation source');
  let binding='__oeTranslationTriples';while(source.includes(binding))binding+='_';
  const groups=[],edits=[];
  const visit=node=>{
    if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==='t'&&node.arguments.length===3&&node.arguments.every(x=>ts.isStringLiteral(x)||ts.isNoSubstitutionTemplateLiteral(x))){
      edits.push({start:node.arguments[0].getStart(file),end:node.arguments[2].end,replacement:'...'+binding+'['+groups.length+']'});
      groups.push(node.arguments.map(x=>x.text));
    }
    ts.forEachChild(node,visit);
  };
  visit(file);if(!groups.length)return null;
  const json=JSON.stringify(groups),payload=encodeCatalogPayload(json);
  if(decodeCatalogPayload(payload)!==json)throw new Error('Inline translations did not reproduce exactly');
  let code=source;
  for(const edit of edits.sort((a,b)=>b.start-a.start))code=code.slice(0,edit.start)+edit.replacement+code.slice(edit.end);
  code='import {decodeCatalogPayload as '+binding+'Decoder} from '+JSON.stringify(CATALOG_DECODER_MODULE)+';\nconst '+binding+'=JSON.parse('+binding+'Decoder('+JSON.stringify(payload)+'));\n'+code;
  return {code,map:null};
}
