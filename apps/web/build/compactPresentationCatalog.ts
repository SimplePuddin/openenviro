import type {Plugin} from 'vite'
import {CATALOG_DECODER_MODULE,catalogDecoderModule,compileFoundationCatalogs,compilePresentationCatalog} from './presentationCatalogCodec.mjs'
import {compilePresentationCopies} from './presentationCopyTransform.mjs'
import {PRESENTATION_KEYS_MODULE,presentationKeysModule,compilePresentationLabelCalls} from './presentationLabelTransform.mjs'
import {compileInlineTranslations} from './inlineTranslationTransform.mjs'
import {createGroupedPresentationCopies} from './groupedPresentationCopyTransform.mjs'
import {compilePresentationLabelValues,compilePresentationProse} from './presentationLiteralTransform.mjs'

/** Lossless production-only representation; authored catalogs and SDK stay unchanged. */
export function compactPresentationCatalog():Plugin {
  let grouped:ReturnType<typeof createGroupedPresentationCopies>|undefined
  const groups=()=>grouped??=createGroupedPresentationCopies()
  return {
    name:'openenviro-compact-presentation-catalog',
    apply:'build',
    enforce:'pre',
    resolveId(id) { return id===CATALOG_DECODER_MODULE||id===PRESENTATION_KEYS_MODULE||groups().has(id)?'\0'+id:null },
    load(id) { return id==='\0'+CATALOG_DECODER_MODULE?catalogDecoderModule():id==='\0'+PRESENTATION_KEYS_MODULE?presentationKeysModule():groups().load(id.slice(1))??null },
    transform(source,id) {
      const path=id.split('?')[0].replace(/\\/g,'/')
      if(path.endsWith('/packages/core/src/presentationLabels.ts'))return {code:compilePresentationCatalog(source,true),map:null}
      if(path.endsWith('/packages/core/src/i18nMessages.ts'))return {code:compileFoundationCatalogs(source,true),map:null}
      const compiled=groups().transform(source,path)??compilePresentationCopies(source,path)??compilePresentationLabelCalls(source,path)??compileInlineTranslations(source,path)??compilePresentationProse(source,path)
      return compilePresentationLabelValues(compiled?.code??source,path)??compiled
    },
  }
}
