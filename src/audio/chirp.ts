/**
 * Tuning by ear. A Bluetooth speaker can add 200 ms that the device knows nothing about: no clock sees
 * them, but a microphone hears them. Each phone emits a chirp (a frequency sweep) at an agreed time; the
 * microphone at the podium records everything, and a correlation with the expected signal dates each
 * arrival. The latency of the microphone, the same for everyone, cancels out.
 */
export const CHIRP_SECONDS = 0.09

export function chirp(rate: number): Float32Array<ArrayBuffer> {
  const n = Math.round(CHIRP_SECONDS * rate)
  const out = new Float32Array(n)
  const f0 = 1400
  const f1 = 5200
  for (let i = 0; i < n; i++) {
    const t = i / rate
    const window = Math.sin((Math.PI * i) / (n - 1)) ** 2
    out[i] = Math.sin(2 * Math.PI * (f0 * t + ((f1 - f0) * t * t) / (2 * CHIRP_SECONDS))) * window
  }
  return out
}

function fft(re: Float64Array, im: Float64Array, inverse: boolean): void {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      const r = re[i] as number
      re[i] = re[j] as number
      re[j] = r
      const m = im[i] as number
      im[i] = im[j] as number
      im[j] = m
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = ((inverse ? 2 : -2) * Math.PI) / len
    const half = len >> 1
    for (let k = 0; k < half; k++) {
      const wr = Math.cos(angle * k)
      const wi = Math.sin(angle * k)
      for (let i = k; i < n; i += len) {
        const j = i + half
        const xr = (re[j] as number) * wr - (im[j] as number) * wi
        const xi = (re[j] as number) * wi + (im[j] as number) * wr
        re[j] = (re[i] as number) - xr
        im[j] = (im[i] as number) - xi
        re[i] = (re[i] as number) + xr
        im[i] = (im[i] as number) + xi
      }
    }
  }
}

/**
 * Envelope of the correlation between the recording and the chirp. It goes through the analytic signal
 * (negative frequencies removed): the maximum no longer depends on phase, hence neither on polarity nor
 * on the flaws of the speaker.
 */
function matched(recording: Float32Array, template: Float32Array): Float64Array {
  let n = 1
  while (n < recording.length + template.length) n <<= 1
  const ar = new Float64Array(n)
  const ai = new Float64Array(n)
  const br = new Float64Array(n)
  const bi = new Float64Array(n)
  ar.set(recording)
  br.set(template)
  fft(ar, ai, false)
  fft(br, bi, false)
  for (let i = 0; i < n; i++) {
    const r = (ar[i] as number) * (br[i] as number) + (ai[i] as number) * (bi[i] as number)
    const m = (ai[i] as number) * (br[i] as number) - (ar[i] as number) * (bi[i] as number)
    const keep = i === 0 || i === n / 2 ? 1 : i < n / 2 ? 2 : 0
    ar[i] = r * keep
    ai[i] = m * keep
  }
  fft(ar, ai, true)
  const out = new Float64Array(recording.length)
  for (let i = 0; i < out.length; i++) out[i] = Math.hypot(ar[i] as number, ai[i] as number)
  return out
}

/**
 * Delay of each chirp from its planned time, in ms, or `null` if it was not heard.
 * `expected`: planned positions, in seconds from the start of the recording.
 */
export function measureDelays(
  recording: Float32Array,
  rate: number,
  expected: readonly number[],
  maxDelay = 0.5,
): (number | null)[] {
  const template = chirp(rate)
  return expected.map((seconds) => {
    const from = Math.max(0, Math.round((seconds - 0.05) * rate))
    const to = Math.min(recording.length, Math.round((seconds + maxDelay) * rate) + template.length)
    if (to - from < template.length) return null
    const score = matched(recording.subarray(from, to), template)
    let max = 0
    for (const v of score) if (v > max) max = v
    const sorted = Float64Array.from(score).sort()
    const floor = sorted[Math.floor(sorted.length / 2)] ?? 0
    // A real chirp towers above the noise of the room.
    if (max < 1e-6 || max < floor * 8) return null
    // The direct path arrives before its echoes, even when it is slightly weaker.
    let i = 0
    while ((score[i] as number) < max * 0.6) i++
    while (i + 1 < score.length && (score[i + 1] as number) > (score[i] as number)) i++
    return ((from + i) / rate - seconds) * 1000
  })
}

/** Corrections to apply: everyone lines up with the promptest device. */
export function trimsFrom(delays: ReadonlyMap<string, number>): Record<string, number> {
  const fastest = Math.min(...delays.values())
  return Object.fromEntries([...delays].map(([id, d]) => [id, Math.round((d - fastest) * 10) / 10]))
}
