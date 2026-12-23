import { type InstrumentId, isInstrument } from './instruments'
import { isPiece, type PieceId } from './music/pieces'
import { isNickname } from './names'
import { BPM_MAX, BPM_MIN, type Segment } from './transport'

export const PROTOCOL = 1
export const MAX_PLAYERS = 120
/** A message longer than this does not come from us. */
export const MAX_MESSAGE = 4096

export type Role = 'host' | 'player'

/** A musician's gesture, for drawing: position 0..1, dynamics 0..1, length in ms. */
export type Stroke = readonly [pos: number, vel: number, ms: number]

export interface Musician {
  id: string
  name: string
  instrument: InstrumentId
  /** The device holds its chair; if not, the stage screen plays in its stead. */
  ready: boolean
  /** The musician has taken over; if not, the device plays the score. */
  live: boolean
  /** Tuning correction, in ms. */
  trim: number
  /** Best round trip and clock uncertainty, in ms. */
  rtt: number
  err: number
}

export interface RoomState {
  segments: Segment[]
  /** Chosen tempo, kept through pauses. */
  bpm: number
  /** Overall dynamics, from 0 (pianissimo) to 1 (fortissimo). */
  dynamics: number
}

export type ClientMessage =
  | {
      t: 'hello'
      v: number
      role: Role
      id: string
      key?: string
      want?: InstrumentId
      name?: string
      ready?: boolean
      trim?: number
    }
  | { t: 'ping'; c: number }
  /** The sound is unlocked and the screen visible: the phone can hold its chair. */
  | { t: 'ready'; on: boolean }
  | { t: 'swap'; instrument: InstrumentId }
  | { t: 'live'; on: boolean }
  | { t: 'strokes'; s: Stroke[] }
  | { t: 'clock'; rtt: number; err: number }
  // For the podium only:
  | { t: 'start' }
  | { t: 'stop' }
  | { t: 'tempo'; bpm: number }
  | { t: 'dynamics'; v: number }
  | { t: 'piece'; id: PieceId }
  | { t: 'tune' }
  | { t: 'trims'; ms: Record<string, number> }

export type Refusal = 'version' | 'taken' | 'empty' | 'full'

export type ServerMessage =
  | { t: 'welcome'; me: Musician | null; state: RoomState; musicians: Musician[]; hosted: boolean }
  | { t: 'refused'; why: Refusal }
  | { t: 'pong'; c: number; s: number }
  | { t: 'state'; state: RoomState }
  | { t: 'me'; me: Musician }
  | { t: 'musicians'; musicians: Musician[] }
  | { t: 'strokes'; id: string; s: Stroke[] }
  /** Tuning: everyone sings in turn, `every` ms after the one before. */
  | { t: 'tune'; at: number; every: number; order: string[] }
  /** The podium has left the room, or come back. */
  | { t: 'host'; present: boolean }

const isNumber = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi
const isId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,40}$/.test(v)

/** Lets through only what has exactly the expected shape. */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== 'string' || raw.length > MAX_MESSAGE) return null
  let m: Record<string, unknown>
  try {
    m = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof m !== 'object' || m === null) return null
  switch (m.t) {
    case 'hello':
      if (!isNumber(m.v, 0, 1e6) || !isId(m.id) || (m.role !== 'host' && m.role !== 'player')) return null
      return {
        t: 'hello',
        v: m.v,
        role: m.role,
        id: m.id,
        ...(isId(m.key) && { key: m.key }),
        ...(isInstrument(m.want) && { want: m.want }),
        ...(isNickname(m.name) && { name: m.name }),
        ready: m.ready === true,
        ...(isNumber(m.trim, -500, 500) && { trim: m.trim }),
      }
    case 'ping':
      return isNumber(m.c, 0, Number.MAX_SAFE_INTEGER) ? { t: 'ping', c: m.c } : null
    case 'ready':
      return typeof m.on === 'boolean' ? { t: 'ready', on: m.on } : null
    case 'start':
    case 'stop':
    case 'tune':
      return { t: m.t }
    case 'swap':
      return isInstrument(m.instrument) ? { t: 'swap', instrument: m.instrument } : null
    case 'live':
      return typeof m.on === 'boolean' ? { t: 'live', on: m.on } : null
    case 'strokes': {
      if (!Array.isArray(m.s) || m.s.length === 0 || m.s.length > 32) return null
      const ok = m.s.every(
        (s) => Array.isArray(s) && s.length === 3 && isNumber(s[0], 0, 1) && isNumber(s[1], 0, 1) && isNumber(s[2], 0, 10000),
      )
      return ok ? { t: 'strokes', s: m.s as Stroke[] } : null
    }
    case 'clock':
      return isNumber(m.rtt, 0, 1e5) && isNumber(m.err, 0, 1e5) ? { t: 'clock', rtt: m.rtt, err: m.err } : null
    case 'tempo':
      return isNumber(m.bpm, BPM_MIN, BPM_MAX) ? { t: 'tempo', bpm: m.bpm } : null
    case 'dynamics':
      return isNumber(m.v, 0, 1) ? { t: 'dynamics', v: m.v } : null
    case 'piece':
      return isPiece(m.id) ? { t: 'piece', id: m.id } : null
    case 'trims': {
      if (typeof m.ms !== 'object' || m.ms === null) return null
      const entries = Object.entries(m.ms)
      if (entries.length > MAX_PLAYERS + 1 || !entries.every(([id, v]) => isId(id) && isNumber(v, -500, 500))) return null
      // No prototype: a phone named “constructor” must find nothing here but its own correction.
      return { t: 'trims', ms: Object.assign(Object.create(null), m.ms) }
    }
    default:
      return null
  }
}
