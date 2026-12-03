import { defineConfig } from '@playwright/test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

// E2E_SIGNALING_PORT isolates the suite from a running dev signaling server (and from any
// extension / tab on this machine that is connected to it); default reuses the dev port.
const SIG = process.env.E2E_SIGNALING_PORT ?? '8794'
const buildEnv: Record<string, string> = process.env.E2E_SIGNALING_PORT ? { VITE_SIGNALING_URL: `ws://127.0.0.1:${SIG}/ws` } : {}

/**
 * E2E_UNIFIED=1 runs the same specs against the one-origin bundle: one Node server on :8797 serves the site
 * at "/", the web app at "/app/" and signaling at "/ws" (release/narad-web, rebuilt first from the site pages
 * as they are on disk). The specs navigate with relative URLs ("./?sabha=0"), so they follow the base URL.
 * A server already listening on :8797 is reused as it is: run `pnpm bundle` yourself in that case.
 * E2E_UNIFIED_PORT points the run at another one-origin server that is already up, e.g. the Worker under
 * `wrangler dev --port 8799`.
 * The extension has its own signaling address built in; pass `--grep-invert extension` in this mode unless
 * it was built with VITE_SIGNALING_URL=ws://127.0.0.1:8797/ws.
 */
const UNIFIED = process.env.E2E_UNIFIED === '1'
const UNIFIED_PORT = process.env.E2E_UNIFIED_PORT ?? '8797'
/**
 * Host name used in unified mode. E2E_UNIFIED_HOST=localhost together with E2E_EXTENSION_DIR=../release/narad-extension
 * and E2E_UNIFIED_PORT=8794 tests the packed extension against `pnpm serve` exactly as a person would use it: the pack
 * dials ws://localhost:8794/ws, and devices only meet as "nearby" when both reach the server by the same name.
 */
const UNIFIED_HOST = process.env.E2E_UNIFIED_HOST ?? '127.0.0.1'

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: UNIFIED ? `http://${UNIFIED_HOST}:${UNIFIED_PORT}/app/` : 'http://127.0.0.1:4173',
    permissions: ['clipboard-read', 'clipboard-write'],
    trace: 'retain-on-failure',
  },
  webServer: UNIFIED
    ? [
        {
          command: 'node scripts/bundle-web.mjs --no-site-build && pnpm --filter @narad/signaling start',
          cwd: root,
          url: `http://127.0.0.1:${UNIFIED_PORT}/health`,
          reuseExistingServer: true,
          timeout: 180_000,
          env: { NARAD_PORT: UNIFIED_PORT, NARAD_STATIC: join(root, 'release', 'narad-web') },
        },
      ]
    : [
        { command: 'pnpm --filter @narad/signaling start', url: `http://127.0.0.1:${SIG}/health`, reuseExistingServer: true, env: { NARAD_PORT: SIG } },
        {
          command: 'pnpm --filter @narad/extension build && pnpm --filter @narad/web build && pnpm --filter @narad/web preview',
          url: 'http://127.0.0.1:4173',
          reuseExistingServer: true,
          timeout: 180_000,
          env: buildEnv,
        },
      ],
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
})
