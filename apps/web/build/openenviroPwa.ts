import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Plugin, ResolvedConfig } from 'vite'
import { collectShell, renderWorker } from './pwaShell.ts'
import { canonicalizeShellTextAssets, canonicalWorkerTemplate } from './canonicalShell.ts'

/** Build-time content manifest, including lazy Academy and XLSX chunks. */
export function openenviroPwa(): Plugin {
  let config: ResolvedConfig
  return {
    name: 'openenviro-offline-shell',
    apply: 'build',
    transformIndexHtml: {order: 'pre', handler: canonicalWorkerTemplate},
    configResolved(resolved) { config = resolved },
    async closeBundle() {
      if (config.build.write === false) return
      const root = resolve(config.root, config.build.outDir)
      await canonicalizeShellTextAssets(root)
      const template = canonicalWorkerTemplate(await readFile(resolve(config.root, 'build/openenviro-sw.txt'), 'utf8'))
      const shell = await collectShell(root, template)
      await writeFile(resolve(root, 'sw.js'), renderWorker(template, shell), 'utf8')
      await writeFile(resolve(root, 'openenviro-shell.json'), JSON.stringify(shell, null, 2) + '\n', 'utf8')
      console.info(`OpenEnviro offline shell: ${shell.entries.length} files, ${shell.version}`)
    },
  }
}
