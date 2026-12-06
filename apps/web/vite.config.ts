/* OE_M19_M20_BATCH */
import { openenviroPwa } from "./build/openenviroPwa.ts"

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/openenviro/',
  plugins: [react(), openenviroPwa()],
})
