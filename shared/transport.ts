import { type PieceId, piece } from './music/pieces'

/**
 * Musical time is a chain of segments: from instant `t` (on the room's clock, in ms), the piece is at beat
 * `beat` and moves at `bpm`. When stopped, `bpm` is 0. Every change is dated in the future, so that all
 * devices apply it at the same instant.
 */
export interface Segment {
  t: number
  beat: number
  bpm: number
  piece: PieceId
}

/** Head start given to the network, so that a change arrives everywhere before it takes effect. */
export const LEAD_MS = 450
export const BPM_MIN = 40
export const BPM_MAX = 200

export function segmentAt(segments: readonly Segment[], t: number): Segment {
  for (let i = segments.length - 1; i > 0; i--) {
    const s = segments[i] as Segment
    if (s.t <= t) return s
  }
  return segments[0] as Segment
}

export function beatAt(segments: readonly Segment[], t: number): number {
  const s = segmentAt(segments, t)
  return s.beat + (Math.max(0, t - s.t) * s.bpm) / 60000
}

/** End of a segment: the start of the next one. */
export function endOf(segments: readonly Segment[], s: Segment): number {
  const next = segments[segments.indexOf(s) + 1]
  return next ? next.t : Number.POSITIVE_INFINITY
}

export function timeOfBeat(s: Segment, beat: number): number {
  return s.bpm === 0 ? Number.POSITIVE_INFINITY : s.t + ((beat - s.beat) * 60000) / s.bpm
}

/** Adds a segment and forgets those that no longer serve. */
function push(segments: readonly Segment[], next: Segment, now: number): Segment[] {
  const kept = segments.filter((s) => s.t < next.t)
  const current = segmentAt(kept.length ? kept : segments, now)
  return [...kept.filter((s) => s.t >= current.t), next]
}

export function start(segments: readonly Segment[], now: number, bpm: number): Segment[] {
  const at = now + LEAD_MS
  const s = segmentAt(segments, at)
  if (s.bpm > 0) return [...segments]
  // We start again from the top of the interrupted bar.
  const { beatsPerBar } = piece(s.piece)
  const beat = Math.floor(s.beat / beatsPerBar + 1e-6) * beatsPerBar
  return push(segments, { t: at, beat, bpm, piece: s.piece }, now)
}

export function stop(segments: readonly Segment[], now: number): Segment[] {
  const at = now + LEAD_MS
  const s = segmentAt(segments, at)
  if (s.bpm === 0) return [...segments]
  return push(segments, { t: at, beat: beatAt(segments, at), bpm: 0, piece: s.piece }, now)
}

export function retime(segments: readonly Segment[], now: number, bpm: number): Segment[] {
  const at = now + LEAD_MS
  const s = segmentAt(segments, at)
  if (s.bpm === 0) return [...segments]
  return push(segments, { t: at, beat: beatAt(segments, at), bpm, piece: s.piece }, now)
}

/** Changes piece on the next bar line. */
export function changePiece(segments: readonly Segment[], now: number, id: PieceId): Segment[] {
  const at = now + LEAD_MS
  const s = segmentAt(segments, at)
  if (s.bpm === 0) return push(segments, { t: at, beat: 0, bpm: 0, piece: id }, now)
  const { beatsPerBar } = piece(s.piece)
  const bar = Math.ceil(beatAt(segments, at) / beatsPerBar) * beatsPerBar
  return push(segments, { t: timeOfBeat(s, bar), beat: 0, bpm: piece(id).bpm, piece: id }, now)
}
