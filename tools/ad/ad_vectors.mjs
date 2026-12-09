import {makeAdRecord,replayAdRecord,parseAdJson} from '../../packages/core/src/adRecord.ts';
const parts=[];let n=0;for await(const part of process.stdin){n+=part.length;if(n>20*1024*1024)throw new RangeError('Vector batch limit');parts.push(part);}
const cases=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts)));
if(!Array.isArray(cases)||cases.length>512)throw new RangeError('Vector count');
const results=cases.map(c=>{try{
  const value=c.action==='replay'?replayAdRecord(c.input):makeAdRecord(c.operation,c.input);
  return {id:c.id,status:'PASS',value};
}catch(error){return {id:c.id,status:'INVALID',message:String(error?.message??error)};}});
console.log(JSON.stringify(results));
