import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compactReactJsx,factorProductionJsx,productionJsxModule} from '../../../apps/web/build/compactReactJsx.mjs';

process.env.NODE_ENV='production';
const runtimeUrl=new URL('../../../apps/web/node_modules/react/jsx-runtime.js',import.meta.url).href;
const server=await import(new URL('../../../apps/web/node_modules/react-dom/server.node.js',import.meta.url).href);
const runtime=(await import(runtimeUrl)).default;
const header=`import runtime from ${JSON.stringify(runtimeUrl)};const __oeProductionJsx=runtime.jsx,__oeProductionJsxs=runtime.jsxs;\n`;
async function paired(source:string,run:(original:Record<string,any>,optimized:Record<string,any>)=>void|Promise<void>){
 const transformed=factorProductionJsx(source);assert.ok(transformed);assert.ok(transformed.statistics.factoredCalls>0);
 const dir=await mkdtemp(join(tmpdir(),'openenviro-react-equivalence-'));
 try{
  await writeFile(join(dir,'original.mjs'),source);await writeFile(join(dir,'optimized.mjs'),transformed.code);
  const [original,optimized]=await Promise.all([import(pathToFileURL(join(dir,'original.mjs')).href),import(pathToFileURL(join(dir,'optimized.mjs')).href)]);
  await run(original,optimized);
 }finally{await rm(dir,{recursive:true,force:true});}
}
const repeated=(expression:string,count=12)=>Array.from({length:count},()=>expression).join(',\n');

test('production bridge returns the exact React JSX factories and Fragment',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'openenviro-react-bridge-'));
 try{
  const file=join(dir,'bridge.mjs');await writeFile(file,productionJsxModule().replace("'react/jsx-runtime'",JSON.stringify(runtimeUrl)));
  const bridge=await import(pathToFileURL(file).href);
  assert.equal(bridge.jsx,runtime.jsx);assert.equal(bridge.jsxs,runtime.jsxs);assert.equal(bridge.Fragment,runtime.Fragment);
 }finally{await rm(dir,{recursive:true,force:true});}
});

for(const factory of ['__oeProductionJsx','__oeProductionJsxs'])for(const withKey of [false,true]){
 test(`real React props, key, ref, children and fresh object identity: ${factory}/${withKey}`,async()=>{
  const source=header+`export function execute(input){return [${repeated(`${factory}(input.type,{className:'repeated presentation class',id:input.id,ref:input.ref,onClick:input.handler,disabled:false,children:input.children}${withKey?',input.key':''})`)}]}`;
  await paired(source,(a,b)=>{
   function Component(){};const ref={current:null},handler=()=>17;
   for(const type of ['button',Component,runtime.Fragment])for(const children of [null,false,0,'Türkçe / Deutsch / 😀',['x','y']]){
    const input={type,id:'stable-control',ref,handler,children,key:'explicit-key'},left=a.execute(input),right=b.execute(input);
    assert.deepEqual(right,left);assert.equal(right[0].type,type);assert.equal(right[0].props.ref,ref);assert.equal(right[0].props.onClick,handler);assert.equal(right[0].props.children,children);
    assert.equal(right[0].key,withKey?'explicit-key':null);assert.deepEqual(Object.keys(right[0].props),Object.keys(left[0].props));
    assert.notEqual(right[0],right[1]);assert.notEqual(right[0].props,right[1].props);right[0].props.id='changed';assert.equal(right[1].props.id,'stable-control');
   }
  });
 });
}

test('nested factories preserve element structure and actual server-rendered HTML',async()=>{
 const item=`__oeProductionJsxs('section',{className:'repeated panel class',children:[__oeProductionJsx('label',{htmlFor:'amount-control',children:'Amount'}),__oeProductionJsx('input',{id:'amount-control',type:'number',value:input.value,onChange:input.change}),__oeProductionJsx('span',{children:input.label})]})`;
 await paired(header+`export function execute(input){return __oeProductionJsx('main',{children:[${repeated(item)}]})}`,(a,b)=>{
  const input={value:0,label:'<trusted value & ü>',change:()=>{}};assert.deepEqual(b.execute(input),a.execute(input));assert.equal(server.renderToStaticMarkup(b.execute(input)),server.renderToStaticMarkup(a.execute(input)));
 });
});

test('tag, prop values, duplicate props, children and key coercion retain evaluation order',async()=>{
 const expression=`__oeProductionJsx(input.tag(),{id:input.step('first'),children:input.step('discarded'),children:input.step('children')},input.key())`;
 await paired(header+`export function execute(input){return [${repeated(expression)}]}`,(a,b)=>{
  const execute=(module:Record<string,any>)=>{const log:string[]=[];const output=module.execute({tag(){log.push('tag');return 'span'},step(x:string){log.push(x);return x},key(){log.push('key');return {toString(){log.push('key coercion');return 'k'}}}});return{log,output}};
  const x=execute(a),y=execute(b);assert.deepEqual(y,x);assert.deepEqual(y.log.slice(0,6),['tag','first','discarded','children','key','key coercion']);
 });
});

test('throws occur at the same argument evaluation point',async()=>{
 const source=header+`export function execute(input){return [${repeated(`__oeProductionJsx(input.tag(),{className:input.step('class'),children:input.step('children')},input.step('key'))`)}]}`;
 await paired(source,(a,b)=>{
  for(const failAt of ['tag','class','children','key']){
   const check=(module:Record<string,any>)=>{const log:string[]=[];const step=(name:string)=>{log.push(name);if(name===failAt)throw new Error(name);return name};assert.throws(()=>module.execute({tag(){step('tag');return 'div'},step}),new RegExp(failAt));return log};assert.deepEqual(check(b),check(a));
  }
 });
});

test('spreads, accessors, computed props and prototype setters remain unmodified',async()=>{
 const safe=repeated(`__oeProductionJsx('span',{children:input.value})`),excluded=[`__oeProductionJsx('span',{...input.spread,children:input.step()})`,`__oeProductionJsx('span',{get children(){return input.step()}})`,`__oeProductionJsx('span',{[input.name()]:input.step()})`,`__oeProductionJsx('span',{__proto__:input.prototype,children:input.value})`];
 const source=header+`export function execute(input){return [${safe},${excluded.join(',')}]} `;
 const compiled=factorProductionJsx(source)!;assert.match(compiled.code,/\.\.\.input\.spread/);assert.match(compiled.code,/get children/);assert.match(compiled.code,/\[input\.name\(\)\]/);assert.match(compiled.code,/__proto__:/);
 await paired(source,(a,b)=>{
  const execute=(module:Record<string,any>)=>{const log:string[]=[];const input={value:'same',spread:{get id(){log.push('spread read');return 'id'}},prototype:{marker:'own prototype'},step(){log.push('value');return 'v'},name(){log.push('computed name');return 'title'}};return{output:module.execute(input),log}};assert.deepEqual(execute(b),execute(a));
 });
});

test('literal sharing preserves Unicode, template values and top-level evaluation',async()=>{
 const literal='Üç dil / drei Sprachen / three languages 😀';
 const source=header+`export const values=[${repeated(`__oeProductionJsx('p',{className:'repeated class name',children:${JSON.stringify(literal)}})`)}];export function execute(){return values}`;
 const compiled=factorProductionJsx(source)!;assert.ok(compiled.statistics.pooledStrings>0);
 await paired(source,(a,b)=>{assert.deepEqual(b.values,a.values);assert.equal(b.values[0].props.children,literal)});
});

test('LF and CRLF sources produce identical optimized JavaScript',()=>{
 const source=header+`export function execute(input){return [\n${repeated(`__oeProductionJsx('p',{className:'repeated class name',children:input.value})`)}\n]}\n`;
 assert.equal(factorProductionJsx(source)!.code,factorProductionJsx(source.replace(/\n/g,'\r\n'))!.code);
});

test('build plugin confines the bridge to authored UI and leaves numerical chunks alone',()=>{
 const plugin=compactReactJsx() as any;assert.equal(plugin.apply,'build');assert.ok(plugin.resolveId('react/jsx-runtime','/repo/apps/web/src/App.tsx'));
 assert.equal(plugin.resolveId('react/jsx-runtime','/repo/node_modules/package/index.js'),undefined);assert.equal(plugin.resolveId('react/jsx-runtime','/repo/packages/core/src/science.ts'),undefined);assert.equal(plugin.resolveId('react/jsx-dev-runtime','/repo/apps/web/src/App.tsx'),undefined);
 const source=header+repeated(`__oeProductionJsx('span',{children:'scientific string'})`);
 assert.equal(plugin.renderChunk(source,{fileName:'science.js',modules:{'/repo/packages/core/src/science.ts':{}}}),null);
 assert.throws(()=>plugin.transform('const __oeProductionJsx=1','/repo/apps/web/src/App.tsx'),/Reserved/);
});
