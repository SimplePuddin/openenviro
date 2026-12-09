/** Portable V8 editor, independent of main PWA storage. Source input is never mutated. */
import {createAdProject,parseAdProject,replayAdProject} from '../../packages/core/src/adProject.ts';
import {inspectAdConnectedArchive,encodeAdArchive} from '../../packages/core/src/adArchive.ts';
import {replayMrfProject} from '../../packages/core/src/mrfProject.ts';
import {mrfObject} from '../../packages/core/src/mrfProjectValidation.ts';
import {projectJsonBytes,readProjectJson,PROJECT_ARCHIVE_PART_MAX_BYTES} from '../../packages/core/src/projectArchiveFormat.ts';
const copy=x=>readProjectJson(projectJsonBytes(x));
const require=(ok,msg)=>{if(!ok)throw new RangeError(msg);};
export function createWorkbench(){
 let current=null,previous=null,preview=null,version=0,ready=null;
 const invalidate=()=>{version++;ready=null;preview=null;};
 const change=doc=>{const next=parseAdProject(doc);previous=current;current=next;invalidate();};
 const state=()=>({version,document:current?copy(current):null,preview:preview?copy(preview):null,result:ready?copy(ready):null,canUndo:previous!==null});
 return {state,
  clear(){previous=current;current=null;invalidate();},
  loadExample(doc){change(doc);return state();},
  async inspect(bytes){const seen=version;preview=null;ready=null;version++;const token=version;
    const item=await inspectAdConnectedArchive(bytes);require(version===token&&token===seen+1,'Draft changed during inspection');
    if(item.kind==='mrf')preview=createAdProject(item.document,null,{ad:{status:'EDITED_ASSUMPTIONS',note:''}});
    else if(item.kind==='ad')preview=parseAdProject(item.document);
    else throw new RangeError('Only a V7 or V8 project can be opened in the AD workbench');
    return {kind:item.kind,status:item.replay.status};
  },
  applyPreview(){require(preview!==null,'Inspect a valid file first');change(preview);return state();},
  edit(text){require(current!==null,'Open a V7/V8 project or explicit example first');invalidate();
    const bytes=new TextEncoder().encode(text);require(bytes.length<=PROJECT_ARCHIVE_PART_MAX_BYTES,'Settings too large');
    const fields=mrfObject(readProjectJson(bytes),['ad','provenance'],'AD settings');
    change(createAdProject(current.mrf,fields.ad,fields.provenance));return state();
  },
  markDirty(){invalidate();},
  undo(){require(previous!==null,'No previous draft');current=previous;previous=null;invalidate();return state();},
  streams(){if(!current)return [];const r=replayMrfProject(current.mrf);return r.status==='READY'&&r.result?r.result.process.terminalStreams.map(s=>({key:s.key,kind:s.kind,id:s.id,periodDays:r.result.process.periodDays,wetMass:s.totals.wetMass,components:s.components.map(c=>({id:c.id,wetMass:c.wetMass,dryMass:c.dryMass,biodegradableDryMass:c.biodegradableDryMass}))})):[];},
  calculate(){require(current!==null,'No project');ready=null;const next=replayAdProject(current),safe=copy(next);ready=next;return safe;},
  async archive(){require(current&&ready&&ready.status==='READY','Calculate a ready draft first');const token=version,doc=current,b=await encodeAdArchive(doc);require(token===version&&ready?.status==='READY','Draft changed during export');return b;},
  resultJson(){require(ready&&ready.status==='READY','Calculate a ready draft first');return projectJsonBytes(ready);},
 };
}
