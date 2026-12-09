#!/usr/bin/env node
import {AD_JSON_LIMIT,parseAdJson,makeAdRecord,replayAdRecord} from '../../packages/core/src/adRecord.ts';
const command=process.argv[2];
try{
  if(process.argv.length!==3||!['calculate','mrf-link','replay'].includes(command))throw new RangeError('Usage: node tools/ad/ad_cli.mjs calculate|mrf-link|replay < input.json');
  const chunks=[];let bytes=0;
  for await(const chunk of process.stdin){bytes+=chunk.length;if(bytes>AD_JSON_LIMIT)throw new RangeError('AD JSON exceeds byte limit');chunks.push(chunk);}
  const input=parseAdJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.concat(chunks)));
  const output=command==='replay'?replayAdRecord(input):makeAdRecord(command,input);
  console.log(JSON.stringify(output));
}catch(error){console.error(JSON.stringify({status:'INVALID',message:String(error?.message??error).slice(0,1000)}));process.exitCode=2;}
