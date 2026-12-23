/**
 * Prepares the orchestra's samples from VSCO 2 Community Edition (Versilian Studios, CC0 1.0): download,
 * mono, attack trimming, measurement of the actual pitch, looping of held notes, MP3 encoding.
 *
 *   FFMPEG=/path/to/ffmpeg node scripts/build-samples.mjs [cache-folder]
 *
 * The result (public/samples) is under version control: this script is only needed to rebuild it.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const FFMPEG = process.env.FFMPEG ?? 'ffmpeg'
const CACHE = process.argv[2] ?? join(process.cwd(), '.cache-samples')
const OUT = join(process.cwd(), 'public/samples')
const BASE = 'https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/'
const RATE = 44100

const each = (names, path) => names.map((n) => path.replace('%', n))

/** kind: 'loop' = held note, looped; 'hit' = note that dies out by itself. */
const SETS = {
  violin: {
    long: {
      kind: 'loop',
      files: each(
        ['G2', 'B2', 'D3', 'F#3', 'A3', 'C4', 'E4', 'G4', 'B4', 'D5'],
        'Strings/Violin Section/susVib/VlnEns_susVib_%_v2.wav',
      ),
    },
    short: {
      kind: 'hit',
      max: 0.9,
      files: each(
        ['G2', 'B2', 'D3', 'F#3', 'A3', 'C4', 'E4', 'G4', 'B4', 'D5'],
        'Strings/Violin Section/Spic/VlnEns_Spic_%_v2_rr1.wav',
      ),
    },
  },
  cello: {
    long: {
      kind: 'loop',
      files: each(
        ['C1', 'E1', 'G1', 'B1', 'D2', 'F2', 'A2', 'C3', 'E3', 'G3', 'B3'],
        'Strings/Cello Section/susvib/susvib_%_v3_1.wav',
      ),
    },
    short: {
      kind: 'hit',
      max: 1.1,
      files: each(
        ['C1', 'E1', 'G1', 'B1', 'D2', 'F2', 'A2', 'C3', 'E3', 'G3', 'B3'],
        'Strings/Cello Section/spic/spic_%_v2_RR1.wav',
      ),
    },
  },
  bass: {
    long: {
      kind: 'hit',
      max: 2.4,
      files: [
        ...each(['E0', 'G0', 'A#0', 'C1', 'E1'], 'Strings/Solo Contrabass/Pizz/BKCtbss_Pizz_%_v3_rr1.wav'),
        ...each(['D1', 'F#1', 'A1', 'C#2', 'E2'], 'Strings/Solo Contrabass/Pizz/BKCtbss_Pizz_%_v1_rr1.wav'),
      ],
    },
  },
  harp: {
    long: {
      kind: 'hit',
      max: 3.2,
      files: each(
        ['D2', 'F2', 'A2', 'C3', 'E3', 'G3', 'B3', 'D4', 'F4', 'A4', 'C5', 'E5', 'G5', 'B5', 'D6'],
        'Strings/Harp/KSHarp_%_mf.wav',
      ),
    },
  },
  flute: {
    long: {
      kind: 'loop',
      files: each(
        ['C3', 'E3', 'A3', 'C4', 'E4', 'A4', 'C5', 'E5', 'A5', 'C6'],
        'Woodwinds/Flute/susvib/LDFlute_susvib_%_v1_1.wav',
      ),
    },
    short: {
      kind: 'hit',
      max: 0.7,
      files: each(['A3', 'C4', 'E4', 'A4', 'C5', 'E5', 'A5', 'C6'], 'Woodwinds/Flute/stac/LDFlute_stac_%_v2_rr1.wav'),
    },
  },
  horn: {
    long: {
      kind: 'loop',
      files: [
        ...each(['A#1', 'D#1', 'G1', 'D2', 'F2', 'A2', 'C3'], 'Brass/F Horn/sus/MOHorn_sus_%_v2_1.wav'),
        ...each(['D4', 'F4'], 'Brass/F Horn/sus/MOHorn_sus_%_v1_1.wav'),
      ],
    },
    short: {
      kind: 'hit',
      max: 0.8,
      files: each(['A#1', 'D#1', 'G1', 'D2', 'F2', 'A2', 'C3', 'D4', 'F4'], 'Brass/F Horn/stac/MOHorn_stac_%_v2_rr1.wav'),
    },
  },
  marimba: {
    long: {
      kind: 'hit',
      max: 1.8,
      files: each(
        ['C2', 'G2', 'B2', 'F3', 'C4', 'G4', 'B4', 'F5', 'C6'],
        'Percussion/Marimba/Marimba_hit_Outrigger_%_loud_01.wav',
      ),
    },
  },
  glockenspiel: {
    long: { kind: 'hit', max: 2.6, files: each(['G4', 'C5', 'G5', 'C6', 'G6', 'C7'], 'Percussion/Glock/glock_medium_%.wav') },
  },
  timpani: {
    long: { kind: 'hit', max: 2.2, files: each(['2', '3', '4', '5'], 'Percussion/Timpani/Timpani%_Hit_v3_rr1_Sum.wav') },
  },
}

function run(args) {
  const r = spawnSync(FFMPEG, ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 28 })
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr}`)
  return r.stdout
}

async function fetchWav(path) {
  const local = join(CACHE, path.replaceAll('/', '__'))
  if (!existsSync(local)) {
    const res = await fetch(BASE + path.split('/').map(encodeURIComponent).join('/'))
    if (!res.ok) throw new Error(`${res.status} ${path}`)
    writeFileSync(local, Buffer.from(await res.arrayBuffer()))
  }
  return local
}

function decode(file) {
  const b = run(['-i', file, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'])
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))
}

const peakOf = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
const rms = (x, a, b) => {
  let s = 0
  for (let i = a; i < b; i++) s += x[i] * x[i]
  return Math.sqrt(s / Math.max(1, b - a))
}

/** Pitch by normalized autocorrelation, between two MIDI notes. */
function detectMidi(x, lo, hi) {
  const n = 16384
  const start = Math.min(Math.floor(RATE * 0.18), Math.max(0, x.length - n - 2000))
  const seg = x.subarray(start, start + n)
  let best = { score: -1, midi: 0 }
  for (let m = lo; m <= hi; m += 0.02) {
    const lag = RATE / (440 * 2 ** ((m - 69) / 12))
    const i0 = Math.floor(lag)
    const f = lag - i0
    let ab = 0
    let aa = 0
    let bb = 0
    for (let i = 0; i < seg.length - i0 - 1; i += 1) {
      const b = seg[i + i0] * (1 - f) + seg[i + i0 + 1] * f
      ab += seg[i] * b
      aa += seg[i] * seg[i]
      bb += b * b
    }
    const score = ab / Math.sqrt(aa * bb + 1e-12)
    if (score > best.score) best = { score, midi: m }
  }
  return best
}

/** Bars: we only follow the fundamental, as their partials stand outside the harmonic series. */
function fundamentalMidi(x, lo, hi) {
  const from = Math.floor(RATE * 0.05)
  const n = Math.min(RATE, x.length - from)
  let best = { score: 0, midi: lo }
  for (let m = lo; m <= hi; m += 0.02) {
    const k = 2 * Math.cos((2 * Math.PI * 440 * 2 ** ((m - 69) / 12)) / RATE)
    let s1 = 0
    let s2 = 0
    for (let i = 0; i < n; i++) {
      const s0 = x[from + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)) + k * s1 - s2
      s2 = s1
      s1 = s0
    }
    const score = s1 * s1 + s2 * s2 - k * s1 * s2
    if (score > best.score) best = { score, midi: m }
  }
  return best
}

/**
 * Timpani are inharmonic, and autocorrelation gets lost in them. Pitches read off the spectrum: mode (1,1),
 * confirmed by mode (2,1) a fifth above. The largest drum is left out: its fifth, a quarter tone too high,
 * grates against the whole orchestra.
 */
const TIMPANI = { 2: 46.86, 3: 49.48, 4: 52.43, 5: 54.55 }

const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
function nominal(path) {
  const m = path
    .split('/')
    .pop()
    .match(/_([A-G])(#?)(\d)[_.]/)
  if (!m) return null
  return { pc: PC[m[1]] + (m[2] ? 1 : 0), octave: Number(m[3]) }
}

function trimOnset(x) {
  const p = peakOf(x)
  let i = 0
  while (i < x.length && Math.abs(x[i]) < p * 0.02) i++
  return x.slice(Math.max(0, i - 32))
}

/** Held note: we fade the end of the loop into what comes before its start, then repeat a little. */
function bakeLoop(x) {
  const A = Math.floor(RATE * 0.85)
  const xf = Math.floor(RATE * 0.32)
  const spare = Math.floor(RATE * 0.12)
  const lo = Math.floor(RATE * 1.5)
  const hi = Math.min(Math.floor(RATE * 2.1), x.length - A - 10)
  if (hi <= lo) throw new Error('note too short to be looped')
  let L = lo
  let bestC = -Infinity
  const w = 4096
  for (let l = lo; l < hi; l += 1) {
    let c = 0
    for (let i = 0; i < w; i += 6) c += x[A - w + i] * x[A + l - w + i]
    if (c > bestC) {
      bestC = c
      L = l
    }
  }
  const out = new Float32Array(A + L + spare)
  out.set(x.subarray(0, A + L))
  for (let i = 0; i < xf; i++) {
    const t = (i + 1) / xf
    const g = Math.sin((t * Math.PI) / 2)
    const h = Math.cos((t * Math.PI) / 2)
    const at = A + L - xf + i
    out[at] = x[at] * h + x[A - xf + i] * g
  }
  for (let i = 0; i < spare; i++) out[A + L + i] = out[A + i]
  return { data: out, start: A / RATE, length: L / RATE }
}

function fadeOut(x, seconds) {
  const n = Math.min(x.length, Math.floor(RATE * seconds))
  for (let i = 0; i < n; i++) x[x.length - 1 - i] *= (i / n) ** 1.5
  return x
}

/** Time between the attack and the moment the ear places the note. */
function leadOf(x) {
  const w = Math.floor(RATE * 0.01)
  const env = []
  for (let i = 0; i + w < Math.min(x.length, RATE * 0.4); i += w) env.push(rms(x, i, i + w))
  const max = Math.max(...env)
  return (env.findIndex((v) => v > max * 0.5) * w) / RATE
}

mkdirSync(CACHE, { recursive: true })
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
const manifest = {}
let total = 0

for (const [name, sets] of Object.entries(SETS)) {
  manifest[name] = {}
  for (const [art, set] of Object.entries(sets)) {
    const list = await Promise.all(
      set.files.map(async (path) => {
        const wav = await fetchWav(path)
        return { path, x: trimOnset(decode(wav)) }
      }),
    )
    const zones = []
    for (const { path, x: raw } of list) {
      const nom = nominal(path)
      let root
      let found
      if (nom) {
        // VSCO writes C3 = 60, except for the harp (C4 = 60). Listening only corrects the intonation.
        const midi = (nom.octave + (name === 'harp' ? 1 : 2)) * 12 + nom.pc
        if (name === 'glockenspiel' || name === 'marimba') {
          found = fundamentalMidi(raw, midi - 0.6, midi + 0.6)
          root = found.midi
        } else {
          found = detectMidi(raw, midi - 0.6, midi + 0.6)
          root = found.score > 0.9 ? found.midi : midi
        }
      } else {
        root = TIMPANI[path.match(/Timpani(\d)/)[1]]
      }
      if (process.env.VERBOSE) console.log(path.split('/').pop(), root.toFixed(2), found?.score.toFixed(3))
      let x = raw
      let loop
      if (set.kind === 'loop') {
        const b = bakeLoop(x)
        x = b.data
        loop = [Number(b.start.toFixed(5)), Number(b.length.toFixed(6))]
        const g = 0.16 / rms(x, Math.floor(RATE * 0.5), x.length)
        x = x.map((v) => Math.max(-0.98, Math.min(0.98, v * g)))
      } else {
        x = fadeOut(x.slice(0, Math.floor(RATE * set.max)), set.max * 0.45)
        const g = 0.85 / peakOf(x)
        x = x.map((v) => v * g)
      }
      const file = `${name}-${art}-${Math.round(root)}.mp3`
      const tmp = join(CACHE, 'tmp.f32')
      writeFileSync(tmp, Buffer.from(x.buffer))
      run([
        '-f',
        'f32le',
        '-ar',
        String(RATE),
        '-ac',
        '1',
        '-i',
        tmp,
        '-codec:a',
        'libmp3lame',
        '-b:a',
        name === 'timpani' || name === 'bass' ? '56k' : '72k',
        join(OUT, file),
      ])
      total += statSync(join(OUT, file)).size
      zones.push({ file, root: Number(root.toFixed(2)), lead: Number(leadOf(x).toFixed(3)), ...(loop ? { loop } : {}) })
    }
    zones.sort((a, b) => a.root - b.root)
    manifest[name][art] = zones
    console.log(name, art, zones.map((z) => z.root).join(' '))
  }
}
rmSync(join(CACHE, 'tmp.f32'), { force: true })
writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 1)}\n`)
console.log(`${(total / 1024).toFixed(0)} KB`, readFileSync(join(OUT, 'manifest.json')).length)
