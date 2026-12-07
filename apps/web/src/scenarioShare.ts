/** Versioned, bounded URL fragment transport for applied city inputs. Not encryption. */
import {parseCityScenario, type CityScenario} from '../../../packages/core/src/cityScenario.ts'
export const SHARE_PREFIX='#oe-share-v1.'
export const SHARE_LIMIT=12000
export function isShareFragment(hash:string):boolean{return hash.startsWith(SHARE_PREFIX)}
function base64url(bytes:Uint8Array):string{
 let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte)
 return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
}
export function encodeShareFragment(value:unknown):string{
 const canonical=parseCityScenario(value)
 const hash=SHARE_PREFIX+base64url(new TextEncoder().encode(JSON.stringify(canonical)))
 if(hash.length>SHARE_LIMIT)throw new RangeError('Share link exceeds the supported length. Use JSON export instead.')
 return hash
}
export function decodeShareFragment(hash:string):CityScenario{
 if(!isShareFragment(hash)||hash.length>SHARE_LIMIT)throw new RangeError('Unsupported or oversized scenario link.')
 const token=hash.slice(SHARE_PREFIX.length)
 if(!/^[A-Za-z0-9_-]+$/.test(token)||token.length%4===1)throw new SyntaxError('Invalid scenario link encoding.')
 const binary=atob(token.replace(/-/g,'+').replace(/_/g,'/'))
 const value:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(binary,c=>c.charCodeAt(0))))
 const scenario=parseCityScenario(value)
 // A single canonical representation rejects duplicate keys, ambiguous padding and normalization changes.
 if(encodeShareFragment(scenario)!==hash)throw new SyntaxError('Noncanonical scenario link.')
 return scenario
}
function baseURL(current:string):URL{
 const u=new URL(current)
 if(!['https:','http:'].includes(u.protocol)||u.username||u.password)throw new RangeError('Scenario links require an HTTP(S) application origin.')
 u.search='';u.hash='';return u
}
export function makeShareURL(current:string,value:unknown):string{
 const u=baseURL(current);u.hash=encodeShareFragment(value);return u.href
}
export function readShareText(text:string,current:string):CityScenario{
 if(text.length>SHARE_LIMIT+2048)throw new RangeError('Share link exceeds the supported length.')
 const s=text.trim()
 if(s.startsWith('#'))return decodeShareFragment(s)
 const u=new URL(s),base=baseURL(current)
 if(u.origin!==base.origin||u.pathname!==base.pathname||u.username||u.password||u.search)throw new RangeError('Use a scenario link from this application origin and path.')
 return decodeShareFragment(u.hash)
}
