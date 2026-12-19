import { deferredRuntime } from "./build/deferredRuntime.mjs"
import {compactPropertyLiterals} from "./build/compactPropertyLiterals.mjs"
import {compactReactJsx} from "./build/compactReactJsx.mjs"
import { compactPresentationAssets } from "./build/compactPresentationAssets.mjs"
import { compactStyleDelivery } from "./build/compactStyleDelivery.mjs"
/* OE_M19_M20_BATCH */
import { openenviroPwa, projectLinks } from "./build/openenviroPwa.ts"
import { compactPresentationCatalog } from "./build/compactPresentationCatalog.ts"

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/openenviro/',
  plugins: [compactReactJsx(), compactStyleDelivery(), compactPresentationCatalog(), compactPresentationAssets(), react(), compactPropertyLiterals(), deferredRuntime(), projectLinks(), openenviroPwa()],
  // Stable framework chunk; retain all shell assets in the offline manifest.
  build: { rolldownOptions: { output: {
    // Preserve explicit architecture and parser gate names; all other chunks use content hashes.
    chunkFileNames: chunk => ['EngineeringAcademy','react-vendor','locale-data','populationXlsx'].includes(chunk.name) ? 'assets/[name]-[hash].js' : 'assets/[hash].js',
    codeSplitting: { groups: [
    // Only shared, already-eager scientific modules. Keep deferred labs and the
    // archive readers out of this group. Every emitted chunk remains in the PWA.
    { name: 'city-shared', test: /[\\/]packages[\\/]core[\\/]src[\\/](?:_scenarioComparisonBasis|biodegradability|buswell|checkedWaste|cityScenario|cityWorkspace|climateImpact|compostAeration|compostConditioning|compostFacility|compostMix|compostScenario|elementalComposition|energyRecovery|fleetComparison|fleetEconomics|gasScenario|hcs|landfillCapacity|landfillEngineIdentity|landfillGas|landfillGeometry|landfillPhases|landfillScenario|landfillSizing|landfillWaste|liveLandfillRecord|localizedNumber|materialCharacterization|materialLoad|materialValidation|methaneManagement|populationCsv|projectContracts|projectSchema|projectTemplateBase|scs|syntheticExpertDefaults|transfer|transportLoad|transportRoutes|transportValidation|wasteCharacterization|windrowGeometry)\.ts$/ },
    { name: 'react-vendor', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
    { name: 'locale-data', test: /[\\/]packages[\\/]core[\\/]src[\\/](i18n|i18nMessages|presentation|presentationLabels|engineeringLocalization)\.ts$|virtual:openenviro-presentation-(catalog-decoder|label-keys)$/ },

    // Share eager controls and the generated loader without importing a deferred
    // workspace from the entry. Keep one independent delivery unit per family.
    { name: 'entry-runtime', test: /virtual:openenviro-style:runtime|vite\/preload-helper/ },
    { name: 'live-inputs', test: /[\\/](?:initialProject|cityContext|gasSensitivityContract|parameterFieldCopy|projectEntryCopy|transportWorkspaceCopy|ExpertProvenance|useExpertProvenance|LocalizedNumberInput|languageStore|scenarioStudio)\.tsx?$|virtual:openenviro-production-jsx$/ },
    // These related, deferred modules share imports, validation keys, and
    // archive field names. Their UI entry points remain separate lazy imports.
    { name: 'archive-core', test: /[\\/]packages[\\/]core[\\/]src[\\/](?:(?:engineering|operations|transport|material|water|mrf|ad|wte)(?:Identity|Project|ProjectIdentity|ProjectValidation|Archive)|project(?:ArchiveFormat|Document|Archive|ArchiveEnvelope|Replay|Dependency)|mrf|mrfSettings|mrfLandfillLink|anaerobicDigestion|adMrfLink|adRecord|wasteToEnergy|wteRecord|leachate)\.ts$/ },
    { name: 'project-review', test: /[\\/](?:engineeringReview|operationsReview|transportReview|materialsReview|mrfReview|waterReview|engineeringWorkspaceCopy|operationsWorkspaceCopy|materialsWorkspaceCopy|mrfCopy|waterCopy|MrfReview|WaterReview|TransportReview|OperationsReview|MaterialsReview)\.tsx?$/ },
    { name: 'sheets', test: /[\\/](?:formulaWorkbook|xlsxExport|dataExport)\.ts$/ },
    { name: 'local-files', test: /[\\/](?:guidedCheckpoint|localProjectCheckpoint|guidedProjectCopy|projectWorkspaceCopy|cityProposal|projectNumeric|projectTemplates|projectStarter|guidedProject)\.ts$/ },
    { name: 'landfill-tools', test: /[\\/](?:liveLandfillEncoding|landfillDownload|liveLandfillReplay|liveLandfillTables)\.ts$/ },
  ] } } } },
})
