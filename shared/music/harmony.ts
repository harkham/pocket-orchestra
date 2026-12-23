import type { Instrument } from '../instruments'

export interface Chord {
  /** Start, in beats. */
  at: number
  /** Pitch classes (0 = C), root first. */
  pcs: readonly number[]
}

export function chordAt(harmony: readonly Chord[], beat: number): Chord {
  let lo = 0
  let hi = harmony.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if ((harmony[mid] as Chord).at <= beat) lo = mid
    else hi = mid - 1
  }
  return harmony[lo] as Chord
}

/** Every note of the chord within the range: whatever the hand does, it lands right. */
export function ladder(chord: Chord, [lo, hi]: readonly [number, number]): number[] {
  const out: number[] = []
  for (let m = lo; m <= hi; m++) if (chord.pcs.includes(m % 12)) out.push(m)
  return out
}

/** The note a finger plays at position 0..1, under the chord of the moment. */
export function pitchAt(inst: Instrument, chord: Chord, pos: number): number {
  const [lo, hi] = inst.range
  let steps = ladder(chord, inst.range)
  // A sparse chord sometimes gives fewer notes than there are bars: we spill over at the top.
  for (let top = hi + 1; steps.length < inst.cells; top++) steps = ladder(chord, [lo, top])
  const p = Math.max(0, Math.min(0.9999, pos))
  if (inst.cells === 0) return steps[Math.floor(p * steps.length)] as number
  // More notes than bars: we pick every second or third one, to cover the whole range.
  const cell = Math.floor(p * inst.cells)
  return steps[Math.round((cell * (steps.length - 1)) / (inst.cells - 1))] as number
}

/** Position 0..1 of a note on the instrument, to draw it where it is played. */
export function positionOf(inst: Instrument, midi: number): number {
  const [lo, hi] = inst.range
  return Math.max(0.02, Math.min(0.98, (midi - lo + 0.5) / (hi - lo + 1)))
}
