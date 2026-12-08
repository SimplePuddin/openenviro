export const PRESENTATION_GROUP_PREFIX:string;
export const PRESENTATION_EXTRA_COPY_TABLES:Readonly<Record<string,readonly string[]>>;
export const PRESENTATION_COPY_GROUPS:Readonly<Record<string,readonly string[]>>;
export interface GroupedPresentationCopies {
  has(id:string):boolean;
  load(id:string):string|undefined;
  transform(source:string,id:string):{code:string;map:null}|null;
}
export function createGroupedPresentationCopies(options?:{readSource?:(relativePath:string)=>string}):GroupedPresentationCopies;
