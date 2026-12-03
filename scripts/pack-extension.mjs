// Builds the Chrome extension into release/narad-extension (load it unpacked) and release/narad-extension.zip.
// The built-in server is ws://localhost:8794/ws unless VITE_SIGNALING_URL is set; either way it can be
// changed later from the popup (Code and pairing → Server), so one pack works locally and in production.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const ext = join(root, 'apps', 'extension')
const release = join(root, 'release')
const out = join(release, 'narad-extension')
const zip = join(release, 'narad-extension.zip')
// pnpm is pnpm.cmd on Windows, and Node only starts a .cmd through a shell; there, arguments with spaces need quoting.
const WIN = process.platform === 'win32'
const quoted = (a) => (WIN && /[\s"&|<>^()]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)
const run = (cmd, args, cwd) => execFileSync(cmd, args.map(quoted), { cwd, stdio: 'inherit', shell: WIN, env: process.env })

mkdirSync(release, { recursive: true })
rmSync(out, { recursive: true, force: true })
rmSync(zip, { force: true })
run('node', ['scripts/make-icons.mjs'], ext)
run('pnpm', ['exec', 'tsc', '--noEmit'], ext)
run('pnpm', ['exec', 'vite', 'build', '--outDir', out, '--emptyOutDir'], ext)
if (!existsSync(join(out, 'manifest.json'))) throw new Error('build did not produce a manifest')
try {
  run('zip', ['-qr', zip, 'narad-extension'], release)
} catch {
  console.log('(zip not available: use the folder)')
}
const { version } = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'))
console.log(`\nNarad extension ${version}\n  folder: ${out}\n  zip:    ${zip}\n  server: ${process.env.VITE_SIGNALING_URL || 'ws://localhost:8794/ws'} (change it in the popup)\n`)
