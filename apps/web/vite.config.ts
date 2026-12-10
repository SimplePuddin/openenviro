import { deferredRuntime } from "./build/deferredRuntime.mjs"
import {compactPropertyLiterals} from "./build/compactPropertyLiterals.mjs"
import {compactReactJsx} from "./build/compactReactJsx.mjs"
import { compactPresentationAssets } from "./build/compactPresentationAssets.mjs"
import { compactStyleDelivery } from "./build/compactStyleDelivery.mjs"
/* OE_M19_M20_BATCH */
import { openenviroPwa } from "./build/openenviroPwa.ts"
import { compactPresentationCatalog } from "./build/compactPresentationCatalog.ts"

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/openenviro/',
  plugins: [compactReactJsx(), compactStyleDelivery(), compactPresentationCatalog(), compactPresentationAssets(), react(), compactPropertyLiterals(), deferredRuntime(), openenviroPwa()],
  // Stable framework chunk; retain all shell assets in the offline manifest.
  build: { rolldownOptions: { output: {
    // Preserve explicit architecture and parser gate names; all other chunks use content hashes.
    chunkFileNames: chunk => ['EngineeringAcademy','react-vendor','locale-data','populationXlsx'].includes(chunk.name) ? 'assets/[name]-[hash].js' : 'assets/[hash].js',
    codeSplitting: { groups: [
    { name: 'react-vendor', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
    { name: 'locale-data', test: /[\\/]packages[\\/]core[\\/]src[\\/](i18n|i18nMessages|presentation|presentationLabels|engineeringLocalization)\.ts$|virtual:openenviro-presentation-(catalog-decoder|label-keys)$/ },
  ] } } } },
})
