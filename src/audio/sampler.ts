import type { InstrumentId } from '../../shared/instruments'
import { SITE } from '../site'
import type { AudioEngine, Channel } from './engine'

interface Zone {
  file: string
  /** Actual pitch, as measured, in decimal MIDI. */
  root: number
  /** Time between the attack and the moment the ear places the note, in s. */
  lead: number
  /** Start and length of the loop, for a held note. */
  loop?: [start: number, length: number]
}

interface Loaded extends Zone {
  buffer: AudioBuffer
  /** Silence added by MP3 encoding, which varies from one browser to another. */
  skip: number
}

type Articulation = 'long' | 'short'
type Manifest = Record<InstrumentId, Partial<Record<Articulation, Zone[]>>>
type Kit = Partial<Record<Articulation, Loaded[]>>

export interface Voice {
  /** Dynamics of a held note, from 0 to 1. */
  setLevel(v: number): void
  release(when?: number, seconds?: number): void
}

interface Live {
  channel: Channel
  startsAt: number
  voice: Voice
  /** Cancels a scheduled note that has not started. */
  cancel(): void
}

/** Below this, we play detached rather than held. */
const SHORT_SECONDS = 0.34
const POLYPHONY = 56

const samplesUrl = (file: string) => new URL(`samples/${file}`, SITE)

export class Sampler {
  private readonly kits = new Map<InstrumentId, Promise<Kit>>()
  private readonly ready = new Map<InstrumentId, Kit>()
  private manifest: Promise<Manifest> | null = null
  private readonly live = new Set<Live>()

  constructor(private readonly engine: AudioEngine) {}

  load(id: InstrumentId): Promise<Kit> {
    let kit = this.kits.get(id)
    if (!kit) {
      kit = this.fetchKit(id)
      this.kits.set(id, kit)
      // A network failure does not doom the instrument: the next request will try again.
      kit.then(
        (k) => this.ready.set(id, k),
        () => this.kits.delete(id),
      )
    }
    return kit
  }

  isReady(id: InstrumentId): boolean {
    return this.ready.has(id)
  }

  private async fetchKit(id: InstrumentId): Promise<Kit> {
    this.manifest ??= getJson(samplesUrl('manifest.json'))
    const zones = (
      await this.manifest.catch((e) => {
        this.manifest = null
        throw e
      })
    )[id]
    const decode = async (zone: Zone): Promise<Loaded> => {
      const res = await fetch(samplesUrl(zone.file))
      if (!res.ok) throw new Error(`Sample not found: ${zone.file}`)
      const buffer = await this.engine.ctx.decodeAudioData(await res.arrayBuffer())
      return { ...zone, buffer, skip: onsetOf(buffer) }
    }
    const kit: Kit = {}
    for (const art of ['long', 'short'] as const) {
      const list = zones[art]
      if (list) kit[art] = await Promise.all(list.map(decode))
    }
    return kit
  }

  /** Head start a note needs to be perceived on the beat, in s. */
  leadFor(id: InstrumentId, midi: number, seconds: number): number {
    const kit = this.ready.get(id)
    return kit ? this.zone(kit, midi, seconds).lead : 0
  }

  /** Plays a note of known length. */
  note(channel: Channel, id: InstrumentId, midi: number, vel: number, when: number, seconds: number): void {
    const kit = this.ready.get(id)
    if (!kit) return
    const zone = this.zone(kit, midi, seconds)
    const voice = this.voice(channel, zone, midi, vel, when, 0)
    const rings = !zone.loop && id !== 'bass'
    if (!rings) voice.release(when + zone.lead + seconds * 0.96, zone.loop ? 0.09 : 0.14)
  }

  /** Starts a held note, whose end is not known. */
  hold(channel: Channel, id: InstrumentId, midi: number, vel: number, legato = false): Voice | null {
    const kit = this.ready.get(id)
    if (!kit) return null
    const zone = this.zone(kit, midi, Number.POSITIVE_INFINITY)
    // Under the finger, we skip most of the attack: the response matters more than the breath.
    const skip = legato ? zone.lead + 0.12 : zone.lead * 0.7
    return this.voice(channel, zone, midi, vel, this.engine.ctx.currentTime, skip, legato ? 0.07 : 0.015)
  }

  /** Silences a chair from `when` on. */
  hush(channel: Channel, when: number): void {
    for (const l of this.live) {
      if (l.channel !== channel) continue
      if (l.startsAt >= when) l.cancel()
      else l.voice.release(when, 0.12)
    }
  }

  private zone(kit: Kit, midi: number, seconds: number): Loaded {
    const zones = (seconds < SHORT_SECONDS && kit.short) || (kit.long as Loaded[])
    let best = zones[0] as Loaded
    for (const z of zones) if (Math.abs(z.root - midi) < Math.abs(best.root - midi)) best = z
    return best
  }

  private voice(channel: Channel, zone: Loaded, midi: number, vel: number, when: number, skip: number, attack = 0.004): Voice {
    const { ctx } = this.engine
    const at = Math.max(ctx.currentTime, when)
    const src = ctx.createBufferSource()
    src.buffer = zone.buffer
    src.playbackRate.value = 2 ** ((midi - zone.root) / 12)
    if (zone.loop) {
      src.loop = true
      src.loopStart = zone.skip + zone.loop[0] + 0.03
      src.loopEnd = src.loopStart + zone.loop[1]
    }
    const soft = ctx.createBiquadFilter()
    soft.type = 'lowpass'
    soft.Q.value = 0.2
    const amp = ctx.createGain()
    const end = ctx.createGain()
    const loudness = (v: number) => 0.06 + 0.94 * v ** 1.5
    const brightness = (v: number) => Math.min(18000, 900 * 16 ** v * 2 ** ((midi - 60) / 24))
    soft.frequency.value = brightness(vel)
    amp.gain.setValueAtTime(0, at)
    amp.gain.linearRampToValueAtTime(loudness(vel), at + attack)
    src.connect(soft).connect(amp).connect(end).connect(channel.input)
    src.start(at, zone.skip + skip)

    let releaseAt = Number.POSITIVE_INFINITY
    const voice: Voice = {
      setLevel: (v) => {
        amp.gain.setTargetAtTime(loudness(v), ctx.currentTime, 0.05)
        soft.frequency.setTargetAtTime(brightness(v), ctx.currentTime, 0.05)
      },
      release: (time = ctx.currentTime, seconds = 0.16) => {
        const t = Math.max(ctx.currentTime, time)
        if (t >= releaseAt) return
        releaseAt = t
        end.gain.cancelScheduledValues(0)
        end.gain.setValueAtTime(1, t)
        end.gain.setTargetAtTime(0, t, seconds / 2)
        src.stop(t + seconds * 4)
      },
    }
    const cancel = () => {
      releaseAt = 0
      end.gain.cancelScheduledValues(0)
      end.gain.value = 0
      src.stop()
    }
    const entry: Live = { channel, startsAt: at, voice, cancel }
    this.live.add(entry)
    src.onended = () => {
      this.live.delete(entry)
      end.disconnect()
    }
    if (this.live.size > POLYPHONY) {
      const [oldest] = this.live
      if (oldest) {
        oldest.voice.release(ctx.currentTime, 0.03)
        this.live.delete(oldest)
      }
    }
    return voice
  }
}

async function getJson(url: URL): Promise<Manifest> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status} ${url}`)
  return res.json()
}

function onsetOf(buffer: AudioBuffer): number {
  const x = buffer.getChannelData(0)
  let peak = 0
  for (const v of x) if (Math.abs(v) > peak) peak = Math.abs(v)
  let i = 0
  while (i < x.length && Math.abs(x[i] as number) < peak * 0.02) i++
  return Math.max(0, i / buffer.sampleRate - 0.001)
}
