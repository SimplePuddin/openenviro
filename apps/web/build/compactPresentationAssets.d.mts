import type {Plugin} from 'vite';
export const PRESENTATION_DATA_MODULE:string;
export function catalogPayloadBytes(payload:string):Uint8Array;
export function presentationDataModule():string;
export function compilePresentationAssets(source:string,id:string,emit:(data:Uint8Array)=>string):{code:string;map:null}|null;
export function compactPresentationAssets():Plugin;
