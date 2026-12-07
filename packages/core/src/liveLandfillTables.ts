/** Static engineering result workbook tables; no formulas or recalculation claims. */
import type {LiveLandfillRecord} from './liveLandfillRecord.ts';
import type {ExportTable,ExportCell} from './dataExport.ts';
export function liveLandfillTables(record:LiveLandfillRecord):ExportTable[]{
  const s=record.summary;
  const inputs:ExportCell[][]=[];
  function flatten(v:unknown,path:string){
    if(v===undefined)return;
    if(v!==null&&typeof v==='object'){for(const [k,x] of Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0))flatten(x,path+'.'+k);}
    else if(v===null||typeof v==='number'||typeof v==='string'||typeof v==='boolean')inputs.push([path,v]);
  }
  flatten(record.input,'input');flatten(record.geometry,'resolvedGeometry');
  return [
    {name:'Summary',headers:['Indicator','Value','Unit'],rows:[
      ['Model',record.modelVersion,''],['Engine source fingerprint',record.engineFingerprint,''],['Projection source (original)',record.projectionSource,''],
      ['Operating-period landfill mass',s.totalLandfillMass,'t'],['Required occupied airspace',s.occupiedVolume,'m3'],['Target airspace with reserve',s.targetAirspace,'m3'],['Selected gross capacity',s.grossVolume,'m3'],['Geometric capacity adequate',s.capacityAdequate,''],['Target reserve adequate',s.targetAdequate,''],['Site area adequate',s.siteAreaAdequate,''],['Total site area',s.totalSiteArea,'m2'],['Occupied airspace margin',s.occupiedAirspaceMargin,'m3'],['Target airspace margin',s.targetAirspaceMargin,'m3']]},
    {name:'Effective inputs',headers:['Field','Value'],rows:inputs},
    {name:'Annual capacity',headers:['Year','Landfill t','Waste m3','Cover m3','Occupied m3','Cumulative m3'],rows:record.annual.map(r=>[r.year,r.annualLandfill,r.wasteVolume,r.coverVolume,r.occupiedVolume,r.cumulativeOccupiedVolume])},
    {name:'Scope and limitations',headers:['Topic','Details'],rows:[['Scope',record.scope],['Format','Static snapshot of calculated values; no formulas. Editing cells does not recalculate the design. Replay JSON or the share link using a compatible OpenEnviro engine.'],['Identity','Source fingerprint identifies six solver source files. It is not a signature, binary-build identifier, field validation or proof of authorship.'],['Units',JSON.stringify(record.units)],...record.limitations.map(x=>['Limitation',x])]},
  ];
}
