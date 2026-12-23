export type InstrumentId = 'violin' | 'cello' | 'bass' | 'harp' | 'flute' | 'horn' | 'marimba' | 'glockenspiel' | 'timpani'

/** How the hand makes the sound. */
export type Gesture =
  /** Held sound; the speed of the gesture makes the dynamics. */
  | 'bow'
  /** Held sound; the position makes the dynamics. */
  | 'breath'
  /** Held sound that swells for as long as the finger stays down. */
  | 'swell'
  /** Every string crossed rings. */
  | 'strum'
  /** A strike that snaps to the beat, repeated for as long as the finger stays down. */
  | 'strike'

export interface Instrument {
  id: InstrumentId
  gesture: Gesture
  color: string
  /** Row in the hall, from 0 (front) to 2 (back). */
  row: 0 | 1 | 2
  /** MIDI range, for the score as for the fingers. */
  range: readonly [number, number]
  /** How many strings, bars or drums; 0 for an instrument of continuous pitch. */
  cells: number
  /** How often a held strike repeats, in beats. */
  every: number
  /** Balance within the ensemble, on the stage screen. */
  gain: number
  /** Level when the instrument is alone on a phone, set by measurement so that all of them can be heard. */
  solo: number
}

export const INSTRUMENTS: readonly Instrument[] = [
  {
    id: 'violin',
    gesture: 'bow',
    color: '#ff8a3d',
    row: 0,
    range: [62, 86],
    cells: 0,
    every: 0,
    gain: 0.95,
    solo: 3.2,
  },
  {
    id: 'cello',
    gesture: 'bow',
    color: '#f2596b',
    row: 0,
    range: [38, 64],
    cells: 0,
    every: 0,
    gain: 0.66,
    solo: 1.7,
  },
  {
    id: 'harp',
    gesture: 'strum',
    color: '#ffc4d4',
    row: 1,
    range: [42, 86],
    cells: 14,
    every: 0,
    gain: 0.34,
    solo: 1.1,
  },
  {
    id: 'flute',
    gesture: 'breath',
    color: '#9bd8f5',
    row: 1,
    range: [62, 91],
    cells: 0,
    every: 0,
    gain: 0.95,
    solo: 2.4,
  },
  {
    id: 'bass',
    gesture: 'strike',
    color: '#c98bdb',
    row: 1,
    range: [28, 50],
    cells: 4,
    every: 1,
    gain: 0.76,
    solo: 1.9,
  },
  {
    id: 'glockenspiel',
    gesture: 'strike',
    color: '#f6f0ff',
    row: 2,
    range: [79, 103],
    cells: 10,
    every: 0.5,
    gain: 0.5,
    solo: 2.4,
  },
  {
    id: 'marimba',
    gesture: 'strike',
    color: '#7fdcb6',
    row: 2,
    range: [52, 84],
    cells: 9,
    every: 0.25,
    gain: 0.55,
    solo: 1.8,
  },
  {
    id: 'horn',
    gesture: 'swell',
    color: '#ffd23f',
    row: 2,
    range: [48, 72],
    cells: 0,
    every: 0,
    gain: 0.85,
    solo: 2.8,
  },
  {
    id: 'timpani',
    gesture: 'strike',
    color: '#8fa8ff',
    row: 2,
    range: [41, 55],
    cells: 4,
    every: 0.25,
    gain: 0.85,
    solo: 1.9,
  },
]

const BY_ID = new Map(INSTRUMENTS.map((i) => [i.id, i]))

export const isInstrument = (id: unknown): id is InstrumentId => BY_ID.has(id as InstrumentId)

export function instrument(id: InstrumentId): Instrument {
  const found = BY_ID.get(id)
  if (!found) throw new Error(`Unknown instrument: ${id}`)
  return found
}

/** Order in which seats are given: first, whatever sounds good on a phone speaker. */
export const CASTING: readonly InstrumentId[] = [
  'harp',
  'violin',
  'marimba',
  'flute',
  'timpani',
  'horn',
  'cello',
  'glockenspiel',
  'bass',
]
