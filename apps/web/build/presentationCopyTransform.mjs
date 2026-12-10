/** Build-only AST transform for an explicit allowlist of authored UI copy tables.
 * Numeric values, model modules, function bodies and nonliteral expressions are
 * never evaluated or compressed. Original application sources remain unchanged.
 */
import ts from '../node_modules/typescript/lib/typescript.js';
import {CATALOG_DECODER_MODULE,encodeCatalogPayload,decodeCatalogPayload} from './presentationCatalogCodec.mjs';

export const PRESENTATION_COPY_TABLES=Object.freeze({
  'apps/web/src/engineeringWorkspaceCopy.ts':['text','labels'],
  'apps/web/src/operationsWorkspaceCopy.ts':['text','labels'],
  'apps/web/src/guidedProjectCopy.ts':['en','tr','de'],
  'apps/web/src/parameterFieldCopy.ts':['parameterFields','units'],
  'apps/web/src/cityFormCopy.ts':['en','tr','de'],
  'apps/web/src/projectWorkspaceCopy.ts':['en','tr','de'],
  'apps/web/src/projectEntryCopy.ts':['copy'],
  'apps/web/src/academyStudio.ts':['copy'],
  'apps/web/src/scenarioStudio.ts':['studioCopy'],
  'apps/web/src/workspaceNavigation.ts':['workspaceCopy'],
  'apps/web/src/chartInspector.ts':['inspectorCopy'],
  'apps/web/src/themePreference.ts':['themeCopy'],
});
const unsupported=Symbol('unsupported');
const unwrap=node=>{while(ts.isAsExpression(node)||ts.isSatisfiesExpression(node)||ts.isParenthesizedExpression(node))node=node.expression;return node;};
const key=node=>ts.isIdentifier(node)||ts.isStringLiteral(node)?node.text:unsupported;
const literal=node=>{
  node=unwrap(node);
  if(ts.isStringLiteral(node)||ts.isNoSubstitutionTemplateLiteral(node))return node.text;
  if(ts.isArrayLiteralExpression(node)){const values=node.elements.map(literal);return values.includes(unsupported)?unsupported:values;}
  if(ts.isObjectLiteralExpression(node)){
    const values={};
    for(const property of node.properties){
      if(!ts.isPropertyAssignment(property))return unsupported;
      const name=key(property.name),value=literal(property.initializer);
      if(name===unsupported||name==='__proto__'||Object.hasOwn(values,name)||value===unsupported)return unsupported;
      Object.defineProperty(values,name,{value,enumerable:true,writable:true,configurable:true});
    }
    return values;
  }
  return unsupported;
};

export function compilePresentationCopies(source,id,allowlist=PRESENTATION_COPY_TABLES){
  const path=id.split('?')[0].replace(/\\/g,'/'),entry=Object.entries(allowlist).find(([name])=>path===name||path.endsWith('/'+name));
  if(!entry)return null;
  const file=ts.createSourceFile(path,source,ts.ScriptTarget.Latest,true,path.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
  if(file.parseDiagnostics.length)throw new Error('Invalid authored presentation source');
  const tables=[],edits=[],names=new Set(entry[1]);
  let binding='__oePresentationCopies';while(source.includes(binding))binding+='_';
  const add=(start,end,value,spread=false)=>{
    if(Buffer.byteLength(JSON.stringify(value))<256)return;
    edits.push({start,end,replacement:(spread?'...':'')+binding+'['+tables.length+']'});tables.push(value);
  };
  for(const statement of file.statements){
    if(!ts.isVariableStatement(statement)||!(statement.declarationList.flags&ts.NodeFlags.Const))continue;
    for(const declaration of statement.declarationList.declarations){
      if(!ts.isIdentifier(declaration.name)||!names.has(declaration.name.text)||!declaration.initializer)continue;
      const node=unwrap(declaration.initializer),value=literal(node);
      if(value!==unsupported){add(node.getStart(file),node.end,value);continue;}
      if(path.endsWith('packages/core/src/engineeringLocalization.ts')&&declaration.name.text==='messages'&&ts.isNewExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==='Map'&&node.arguments?.length===1){
        const entries=literal(node.arguments[0]);
        if(entries!==unsupported)add(node.arguments[0].getStart(file),node.arguments[0].end,entries);
        continue;
      }
      if(!ts.isObjectLiteralExpression(node))continue;
      // Preserve spread/call evaluation order; replace only contiguous pure text properties.
      let run=[];
      const flush=()=>{
        if(!run.length)return;
        const value={};for(const property of run)Object.defineProperty(value,key(property.name),{value:literal(property.initializer),enumerable:true,writable:true,configurable:true});
        add(run[0].getStart(file),run.at(-1).end,value,true);run=[];
      };
      for(const property of node.properties){
        const name=ts.isPropertyAssignment(property)?key(property.name):unsupported;
        if(name===unsupported||name==='__proto__'||literal(property.initializer)===unsupported||run.some(p=>key(p.name)===name))flush();
        if(name!==unsupported&&name!=='__proto__'&&literal(property.initializer)!==unsupported)run.push(property);
      }
      flush();
    }
  }
  if(!edits.length)return null;
  const json=JSON.stringify(tables),payload=encodeCatalogPayload(json);
  if(decodeCatalogPayload(payload)!==json)throw new Error('Presentation copy tables did not reproduce');
  let code=source;
  for(const edit of edits.sort((a,b)=>b.start-a.start))code=code.slice(0,edit.start)+edit.replacement+code.slice(edit.end);
  const decoder=binding+'Decoder';
  code=`import {decodeCatalogPayload as ${decoder}} from ${JSON.stringify(CATALOG_DECODER_MODULE)};\nconst ${binding}=JSON.parse(${decoder}(${JSON.stringify(payload)}));\n`+code;
  return {code,map:null};
}
