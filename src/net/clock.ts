/**
 * The room's clock, estimated the way NTP does, from timestamped round trips.
 *
 * Each ping says “server time ≈ local time + offset”, with an error of at most half the round trip. We
 * fit a line (offset + quartz drift) over the last minute, where each measurement weighs all the more as
 * its trip was fast, with a prior on the drift: the quartz of a phone hardly strays by more than 50 parts
 * per million.
 */
interface Sample {
  /** Middle of the round trip, on the local clock. */
  at: number
  offset: number
  rtt: number
}

const WINDOW_MS = 60_000
const DRIFT_SIGMA = 50e-6
/** Fastest we catch up once settled: 4 ms per second, inaudible. */
const SLEW = 0.004
/** Beyond this, better a jump than a long chase. */
const JUMP_MS = 25
/** With fewer measurements than this, we follow the best estimate right away. */
const SETTLED_AT = 16

export class RoomClock {
  private samples: Sample[] = []
  private received = 0
  private fit = { at: 0, offset: 0, drift: 0, sigma: Number.POSITIVE_INFINITY }
  private shown: { at: number; offset: number } | null = null

  /** `sent` and `received` on the local clock, `server` on the server's (ms). */
  add(sent: number, server: number, received: number): void {
    const rtt = received - sent
    if (rtt < 0) return
    const at = (sent + received) / 2
    this.received++
    this.samples.push({ at, offset: server - at, rtt })
    this.samples = this.samples.filter((s) => received - s.at < WINDOW_MS)
    this.refit(received)
  }

  reset(): void {
    this.samples = []
    this.received = 0
  }

  /** Drift of the local quartz from the server's, in parts per million. */
  get driftPpm(): number {
    return this.fit.drift * 1e6
  }

  /** Best round trip observed. */
  get rtt(): number {
    return Math.min(...this.samples.map((s) => s.rtt), Number.POSITIVE_INFINITY)
  }

  /** Statistical uncertainty (standard deviation) of the time shown, in ms. */
  get error(): number {
    return this.fit.sigma
  }

  get settled(): boolean {
    return this.received >= SETTLED_AT
  }

  get points(): readonly Readonly<Sample>[] {
    return this.samples
  }

  /** Room time for a given local time. */
  toRoom(local: number): number {
    return local + this.offsetAt(local)
  }

  private offsetAt(local: number): number {
    const target = this.fit.offset + this.fit.drift * (local - this.fit.at)
    if (!this.shown || !this.settled || Math.abs(target - this.shown.offset) > JUMP_MS) {
      this.shown = { at: local, offset: target }
      return target
    }
    // We ease toward the target: a jump would be heard.
    if (local > this.shown.at) {
      const room = (local - this.shown.at) * SLEW
      const gap = target - this.shown.offset
      this.shown = { at: local, offset: this.shown.offset + Math.max(-room, Math.min(room, gap)) }
    }
    return this.shown.offset
  }

  private refit(now: number): void {
    const best = this.rtt
    let w = 0
    let wx = 0
    let wy = 0
    let wxx = 1 / DRIFT_SIGMA ** 2
    let wxy = 0
    const ref = this.samples[0]?.offset ?? 0
    for (const s of this.samples) {
      // A trip slower than the best one lost that time on one side only, and we cannot tell which.
      const sigma = 0.4 + (s.rtt - best) / 2
      const k = 1 / sigma ** 2
      const x = s.at - now
      const y = s.offset - ref
      w += k
      wx += k * x
      wy += k * y
      wxx += k * x * x
      wxy += k * x * y
    }
    const det = w * wxx - wx * wx
    if (det <= 0) return
    this.fit = {
      at: now,
      offset: ref + (wxx * wy - wx * wxy) / det,
      drift: (w * wxy - wx * wy) / det,
      sigma: Math.sqrt(wxx / det),
    }
  }
}
