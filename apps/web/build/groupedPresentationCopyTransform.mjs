/** Fixed presentation groups share compression history inside existing loading
 * boundaries. Startup, engineering, policy and Academy copy use separate payloads.
 * Authored sources, public exports and the numerical model sources stay intact.
 */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {PRESENTATION_COPY_TABLES,compilePresentationCopies} from './presentationCopyTransform.mjs';
import {compileInlineTranslations} from './inlineTranslationTransform.mjs';
import {compilePresentationProse} from './presentationLiteralTransform.mjs';
import {CATALOG_DECODER_MODULE,encodeCatalogPayload,decodeCatalogPayload} from './presentationCatalogCodec.mjs';

export const PRESENTATION_GROUP_PREFIX='virtual:openenviro-presentation-copy-group:';
export const PRESENTATION_EXTRA_COPY_TABLES=Object.freeze({
  'apps/web/src/components/GeometryStudio.tsx':['copy'],
  'apps/web/src/components/WorkspaceLauncher.tsx':['copy'],
  'apps/web/src/components/GasSensitivityPanel.tsx':['copy','parameters'],
  'apps/web/src/components/GasSensitivityDisclosure.tsx':['controlCopy','metrics'],
  'apps/web/src/components/ScenarioSharePanel.tsx':['copy'],
  'apps/web/src/components/MaterialFlowExplorer.tsx':['copy'],
  'apps/web/src/components/OfflineStatus.tsx':['copy'],
  'apps/web/src/components/ExpertProvenance.tsx':['copy'],
  'apps/web/src/components/WorkspaceView.tsx':['copy'],
  'apps/web/src/operationsReview.ts':['units'],
  'apps/web/src/engineeringReview.ts':['engineeringColumnLabels'],
  'apps/web/src/workspaceNavigation.ts':['workspaceCopy','items'],
  'apps/web/src/transportWorkspaceCopy.ts':['controls','text','labels'],
  'apps/web/src/transportReview.ts':['units'],
  'apps/web/src/materialsLabCopy.ts':['text'],
  'apps/web/src/materialsWorkspaceCopy.ts':['text','labels'],
  'apps/web/src/materialsReview.ts':['units'],
  'apps/web/src/waterCopy.ts':['words'],
  'apps/web/src/mrfCopy.ts':['words'],
  'apps/web/src/components/MrfLabEntry.tsx':['copy'],
  'apps/web/src/components/AdLabEntry.tsx':['copy'],
  'apps/web/src/adWorkspaceCopy.ts':['adCopy','adFieldLabels'],
  'apps/web/src/wteCopy.ts':['wteCopy','fieldLabels'],
  'apps/web/src/thermalCopy.ts':['thermalCopy','thermalLabels'],
  'packages/core/src/engineeringReport.ts':['copy','css'],
  'packages/core/src/engineeringReportPrint.ts':['printCss'],
  'packages/core/src/chartAccessibility.ts':['copy'],
  'packages/core/src/engineeringLocalization.ts':['messages'],
});
export const PRESENTATION_COPY_GROUPS=Object.freeze({
  startup:[
    'apps/web/src/chartInspector.ts','packages/core/src/chartAccessibility.ts',
    'packages/core/src/engineeringLocalization.ts',
    'apps/web/src/projectEntryCopy.ts','apps/web/src/scenarioStudio.ts',
    'apps/web/src/parameterFieldCopy.ts','apps/web/src/cityFormCopy.ts',
    'apps/web/src/components/GasSensitivityDisclosure.tsx',
    'apps/web/src/workspaceNavigation.ts','apps/web/src/themePreference.ts',
    'apps/web/src/components/MrfLabEntry.tsx',
    'apps/web/src/components/AdLabEntry.tsx',
    // FleetManager also imports these route-control translations eagerly.
    'apps/web/src/transportWorkspaceCopy.ts','apps/web/src/materialsLabCopy.ts',
    ...['OfflineStatus','ScenarioSharePanel','WorkspaceView','MaterialFlowExplorer','ExpertProvenance','PopulationXlsxImport','PopulationCsvImport','GeometryStudio','LiveLandfillReport','WorkspaceLauncher'].map(name=>'apps/web/src/components/'+name+'.tsx'),
  ],
  engineering:['apps/web/src/engineeringWorkspaceCopy.ts','apps/web/src/operationsWorkspaceCopy.ts','apps/web/src/engineeringReview.ts','apps/web/src/operationsReview.ts','apps/web/src/transportReview.ts','apps/web/src/materialsWorkspaceCopy.ts','apps/web/src/materialsReview.ts'],
  policy:['MunicipalObserved','MunicipalReference','PolicyComparison'].map(name=>'apps/web/src/components/'+name+'.tsx'),
  academy:['apps/web/src/academyStudio.ts','packages/core/src/academyCatalog.ts','packages/core/src/challengeFeedback.ts'],
  water:['apps/web/src/waterCopy.ts'],
  mrf:['apps/web/src/mrfCopy.ts'],
  ad:['apps/web/src/adWorkspaceCopy.ts'],
  wte:['apps/web/src/wteCopy.ts','apps/web/src/thermalCopy.ts'],
  report:['packages/core/src/engineeringReport.ts','packages/core/src/engineeringReportPrint.ts','apps/web/src/components/EngineeringReportPanel.tsx'],
  sensitivity:['apps/web/src/components/GasSensitivityPanel.tsx'],
  // Both project dialogs already use these tables; remain outside startup.
  project:['apps/web/src/guidedProjectCopy.ts','apps/web/src/projectWorkspaceCopy.ts'],
});

export function createGroupedPresentationCopies(options={}){
  const root=fileURLToPath(new URL('../../../',import.meta.url));
  const readSource=options.readSource??(path=>readFileSync(resolve(root,path),'utf8'));
  const allowlist={...PRESENTATION_COPY_TABLES,...PRESENTATION_EXTRA_COPY_TABLES};
  const transforms=new Map(),modules=new Map();
  for(const [group,paths] of Object.entries(PRESENTATION_COPY_GROUPS)){
    const values=[];
    for(const path of paths){
      if(transforms.has(path))throw new Error('Duplicate grouped presentation source');
      const source=readSource(path);
      const compiled=compilePresentationCopies(source,path,allowlist)??compileInlineTranslations(source,path)??compilePresentationProse(source,path);
      if(!compiled)throw new Error('Missing grouped presentation table: '+path);
      // These two trusted compilers emit one fixed wrapper around encoded JSON.
      // A wrapper change must be reviewed; never parse/evaluate arbitrary source.
      const match=compiled.code.match(/^import \{decodeCatalogPayload as (\w+)\} from "[^"]+";\nconst (\w+)=JSON\.parse\(\1\(("[^"]*")\)\);\n/);
      if(!match)throw new Error('Unexpected presentation compiler wrapper');
      const binding=match[2],value=JSON.parse(decodeCatalogPayload(JSON.parse(match[3])));
      let reference=binding+'Group';while(source.includes(reference))reference+='_';
      transforms.set(path,{source,code:'import {copies as '+reference+'} from '+JSON.stringify(PRESENTATION_GROUP_PREFIX+group)+';\nconst '+binding+'='+reference+'['+values.length+'];\n'+compiled.code.slice(match[0].length)});
      values.push(value);
    }
    const json=JSON.stringify(values),payload=encodeCatalogPayload(json);
    if(decodeCatalogPayload(payload)!==json)throw new Error('Grouped presentation values did not reproduce exactly');
    modules.set(PRESENTATION_GROUP_PREFIX+group,'import {decodeCatalogPayload} from '+JSON.stringify(CATALOG_DECODER_MODULE)+';\nexport const copies=JSON.parse(decodeCatalogPayload('+JSON.stringify(payload)+'));\n');
  }
  return {
    has:id=>modules.has(id),
    load:id=>modules.get(id),
    transform(source,id){
      const path=id.split('?')[0].replace(/\\/g,'/');
      const entry=[...transforms].find(([name])=>path===name||path.endsWith('/'+name));
      if(!entry)return null;
      if(source!==entry[1].source)throw new Error('Grouped presentation source changed during the build');
      return {code:entry[1].code,map:null};
    },
  };
}
