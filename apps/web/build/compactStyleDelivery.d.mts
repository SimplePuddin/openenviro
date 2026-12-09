import type {Plugin} from 'vite';
export const STYLE_DATA_PREFIX:string;
export const STYLE_RUNTIME:string;
export const PACKED_STYLE_GROUPS:Readonly<Record<string,readonly string[]>>;
export function encodeStyleGroup(paths:readonly string[],readSource:(path:string)=>string):Uint8Array;
export function styleRuntimeModule():string;
export function compactStyleDelivery(options?:{root?:string;readSource?:(path:string)=>string}):Plugin;
