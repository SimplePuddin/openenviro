/** Build-only, lossless sharing of long string literals and ordinary property keys.
 * Static text table only. No property mangling, executable packing, eval or user data.
 * Only ES modules; cyclic static chunk graphs are refused by the build gate.
 */
import ts from '../node_modules/typescript/lib/typescript.js';
import {gzipSync} from 'node:zlib';
const alphabet='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ$_';
const identifierChar=c=>c!==undefined&&/[\p{ID_Continue}$\\]/u.test(c);
export function poolPropertyLiterals(code,fileName='chunk.js'){
 const file=ts.createSourceFile(fileName,code,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
 if(file.parseDiagnostics.length)throw Error('Cannot parse generated module '+fileName);
 if(code.startsWith('#!'))return null;
 const used=new Set(),groups=new Map();let unsafe=false;
 const add=(value,start,end,wrap)=>{if(value.length<6||value==='__proto__'||value.includes('.oe-data'))return;const a=groups.get(value)??[];a.push({start,end,wrap});groups.set(value,a)};
 const literal=n=>ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n);
 const expressionReplacement=(start,end,name)=>(identifierChar(code[start-1])?' ':'')+name+(identifierChar(code[end])?' ':'');
 function visit(node){
  if(ts.isIdentifier(node)){used.add(node.text);if(node.text==='eval')unsafe=true}
  if(ts.isWithStatement(node))unsafe=true;
  if(ts.isPropertyAccessExpression(node)&&ts.isIdentifier(node.name)&&!ts.isMetaProperty(node.expression)){
   const raw=node.name.getText(file),span=code.slice(node.expression.end,node.name.end);
   if(span==='.'+raw||span==='?.'+raw)add(node.name.text,node.expression.end,node.name.end,id=>(node.questionDotToken?'?.':'')+'['+id+']');
  }
  if(ts.isPropertyAssignment(node)&&ts.isObjectLiteralExpression(node.parent)&&(ts.isIdentifier(node.name)||ts.isStringLiteral(node.name)))add(node.name.text,node.name.getStart(file),node.name.end,id=>'['+id+']');
  if(literal(node)){
   const p=node.parent,start=node.getStart(file),end=node.end;
   // Exclude import/export specifiers, directives, binding keys, class members,
   // tagged templates and non-expression text. Only replace evaluated strings.
   if(((ts.isCallExpression(p)||ts.isNewExpression(p))&&p.expression.kind!==ts.SyntaxKind.ImportKeyword&&p.arguments?.includes(node))||ts.isArrayLiteralExpression(p)||ts.isBinaryExpression(p)||ts.isConditionalExpression(p)||ts.isReturnStatement(p)||ts.isVariableDeclaration(p)&&p.initializer===node||ts.isPropertyAssignment(p)&&p.initializer===node||ts.isElementAccessExpression(p)&&p.argumentExpression===node)add(node.text,start,end,id=>expressionReplacement(start,end,id));
  }
  ts.forEachChild(node,visit);
 }
 visit(file);if(unsafe)return null;
 const names=[];for(const a of alphabet)for(const b of alphabet+'0123456789')if(!used.has(a+b)&&!['do','if','in','as','of'].includes(a+b))names.push(a+b);
 const definitions=[],edits=[],keys=[];
 for(const [value,items] of [...groups].sort((a,b)=>b[1].length*b[0].length-a[1].length*a[0].length|| (a[0]<b[0]?-1:1))){
  if(items.length<2)continue;
  const name=names[definitions.length];if(!name)break;const def=name+'='+JSON.stringify(value);
  const saved=items.reduce((n,e)=>n+Buffer.byteLength(code.slice(e.start,e.end))-Buffer.byteLength(e.wrap(name)),0)-Buffer.byteLength(def)-1;
  if(saved<3)continue;definitions.push(def);keys.push(value);edits.push(...items.map(e=>({...e,text:e.wrap(name)})));
 }
 if(!definitions.length)return null;
 let output=code,limit=code.length;
 for(const e of edits.sort((a,b)=>b.start-a.start)){if(e.end>limit)throw Error('Overlapping literal rewrite');limit=e.start;output=output.slice(0,e.start)+e.text+output.slice(e.end)}
 // Keep directives in their original position, even though ES modules are strict.
 let offset=0;for(const s of file.statements){if(ts.isExpressionStatement(s)&&ts.isStringLiteral(s.expression)){offset=s.end;continue}break}
 const term=definitions.join(',')
 // Avoid ambiguity even for arbitrary property names. Emit a table only if lossless and shorter.
 const sep=['|','^','~','@','#','%','!'].find(s=>keys.every(x=>!x.includes(s)))
 const grouped=sep?'['+names.slice(0,keys.length).join(',')+']='+JSON.stringify(keys.join(sep))+'.split('+JSON.stringify(sep)+')':term
 output=output.slice(0,offset)+(offset?';':'')+'const '+(grouped.length<term.length?grouped:term)+';'+output.slice(offset);
 if(ts.createSourceFile(fileName,output,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS).parseDiagnostics.length)throw Error('Invalid pooled module '+fileName);
 const saved=Buffer.byteLength(code)-Buffer.byteLength(output),gzipGrowth=gzipSync(output,{level:9}).length-gzipSync(code,{level:9}).length;
 // Selection must be independent of OS and zlib implementation. The existing
 // production gate independently enforces the complete initial gzip budget.
 if(saved<32)return null;
 return {code:output,map:null,saved,gzipGrowth,fields:definitions.length};
}
export function assertAcyclicStaticChunks(chunks){
 const graph=new Map(Object.values(chunks).filter(c=>c.type==='chunk').map(c=>[c.fileName,c.imports]));const active=new Set(),done=new Set();
 function visit(id){if(done.has(id)||!graph.has(id))return;if(active.has(id))throw Error('Static module cycle prevents safe literal sharing: '+id);active.add(id);for(const child of graph.get(id))visit(child);active.delete(id);done.add(id)}
 for(const id of graph.keys())visit(id);
}
export function compactPropertyLiterals(){return {name:'openenviro-compact-property-literals',apply:'build',enforce:'post',renderChunk:{order:'post',handler(code,chunk,options){if(options.format!=='es'||(chunk.name!=='react-vendor'&&(chunk.moduleIds??Object.keys(chunk.modules)).some(id=>id.includes('/node_modules/')||id.includes('\\node_modules\\'))))return null;const result=poolPropertyLiterals(code,chunk.fileName);return result?{code:result.code,map:null}:null}},generateBundle(_options,bundle){assertAcyclicStaticChunks(bundle)}}}
