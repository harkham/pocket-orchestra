import { execFileSync } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { cloudflare } from '@cloudflare/vite-plugin'
import { defineConfig, type Plugin } from 'vite'
import manifest from './package.json' with { type: 'json' }

const pkg: { version: string; homepage?: string; repository?: string } = manifest

/** The commit being built, given by COMMIT when Git is out of reach (Docker), followed by “-dirty” if files have changed since. Empty outside a Git repository. */
function commit(): string {
  if (process.env.COMMIT) return process.env.COMMIT
  try {
    const args = ['describe', '--always', '--dirty', '--exclude=*']
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

/** In development, the QR code must point to this machine as the phones see it. */
function lanAddress(): string {
  for (const list of Object.values(networkInterfaces())) {
    for (const i of list ?? []) if (i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')) return i.address
  }
  return ''
}

/** Link previews and search engines only trust complete addresses: they are written in once the site has one. */
const share: Plugin = {
  name: 'share',
  transformIndexHtml(html) {
    const site = pkg.homepage?.replace(/\/?$/, '/')
    if (!site) return
    const alternate = (hreflang: string, href: string) => ({ tag: 'link', attrs: { rel: 'alternate', hreflang, href } })
    return {
      html: html.replace(/\.\.?\/(og-\w+\.png)/, `${site}$1`),
      tags: [alternate('en', site), alternate('fr', `${site}fr/`), alternate('x-default', site)],
    }
  },
}

export default defineConfig(({ command, isPreview, isSsrBuild, mode }) => ({
  // Relative paths, so that dist also works from a subfolder (GitHub Pages).
  base: './',
  plugins: [share, ...(mode === 'pages' || mode === 'node' ? [] : [cloudflare()])],
  define: {
    __VERSION__: JSON.stringify(pkg.version),
    __COMMIT__: JSON.stringify(commit()),
    __REPOSITORY__: JSON.stringify(pkg.repository ?? ''),
    __SERVER__: JSON.stringify(mode !== 'pages'),
    __LAN__: JSON.stringify(command === 'serve' && !isPreview ? lanAddress() : ''),
  },
  build: { target: 'es2022', sourcemap: true, copyPublicDir: !isSsrBuild },
  // The server of “build:node” holds in one file, with nothing to install beside it.
  ssr: { noExternal: true },
  environments: { client: { build: { rolldownOptions: { input: ['index.html', 'fr/index.html'] } } } },
}))
