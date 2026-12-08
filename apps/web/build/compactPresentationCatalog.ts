import type {Plugin} from 'vite'
import {CATALOG_DECODER_MODULE,catalogDecoderModule,compileFoundationCatalogs,compilePresentationCatalog} from './presentationCatalogCodec.mjs'
import {compilePresentationCopies} from './presentationCopyTransform.mjs'
import {PRESENTATION_KEYS_MODULE,presentationKeysModule,compilePresentationLabelCalls} from './presentationLabelTransform.mjs'

/** Lossless production-only representation; authored catalogs and SDK stay unchanged. */
export function compactPresentationCatalog():Plugin {
  return {
    name:'openenviro-compact-presentation-catalog',
    apply:'build',
    enforce:'pre',
    resolveId(id) { return id===CATALOG_DECODER_MODULE||id===PRESENTATION_KEYS_MODULE?'\0'+id:null },
    load(id) { return id==='\0'+CATALOG_DECODER_MODULE?catalogDecoderModule():id==='\0'+PRESENTATION_KEYS_MODULE?presentationKeysModule():null },
    transform(source,id) {
      const path=id.split('?')[0].replace(/\\/g,'/')
      if(path.endsWith('/packages/core/src/presentationLabels.ts'))return {code:compilePresentationCatalog(source,true),map:null}
      if(path.endsWith('/packages/core/src/i18nMessages.ts'))return {code:compileFoundationCatalogs(source,true),map:null}
      return compilePresentationCopies(source,path)??compilePresentationLabelCalls(source,path)
    },
  }
}
