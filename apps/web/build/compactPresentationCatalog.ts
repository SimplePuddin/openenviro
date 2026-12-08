import type {Plugin} from 'vite'
import {CATALOG_DECODER_MODULE,catalogDecoderModule,compileFoundationCatalogs,compilePresentationCatalog} from './presentationCatalogCodec.mjs'

/** Lossless production-only representation; authored catalogs and SDK stay unchanged. */
export function compactPresentationCatalog():Plugin {
  return {
    name:'openenviro-compact-presentation-catalog',
    apply:'build',
    enforce:'pre',
    resolveId(id) { return id===CATALOG_DECODER_MODULE?'\0'+id:null },
    load(id) { return id==='\0'+CATALOG_DECODER_MODULE?catalogDecoderModule():null },
    transform(source,id) {
      const path=id.split('?')[0].replace(/\\/g,'/')
      if(path.endsWith('/packages/core/src/presentationLabels.ts'))return {code:compilePresentationCatalog(source,true),map:null}
      if(path.endsWith('/packages/core/src/i18nMessages.ts'))return {code:compileFoundationCatalogs(source,true),map:null}
      return null
    },
  }
}
