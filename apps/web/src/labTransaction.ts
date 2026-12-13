/** Internal synchronous transaction over prepared reversible React draft patches.
 * The live city callback stages a proposal and returns its final publication.
 * Legacy direct callbacks retain their ordering; only staged callers have a
 * city rollback guarantee. No storage or asynchronous effects belong here. */
export type LabPatch={nextToken:string;apply:()=>void;restore:()=>void}
export type LabTransaction<T>={nextTokens:T;patches:readonly LabPatch[];commit:(city:()=>unknown)=>void;revert:(city:()=>unknown)=>void}
export function labTransaction<T>(label:string,guard:(tokens:T)=>void,before:T,after:T,patches:readonly LabPatch[]):LabTransaction<T>{
 const expected=structuredClone(before),committed=structuredClone(after)
 Object.freeze(patches)
 let phase=0,busy=false
 const run=(revert:boolean,city:()=>unknown)=>{
  if(busy||phase!==(revert?1:0))throw new RangeError(revert?`No ${label==='MRF'?'MRF':label.toLowerCase()} application to revert.`:`${label} transaction already applied or invalidated.`)
  busy=true
  try{
   guard(revert?committed:expected)
   const publish=city()
   if(typeof publish==='function')guard(revert?committed:expected)
   const touched:LabPatch[]=[]
   try{
    for(const patch of patches){touched.push(patch);patch[revert?'restore':'apply']()}
    if(typeof publish==='function')publish()
    phase=revert?2:1
   }catch(error){
    const failures:unknown[]=[]
    for(const patch of touched.reverse())try{patch[revert?'apply':'restore']()}catch(failure){failures.push(failure)}
    if(failures.length){phase=3;throw new AggregateError([error,...failures],'Laboratory rollback failed; recapture actual inputs.',{cause:error})}
    throw error
   }
  }finally{busy=false}
 }
 return {nextTokens:after,patches,commit:city=>run(false,city),revert:city=>run(true,city)}
}
