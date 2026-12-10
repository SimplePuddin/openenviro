/** Build-only lossless transport for fixed presentation styles. The ordinary
 * base stylesheet remains render-blocking. Every packed byte stays in the
 * offline shell; module completion waits for ordered style installation.
 */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,resolve,relative,win32} from 'node:path';
import {CATALOG_DECODER_MODULE,encodeCatalogPayload,decodeCatalogPayload} from './presentationCatalogCodec.mjs';

export const STYLE_DATA_PREFIX='virtual:openenviro-style:';
export const STYLE_RUNTIME=STYLE_DATA_PREFIX+'runtime';
export const PACKED_STYLE_GROUPS=Object.freeze({
  startup:[
    'responsiveAccessibility.css','tableReadability.css','accessibility.css',
    'workspace.css','designTheme.css','focusedWorkspace.css','scenarioStudio.css',
    'i18n/presentation.css',
    ...['dataExport','projectEntry','workspaceLauncher','PopulationCsvImport','cityDashboard','scenarioShare','scenarioManager','geometryStudio','gasSensitivity','scenarioComparison'].map(n=>'components/'+n+'.css'),
  ],
  project:['components/guidedProject.css','components/projectWorkspace.css','components/engineeringWorkspace.css'],
  policy:['components/policyComparison.css'],
  academy:['components/engineeringAcademy.css','academyStudio.css'],
  transfer:['components/landfillTransfer.css'],
  report:['components/engineeringReport.css'],
});

/** A separate asset remains CSS data, never executable source. The same bounded
 * decoder used by authored copy validates its lossless text representation. */
export function encodeStyleGroup(paths,readSource){
  const records=paths.map(path=>{
    const text=readSource(path).replace(/\r\n/g,'\n');
    // These fixed files have no URL-bearing rules. Vite retains ownership of all
    // other CSS, including SVG/image/font URL resolution and CSS @imports.
    if(/(?:@import\b|@charset\b|url\s*\()/i.test(text))throw new Error('Packed style requires native CSS URL processing: '+path);
    return [path,text];
  });
  const json=JSON.stringify(records),payload=encodeCatalogPayload(json);
  if(decodeCatalogPayload(payload)!==json)throw new Error('Packed styles did not reproduce exactly');
  const alphabet='!#$%&()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_abcdefghijklmnopqrstuvwxy';
  const word=at=>{let value=0;for(let i=0;i<5;i++)value=value*85+alphabet.indexOf(payload[at+i]);return value;};
  const bytes=new Uint8Array(word(0));
  for(let at=5,out=0;at<payload.length;at+=5){const value=word(at);for(let i=0;i<4&&out<bytes.length;i++,out++)bytes[out]=value>>>(24-i*8)&255;}
  return bytes;
}

export function styleRuntimeModule(){
  return `import {decodeCatalogPayload} from ${JSON.stringify(CATALOG_DECODER_MODULE)};
const groups=new Map(),styles=new Map();let previous=Promise.resolve();
function decodeStyleBytes(buffer){
  const bytes=new Uint8Array(buffer);if(bytes.length<4||bytes.length>266240)throw Error('Invalid packed style byte length');
  const alphabet='!#$%&()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_abcdefghijklmnopqrstuvwxy',words=[];
  const append=value=>{let word='';for(let i=0;i<5;i++){word=alphabet[value%85]+word;value=Math.floor(value/85);}words.push(word);};append(bytes.length);
  for(let i=0;i<bytes.length;i+=4)append(bytes[i]*16777216+(bytes[i+1]??0)*65536+(bytes[i+2]??0)*256+(bytes[i+3]??0));
  return decodeCatalogPayload(words.join(''));
}
export function installStyle(id,url,index){
  const known=styles.get(id);if(known){if(known.url!==url||known.index!==index)throw Error('Conflicting packed style');return known.ready;}
  let loaded=groups.get(url);
  if(!loaded){loaded=fetch(url,{credentials:'same-origin'}).then(response=>{if(!response.ok)throw Error('Style asset could not be loaded');return response.arrayBuffer();}).then(encoded=>{const rows=JSON.parse(decodeStyleBytes(encoded));if(!Array.isArray(rows)||rows.length>64||rows.some(row=>!Array.isArray(row)||row.length!==2||row.some(x=>typeof x!=='string')))throw Error('Invalid packed style asset');return rows;});groups.set(url,loaded);}
  const ready=Promise.all([previous,loaded]).then(([,rows])=>{const row=rows[index];if(!row||row[0]!==id)throw Error('Packed style identity changed');const element=document.createElement('style');element.dataset.openenviroStyle=id;const meta=document.querySelector('meta[property=csp-nonce]'),nonce=meta?.nonce||meta?.getAttribute('nonce');if(nonce)element.setAttribute('nonce',nonce);element.textContent=row[1];document.head.append(element);});
  previous=ready;styles.set(id,{url,index,ready});return ready;
}
`;
}

export function compactStyleDelivery(options={}){
  const root=options.root??fileURLToPath(new URL('../../../',import.meta.url));
  const readSource=options.readSource??(path=>readFileSync(resolve(root,path),'utf8'));
  const snapshots=new Map(),sources=new Map(),groups=new Map(),refs=new Map();let base='/';
  for(const [group,paths] of Object.entries(PACKED_STYLE_GROUPS)){
    const full=paths.map(path=>'apps/web/src/'+path);
    for(const [index,path] of full.entries()){
      if(sources.has(path))throw new Error('Duplicate packed style: '+path);
      sources.set(path,{group,index});
    }
    groups.set(group,encodeStyleGroup(full,path=>{const source=readSource(path);snapshots.set(path,source.replace(/\r\n/g,'\n'));return source;}));
  }
  return {
    name:'openenviro-compact-style-delivery',apply:'build',enforce:'pre',
    configResolved(config){base=config.base;},
    resolveId(id,importer){
      if(id===STYLE_RUNTIME)return '\0'+id;
      if(!importer||!id.endsWith('.css')||!id.startsWith('.'))return null;
      const owner=importer.split('?')[0],windows=owner.includes('\\')||/^[a-z]:\//i.test(owner);
      const path=(windows?win32.relative(root,win32.resolve(win32.dirname(owner),id)):relative(root,resolve(dirname(owner),id))).replace(/\\/g,'/');
      if(!sources.has(path))return null;
      return '\0'+STYLE_DATA_PREFIX+path+'.mjs';
    },
    load(id){
      if(id==='\0'+STYLE_RUNTIME)return styleRuntimeModule();
      if(!id.startsWith('\0'+STYLE_DATA_PREFIX)||!id.endsWith('.css.mjs'))return null;
      const path=id.slice(('\0'+STYLE_DATA_PREFIX).length,-4),entry=sources.get(path);
      if(!entry)throw new Error('Unknown packed style module');
      if(readSource(path).replace(/\r\n/g,'\n')!==snapshots.get(path))throw new Error('Packed style source changed during the build: '+path);
      if(!refs.has(entry.group))refs.set(entry.group,this.emitFile({type:'asset',name:'styles-'+entry.group+'.oe-css',source:groups.get(entry.group)}));
      return 'import {installStyle} from '+JSON.stringify(STYLE_RUNTIME)+';\nawait installStyle('+JSON.stringify(path)+',import.meta.ROLLUP_FILE_URL_'+refs.get(entry.group)+','+entry.index+');\n';
    },
    generateBundle:{order:'post',handler(_options,bundle){
      if(!refs.has('startup'))return;
      const path=this.getFileName(refs.get('startup'));
      for(const output of Object.values(bundle))if(output.type==='asset'&&output.fileName==='index.html'){
        const html=String(output.source),tag='<link rel="preload" as="fetch" href="'+base+path+'" crossorigin>\n';
        if(!html.includes('</head>'))throw new Error('Missing production HTML head');
        output.source=html.replace('</head>',tag+'</head>');
      }
    }},
  };
}
