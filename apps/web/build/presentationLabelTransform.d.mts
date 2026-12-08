export const PRESENTATION_KEYS_MODULE:string;
export const PRESENTATION_LABEL_COMPONENTS:readonly string[];
export function presentationKeysModule():string;
export function compilePresentationLabelCalls(source:string,id:string):{code:string;map:null}|null;
