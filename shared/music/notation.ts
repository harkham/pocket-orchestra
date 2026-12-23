export interface Note {
  /** Position in beats from the start of the piece. */
  at: number
  /** Length in beats. */
  dur: number
  midi: number
  /** Dynamics from 0 to 1. */
  vel: number
}

const PITCH: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

export function midiOf(name: string): number {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name)
  if (!m) throw new Error(`Unreadable note: “${name}”`)
  const [, letter = 'C', accidental, octave = '4'] = m
  return (Number(octave) + 1) * 12 + (PITCH[letter] ?? 0) + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0)
}

export interface PhraseOptions {
  vel?: number
  /** Transposition in semitones. */
  shift?: number
}

/**
 * Reads a phrase written as “F#5:2 E5 - D4+A4:1!”:
 * `:` sets the length until further notice, `+` stacks notes, `-` rests, `!` accents.
 */
export function phrase(text: string, at: number, { vel = 0.6, shift = 0 }: PhraseOptions = {}): Note[] {
  const notes: Note[] = []
  let cursor = at
  let dur = 1
  for (const token of text.split(/\s+/)) {
    if (!token || token === '|') continue
    const m = /^([^:!]+)(?::([\d.]+))?(!)?$/.exec(token)
    if (!m) throw new Error(`Unreadable phrase: “${token}”`)
    const [, pitches = '-', length, accent] = m
    if (length) dur = Number(length)
    if (pitches !== '-') {
      for (const p of pitches.split('+')) {
        notes.push({ at: cursor, dur, midi: midiOf(p) + shift, vel: Math.min(1, vel + (accent ? 0.25 : 0)) })
      }
    }
    cursor += dur
  }
  return notes
}

/** Length of a phrase, rests included. */
export function lengthOf(text: string): number {
  let total = 0
  let dur = 1
  for (const token of text.split(/\s+/)) {
    if (!token || token === '|') continue
    const m = /:([\d.]+)/.exec(token)
    if (m) dur = Number(m[1])
    total += dur
  }
  return total
}
