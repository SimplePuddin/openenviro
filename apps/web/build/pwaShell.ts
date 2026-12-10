import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

export type ShellEntry = { path: string; sha256: string; size: number }
export type Shell = { version: string; entries: ShellEntry[] }
const sha = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const SAFE = /^(?:[A-Za-z0-9_@.-]+\/)*[A-Za-z0-9_@.-]+$/
export function safeShellPath(path: string): boolean {
  return SAFE.test(path) && path.split('/').every(part => part !== '.' && part !== '..' && !part.startsWith('.'))
}
export async function collectShell(root: string, workerTemplate: string): Promise<Shell> {
  const entries: ShellEntry[] = []
  let total = 0
  async function visit(dir: string, prefix: string) {
    for (const item of await readdir(dir, {withFileTypes: true})) {
      const rel = prefix + item.name
      if (['sw.js','openenviro-shell.json'].includes(rel)) continue
      if (item.isSymbolicLink() || !safeShellPath(rel)) throw new Error(`Unsafe shell path: ${rel}`)
      if (item.isDirectory()) await visit(join(dir, item.name), rel + '/')
      else if (item.isFile()) {
        if (entries.length >= 600) throw new Error('Offline shell has too many files.')
        const bytes = await readFile(join(dir, item.name))
        total += bytes.length
        if (total > 30 * 1024 * 1024) throw new Error('Offline shell exceeds 30 MiB.')
        entries.push({path: rel, sha256: sha(bytes), size: bytes.length})
      } else throw new Error(`Unsupported shell entry: ${rel}`)
    }
  }
  await visit(root, '')
  entries.sort((a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
  for (const required of ['index.html','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png']) {
    if (!entries.some(entry => entry.path === required)) throw new Error(`Missing offline file: ${required}`)
  }
  if (!entries.some(entry => /^assets\/.+\.js$/.test(entry.path))) throw new Error('Missing application JavaScript.')
  return {version: sha(JSON.stringify(entries) + '\n' + workerTemplate).slice(0,32), entries}
}
export function renderWorker(template: string, shell: Shell): string {
  const token = '/*__OE_SHELL__*/null'
  if (template.split(token).length !== 2) throw new Error('Invalid offline worker template.')
  // Compact internal wire representation; the public manifest keeps its full schema.
  const rows = shell.entries.map(entry => [entry.path, Buffer.from(entry.sha256, 'hex').toString('base64'), entry.size])
  return template.replace(token, JSON.stringify([shell.version, rows]))
}
