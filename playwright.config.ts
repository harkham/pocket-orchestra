import { defineConfig } from '@playwright/test'

const args = [
  '--autoplay-policy=no-user-gesture-required',
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
]

/** The same site without a room server and in a subfolder, as on GitHub Pages. */
export const PAGES = 'http://localhost:4174/tutti/'
/** The same site with its rooms on a plain Node server, as on a server of one's own. */
export const NODE = 'http://localhost:4175/'

export default defineConfig({
  testDir: 'e2e',
  // Sound, drawing and network in real time: on a busy machine, everything takes longer without being broken.
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: process.env.CI ? 1 : 3,
  retries: process.env.CI ? 1 : 0,
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    locale: 'en-US',
    channel: process.env.CI ? undefined : 'chrome',
    launchOptions: { args },
    // Recording a trace slows every page down several times over: only when a failed test is tried again.
    trace: process.env.CI ? 'on-first-retry' : 'off',
  },
  webServer: [
    { command: 'npm run build && npx vite preview --port 4173 --strictPort', port: 4173, reuseExistingServer: false },
    {
      command:
        'npm run build:pages -- --outDir .cloudflare/pages && npm run preview -- --mode pages --outDir .cloudflare/pages --base /tutti/ --port 4174 --strictPort',
      port: 4174,
      reuseExistingServer: false,
    },
    {
      command:
        'npx vite build --mode node --outDir .cloudflare/node/site && npx vite build --mode node --ssr server/index.ts --outDir .cloudflare/node/server && node .cloudflare/node/server/index.js',
      env: { PORT: '4175' },
      port: 4175,
      reuseExistingServer: false,
    },
  ],
})
