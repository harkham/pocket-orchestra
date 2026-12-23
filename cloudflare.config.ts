import { defineConfig, exports } from 'cf/config'
import * as entrypoint from './worker/index.ts' with { type: 'cf-worker' }

export default defineConfig({
  worker: {
    name: 'pocket-orchestra',
    compatibilityDate: '2026-12-01',
    entrypoint,
    assets: { runWorkerFirst: ['/ws/*'] },
    exports: { ConcertHall: exports.durableObject({ storage: 'sqlite' }) },
  },
})
