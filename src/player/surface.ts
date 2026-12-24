import type { Instrument } from '../../shared/instruments'
import { piece } from '../../shared/music/pieces'
import type { RoomState } from '../../shared/protocol'
import { beatAt, segmentAt } from '../../shared/transport'
import { drawGlyph, type Hit, type Projection } from '../stage/glyphs'
import { scoreHits, snap } from '../stage/score'
import { DEEP, mix } from '../ui/color'
import { placesOn } from './keys'

/** On these instruments, pitch reads from left to right; on the others, from bottom to top. */
const HORIZONTAL = new Set(['harp', 'bass'])

/** Ink on color: the fade goes through red, or it would turn gray. */
const INK = { rest: DEEP, mid: '#c4123f', lit: '#ffffff' }

/** The side of a key, and the strip set aside for the row of them. */
const KEY = 30
const KEY_STRIP = 48

/** The space the words take around the instrument. */
export interface Insets {
  top: number
  bottom: number
  left: number
}

/** The instrument in full screen: the same sign as on the stage, laid flat under the fingers. */
export class Surface {
  inst: Instrument
  live = false
  /** What is printed on the keys that play, when there is a keyboard. */
  letters: readonly string[] | null = null
  /** The keys held down. */
  readonly pressed = new Set<number>()
  private hits: Hit[] = []
  private readonly ctx: CanvasRenderingContext2D
  private readonly observer: ResizeObserver
  private width = 0
  private height = 0
  private frame = 0
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(
    readonly canvas: HTMLCanvasElement,
    inst: Instrument,
    private readonly now: () => number,
    private readonly state: () => RoomState | null,
    private readonly insets: () => Insets,
  ) {
    this.inst = inst
    this.ctx = canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(canvas)
    this.resize()
    const loop = () => {
      this.frame = requestAnimationFrame(loop)
      this.draw()
    }
    loop()
  }

  dispose(): void {
    cancelAnimationFrame(this.frame)
    this.observer.disconnect()
  }

  add(pos: number, vel: number, ms: number, delay: number): void {
    this.hits.push({ pos: snap(this.inst, pos), vel, ms, t: this.now() + delay })
  }

  /** Turns a point of the screen into a position on the instrument. */
  locate(x: number, y: number): [u: number, v: number] {
    const b = this.box()
    const h = clamp((x - b.x) / b.w)
    const up = clamp(1 - (y - b.y) / b.h)
    return HORIZONTAL.has(this.inst.id) ? [h, up] : [up, h]
  }

  private box() {
    const { top, bottom, left } = this.insets()
    const side = Math.max(20, this.width * 0.06)
    const strip = this.letters ? KEY_STRIP : 0
    const across = HORIZONTAL.has(this.inst.id)
    const x = Math.max(side, left) + (across ? 0 : strip)
    return { x, y: top, w: this.width - x - side, h: Math.max(80, this.height - top - bottom - (across ? strip : 0)) }
  }

  private resize(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    this.width = this.canvas.clientWidth
    this.height = this.canvas.clientHeight
    this.canvas.width = Math.round(this.width * dpr)
    this.canvas.height = Math.round(this.height * dpr)
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    // Changing the size erases everything: without this drawing, the screen would go black for one frame.
    this.draw()
  }

  private draw(): void {
    const { ctx, inst } = this
    const now = this.now()
    const state = this.state()
    const segments = state?.segments ?? []
    const s = segments.length ? segmentAt(segments, now) : null
    let pulse = 0
    if (s && s.bpm > 0 && !this.calm) {
      const beat = beatAt(segments, now)
      const downbeat = Math.floor(beat) % piece(s.piece).beatsPerBar === 0
      pulse = (1 - (beat % 1)) ** 2 * (downbeat ? 0.34 : 0.16)
    }
    // Every screen beats time together: in the dark, they are what lights the room.
    ctx.fillStyle = mix(inst.color, '#ffffff', pulse)
    ctx.fillRect(0, 0, this.width, this.height)

    const b = this.box()
    const projection: Projection = HORIZONTAL.has(inst.id)
      ? { point: (u, v) => [b.x + u * b.w, b.y + (1 - v) * b.h], depth: b.h, span: b.w }
      : { point: (u, v) => [b.x + v * b.w, b.y + (1 - u) * b.h], depth: b.w, span: b.h }
    this.hits = this.hits.filter((h) => now - h.t < 2600)
    const score = this.live || !state ? [] : scoreHits(segments, inst, now - 2600, now)
    const hits = [...score, ...this.hits].filter((h) => h.t <= now).sort((x, y) => x.t - y.t)
    drawGlyph(ctx, inst, projection, INK, hits, now)
    if (this.letters) this.drawKeys(this.letters, b)
  }

  /** The keyboard, laid at the foot of the instrument: each key where it plays. */
  private drawKeys(names: readonly string[], b: { x: number; y: number; w: number; h: number }): void {
    const { ctx, inst } = this
    const across = HORIZONTAL.has(inst.id)
    const places = placesOn(inst.cells)
    const apart = Math.min(...places.slice(1).map((u, i) => u - (places[i] as number))) * (across ? b.w : b.h)
    const r = Math.min(KEY, apart * 0.88) / 2
    // Too little room to read them, or a page still being laid out.
    if (r < 4) return
    ctx.font = `700 ${r * 1.1}px "Archivo Variable", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const [i, u] of places.entries()) {
      const [x, y] = across ? [b.x + u * b.w, b.y + b.h + KEY_STRIP / 2] : [b.x - KEY_STRIP / 2 - r / 2, b.y + (1 - u) * b.h]
      const down = this.pressed.has(i)
      ctx.fillStyle = down ? '#ffffff' : DEEP
      ctx.beginPath()
      ctx.roundRect(x - r, y - r, r * 2, r * 2, r * 0.45)
      ctx.fill()
      ctx.fillStyle = down ? DEEP : inst.color
      ctx.fillText(names[i] as string, x, y + r * 0.08)
    }
  }
}

const clamp = (v: number) => Math.max(0, Math.min(1, v))
