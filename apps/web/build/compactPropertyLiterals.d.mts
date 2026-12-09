import type {Plugin} from 'vite'
export function poolPropertyLiterals(code:string,fileName?:string):{code:string;map:null;saved:number;gzipGrowth:number;fields:number}|null
export function assertAcyclicStaticChunks(chunks:Record<string,{type:string;fileName:string;imports?:string[]}>):void
export function compactPropertyLiterals():Plugin
