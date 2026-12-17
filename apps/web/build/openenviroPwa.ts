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
      await writeFile(resolve(root, 'openenviro-shell.json'), JSON.stringify(shell) + '\n', 'utf8')
      console.info(`OpenEnviro offline shell: ${shell.entries.length} files, ${shell.version}`)
    },
  }
}

/** Optional Pages catalog. No scripts, preloads or project data cross this link. */
export function projectLinks(): Plugin {
  return {
    name: 'openenviro-project-links',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html: string) {
        const marker = '<div id="root"></div>'
        if (html.split(marker).length !== 2) throw Error('Expected one workspace root')
        const links = [
          '    <style>#oe-files{background:#101914;text-align:center;padding:12px}#oe-files a{display:inline-flex;align-items:center;min-height:44px;color:#a4ecd7;font:600 16px system-ui}#oe-files a[lang]{display:none}html:lang(tr) #oe-files a[lang=tr],html:lang(de) #oe-files a[lang=de]{display:inline-flex}html:lang(tr) #oe-files a:first-child,html:lang(de) #oe-files a:first-child{display:none}</style>',
          '    <div id="oe-files"><a href="./studios/projects.html#en" target="_blank" rel="noopener">Project files and studios ↗</a><a lang="tr" href="./studios/projects.html#tr" target="_blank" rel="noopener">Proje dosyaları ve stüdyolar ↗</a><a lang="de" href="./studios/projects.html#de" target="_blank" rel="noopener">Projektdateien und Studios ↗</a></div>',
        ]
        return html.replace(marker, [marker, ...links].join('\n'))
      },
    },
  }
}
