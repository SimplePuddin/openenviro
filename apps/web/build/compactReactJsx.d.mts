import type {Plugin} from 'vite';
export const PRODUCTION_JSX_MODULE:string;
export function productionJsxModule():string;
export function factorProductionJsx(code:string,fileName?:string):null|{code:string;map:null;statistics:{matchedCalls:number;factoredCalls:number;helpers:number;pooledStrings:number}};
export function compactReactJsx():Plugin;
