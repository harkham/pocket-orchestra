/**
 * Shoots the film of the READMEs, frame by frame and in both languages: docs/<language>/film.mp4, with the
 * sound, and docs/<language>/film.webp.
 *
 *   FFMPEG=/path/to/ffmpeg node scripts/film/film.mjs
 *   … --only fr              a single language
 *   … --draft                small and jerky, to settle the staging within seconds
 *   … --stills 66,78 folder  just a few frames, at the given beats of the piece
 *   … --posters              the still images: shared link and plates of the READMEs
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { build, preview } from 'vite'

const FFMPEG = process.env.FFMPEG ?? 'ffmpeg'
const args = process.argv.slice(2)
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null)
const languages = option('--only')?.split(',') ?? ['en', 'fr']
const draft = args.includes('--draft')
const stills = option('--stills')?.split(',').map(Number)
const FPS = draft ? 8 : 60
const SCALE = draft ? 0.5 : 1.5
/** Crews working side by side: each one takes a tab and replays the whole concert. */
const CREWS = 2

const work = mkdtempSync(join(tmpdir(), 'orchestra-film-'))
/** The production build, plus the film set. */
const site = {
  configFile: false,
  base: './',
  logLevel: 'error',
  define: { __LAN__: '""', __VERSION__: '""', __COMMIT__: '""', __REPOSITORY__: '""', __SERVER__: 'true' },
  preview: { port: 4180 },
  build: {
    outDir: join(work, 'site'),
    rolldownOptions: { input: ['index.html', 'scripts/film/index.html', 'scripts/film/posters.html'] },
  },
}
await build(site)
const server = await preview(site)
const local = server.resolvedUrls.local[0]
/** Once the site has an address, the set poses as the site: the QR code of the film will lead to the real one. */
const address = JSON.parse(readFileSync('package.json', 'utf8')).homepage?.replace(/\/?$/, '/') ?? local
const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome' })

async function visit(language, path, width, height, deviceScaleFactor, script) {
  const page = await browser.newPage({ locale: language, viewport: { width, height }, deviceScaleFactor })
  page.on('pageerror', (e) => console.error('page:', e.message))
  if (script) await page.addInitScript({ path: script })
  if (address !== local)
    await page.route(`${address}**`, async (route) => {
      const response = await page.request.get(route.request().url().replace(address, local))
      await route.fulfill({ response })
    })
  await page.goto(address + path)
  return page
}

/** Without this limit, a page that does not open would hold up the shoot without a word. */
async function within30s(promise, what) {
  let timer
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what}: still nothing after 30 s`)), 30_000)
  })
  try {
    return await Promise.race([promise, late])
  } finally {
    clearTimeout(timer)
  }
}

/** Opens a set that is ready to shoot. Each crew replays the whole concert, but only films its share. */
async function open(language) {
  const page = await visit(language, 'scripts/film/', 1600, 900, SCALE, 'scripts/film/time.js')
  await page.waitForFunction(() => 'open' in window.top.film)
  await within30s(
    page.evaluate(() => film.open()),
    'Opening the stage',
  )
  const cdp = await page.context().newCDPSession(page)
  const { first, last } = await page.evaluate(() => ({ first: film.firstFrame, last: film.lastFrame }))
  return {
    page,
    first,
    last,
    close: () => page.close(),
    /** Moves on to `ms`, drawing only when the frame is going to be filmed. */
    advance: (ms, draw) =>
      within30s(
        page.evaluate(([ms, draw]) => film.advance(ms, draw).then(() => film.frame()), [ms, draw]),
        `Frame at ${Math.round(ms)} ms`,
      ),
    async shoot() {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })
      return Buffer.from(data, 'base64')
    },
  }
}

/** Films one crew's share of the frames, and the sound of the whole concert when it reaches the end. */
async function shoot(language, crew) {
  const set = await open(language)
  const seconds = (set.last - set.first) / 1000
  const count = Math.round(seconds * FPS)
  const [from, to] = [crew, crew + 1].map((k) => Math.round((k * count) / CREWS))
  const at = (frame) => set.first + (frame * 1000) / FPS
  for (let ms = 0; ms < at(from) - 100; ms += 100) await set.advance(ms, false)
  const picture = join(work, `${language}-${crew}.mkv`)
  const codec = ['-c:v', 'libx264rgb', '-qp', '0', '-preset', 'ultrafast']
  const encoder = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-r', FPS, '-i', '-', ...codec, picture], {
    stdio: ['pipe', 'inherit', 'inherit'],
  })
  for (let frame = from; frame < to; frame++) {
    await set.advance(at(frame), true)
    if (!encoder.stdin.write(await set.shoot())) await new Promise((r) => encoder.stdin.once('drain', r))
  }
  encoder.stdin.end()
  await new Promise((r) => encoder.once('close', r))
  let sound = null
  if (crew === CREWS - 1) {
    await set.advance(set.last, false)
    sound = join(work, `${language}.pcm`)
    writeFileSync(sound, Buffer.from(await set.page.evaluate(() => film.mix()), 'base64'))
  }
  await set.close()
  return { picture, sound, seconds }
}

async function film(language) {
  const parts = await Promise.all(Array.from({ length: CREWS }, (_, crew) => shoot(language, crew)))
  const { sound, seconds } = parts.at(-1)
  const list = join(work, `${language}.txt`)
  writeFileSync(list, parts.map((p) => `file '${p.picture}'`).join('\n'))
  const video = ['-f', 'concat', '-safe', '0', '-i', list]
  const audio = ['-f', 's16le', '-ar', '48000', '-ac', '2', '-i', sound]
  // A fixed gain, up to the level of video platforms: dynamic normalization would crush the dynamics.
  const gain = -16 - loudness(audio)
  ffmpeg(
    ...[...video, ...audio],
    ...['-vf', 'scale=1920:1080:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-crf', '24', '-preset', 'slow'],
    ...['-af', `volume=${gain}dB,alimiter=limit=0.85:level=false,afade=t=out:st=${seconds - 1.6}:d=1.6`],
    ...['-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest'],
    draft ? join(tmpdir(), `orchestra-draft-${language}.mp4`) : `docs/${language}/film.mp4`,
  )
  if (!draft)
    ffmpeg(
      ...video,
      ...['-vf', 'fps=15,scale=960:540:flags=lanczos', '-c:v', 'libwebp_anim', '-preset', 'drawing'],
      ...['-quality', '60', '-compression_level', '4', '-loop', '0', `docs/${language}/film.webp`],
    )
}

async function posters(language) {
  for (const [name, file, width, height, scale] of [
    ['share', `public/og-${language}.png`, 1200, 630, 1],
    ['instruments', `docs/${language}/instruments.png`, 830, 630, 2],
    ['cue', `docs/${language}/cue.png`, 830, 370, 2],
  ]) {
    const page = await visit(language, `scripts/film/posters.html#${name}`, width, height, scale)
    await page.waitForFunction(() => document.title === 'ready')
    await page.screenshot({ path: file })
    await page.close()
  }
}

async function frames(language) {
  const set = await open(language)
  let t = 0
  for (const beat of stills) {
    const ms = set.first + ((beat - 64) * 60000) / 88
    for (; t < ms - 1500; t += 100) await set.advance(t, false)
    for (; t < ms; t += 1000 / 60) await set.advance(t, true)
    writeFileSync(join(args.at(-1), `${language}-${beat}.png`), await set.shoot())
  }
  await set.close()
}

try {
  for (const language of languages) {
    mkdirSync(`docs/${language}`, { recursive: true })
    await (args.includes('--posters') ? posters : stills ? frames : film)(language)
  }
} finally {
  await browser.close()
  await server.close()
  rmSync(work, { recursive: true, force: true })
}

function ffmpeg(...args) {
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' })
}

/** Perceived level of a sound track, in LUFS. */
function loudness(audio) {
  const { stderr } = spawnSync(FFMPEG, ['-hide_banner', ...audio, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' })
  return Number(/Integrated loudness:\s+I:\s+(-?[\d.]+)/.exec(stderr)[1])
}
