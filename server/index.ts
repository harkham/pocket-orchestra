import { fileURLToPath } from 'node:url'
import { createSite } from './server'

const port = Number(process.env.PORT ?? 8080)
const site = createSite(process.env.SITE_FOLDER ?? fileURLToPath(new URL('../site', import.meta.url)), {
  roomsFile: process.env.ROOMS_FILE,
})
site.listen(port, () => console.log(`The orchestra is waiting on http://localhost:${port}`))

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    site.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 3000).unref()
  })
}
