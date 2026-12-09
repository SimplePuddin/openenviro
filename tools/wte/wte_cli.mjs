#!/usr/bin/env node
import {WTE_JSON_LIMIT,parseWteJson,makeWteRecord,replayWteRecord} from '../../packages/core/src/wteRecord.ts';
try{
 const command=process.argv[2];if(process.argv.length!==3||!['calculate','replay'].includes(command))throw new RangeError('Usage: node tools/wte/wte_cli.mjs calculate|replay < input.json');
 const chunks=[];let bytes=0;for await(const c of process.stdin){bytes+=c.length;if(bytes>WTE_JSON_LIMIT)throw new RangeError('JSON byte limit');chunks.push(c);}
 const input=parseWteJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.concat(chunks)));
 const result=command==='calculate'?makeWteRecord(input):replayWteRecord(input);console.log(JSON.stringify(result));
}catch(error){console.error(JSON.stringify({status:'INVALID',message:String(error?.message??error).slice(0,1000)}));process.exitCode=2;}
