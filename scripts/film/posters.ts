/**
 * The still images, drawn with the application's own signs so that they never drift away from it:
 * #share, the picture of shared links; #instruments and #cue, the plates of the README.
 */
import '../../src/ui/style.css'
import { INSTRUMENTS, type Instrument, type InstrumentId, instrument } from '../../shared/instruments'
import { LEAD_MS } from '../../shared/transport'
import { language, t } from '../../src/i18n'
import { drawGlyph, type Hit, type Projection } from '../../src/stage/glyphs'
import { scoreHits } from '../../src/stage/score'
import { type Hall, onArc, sectionOf, split } from '../../src/stage/seating'
import { DEEP, FIELD, mix, PALE } from '../../src/ui/color'

const BLUSH = '#e8a9ae'
const BRASS = '#ffd23f'
const BPM = 88

const width = innerWidth
const height = innerHeight
const canvas = document.querySelector('canvas') as HTMLCanvasElement
canvas.width = width * devicePixelRatio
canvas.height = height * devicePixelRatio
canvas.style.width = `${width}px`
const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
ctx.scale(devicePixelRatio, devicePixelRatio)

const font = (weight: number, size: number, stretch: 'normal' | 'expanded' | 'extra-condensed' = 'normal') => {
  ctx.font = `${weight} ${stretch} ${size}px "Archivo Variable"`
}
const write = (text: string, x: number, y: number, color: string) => {
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}
const fill = (color: string, x: number, y: number, w: number, h: number) => {
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)
}
const disc = (x: number, y: number, r: number, color: string) => {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}
const line = (x0: number, y0: number, x1: number, y1: number, color: string, thickness: number) => {
  ctx.strokeStyle = color
  ctx.lineWidth = thickness
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  ctx.lineTo(x1, y1)
  ctx.stroke()
}

/** What an instrument plays in the canon, at this beat. */
const canon = (inst: Instrument, beat: number): { hits: Hit[]; now: number } => {
  const now = (beat * 60000) / BPM
  return { hits: scoreHits([{ t: 0, beat: 0, bpm: BPM, piece: 'canon' }], inst, now - 2600, now), now }
}
/** The instrument laid flat in a rectangle, low notes on the left. */
const flat = (x: number, y: number, w: number, h: number): Projection => ({
  point: (u, v) => [x + u * w, y + (1 - v) * h],
  depth: h,
  span: w,
})

function share(): void {
  fill(FIELD, 0, 0, width, height)
  const hall: Hall = { cx: 816, cy: 640, r: 494, podium: 138, from: Math.PI, to: Math.PI * 2, portrait: false }
  for (const inst of INSTRUMENTS) {
    const { hits, now } = canon(inst, 86.3)
    const ink = { rest: inst.color, lit: mix(inst.color, '#ffffff', 0.62) }
    for (const place of split(sectionOf(hall, inst.id), 3))
      drawGlyph(ctx, inst, onArc(hall, place, inst.id === 'bass'), ink, hits, now)
  }
  disc(hall.cx, hall.cy, hall.podium, PALE)
  ctx.letterSpacing = '-2.5px'
  // A wide word on the second line would run into the arcs: the name then holds on a single line.
  const single = t.masthead.at(-1)?.narrow === false
  let [x, y] = [56, 141]
  for (const { word, narrow } of t.masthead) {
    font(800, 124, narrow ? 'extra-condensed' : 'expanded')
    write(word, x, y, PALE)
    if (single) x += ctx.measureText(word).width + 34
    else y += 112
  }
}

/** The nine instruments, seated as in the hall: the front row is at the bottom. */
function instruments(): void {
  const tall = height / 3
  for (const row of [2, 1, 0]) {
    const seated = INSTRUMENTS.filter((i) => i.row === row)
    const wide = width / seated.length
    seated.forEach((inst, i) => {
      const x = i * wide
      const y = (2 - row) * tall
      const { label, hint } = t.instruments[inst.id]
      fill(inst.color, x, y, wide + 1, tall + 1)
      font(800, 23)
      write(label, x + 20, y + 36, DEEP)
      font(600, 13.5)
      const lines = wrap(hint, wide - 38)
      const top = y + tall - 20 - (lines.length - 1) * 17
      lines.forEach((text, k) => void write(text, x + 20, top + k * 17, DEEP))
      const { hits, now } = canon(inst, 86.3)
      const ink = { rest: DEEP, mid: '#c4123f', lit: '#ffffff' }
      drawGlyph(ctx, inst, flat(x + 20, y + 52, wide - 40, top - 26 - (y + 52)), ink, hits, now)
    })
  }
}

function wrap(text: string, room: number): string[] {
  const lines = ['']
  for (const word of text.split(' ')) {
    const longer = `${lines.at(-1)} ${word}`.trim()
    if (ctx.measureText(longer).width <= room) lines[lines.length - 1] = longer
    else lines.push(word)
  }
  return lines
}

const CUE = {
  en: {
    room: 'The room',
    order: `“New tempo in ${LEAD_MS} ms”`,
    trip: (ms: number) => `${ms} ms on the way, then ${LEAD_MS - ms} ms of waiting`,
    now: 'Everyone changes here',
  },
  fr: {
    room: 'La salle',
    order: `«\u00a0Nouveau tempo dans ${LEAD_MS}\u00a0ms\u00a0»`,
    trip: (ms: number) => `${ms}\u00a0ms de trajet, puis ${LEAD_MS - ms}\u00a0ms d’attente`,
    now: 'Tout le monde change ici',
  },
}[language]

/** An order from the conductor leaves the room, arrives at three different times, and takes effect at the same instant. */
function cue(): void {
  fill(FIELD, 0, 0, width, height)
  const x = (ms: number) => 150 + ms * 0.98
  const start = x(LEAD_MS)
  const room = 62
  const arrivals: [InstrumentId, number][] = [
    ['harp', 14],
    ['violin', 62],
    ['marimba', 155],
  ]
  arrivals.forEach(([id, ms], i) => {
    const inst = instrument(id)
    const y = 150 + i * 88
    line(x(0), room, x(ms), y, BLUSH, 1.5)
    line(x(ms), y, start - 14, y, mix(FIELD, inst.color, 0.55), 2)
    disc(x(ms), y, 6, inst.color)
    font(800, 17)
    write(t.instruments[id].label, 26, y + 6, inst.color)
    font(600, 13.5)
    const label = CUE.trip(ms)
    write(label, start - 16 - ctx.measureText(label).width, y - 11, PALE)
    const { hits, now } = canon(inst, 86.3)
    drawGlyph(ctx, inst, flat(start + 14, y - 32, width - start - 40, 64), { rest: inst.color, lit: PALE }, hits, now)
  })
  font(800, 17)
  write(CUE.room, 26, room + 6, PALE)
  disc(x(0), room, 9, PALE)
  font(700, 15)
  write(CUE.order, x(0) + 20, room + 5, PALE)
  line(start, 44, start, height - 26, BRASS, 3)
  write(CUE.now, start + 14, room + 5, BRASS)
}

const posters: Record<string, () => void> = { share, instruments, cue }
document.fonts.load('800 24px "Archivo Variable"').then(() => {
  posters[location.hash.slice(1)]?.()
  document.title = 'ready'
})
