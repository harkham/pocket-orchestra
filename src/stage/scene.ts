import { INSTRUMENTS, type Instrument, type InstrumentId } from '../../shared/instruments'
import { piece } from '../../shared/music/pieces'
import type { Musician, RoomState, Stroke } from '../../shared/protocol'
import { beatAt, segmentAt } from '../../shared/transport'
import { t } from '../i18n'
import { FIELD, mix, PALE } from '../ui/color'
import { drawGlyph, type Hit, type Ink } from './glyphs'
import { scoreHits, snap } from './score'
import { type Frame, type Hall, hallFor, instrumentAt, onArc, type Place, reseat, sectionOf, split } from './seating'

const LOOK_BACK_MS = 2600
/** Time an arc takes to cover two thirds of the way to its place. */
const GLIDE_MS = 200

interface Guest {
  musician: Musician
  /** Which place of their desk they hold. */
  seat: number
  /** Where their arc is drawn, on its way to that place. */
  at: Place | null
  hits: Hit[]
}

export interface SceneSource {
  /** Room time. */
  now(): number
  state(): RoomState | null
}

/** Draws the orchestra: arcs around the podium, one per musician. */
export class Scene {
  hall: Hall = { cx: 0, cy: 0, r: 0, podium: 0, from: 0, to: 0, portrait: false }
  hover: InstrumentId | null = null
  onLayout: ((hall: Hall) => void) | null = null
  private readonly ctx: CanvasRenderingContext2D
  private guests = new Map<string, Guest>()
  private width = 0
  private height = 0
  private frame: Frame = { portrait: false, top: 0, bottom: 0 }
  /** The space left at the bottom right now, on its way to `frame.bottom`. */
  private bottom = 0
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  /** Time of the last drawing; `null` when the stage changes size, and everyone goes straight to their place. */
  private drawnAt: number | null = null

  constructor(
    readonly canvas: HTMLCanvasElement,
    public source: SceneSource,
  ) {
    this.ctx = canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D
    new ResizeObserver(() => this.resize()).observe(canvas)
    const loop = () => {
      requestAnimationFrame(loop)
      this.draw()
    }
    requestAnimationFrame(loop)
  }

  setFrame(frame: Frame): void {
    const { portrait, top, bottom } = this.frame
    if (frame.portrait === portrait && frame.top === top && frame.bottom === bottom) return
    this.frame = frame
    // When only the bottom moves, the next drawings glide there.
    if (this.drawnAt === null || frame.portrait !== portrait || frame.top !== top) this.resize()
  }

  setMusicians(list: readonly Musician[]): void {
    const before = this.guests
    this.guests = new Map(
      list.map((m) => {
        const known = before.get(m.id)
        const same = known?.musician.instrument === m.instrument && known.musician.ready === m.ready
        return [m.id, known && same ? { ...known, musician: m } : { musician: m, seat: -1, at: null, hits: [] }]
      }),
    )
    for (const { id } of INSTRUMENTS) {
      const desk = deskOf(this.guests, id)
      // Nobody came or left: everyone keeps their place.
      if (desk.length === deskOf(before, id).length && desk.every((g) => g.seat >= 0)) continue
      const seats = reseat(
        desk.map((g) => g.at),
        split(sectionOf(this.hall, id), desk.length),
      )
      for (const [i, g] of desk.entries()) g.seat = seats[i] as number
    }
  }

  addStrokes(id: string, strokes: readonly Stroke[]): void {
    const guest = this.guests.get(id)
    if (!guest) return
    const inst = INSTRUMENTS.find((i) => i.id === guest.musician.instrument) as Instrument
    const t = this.source.now()
    for (const [pos, vel, ms] of strokes) if (vel > 0) guest.hits.push({ pos: snap(inst, pos), vel, t, ms })
  }

  instrumentAt(x: number, y: number): InstrumentId | null {
    return instrumentAt(this.hall, x, y)
  }

  private resize(): void {
    const { canvas } = this
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    this.width = canvas.clientWidth
    this.height = canvas.clientHeight
    canvas.width = Math.round(this.width * dpr)
    canvas.height = Math.round(this.height * dpr)
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.bottom = this.frame.bottom
    this.arrange()
    this.drawnAt = null
    this.draw()
  }

  private arrange(): void {
    this.hall = hallFor(this.width, this.height, { ...this.frame, bottom: this.bottom })
    this.onLayout?.(this.hall)
  }

  private draw(): void {
    const clock = performance.now()
    const glide = this.drawnAt === null || this.calm ? 1 : 1 - Math.exp((this.drawnAt - clock) / GLIDE_MS)
    this.drawnAt = clock
    const left = this.frame.bottom - this.bottom
    if (left !== 0) {
      this.bottom = Math.abs(left) < 1 ? this.frame.bottom : this.bottom + left * glide
      this.arrange()
    }

    const { ctx, hall } = this
    const state = this.source.state()
    ctx.fillStyle = FIELD
    ctx.fillRect(0, 0, this.width, this.height)
    if (hall.r < 40) return
    const now = this.source.now()
    const segments = state?.segments ?? []
    const current = segments.length ? segmentAt(segments, now) : null
    const beatMs = current && current.bpm > 0 ? 60000 / current.bpm : 0
    const power = 0.62 + 0.5 * (state?.dynamics ?? 0.7)

    if (current && beatMs) this.drawPulse(current.piece, beatAt(segments, now))

    const seats = INSTRUMENTS.map((inst) => {
      const guests = deskOf(this.guests, inst.id)
      const score = state ? scoreHits(segments, inst, now - LOOK_BACK_MS, now + beatMs) : []
      for (const h of score) h.vel = Math.min(1, h.vel * power)
      return { inst, guests, score, section: sectionOf(hall, inst.id) }
    })
    // The conductor's cues pass behind the musicians.
    for (const s of seats) this.drawCues(s.inst, s.section, s.score, now, beatMs)
    for (const { inst, guests, score, section } of seats) {
      const swapped = inst.id === 'bass'
      const lift = this.hover === inst.id ? 0.35 : 0
      // At rest, tone on tone: color belongs to whoever is playing.
      const idle: Ink = { rest: mix(FIELD, PALE, 0.25 + lift * 0.5), lit: inst.color }
      const idleText = mix(FIELD, PALE, 0.58 + lift)
      if (guests.length === 0) {
        drawGlyph(ctx, inst, onArc(hall, section, swapped), idle, heard(score, now), now)
        this.label(t.instruments[inst.id].label, section, idleText)
        continue
      }
      const held = guests.some((g) => g.musician.ready)
      const places = split(section, guests.length)
      for (const g of guests) {
        g.hits = g.hits.filter((h) => now - h.t < LOOK_BACK_MS)
        const place = approach(g.at, places[g.seat] as Place, glide)
        g.at = place
        const { name, live, ready } = g.musician
        if (!ready) {
          // Still at the door, or asleep: the name waits, and the screen plays in their stead.
          drawGlyph(ctx, inst, onArc(hall, place, swapped), idle, held ? [] : heard(score, now), now)
          this.label(name, place, idleText)
          continue
        }
        const ink: Ink = { rest: mix(inst.color, FIELD, 0.12 - lift * 0.3), lit: mix(inst.color, '#ffffff', 0.62) }
        drawGlyph(ctx, inst, onArc(hall, place, swapped), ink, live ? g.hits : heard(score, now), now)
        this.label(name, place, inst.color)
      }
    }
  }

  /** The bar, beaten around the podium. */
  private drawPulse(id: Parameters<typeof piece>[0], beat: number): void {
    const { ctx, hall } = this
    const n = piece(id).beatsPerBar
    const arc = (hall.to - hall.from) / n
    const at = Math.floor(beat) % n
    const phase = beat % 1
    ctx.lineCap = 'butt'
    for (let i = 0; i < n; i++) {
      const k = i === at ? (1 - phase) ** 1.6 : 0
      ctx.strokeStyle = mix(mix(FIELD, PALE, 0.16), PALE, k)
      ctx.lineWidth = hall.r * (0.008 + 0.012 * k)
      ctx.beginPath()
      ctx.arc(hall.cx, hall.cy, hall.podium * 1.085, hall.from + arc * i + 0.025, hall.from + arc * (i + 1) - 0.025)
      ctx.stroke()
    }
  }

  /** Each note leaves the podium one beat ahead and reaches its musician exactly when it sounds. */
  private drawCues(inst: Instrument, place: Place, score: readonly Hit[], now: number, beatMs: number): void {
    const { ctx, hall } = this
    for (const h of score) {
      if (h.t <= now) continue
      const k = 1 - (h.t - now) / beatMs
      const from = hall.podium * 1.13
      const r = from + (place.r0 - from) * k
      const along = inst.id === 'bass' ? 0.5 : h.pos
      const a = place.a0 + (place.a1 - place.a0) * along
      ctx.globalAlpha = Math.min(1, k * 3) * 0.9
      ctx.fillStyle = inst.color
      ctx.beginPath()
      ctx.arc(hall.cx + Math.cos(a) * r, hall.cy + Math.sin(a) * r, hall.r * (0.003 + 0.0035 * h.vel), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  /** Writes along the arc, just under the place; smaller when space runs short. */
  private label(text: string, place: Place, color: string): void {
    const { ctx, hall } = this
    const font = (px: number) => `600 ${px}px "Archivo Variable", sans-serif`
    let size = Math.min(22, hall.r * 0.027, (place.under ?? Number.POSITIVE_INFINITY) * 0.8)
    ctx.font = font(size)
    size *= Math.min(1, ((place.a1 - place.a0) * (place.r0 - size)) / ctx.measureText(text).width)
    if (size < 8) return
    ctx.font = font(size)
    ctx.fillStyle = color
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    const r = place.r0 - size * 1.02
    let a = place.a0
    for (const char of text) {
      const w = ctx.measureText(char).width / r
      ctx.save()
      ctx.translate(hall.cx + Math.cos(a + w / 2) * r, hall.cy + Math.sin(a + w / 2) * r)
      ctx.rotate(a + w / 2 + Math.PI / 2)
      ctx.fillText(char, 0, 0)
      ctx.restore()
      a += w
    }
  }
}

const deskOf = (guests: ReadonlyMap<string, Guest>, id: InstrumentId) =>
  [...guests.values()].filter((g) => g.musician.instrument === id)

const heard = (hits: readonly Hit[], now: number) => hits.filter((h) => h.t <= now)

/** Brings an arc closer to its place: people squeeze up to make room, and a newcomer unfolds. */
function approach(from: Place | null, to: Place, k: number): Place {
  const { a0, a1, r0, r1 } = from ?? { ...to, a1: to.a0 }
  const near = (a: number, b: number) => a + (b - a) * k
  return { ...to, a0: near(a0, to.a0), a1: near(a1, to.a1), r0: near(r0, to.r0), r1: near(r1, to.r1) }
}
