/** Portable profile intake uses exactly the browser's accepted input contract. */
import {readFileSync} from 'node:fs'
import {parseProjectJson} from '../../../packages/core/src/projectArchiveFormat.ts'
import {encodeProjectArchive} from '../../../packages/core/src/projectArchive.ts'
import {parseFacilityProfile,facilityNumbers} from '../../../apps/web/src/studioFacility.ts'
const raw=readFileSync(0)
if(raw.length===0||raw.length>240000)throw RangeError('Profile byte limit')
const profile=parseFacilityProfile(parseProjectJson(new TextDecoder('utf-8',{fatal:true}).decode(raw)))
const numbers=facilityNumbers(profile.draft)
const archive=await encodeProjectArchive(profile.base)
process.stdout.write(JSON.stringify({profile,numbers,archive:Buffer.from(archive).toString('base64').match(/.{1,32768}/g)}))
