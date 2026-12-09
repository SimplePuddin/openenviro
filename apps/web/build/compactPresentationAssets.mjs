/** Fixed generated JSON catalog payloads stay data. Scientific modules, functions
 * and user interchange files are never packed. All emitted assets remain in the
 * offline inventory, and initial data is explicitly preloaded and budgeted.
 */
import ts from '../node_modules/typescript/lib/typescript.js';
import {createHash} from 'node:crypto';
import {CATALOG_DECODER_MODULE,decodeCatalogPayload} from './presentationCatalogCodec.mjs';
export const PRESENTATION_DATA_MODULE='virtual:openenviro-presentation-data-loader';

export function catalogPayloadBytes(payload){
  // Validate the generated framing and bounded stream before emission.
  decodeCatalogPayload(payload);
  const alphabet='!#$%&()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_abcdefghijklmnopqrstuvwxy';
  const word=at=>{let value=0;for(let i=0;i<5;i++)value=value*85+alphabet.indexOf(payload[at+i]);return value;};
  const bytes=new Uint8Array(word(0));
  for(let at=5,out=0;at<payload.length;at+=5){const value=word(at);for(let i=0;i<4&&out<bytes.length;i++,out++)bytes[out]=value>>>(24-i*8)&255;}
  return bytes;
}

export function presentationDataModule(){
  return `import {decodeCatalogPayload} from ${JSON.stringify(CATALOG_DECODER_MODULE)};
const requests=new Map();
export function loadPresentationData(url){
  if(!requests.has(url))requests.set(url,fetch(url,{credentials:'same-origin'}).then(response=>{if(!response.ok)throw Error('Presentation data could not be loaded');return response.arrayBuffer();}).then(buffer=>{
    const bytes=new Uint8Array(buffer);if(bytes.length<4||bytes.length>266240)throw Error('Invalid presentation data byte length');
    const alphabet='!#$%&()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_abcdefghijklmnopqrstuvwxy',words=[];
    const append=value=>{let word='';for(let i=0;i<5;i++){word=alphabet[value%85]+word;value=Math.floor(value/85);}words.push(word);};append(bytes.length);
    for(let i=0;i<bytes.length;i+=4)append(bytes[i]*16777216+(bytes[i+1]??0)*65536+(bytes[i+2]??0)*256+(bytes[i+3]??0));
    return decodeCatalogPayload(words.join(''));
  }));
  // Distinct declarations keep distinct JSON objects, even for equal payloads.
  return requests.get(url).then(text=>JSON.parse(text));
}
`;
}

export function compilePresentationAssets(source,id,emit){
  if(!source.includes(CATALOG_DECODER_MODULE))return null;
  const file=ts.createSourceFile(id,source,ts.ScriptTarget.Latest,true,id.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
  if(file.parseDiagnostics.length)throw Error('Invalid generated presentation module');
  const decoders=new Set();
  for(const statement of file.statements){
    if(!ts.isImportDeclaration(statement)||!ts.isStringLiteral(statement.moduleSpecifier)||statement.moduleSpecifier.text!==CATALOG_DECODER_MODULE)continue;
    const bindings=statement.importClause?.namedBindings;
    if(bindings&&ts.isNamedImports(bindings))for(const entry of bindings.elements)if((entry.propertyName??entry.name).text==='decodeCatalogPayload')decoders.add(entry.name.text);
  }
  if(!decoders.size)return null;
  let binding='__oeLoadPresentationData';while(source.includes(binding))binding+='_';
  const edits=[];
  const visit=node=>{
    if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&ts.isIdentifier(node.expression.expression)&&node.expression.expression.text==='JSON'&&node.expression.name.text==='parse'&&node.arguments.length===1){
      const call=node.arguments[0];
      if(ts.isCallExpression(call)&&ts.isIdentifier(call.expression)&&decoders.has(call.expression.text)&&call.arguments.length===1&&ts.isStringLiteral(call.arguments[0])){
        let owner=node;while(owner.parent&&!ts.isSourceFile(owner.parent)&&!ts.isFunctionLike(owner.parent))owner=owner.parent;
        if(!owner.parent||!ts.isSourceFile(owner.parent)||!ts.isVariableStatement(owner))throw Error('Presentation data must be a fixed top-level declaration');
        const payload=call.arguments[0].text;JSON.parse(decodeCatalogPayload(payload));
        const reference=emit(catalogPayloadBytes(payload));
        edits.push({start:node.getStart(file),end:node.end,text:'await '+binding+'(import.meta.ROLLUP_FILE_URL_'+reference+')'});
      }
    }
    ts.forEachChild(node,visit);
  };
  visit(file);if(!edits.length)return null;
  let code=source;for(const edit of edits.reverse())code=code.slice(0,edit.start)+edit.text+code.slice(edit.end);
  return {code:'import {loadPresentationData as '+binding+'} from '+JSON.stringify(PRESENTATION_DATA_MODULE)+';\n'+code,map:null};
}

export function compactPresentationAssets(){
  const references=new Map();let base='/';
  return {
    name:'openenviro-compact-presentation-assets',apply:'build',enforce:'post',
    configResolved(config){base=config.base;},
    resolveId(id){return id===PRESENTATION_DATA_MODULE?'\0'+id:null;},
    load(id){return id==='\0'+PRESENTATION_DATA_MODULE?presentationDataModule():null;},
    transform(source,id){
      return compilePresentationAssets(source,id,bytes=>{
        const hash=createHash('sha256').update(bytes).digest('hex');
        if(!references.has(hash))references.set(hash,this.emitFile({type:'asset',name:'catalog-'+hash.slice(0,20)+'.oe-data',source:bytes}));
        return references.get(hash);
      });
    },
    generateBundle:{order:'post',handler(_options,bundle){
      for(const output of Object.values(bundle))if(output.type==='asset'&&output.fileName==='index.html'){
        const html=String(output.source),initial=new Set(),data=new Set();
        for(const tag of html.matchAll(/<(?:script|link)\b[^>]*>/g)){
          const attrs=Object.fromEntries([...tag[0].matchAll(/([\w-]+)="([^"]*)"/g)].map(m=>[m[1],m[2]]));
          if(tag[0].startsWith('<script')&&attrs.type==='module'||tag[0].startsWith('<link')&&attrs.rel==='modulepreload'){
            const url=attrs.src??attrs.href;if(!url?.startsWith(base))throw Error('Unexpected initial module URL');initial.add(url.slice(base.length));
          }
        }
        for(const name of initial){
          const chunk=bundle[name];if(!chunk||chunk.type!=='chunk')throw Error('Missing initial module');
          const file=ts.createSourceFile(name,chunk.code,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),literals=new Set();
          const visit=node=>{if(ts.isStringLiteral(node)||ts.isNoSubstitutionTemplateLiteral(node))literals.add(node.text);ts.forEachChild(node,visit);};visit(file);
          for(const reference of references.values()){const path=this.getFileName(reference);if(literals.has(base+path))data.add(path);}
        }
        const tags=[...data].sort().map(path=>'<link rel="preload" as="fetch" href="'+base+path+'" crossorigin data-oe-presentation-data="startup">\n').join('');
        if(!html.includes('</head>'))throw Error('Missing production HTML head');output.source=html.replace('</head>',tags+'</head>');
      }
    }},
  };
}
