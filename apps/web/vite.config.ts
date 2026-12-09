import { compactPresentationAssets } from "./build/compactPresentationAssets.mjs"
import { compactStyleDelivery } from "./build/compactStyleDelivery.mjs"
/* OE_M19_M20_BATCH */
import { openenviroPwa } from "./build/openenviroPwa.ts"
import { compactPresentationCatalog } from "./build/compactPresentationCatalog.ts"

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/openenviro/',
  plugins: [compactStyleDelivery(), compactPresentationCatalog(), compactPresentationAssets(), react(), openenviroPwa()],
  // Stable framework chunk; retain all shell assets in the offline manifest.
  build: { rolldownOptions: { output: { codeSplitting: { groups: [
    { name: 'react-vendor', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
    { name: 'locale-data', test: /[\\/]packages[\\/]core[\\/]src[\\/](i18n|i18nMessages|presentation|presentationLabels|engineeringLocalization)\.ts$|virtual:openenviro-presentation-(catalog-decoder|label-keys)$/ },
  ] } } } },
})
