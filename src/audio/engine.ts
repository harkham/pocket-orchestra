import type { Instrument } from '../../shared/instruments'
import { chirp } from './chirp'

/** Where the sound comes out: a computer can render low notes, a phone cannot. */
export type Speaker = 'large' | 'small'

/** A chair in the sound space: its level, its place in the stereo field, its share of reverberation. */
export interface Channel {
  readonly input: AudioNode
  /** Smoothly mutes the sound or brings it back. */
  setLevel(v: number): void
  dispose(): void
}

export class AudioEngine {
  readonly ctx: AudioContext
  /** Head start given to every sound, in ms, to make up for a late speaker. */
  trim = 0

  private readonly dry: GainNode
  private readonly wet: GainNode
  private readonly master: GainNode
  private readonly tone: BiquadFilterNode
  private offsets: number[] = []
  private offset = 0

  constructor(readonly speaker: Speaker) {
    this.ctx = new AudioContext({ latencyHint: 'interactive' })
    const { ctx } = this
    this.dry = ctx.createGain()
    this.wet = ctx.createGain()
    this.wet.gain.value = speaker === 'large' ? 0.42 : 0.2
    const hall = ctx.createConvolver()
    hall.buffer = concertHall(ctx, speaker === 'large' ? 2.4 : 1.3)
    this.master = ctx.createGain()
    this.tone = ctx.createBiquadFilter()
    this.tone.type = 'lowpass'
    this.tone.Q.value = 0.3

    const glue = ctx.createDynamicsCompressor()
    glue.threshold.value = speaker === 'large' ? -16 : -22
    glue.ratio.value = speaker === 'large' ? 2.5 : 4
    glue.attack.value = 0.012
    glue.release.value = 0.22
    const ceiling = ctx.createDynamicsCompressor()
    ceiling.threshold.value = -4
    ceiling.knee.value = 0
    ceiling.ratio.value = 20
    ceiling.attack.value = 0.001
    ceiling.release.value = 0.08

    this.dry.connect(this.master)
    this.wet.connect(hall).connect(this.master)
    let out: AudioNode = this.master.connect(this.tone)
    if (speaker === 'small') {
      // Below 130 Hz a phone only saturates: that energy is better spent elsewhere.
      const cut = ctx.createBiquadFilter()
      cut.type = 'highpass'
      cut.frequency.value = 130
      out = out.connect(cut)
    }
    const guard = ctx.createWaveShaper()
    guard.curve = softClip()
    out.connect(glue).connect(ceiling).connect(guard).connect(ctx.destination)
    this.setDynamics(0.7)
  }

  get running(): boolean {
    return this.ctx.state === 'running'
  }

  /** To be called from a user gesture. */
  async unlock(): Promise<void> {
    declareAudio('playback')
    // Without an audio output, some browsers never answer: we wait one second at most.
    if (!this.running) await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 1000))])
  }

  /** Falls silent and frees the sound card, until the next `unlock`. */
  rest(): void {
    void this.ctx.suspend()
  }

  /** Tells when the sound starts or stops: sleep, phone call, headphones pulled out. */
  onChange(fn: () => void): () => void {
    this.ctx.addEventListener('statechange', fn)
    return () => this.ctx.removeEventListener('statechange', fn)
  }

  setDynamics(v: number): void {
    const t = this.ctx.currentTime
    const boost = this.speaker === 'small' ? 1.5 : 0.95
    // Playing louder also means playing brighter.
    this.master.gain.setTargetAtTime(boost * (0.12 + 0.95 * v ** 1.4), t, 0.08)
    this.tone.frequency.setTargetAtTime(1400 * 11 ** v, t, 0.08)
  }

  channel(inst: Instrument, pan: number): Channel {
    const { ctx } = this
    const input = ctx.createGain()
    const level = ctx.createGain()
    const panner = ctx.createStereoPanner()
    panner.pan.value = this.speaker === 'large' ? pan : 0
    let head: AudioNode = input
    const extra: AudioNode[] = []
    if (this.speaker === 'small' && inst.range[0] < 48) {
      // The fundamental cannot be heard: we add its harmonics, and the ear rebuilds the low note.
      const drive = ctx.createWaveShaper()
      drive.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 5) * 0.8)
      drive.oversample = '2x'
      const band = ctx.createBiquadFilter()
      band.type = 'bandpass'
      band.frequency.value = 420
      band.Q.value = 0.4
      const amount = ctx.createGain()
      amount.gain.value = 0.55
      const sum = ctx.createGain()
      input.connect(sum)
      input.connect(drive).connect(band).connect(amount).connect(sum)
      head = sum
      extra.push(drive, band, amount, sum)
    }
    head.connect(level).connect(panner)
    panner.connect(this.dry)
    const send = ctx.createGain()
    send.gain.value = 0.55 + inst.row * 0.3
    panner.connect(send).connect(this.wet)
    // On the stage, everyone gets a share of the mix. Alone on its phone, an instrument takes all the room.
    input.gain.value = this.speaker === 'large' ? inst.gain : inst.solo
    return {
      input,
      setLevel: (v) => level.gain.setTargetAtTime(v, ctx.currentTime, 0.05),
      dispose: () => {
        for (const n of [input, level, panner, send, ...extra]) n.disconnect()
      },
    }
  }

  /** Realigns the system clock with the sound card's. To be called often. */
  track(): void {
    const { ctx } = this
    if (!this.running) return
    this.offsets.push(heardOffset(ctx, ctx.getOutputTimestamp?.(), performance.now()))
    if (this.offsets.length > 41) this.offsets.shift()
    const sorted = [...this.offsets].sort((a, b) => a - b)
    this.offset = sorted[sorted.length >> 1] as number
  }

  /** When, on the audio clock, a sound must leave in order to be heard at local time `ms`. */
  timeFor(ms: number): number {
    return (ms + this.offset - this.trim) / 1000
  }

  /** Estimated total output delay, in ms. */
  get latency(): number {
    return this.ctx.currentTime * 1000 - performance.now() - this.offset
  }

  chirpAt(ms: number): void {
    const { ctx } = this
    const data = chirp(ctx.sampleRate)
    const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate)
    buffer.copyToChannel(data, 0)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    const gain = ctx.createGain()
    gain.gain.value = 0.8
    src.connect(gain).connect(ctx.destination)
    src.start(Math.max(ctx.currentTime, this.timeFor(ms)))
  }
}

/** Gap, in ms, between the audio clock of what is being heard and local time `now`. */
export function heardOffset(
  ctx: Pick<AudioContext, 'currentTime' | 'outputLatency' | 'baseLatency'>,
  stamp: AudioTimestamp | undefined,
  now: number,
): number {
  const lag = (ctx.outputLatency || ctx.baseLatency || 0) * 1000
  const rough = ctx.currentTime * 1000 - lag - now
  if (!stamp?.contextTime || !stamp.performanceTime) return rough
  // Chrome timestamps the sound as it comes out; Safari, as it is computed: the speaker's delay is then left to add.
  const atOutput = stamp.contextTime < ctx.currentTime - 0.0005
  const precise = stamp.contextTime * 1000 - stamp.performanceTime - (atOutput ? 0 : lag)
  // Some browsers return fanciful values: we only believe them when they add up.
  return Math.abs(precise - rough) < 400 ? precise : rough
}

/**
 * Tells Safari what the page is up to. Without “playback”, the silent switch of an iPhone mutes it;
 * with it, the microphone is denied.
 */
export function declareAudio(type: 'playback' | 'play-and-record'): void {
  const session = (navigator as { audioSession?: { type: string } }).audioSession
  if (session) session.type = type
}

/** Last line of defense: transparent up to 0.8, then rounded. A peak gets blunted instead of crackling. */
function softClip(): Float32Array<ArrayBuffer> {
  const knee = 0.8
  const room = 0.18
  return Float32Array.from({ length: 4097 }, (_, i) => {
    const x = i / 2048 - 1
    const over = Math.abs(x) - knee
    return over <= 0 ? x : Math.sign(x) * (knee + room * Math.tanh(over / room))
  })
}

/** Impulse response of a concert hall: early reflections, then a tail that darkens. */
function concertHall(ctx: AudioContext, seconds: number): AudioBuffer {
  const rate = ctx.sampleRate
  const n = Math.floor(rate * seconds)
  const buffer = ctx.createBuffer(2, n, rate)
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch)
    const pre = Math.floor(rate * 0.018)
    let low = 0
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / rate
      const cutoff = 7500 * Math.exp((-3.2 * t) / seconds) + 500
      const a = 1 - Math.exp((-2 * Math.PI * cutoff) / rate)
      low += a * (Math.random() * 2 - 1 - low)
      data[i] = low * Math.exp((-6.4 * t) / seconds) * Math.min(1, t / 0.03)
    }
    for (const [ms, g] of [
      [11, 0.5],
      [17, 0.42],
      [23, 0.36],
      [31, 0.3],
      [43, 0.22],
      [59, 0.16],
    ] as const) {
      const at = Math.floor((rate * (ms + ch * 3.7)) / 1000)
      data[at] = (data[at] as number) + g * (ch ? -1 : 1)
    }
  }
  return buffer
}
