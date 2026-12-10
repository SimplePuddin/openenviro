import { lstat, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Buffer } from 'node:buffer'

// Only these generated HTML and copied public text assets depend on checkout EOL.
// Never canonicalize arbitrary assets, application code, or workbook/binary files.
const known = ['favicon.svg', 'templates/population.csv', 'index.html', 'icons.svg', 'manifest.webmanifest', 'license.txt'] as const
export function canonicalWorkerTemplate(text: string): string { return text.replace(/\r\n/g, '\n') }

export async function canonicalizeShellTextAssets(root: string): Promise<void> {
  const base = await lstat(root)
  if (!base.isDirectory() || base.isSymbolicLink()) throw new Error('Invalid offline build directory')
  const pending: { path: string; bytes: Buffer }[] = []
  for (const name of known) {
    const path = join(root, name)
    const parent = await lstat(dirname(path))
    const entry = await lstat(path)
    if (!parent.isDirectory() || parent.isSymbolicLink() || !entry.isFile() || entry.isSymbolicLink() || entry.nlink !== 1 || entry.size > 1024 * 1024) throw new Error(`Unsafe text asset: ${name}`)
    const bytes = await readFile(path)
    const text = bytes.toString('utf8')
    if (!Buffer.from(text, 'utf8').equals(bytes)) throw new Error(`Invalid UTF-8 text asset: ${name}`)
    const canonical = Buffer.from(text.replace(/\r\n/g, '\n'), 'utf8')
    if (!canonical.equals(bytes)) pending.push({path, bytes:canonical})
  }
  // Validate every known text file before changing any; write only inside generated dist.
  for (const entry of pending) await writeFile(entry.path, entry.bytes)
}
