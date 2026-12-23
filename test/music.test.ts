import { describe, expect, it } from 'vitest'
import { INSTRUMENTS } from '../shared/instruments'
import { chordAt, ladder, pitchAt } from '../shared/music/harmony'
import { lengthOf, midiOf, phrase } from '../shared/music/notation'
import { PIECES } from '../shared/music/pieces'

describe('notation', () => {
  it('reads pitches, lengths, rests, chords and accents', () => {
    expect(midiOf('A4')).toBe(69)
    expect(midiOf('C#2')).toBe(37)
    expect(phrase('D4:2 - E4+G4:.5!', 10, { vel: 0.5 })).toEqual([
      { at: 10, dur: 2, midi: 62, vel: 0.5 },
      { at: 14, dur: 0.5, midi: 64, vel: 0.75 },
      { at: 14, dur: 0.5, midi: 67, vel: 0.75 },
    ])
    expect(lengthOf('D4:2 - E4+G4:.5!')).toBe(4.5)
  })

  it('refuses a typo', () => {
    expect(() => phrase('H4', 0)).toThrow()
    expect(() => phrase('D4:x', 0)).toThrow()
  })
})

describe.each(PIECES)('$id', (piece) => {
  const all = Object.entries(piece.parts).flatMap(([id, notes]) => notes.map((n) => ({ id, ...n })))

  it('gives every instrument a part, within the bounds of the piece', () => {
    for (const inst of INSTRUMENTS) expect(piece.parts[inst.id].length, inst.id).toBeGreaterThan(3)
    for (const n of all) {
      expect(n.at).toBeGreaterThanOrEqual(0)
      expect(n.at + n.dur, `${n.id} at ${n.at}`).toBeLessThanOrEqual(piece.length + 1.5)
      expect(n.vel).toBeGreaterThan(0)
      expect(n.vel).toBeLessThanOrEqual(1)
    }
    expect(piece.length % piece.beatsPerBar).toBe(0)
  })

  it('is in harmony: nearly all the notes held on a strong beat belong to the chord', () => {
    const strong = all.filter((n) => n.at % piece.beatsPerBar === 0 && n.dur >= 0.5)
    const wrong = strong.filter((n) => !chordAt(piece.harmony, n.at).pcs.includes(n.midi % 12))
    // What remains are written appoggiaturas, such as Satie's G over D major.
    expect(wrong.length / strong.length, JSON.stringify(wrong.slice(0, 5))).toBeLessThan(0.08)
  })

  it('never lets the accompaniment leave the harmony', () => {
    const wrong = all.filter(
      (n) => ['harp', 'bass', 'timpani'].includes(n.id) && !chordAt(piece.harmony, n.at).pcs.includes(n.midi % 12),
    )
    const outside = piece.id === 'mountain-king' ? wrong.filter((n) => n.id !== 'bass' || n.at >= 16) : wrong
    expect(outside.slice(0, 5)).toEqual([])
  })
})

describe('free play', () => {
  it('turns any finger position into a note of the chord, in order of pitch', () => {
    for (const piece of PIECES) {
      for (const chord of piece.harmony) {
        for (const inst of INSTRUMENTS) {
          expect(ladder(chord, inst.range).length, `${inst.id} ${chord.pcs}`).toBeGreaterThan(1)
          const heard = Array.from({ length: 101 }, (_, p) => pitchAt(inst, chord, p / 100))
          expect(chord.pcs, `${inst.id} ${chord.pcs}`).toEqual(expect.arrayContaining(heard.map((midi) => midi % 12)))
          expect(heard, `${inst.id} ${chord.pcs}`).toEqual([...heard].sort((a, b) => a - b))
        }
      }
    }
  })
})
