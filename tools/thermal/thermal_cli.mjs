/** Read bounded UTF-8 JSON from stdin; emit only JSON to stdout. No file writes. */
import {readSync} from 'node:fs';
import {makeThermalRecord,replayThermalRecord,parseThermalJson,THERMAL_JSON_LIMIT} from '../../packages/core/src/thermalRecord.ts';
try {
 const args=process.argv.slice(2),buf=Buffer.alloc(THERMAL_JSON_LIMIT+1);let used=0;
 while(used<buf.length){const n=readSync(0,buf,used,buf.length-used,null);if(!n)break;used+=n;}
 if(used>THERMAL_JSON_LIMIT)throw new RangeError('Input exceeds byte limit');
 const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(buf.subarray(0,used));
 const result=args.length===1&&args[0]==='replay'?replayThermalRecord(text):args.length===2&&args[0]==='make'?makeThermalRecord(args[1],parseThermalJson(text)):(()=>{throw new Error('Usage: thermal_cli.mjs make pyrolysis|gasification OR replay');})();
 console.log(JSON.stringify(result));
} catch(error){console.error(String(error.message??error));process.exitCode=2;}
