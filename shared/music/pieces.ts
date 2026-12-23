import { INSTRUMENTS, type InstrumentId } from '../instruments'
import type { Chord } from './harmony'
import { midiOf, type Note, phrase } from './notation'

export type PieceId = 'canon' | 'mountain-king' | 'gymnopedie'

export interface Piece {
  id: PieceId
  composer: string
  bpm: number
  beatsPerBar: number
  /** Total length in beats; the piece loops. */
  length: number
  harmony: readonly Chord[]
  parts: Readonly<Record<InstrumentId, readonly Note[]>>
}

type Parts = Record<InstrumentId, Note[]>

const emptyParts = (): Parts => Object.fromEntries(INSTRUMENTS.map((i) => [i.id, [] as Note[]])) as Parts

const pcs = (names: string) => names.split(' ').map((n) => midiOf(`${n}4`) % 12)

function finish(piece: Omit<Piece, 'parts'>, parts: Parts): Piece {
  for (const part of Object.values(parts)) part.sort((a, b) => a.at - b.at || a.midi - b.midi)
  return { ...piece, parts }
}

/**
 * Pachelbel, Canon in D. Eight cycles of the ground bass; the flute follows the violins one cycle behind,
 * note for note, as in the original.
 */
function canon(): Piece {
  const CYCLE = 16
  const CYCLES = 8
  const chords = ['D F# A', 'A C# E', 'B D F#', 'F# A C#', 'G B D', 'D F# A', 'G B D', 'A C# E'].map(pcs)
  const parts = emptyParts()

  const theme = 'F#5:2 E5 D5 C#5 B4 A4 B4 C#5'
  const answer = 'D5:2 C#5 B4 A4 G4 F#4 G4 E4'
  const eighths =
    'D5:.5 C#5 D5 D4 C#4 A4 E4 F#4 | D4 D5 C#5 B4 C#5 F#5 A5 B5 | G5 F#5 E5 G5 F#5 E5 D5 C#5 | B4 A4 G4 F#4 E4 G4 F#4 E4'
  const run =
    'A5:.5 F#5:.25 G5 A5:.5 F#5:.25 G5 A5 A4 B4 C#5 D5 E5 F#5 G5 | ' +
    'F#5:.5 D5:.25 E5 F#5:.5 F#4:.25 G4 A4 B4 A4 G4 A4 F#4 G4 A4 | ' +
    'G4:.5 B4:.25 A4 G4:.5 F#4:.25 E4 F#4 E4 D4 E4 F#4 G4 A4 B4 | ' +
    'G4:.5 B4:.25 A4 B4:.5 C#5:.25 D5 A4 B4 C#5 D5 E5 F#5 G5 A5'
  const song = 'F#5:1 F#5:.5 G5 E5:1.5 D5:.5 | D5:1 D5:.5 E5 C#5:1.5 B4:.5 | B4:1 B4:.5 C#5 A4:1 D5 | B4:1 G5 E5 A4:.5 C#5'
  const voice: [string, number][] = [
    [theme, 0.5],
    [answer, 0.55],
    [eighths, 0.6],
    [run, 0.62],
    [song, 0.7],
    [run, 0.68],
    [theme, 0.8],
  ]
  voice.forEach(([text, vel], i) => {
    parts.violin.push(...phrase(text, (i + 1) * CYCLE, { vel }))
    if (i + 2 < CYCLES) parts.flute.push(...phrase(text, (i + 2) * CYCLE, { vel: vel - 0.05 }))
  })

  const ground = 'D3:2 A2 B2 F#2 G2 D3 G2 A2'
  const walking = 'D3:1 F#3 A2 E3 B2 D3 F#2 C#3 G2 B2 D3 A2 G2 D3 A2 E3'
  const roots = chords.map((c) => c[0] as number)
  for (let c = 0; c < CYCLES; c++) {
    const at = c * CYCLE
    const build = c / (CYCLES - 1)
    parts.cello.push(...phrase(c === 2 || c === 3 || c === 5 ? walking : ground, at, { vel: 0.5 + build * 0.25 }))
    parts.bass.push(...phrase('D2:2 A1 B1 F#1 G1 D2 G1 A1', at, { vel: 0.6 + build * 0.2 }))
    chords.forEach((chord, i) => {
      const t = at + i * 2
      const root = roots[i] as number
      const third = chord[1] as number
      const fifth = chord[2] as number
      const up = (pc: number, from: number) => from + ((pc - from + 120) % 12)

      // Harp: broken chords, then two octaves as the orchestra fills out.
      const base = up(root, 42)
      const f = up(fifth, base)
      const o = base + 12
      const th = up(third, o)
      const f2 = up(fifth, th)
      const arp = c < 3 ? [base, f, o, th] : [base, f, o, th, f2, th, o, f]
      arp.forEach((midi, k) => {
        parts.harp.push({ at: t + (k * 2) / arp.length, dur: 1.5, midi, vel: k === 0 ? 0.62 : 0.46 })
      })

      if (c >= 2) {
        const a = up(root, 57)
        const b = up(third, a)
        const d = up(fifth, b)
        const pattern = c >= 4 ? [a, d, b, d, a, d, b, d] : [null, b, null, d]
        pattern.forEach((midi, k) => {
          if (midi !== null)
            parts.marimba.push({ at: t + (k * 2) / pattern.length, dur: 0.4, midi, vel: k % 4 === 0 ? 0.55 : 0.4 })
        })
      }

      if (c === 1 || c === 2) parts.glockenspiel.push({ at: t, dur: 2, midi: up(third, 84), vel: 0.4 })
      if (c >= 4) {
        const bells = [up(fifth, 84), up(third, 84), up(root, 84), up(third, 84)]
        bells.forEach((midi, k) => {
          if (c % 2 === 0 || k % 2 === 0)
            parts.glockenspiel.push({ at: t + k * 0.5, dur: 0.5, midi, vel: k === 0 ? 0.5 : 0.36 })
        })
      }

      if (c >= 3) {
        // D and A are enough: each belongs to every chord it sounds in.
        const drum = [1, 3, 7].includes(i) ? 45 : 50
        parts.timpani.push({ at: t, dur: 1, midi: drum, vel: 0.5 + build * 0.3 })
        if (i === 7)
          for (let k = 2; k < 8; k++) parts.timpani.push({ at: t + k / 4, dur: 0.25, midi: 45, vel: 0.25 + k * 0.05 })
      }
    })
    if (c >= 3) {
      parts.horn.push(...phrase(c % 2 ? theme : answer, at, { vel: 0.4 + build * 0.3, shift: -12 }))
    } else if (c > 0) {
      parts.horn.push(...phrase('F#4:4 F#4 G4 G4:2 E4', at, { vel: 0.34 }))
    }
  }

  const harmony = Array.from({ length: CYCLES * 8 }, (_, i) => ({ at: i * 2, pcs: chords[i % 8] as number[] }))
  return finish(
    {
      id: 'canon',
      composer: 'Johann Pachelbel',
      bpm: 88,
      beatsPerBar: 4,
      length: CYCLE * CYCLES,
      harmony,
    },
    parts,
  )
}

/** Grieg, In the Hall of the Mountain King: the same theme, with more and more players. */
function mountainKing(): Piece {
  const parts = emptyParts()
  const PHRASE = 16
  const a =
    'B2:.5! C#3 D3 E3 F#3 D3 F#3:1! | F3:.5 C#3 F3:1! E3:.5 C3 E3:1! | B2:.5! C#3 D3 E3 F#3 D3 F#3 B3 | A3 F#3 D3 F#3 A3:2!'
  const b =
    'F#3:.5! G#3 A#3 B3 C#4 A#3 C#4:1! | D4:.5 A#3 D4:1! C#4:.5 A#3 C#4:1! | F#3:.5! G#3 A#3 B3 C#4 A#3 C#4:1! | D4:.5 A#3 D4:1! C#4:2!'
  const chordsA: [number, string][] = [
    [0, 'B D F#'],
    [4, 'C# F G#'],
    [6, 'C E G'],
    [8, 'B D F#'],
    [12, 'D F# A'],
  ]
  const chordsB: [number, string][] = [
    [0, 'F# A# C#'],
    [4, 'D F# A#'],
    [6, 'F# A# C#'],
    [12, 'D F# A#'],
    [14, 'F# A# C#'],
  ]
  const form = [a, a, b, b, a, a]
  const harmony: Chord[] = []
  form.forEach((theme, i) => {
    const at = i * PHRASE
    const level = 0.36 + i * 0.09
    const chords = theme === a ? chordsA : chordsB
    for (const [t, names] of chords) harmony.push({ at: at + t, pcs: pcs(names) })
    const tune = (id: InstrumentId, shift: number, vel = level) => parts[id].push(...phrase(theme, at, { vel, shift }))

    if (i === 0) tune('bass', -12, 0.62)
    if (i === 1) tune('cello', 0)
    if (i === 2) {
      tune('cello', 0)
      tune('marimba', 12)
    }
    if (i === 3) {
      tune('violin', 12)
      tune('marimba', 12)
      tune('flute', 24, 0.45)
    }
    if (i === 4) {
      tune('violin', 24)
      tune('cello', 12)
      tune('flute', 36, 0.55)
      tune('marimba', 12)
    }
    if (i === 5) {
      tune('violin', 24, 0.9)
      tune('cello', 12, 0.9)
      tune('flute', 36, 0.7)
      tune('marimba', 24, 0.7)
      tune('horn', 12, 0.75)
    }

    chords.forEach(([t, names], k) => {
      const [root = 0, third = 0, fifth = 0] = pcs(names)
      const until = chords[k + 1]?.[0] ?? PHRASE
      for (let x = t; x < until; x++) {
        const beat = at + x
        const strong = x % 2 === 0
        const up = (pc: number, from: number) => from + ((pc - from + 120) % 12)
        if (i > 0) parts.bass.push({ at: beat, dur: 0.5, midi: up(strong ? root : fifth, 30), vel: strong ? 0.75 : 0.55 })
        if (i < 2) parts.marimba.push({ at: beat + 0.5, dur: 0.3, midi: up(strong ? third : fifth, 54), vel: 0.3 })
        if (i >= 1) {
          const low = up(root, 54)
          const line = [low, up(third, low), up(fifth, low), low + 12]
          const n = i >= 4 ? 4 : 2
          for (let s = 0; s < n; s++) {
            const step = i >= 4 ? s : x % 2 === 0 ? s : 3 - s
            parts.harp.push({ at: beat + s / n, dur: 0.6, midi: line[step] as number, vel: 0.35 + i * 0.05 })
          }
        }
        if (i >= 2 && i < 5 && strong) {
          parts.horn.push({ at: beat, dur: 0.5, midi: up(fifth, 52), vel: level })
          parts.horn.push({ at: beat, dur: 0.5, midi: up(root, 52), vel: level })
        }
        if (i >= 3)
          parts.glockenspiel.push({ at: beat + (i >= 5 ? 0 : 0.5), dur: 0.5, midi: up(strong ? root : third, 86), vel: 0.4 })
        if (i >= 5) parts.glockenspiel.push({ at: beat + 0.5, dur: 0.5, midi: up(fifth, 86), vel: 0.4 })
        // The timpani only have B and F sharp: they fall silent when the harmony wanders off.
        const drum = [root, third, fifth].includes(11) ? 47 : [root, third, fifth].includes(6) ? 42 : null
        if (drum !== null && (i >= 4 || (i >= 2 && strong))) {
          parts.timpani.push({ at: beat, dur: 0.5, midi: drum, vel: strong ? level + 0.1 : level - 0.1 })
          if (i === 5) parts.timpani.push({ at: beat + 0.5, dur: 0.5, midi: drum, vel: 0.5 })
        }
      }
    })
  })

  // Coda: the orchestral hits.
  const coda = form.length * PHRASE
  harmony.push({ at: coda, pcs: pcs('B D F#') })
  const hits = [0, 1, 4, 5, 8, 9, 10, 11, 12]
  const chord: [InstrumentId, string][] = [
    ['violin', 'B4+F#5'],
    ['cello', 'B2+D3'],
    ['bass', 'B1'],
    ['harp', 'B2+F#3+D4+B4'],
    ['flute', 'B5'],
    ['horn', 'D4+F#4'],
    ['marimba', 'B3+D4'],
    ['glockenspiel', 'B6'],
    ['timpani', 'B2'],
  ]
  for (const h of hits) {
    const last = h === 12
    for (const [id, notes] of chord) parts[id].push(...phrase(`${notes}:${last ? 2.5 : 0.5}`, coda + h, { vel: 0.95 }))
  }
  for (let k = 0; k < 12; k++) parts.timpani.push({ at: coda + 12.25 + k * 0.2, dur: 0.2, midi: 47, vel: 0.75 - k * 0.045 })

  return finish(
    {
      id: 'mountain-king',
      composer: 'Edvard Grieg',
      bpm: 126,
      beatsPerBar: 4,
      length: coda + 16,
      harmony,
    },
    parts,
  )
}

/** Satie, first Gymnopédie: two chords swaying, a melody that takes its time. */
function gymnopedie(): Piece {
  const BARS = 24
  const parts = emptyParts()
  const G = pcs('G B D F#')
  const D = pcs('D F# A C#')
  const harmony: Chord[] = []
  for (let bar = 0; bar < BARS; bar++) {
    const at = bar * 3
    const first = bar % 2 === 0
    harmony.push({ at, pcs: first ? G : D })
    parts.bass.push(...phrase(first ? 'G1:3' : 'D2:3', at, { vel: 0.55 }))
    parts.harp.push(...phrase(first ? '-:1 B3:.5 D4 F#4:1' : '-:1 A3:.5 C#4 F#4:1', at, { vel: 0.42 }))
    if (bar >= 2) parts.horn.push(...phrase(first ? '-:1 D4:2' : '-:1 C#4:2', at, { vel: 0.28 }))
    if (bar >= 4) parts.marimba.push(...phrase(first ? '-:1 F#4+B4:2' : '-:1 F#4+A4:2', at, { vel: 0.3 }))
    if (bar % 4 === 0 && bar >= 4) parts.timpani.push(...phrase('D3:3', at, { vel: 0.26 }))
  }
  const melody = '-:1 F#5 A5 | G5 F#5 C#5 | B4 C#5 D5 | A4:3'
  parts.flute.push(...phrase(`${melody} F#4:9`, 4 * 3, { vel: 0.6 }))
  parts.violin.push(...phrase(`${melody} C#5:3 F#5:8`, 12 * 3, { vel: 0.55 }))
  parts.flute.push(...phrase('F#5:6 D5:3 F#5:3', 20 * 3, { vel: 0.4 }))
  parts.cello.push(...phrase('D3:6 | B2:3 A2 D3:6 | B2:3 A2:3 G2 A2 | D3:6 F#3 D3:3 A2 | B2:3 F#3 D3:6', 2 * 3, { vel: 0.42 }))
  parts.glockenspiel.push(...phrase('F#6:3 - - A6 - F#6 - -', 8 * 3, { vel: 0.3 }))
  parts.glockenspiel.push(...phrase('-:1 F#6 A6 G6:1 F#6 C#6 | B5:1 C#6 D6 A5:3', 12 * 3, { vel: 0.26 }))
  parts.glockenspiel.push(...phrase('F#6:6 D6', 20 * 3, { vel: 0.26 }))

  return finish(
    {
      id: 'gymnopedie',
      composer: 'Erik Satie',
      bpm: 80,
      beatsPerBar: 3,
      length: BARS * 3,
      harmony,
    },
    parts,
  )
}

export const PIECES: readonly Piece[] = [canon(), mountainKing(), gymnopedie()]

export const isPiece = (id: unknown): id is PieceId => PIECES.some((p) => p.id === id)

export function piece(id: PieceId): Piece {
  return PIECES.find((p) => p.id === id) ?? (PIECES[0] as Piece)
}
