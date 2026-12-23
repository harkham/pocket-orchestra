import { INSTRUMENTS, type InstrumentId } from '../../shared/instruments'
import type { Projection } from './glyphs'

/** A place on the stage: a piece of a ring around the podium. */
export interface Place {
  a0: number
  a1: number
  r0: number
  r1: number
  /** Free height under the place to write a name, when the section has several rows. */
  under?: number
}

export interface Hall {
  cx: number
  cy: number
  /** Radius of the last row. */
  r: number
  /** Radius of the podium, at the center. */
  podium: number
  /** Opening of the fan. */
  from: number
  to: number
  portrait: boolean
}

/** The space the rest of the page needs above and below the hall. */
export interface Frame {
  portrait: boolean
  top: number
  bottom: number
}

/** Share of the arc for each section, from left to right as the conductor sees it, row by row. */
const PLAN: readonly (readonly [InstrumentId, number][])[] = [
  [
    ['violin', 1.3],
    ['cello', 1],
  ],
  [
    ['harp', 1.15],
    ['flute', 0.9],
    ['bass', 1],
  ],
  [
    ['glockenspiel', 0.85],
    ['marimba', 1],
    ['horn', 0.95],
    ['timpani', 1.05],
  ],
]
/** Start and end of each row, as a fraction of the hall's radius. */
const ROWS = [
  [0.35, 0.51],
  [0.575, 0.755],
  [0.82, 1],
] as const
const GAP = 0.05

export function hallFor(width: number, height: number, { portrait, top, bottom }: Frame): Hall {
  if (!portrait) {
    // Landscape: the orchestra in a half circle above the podium.
    const cy = height - Math.max(bottom, height * 0.2)
    const r = Math.min(cy - top, width * 0.47)
    return { cx: width / 2, cy, r, podium: r * 0.262, from: Math.PI, to: Math.PI * 2, portrait }
  }
  // Portrait: the fan turns to the right and wraps around the podium as far as the width allows.
  const room = height - top - bottom
  const r = Math.min(width * 0.72, room / 2)
  const margin = 12
  const cx = Math.max(r * 0.262 + margin, width - r - margin)
  const open = Math.PI / 2 + Math.asin(Math.min(0.75, (cx - margin) / r))
  return { cx, cy: top + room / 2, r, podium: r * 0.262, from: -open, to: open, portrait }
}

/** The arc set aside for an instrument. */
export function sectionOf(hall: Hall, id: InstrumentId): Place {
  const row = INSTRUMENTS.find((i) => i.id === id)?.row ?? 0
  const plan = PLAN[row] as (typeof PLAN)[number]
  const total = plan.reduce((s, [, w]) => s + w, 0)
  const arc = hall.to - hall.from
  const [r0, r1] = ROWS[row] as (typeof ROWS)[number]
  let a = hall.from
  for (const [other, weight] of plan) {
    const size = (arc * weight) / total
    if (other === id) {
      const gap = (GAP * 0.62) / (r0 + r1)
      return { a0: a + gap, a1: a + size - gap, r0: r0 * hall.r, r1: r1 * hall.r }
    }
    a += size
  }
  throw new Error(`No place planned for ${id}`)
}

/** Shares a section between `n` musicians, on several rows if the arc gets too narrow. */
export function split(section: Place, n: number): Place[] {
  if (n <= 1) return [section]
  const depth = section.r1 - section.r0
  const length = (section.a1 - section.a0) * ((section.r0 + section.r1) / 2)
  let rows = 1
  while (rows < 4 && length / Math.ceil(n / rows) < (depth / rows) * 1.15) rows++
  const out: Place[] = []
  const rowGap = (depth * 0.34) / rows
  const height = (depth - rowGap * (rows - 1)) / rows
  for (let row = 0, left = n; row < rows; row++) {
    const count = Math.ceil(left / (rows - row))
    left -= count
    const r0 = section.r0 + row * (height + rowGap)
    const gap = Math.min((depth * 0.1) / r0, (section.a1 - section.a0) * 0.12)
    const width = (section.a1 - section.a0 - gap * (count - 1)) / count
    for (let i = 0; i < count; i++) {
      const a0 = section.a0 + i * (width + gap)
      out.push({ a0, a1: a0 + width, r0, r1: r0 + height, ...(rows > 1 && { under: rowGap }) })
    }
  }
  return out
}

/**
 * Tells which place each musician gets when a section rearranges itself: the one closest to where they
 * were, so that nobody walks across the others. Newcomers (`null`) take the places that are left.
 */
export function reseat(from: readonly (Place | null)[], places: readonly Place[]): number[] {
  const middle = ({ a0, a1, r0, r1 }: Place): [number, number] => {
    const r = (r0 + r1) / 2
    return [r * Math.cos((a0 + a1) / 2), r * Math.sin((a0 + a1) / 2)]
  }
  const moves = from.flatMap((old, who) => {
    if (!old) return []
    const [x, y] = middle(old)
    return places.map((place, seat) => {
      const [px, py] = middle(place)
      return { who, seat, far: Math.hypot(px - x, py - y) }
    })
  })
  const seats: number[] = from.map(() => -1)
  const free = new Set(places.keys())
  for (const { who, seat } of moves.sort((a, b) => a.far - b.far)) {
    if (seats[who] === -1 && free.delete(seat)) seats[who] = seat
  }
  const left = [...free]
  return seats.map((seat) => (seat === -1 ? (left.shift() as number) : seat))
}

/** The sign follows the arc: pitch runs along the angle. The double bass stretches its strings into arcs instead. */
export function onArc(hall: Hall, place: Place, swapped: boolean): Projection {
  const arc = place.a1 - place.a0
  const depth = place.r1 - place.r0
  const length = arc * ((place.r0 + place.r1) / 2)
  const at = (along: number, across: number) => {
    const a = place.a0 + arc * along
    const r = place.r0 + depth * across
    return [hall.cx + Math.cos(a) * r, hall.cy + Math.sin(a) * r] as const
  }
  return swapped
    ? { point: (u, v) => at(v, u), depth: length, span: depth }
    : { point: (u, v) => at(u, v), depth, span: length }
}

/** Which instrument does this point of the screen belong to? */
export function instrumentAt(hall: Hall, x: number, y: number): InstrumentId | null {
  const r = Math.hypot(x - hall.cx, y - hall.cy)
  let a = Math.atan2(y - hall.cy, x - hall.cx)
  if (a < hall.from) a += Math.PI * 2
  const margin = hall.r * 0.03
  for (const { id } of INSTRUMENTS) {
    const s = sectionOf(hall, id)
    if (r >= s.r0 - margin && r <= s.r1 + margin && a >= s.a0 && a <= s.a1) return id
  }
  return null
}
