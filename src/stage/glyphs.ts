import type { Instrument } from '../../shared/instruments'
import { mix } from '../ui/color'

/** A sound to draw. `t` and `ms` are on the room's clock. */
export interface Hit {
  pos: number
  vel: number
  t: number
  ms: number
}

/**
 * Each instrument has its own sign, drawn in an abstract square: `u` is the pitch of the sound, `v` the
 * depth. A projection then lays it on the arc of the stage or across the whole screen of a phone. Written
 * once, played twice.
 */
export interface Projection {
  point(u: number, v: number): readonly [x: number, y: number]
  /** Size in pixels of one unit of `v`, and of one unit of `u` in the middle. */
  depth: number
  span: number
}

export interface Ink {
  rest: string
  /** Intermediate step, when a direct fade would go through gray. */
  mid?: string
  lit: string
}

type Draw = (g: Pen, hits: readonly Hit[], now: number, inst: Instrument) => void

class Pen {
  constructor(
    readonly ctx: CanvasRenderingContext2D,
    readonly p: Projection,
    readonly ink: Ink,
  ) {}

  /** `k` = 0 at rest, 1 in full light. */
  color(k: number): string {
    const { rest, mid, lit } = this.ink
    if (!mid) return mix(rest, lit, k)
    return k < 0.45 ? mix(rest, mid, k / 0.45) : mix(mid, lit, (k - 0.45) / 0.55)
  }

  /** A ribbon along `u`, drawn in at least `least` steps: `at(u)` gives its middle and half width. */
  ribbon(at: (u: number) => readonly [mid: number, half: number], u0 = 0, u1 = 1, least = 12): void {
    const { ctx, p } = this
    const n = Math.max(least, Math.min(160, Math.round((p.span * (u1 - u0)) / 4)))
    const back: (readonly [number, number])[] = []
    ctx.beginPath()
    for (let i = 0; i <= n; i++) {
      const u = u0 + ((u1 - u0) * i) / n
      const [mid, half] = at(u)
      const [x, y] = p.point(u, mid + half)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
      back.push(p.point(u, mid - half))
    }
    for (let i = n; i >= 0; i--) ctx.lineTo(...(back[i] as [number, number]))
    ctx.closePath()
    ctx.fill()
  }

  /** A string along `v`, displaced by `bend(v)`. */
  string(u: number, v0: number, v1: number, width: number, bend: (v: number) => number): void {
    const { ctx, p } = this
    ctx.beginPath()
    const n = 16
    for (let i = 0; i <= n; i++) {
      const w = i / n
      const [x, y] = p.point(u + bend(w), v0 + (v1 - v0) * w)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.lineWidth = width
    ctx.stroke()
  }

  disc(u: number, v: number, r: number): void {
    const [x, y] = this.p.point(u, v)
    this.ctx.beginPath()
    this.ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2)
    this.ctx.fill()
  }

  ring(u: number, v: number, r: number, width: number): void {
    const [x, y] = this.p.point(u, v)
    this.ctx.beginPath()
    this.ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2)
    this.ctx.lineWidth = width
    this.ctx.stroke()
  }
}

/** Envelope of a held sound: rises, holds, falls. */
function held(h: Hit, now: number, fall = 260): number {
  const age = now - h.t
  if (age < 0) return 0
  const rise = Math.min(1, age / 70)
  return h.vel * (age < h.ms ? rise : rise * Math.exp(-(age - h.ms) / fall))
}

/** Envelope of a struck or plucked sound. */
function struck(h: Hit, now: number, fall: number): number {
  const age = now - h.t
  return age < 0 ? 0 : h.vel * Math.exp(-age / fall)
}

const strongest = (hits: readonly Hit[], env: (h: Hit) => number) => hits.reduce((m, h) => Math.max(m, env(h)), 0)
const bump = (u: number, pos: number, width: number) => Math.exp(-(((u - pos) / width) ** 2))

/** Bows: parallel strings that the note ripples and swells, each one dragging the next. */
const strings =
  (desks: number, half: number, width: number, ripple: number): Draw =>
  (g, hits, now) => {
    // In a shared section, everyone gets fewer waves, not tighter ones.
    const waves = Math.min(ripple, (14 * g.p.span) / g.p.depth)
    for (let k = 0; k < desks; k++) {
      const late = now - k * 55
      const center = (k + 0.5) / desks
      const sounding = hits.map((h) => [h.pos, held(h, late)] as const).filter(([, e]) => e > 0.01)
      const room = 0.5 / desks - half
      // Even played softly, a string that sounds lights up: its width tells the dynamics.
      g.ctx.fillStyle = g.color(Math.min(1, strongest(hits, (h) => held(h, late)) * 2.4))
      g.ribbon(
        (u) => {
          const swell = Math.min(
            1,
            sounding.reduce((s, [pos, e]) => s + e * bump(u, pos, width), 0),
          )
          const wave = Math.sin(late * 0.021 + u * waves + k)
          return [center + room * 0.7 * swell * wave, half + room * 0.45 * swell]
        },
        0,
        1,
        40,
      )
    }
  }

/** Harp: real strings, long in the low register, that vibrate when plucked. */
const harp: Draw = (g, hits, now, inst) => {
  const n = inst.cells
  const gap = g.p.span / n
  g.ctx.lineCap = 'round'
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n
    const mine = hits.filter((h) => Math.floor(h.pos * n) === i)
    const e = strongest(mine, (h) => struck(h, now, 520))
    const last = mine.at(-1)
    const age = last ? now - last.t : 0
    const reach = 1 - 0.42 * u ** 1.3
    g.ctx.strokeStyle = g.color(Math.min(1, e * 1.8))
    g.string(u, 0.02, reach, Math.max(1.2, gap * (0.16 + 0.05 * (1 - u) + e * 0.12)), (w) => {
      return ((Math.sin(Math.PI * w) * e * 0.42) / n) * Math.cos(age * 0.05)
    })
  }
}

/** Double bass: four strings, thick and slow. */
const bass: Draw = (g, hits, now, inst) => {
  const n = inst.cells
  g.ctx.lineCap = 'butt'
  for (let i = 0; i < n; i++) {
    const mine = hits.filter((h) => Math.floor(h.pos * n) === i)
    const e = strongest(mine, (h) => struck(h, now, 640))
    const last = mine.at(-1)
    const age = last ? now - last.t : 0
    g.ctx.strokeStyle = g.color(Math.min(1, e * 1.6))
    const width = (g.p.span / n) * (0.44 - i * 0.07)
    g.string((i + 0.5) / n, 0, 1, width, (w) => ((Math.sin(Math.PI * w) * e * 0.3) / n) * Math.cos(age * 0.026))
  }
}

/** Flute: a column of air, longer for a low note. */
const flute: Draw = (g, hits, now) => {
  const n = Math.max(7, Math.min(12, Math.round(g.p.span / (g.p.depth * 0.3))))
  const cell = Math.min(g.p.span / n, g.p.depth * 0.9)
  const breath = strongest(hits, (h) => held(h, now, 180))
  const current = hits.findLast((h) => h.t <= now)
  const open = current ? 1 - current.pos * 0.82 : 0
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n
    const inside = Math.max(0, Math.min(1, (open - u) * n + 0.5))
    const shimmer = 0.86 + 0.14 * Math.sin(now * 0.016 - i * 0.9)
    const k = inside * breath
    g.ctx.fillStyle = g.color(Math.min(1, k * 1.7))
    g.disc(u, 0.5, cell * (0.2 + 0.29 * k * shimmer))
  }
}

/** Horn: the tube flares into a bell, and the sound opens it further. */
const horn: Draw = (g, hits, now) => {
  const e = strongest(hits, (h) => held(h, now, 420))
  const half = (u: number) => 0.045 + (0.2 + 0.25 * Math.min(1, e * 1.2)) * u ** 2.1
  g.ctx.fillStyle = g.color(Math.min(1, e * 2.4))
  g.ribbon((u) => [0.5, half(u)])
  if (e < 0.03) return
  // Air runs through the tube.
  g.ctx.fillStyle = g.ink.rest
  for (let k = 0; k < 3; k++) {
    const u = (now / 1500 + k / 3) % 1
    const w = 0.008 + 0.02 * u
    if (u > 0.12 && u < 1 - w) g.ribbon((x) => [0.5, half(x)], u, u + w)
  }
}

/** Marimba: bars, shorter and shorter; the one that is struck jumps. */
const bars: Draw = (g, hits, now, inst) => {
  const n = inst.cells
  for (let i = 0; i < n; i++) {
    const e = strongest(
      hits.filter((h) => Math.floor(h.pos * n) === i),
      (h) => struck(h, now, 240),
    )
    const half = 0.42 * (1 - 0.5 * (i / n)) * (1 + 0.18 * e)
    const mid = 0.5 + 0.05 * e
    const pad = 0.13 - 0.07 * e
    g.ctx.fillStyle = g.color(Math.min(1, e * 1.7))
    g.ribbon(() => [mid, half], (i + pad) / n, (i + 1 - pad) / n)
  }
}

/** Glockenspiel: staggered dots, each letting a circle open. */
const bells: Draw = (g, hits, now, inst) => {
  const n = inst.cells
  const cell = Math.min((g.p.span / n) * 1.5, g.p.depth * 0.42)
  for (let i = 0; i < n; i++) {
    const mine = hits.filter((h) => Math.floor(h.pos * n) === i)
    const e = strongest(mine, (h) => struck(h, now, 380))
    const u = (i + 0.5) / n
    const v = i % 2 ? 0.7 : 0.3
    g.ctx.fillStyle = g.color(Math.min(1, e * 2))
    g.disc(u, v, cell * (0.24 + 0.2 * e))
    const last = mine.at(-1)
    if (last && now >= last.t && now - last.t < 900) {
      const k = (now - last.t) / 900
      g.ctx.strokeStyle = g.color(1 - k)
      g.ctx.globalAlpha *= 1 - k
      g.ring(u, v, cell * (0.34 + 0.72 * Math.sqrt(k)), cell * 0.09 * (1 - k) + 0.5)
      g.ctx.globalAlpha /= 1 - k
    }
  }
}

/** Timpani: four drumheads that fill up in one stroke. */
const drums: Draw = (g, hits, now, inst) => {
  const n = inst.cells
  // Where space allows (on a phone), the drums are staggered so that they can grow.
  const roomy = g.p.depth > (g.p.span / n) * 1.6
  for (let i = 0; i < n; i++) {
    const mine = hits.filter((h) => Math.floor(h.pos * n) === i)
    const e = strongest(mine, (h) => struck(h, now, 260))
    const u = (i + 0.5) / n
    const v = roomy ? (i % 2 ? 0.7 : 0.29) : 0.5
    const r = Math.min((g.p.span / n) * (roomy ? 0.66 : 0.46), g.p.depth * (roomy ? 0.29 : 0.48)) * (1 - 0.07 * i)
    const last = mine.at(-1)
    const age = last ? now - last.t : 0
    const shake = 1 + 0.05 * e * Math.sin(age * 0.045)
    g.ctx.strokeStyle = g.color(Math.min(1, e * 1.4))
    g.ring(u, v, r * 0.93 * shake, r * 0.13)
    g.ctx.fillStyle = g.color(Math.min(1, e * 1.8))
    g.disc(u, v, r * (0.42 + 0.42 * Math.min(1, e * 1.15)))
  }
}

const GLYPHS: Record<Instrument['id'], Draw> = {
  violin: strings(3, 0.052, 0.23, 34),
  cello: strings(2, 0.095, 0.3, 23),
  bass: bass,
  harp: harp,
  flute,
  horn: horn,
  marimba: bars,
  glockenspiel: bells,
  timpani: drums,
}

export function drawGlyph(
  ctx: CanvasRenderingContext2D,
  inst: Instrument,
  p: Projection,
  ink: Ink,
  hits: readonly Hit[],
  now: number,
): void {
  GLYPHS[inst.id](new Pen(ctx, p, ink), hits, now, inst)
}
