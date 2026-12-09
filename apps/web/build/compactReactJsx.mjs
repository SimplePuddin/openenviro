/** Production-only sharing of compiler-generated React JSX calls.
 * JSX factories remain the actual React factories. Only static ordered data
 * properties are shared; spreads, accessors and computed property names remain
 * untouched. Every invocation creates a fresh props object in its helper.
 * No source evaluation, executable packing or property-name mangling is used.
 */
import ts from '../node_modules/typescript/lib/typescript.js';
export const PRODUCTION_JSX_MODULE='virtual:openenviro-production-jsx';
const virtual='\0'+PRODUCTION_JSX_MODULE;
const prefix='__oeProductionJsx';
export function productionJsxModule(){
 return "import runtime from 'react/jsx-runtime';const __oeProductionJsx=runtime.jsx,__oeProductionJsxs=runtime.jsxs;export {__oeProductionJsx as jsx,__oeProductionJsxs as jsxs};export const Fragment=runtime.Fragment;";
}
export function factorProductionJsx(code,fileName='chunk.js'){
 const minimumCalls=2,minimumGain=0,poolStrings=true;
  if(!code.includes(prefix))return null;
  const file=ts.createSourceFile(fileName,code,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
  if(file.parseDiagnostics.length)throw Error('Cannot parse rendered JSX chunk');
  const candidates=[];
  function scan(node){
   if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&/^__oeProductionJsx(?:s)?(?:\$\d+)?$/.test(node.expression.text)&&[2,3].includes(node.arguments.length)&&ts.isObjectLiteralExpression(node.arguments[1])){
    const props=node.arguments[1].properties;
    if(props.every(p=>ts.isPropertyAssignment(p)&&(ts.isIdentifier(p.name)||ts.isStringLiteral(p.name))&&p.name.text!=='__proto__')){
     const tag=node.arguments[0],type=ts.isStringLiteral(tag)||ts.isNoSubstitutionTemplateLiteral(tag)?tag.text:null;
     const keys=props.map(p=>p.name.text),factory=node.expression.text,args=node.arguments.length;
     candidates.push({node,type,keys,factory,args,generic:JSON.stringify([factory,keys,args]),fixed:JSON.stringify([factory,keys,args,type]),saving:keys.reduce((s,k)=>s+k.length+1,0)+2});
    }
   }
   ts.forEachChild(node,scan);
  }
  scan(file);if(!candidates.length)return null;
  const groups=new Map();
  const add=(id,c)=>{if(!groups.has(id))groups.set(id,[]);groups.get(id).push(c);};
  for(const c of candidates)if(c.type!==null)add(c.fixed,c);
  const chosen=new Map(),helpers=[];
  const accept=(id,items,fixed)=>{
   const sample=items[0],saving=items.reduce((s,x)=>s+x.saving+(fixed?JSON.stringify(x.type).length+1:0),0);
   const cost=70+sample.keys.reduce((s,k)=>s+k.length+5,0)+(fixed?JSON.stringify(sample.type).length:0);
   if(items.length<minimumCalls||saving-cost<minimumGain)return;
   let name='__oeElementShape'+helpers.length;while(code.includes(name))name+='_';
   const constants=new Map();
   sample.keys.forEach((_,i)=>{const value=sample.node.arguments[1].properties[i].initializer;if((ts.isStringLiteral(value)||ts.isNoSubstitutionTemplateLiteral(value))&&items.every(c=>{const v=c.node.arguments[1].properties[i].initializer;return (ts.isStringLiteral(v)||ts.isNoSubstitutionTemplateLiteral(v))&&v.text===value.text;}))constants.set(i,value.text);});
   const h={name,sample,fixed,constants,count:items.length,estimate:saving-cost};helpers.push(h);for(const c of items)chosen.set(c.node,h);
  };
  for(const [id,items] of groups)accept(id,items,true);
  groups.clear();for(const c of candidates)if(!chosen.has(c.node))add(c.generic,c);
  for(const [id,items] of groups)accept(id,items,false);
  if(!helpers.length)return null;
  const stringGroups=new Map(),pooledNodes=new Map(),pools=[];
  if(poolStrings){
   const remember=node=>{if(!(ts.isStringLiteral(node)||ts.isNoSubstitutionTemplateLiteral(node))||node.text.length<8)return;if(!stringGroups.has(node.text))stringGroups.set(node.text,new Set());stringGroups.get(node.text).add(node);};
   for(const c of candidates){if(!chosen.get(c.node)?.fixed)remember(c.node.arguments[0]);for(const p of c.node.arguments[1].properties){remember(p.initializer);if(p.name.text==='children'&&ts.isArrayLiteralExpression(p.initializer))for(const item of p.initializer.elements)remember(item);}}
   for(const [value,nodes] of stringGroups){const size=Buffer.byteLength(JSON.stringify(value)),gain=(size-2)*nodes.size-size-15;if(nodes.size<2||gain<0)continue;let name='__oePresentationLiteral'+pools.length;while(code.includes(name))name+='_';pools.push({name,value,count:nodes.size,gain});for(const node of nodes)pooledNodes.set(node,name);}
  }
  const transform=context=>root=>{
   const visit=node=>{
    if(pooledNodes.has(node))return ts.factory.createIdentifier(pooledNodes.get(node));
    const h=chosen.get(node),next=ts.visitEachChild(node,visit,context);
    if(!h)return next;
    const args=h.fixed?[]:[next.arguments[0]];
    next.arguments[1].properties.forEach((p,i)=>{if(!h.constants.has(i))args.push(p.initializer);});
    if(next.arguments.length===3)args.push(next.arguments[2]);
    const replacement=ts.factory.createCallExpression(ts.factory.createIdentifier(h.name),undefined,args);
    ts.setOriginalNode(replacement,node);ts.setTextRange(replacement,node);
    return replacement;
   };return ts.visitNode(root,visit);
  };
  const result=ts.transform(file,[transform]);
  let output=ts.createPrinter({newLine:ts.NewLineKind.LineFeed}).printFile(result.transformed[0]);result.dispose();
  if(pools.length)output='const '+pools.map(p=>p.name+'='+JSON.stringify(p.value)).join(',')+';\n'+output;
  for(const h of helpers){const s=h.sample,params=h.fixed?[]:['tag'];params.push(...s.keys.flatMap((_,i)=>h.constants.has(i)?[]:['v'+i]));if(s.args===3)params.push('key');const props=s.keys.map((k,i)=>JSON.stringify(k)+':'+(h.constants.has(i)?(pools.find(p=>p.value===h.constants.get(i))?.name??JSON.stringify(h.constants.get(i))):'v'+i)).join(',');output+='\nfunction '+h.name+'('+params.join(',')+'){return '+s.factory+'('+(h.fixed?JSON.stringify(s.type):'tag')+',{'+props+'}'+(s.args===3?',key':'')+');}\n';}
  return {code:output,map:null,statistics:{matchedCalls:candidates.length,factoredCalls:chosen.size,helpers:helpers.length,pooledStrings:pools.length}};
}
const authored=id=>id?.replace(/\\/g,'/').includes('/apps/web/src/')&&!id.includes('node_modules');
export function compactReactJsx(){
 return {name:'openenviro-compact-react-jsx',apply:'build',enforce:'pre',
  resolveId(id,importer){if(id==='react/jsx-runtime'&&authored(importer))return virtual;},
  load(id){return id===virtual?productionJsxModule():null;},
  transform(source,id){if(authored(id)&&source.includes(prefix))throw Error('Reserved generated JSX binding in authored source');return null;},
  renderChunk(code,chunk){
   if(!Object.keys(chunk.modules).some(authored))return null;
   const result=factorProductionJsx(code,chunk.fileName);return result?{code:result.code,map:null}:null;
  },
 };
}
