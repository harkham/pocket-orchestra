import type { Instrument } from '../../shared/instruments'
import { positionOf } from '../../shared/music/harmony'
import type { Note } from '../../shared/music/notation'
import { piece } from '../../shared/music/pieces'
import { beatAt, endOf, type Segment, timeOfBeat } from '../../shared/transport'
import { firstAt } from '../audio/performer'
import type { Hit } from './glyphs'

/** Moves a pitch to the center of its string or bar. */
export function snap(inst: Instrument, pos: number): number {
  if (inst.cells === 0) return pos
  return (Math.min(inst.cells - 1, Math.floor(pos * inst.cells)) + 0.5) / inst.cells
}

/** The notes of the score heard between two instants of the room, ready to draw. */
export function scoreHits(segments: readonly Segment[], inst: Instrument, from: number, to: number): Hit[] {
  const out: Hit[] = []
  for (const s of segments) {
    const end = endOf(segments, s)
    if (s.bpm === 0 || end < from || s.t > to) continue
    const { length, parts } = piece(s.piece)
    const notes = parts[inst.id]
    const b0 = beatAt([s], Math.max(from, s.t))
    const b1 = beatAt([s], Math.min(to, end))
    for (let loop = Math.floor(b0 / length); loop * length < b1; loop++) {
      const base = loop * length
      for (let k = firstAt(notes, b0 - base); k < notes.length; k++) {
        const n = notes[k] as Note
        if (base + n.at >= b1) break
        const t = timeOfBeat(s, base + n.at)
        out.push({ pos: snap(inst, positionOf(inst, n.midi)), vel: n.vel, t, ms: Math.min((n.dur * 60000) / s.bpm, end - t) })
      }
    }
  }
  return out
}
