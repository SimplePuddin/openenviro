/** The storage writer canonicalizes JSON formatting; test the complete logical library after a mutation. */
import assert from 'node:assert/strict'

export async function waitForLibraryRestoration(readStorage,until,original){
  const restored=await until(async()=>{
    const raw=await readStorage()
    if(raw===null)return false
    const library=JSON.parse(raw)
    return Array.isArray(library?.records)&&library.records.length===original.records.length?{raw,library}:false
  },'original library record count restored after removing test copy')
  // Compare the entire schema and ordered records, including IDs, timestamps and every input.
  // Do not normalize values, sort arrays, or discard fields. Only JSON formatting is immaterial.
  assert.deepEqual(restored.library,original,'Original scenario library changed after removing test copy')
  return restored.raw
}
