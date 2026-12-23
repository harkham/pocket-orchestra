import { measureDelays, trimsFrom } from '../audio/chirp'
import type { AudioEngine } from '../audio/engine'
import { openMicrophone } from '../audio/listen'
import { t } from '../i18n'
import type { Session } from '../net/session'

export interface TuningResult {
  /** Delay heard for each device, in ms; `null` if the microphone did not catch it. */
  heard: Map<string, number | null>
  trims: Record<string, number>
}

/** Makes each device sing in turn, listens, and sends each one its correction. */
export async function tune(session: Session, engine: AudioEngine, onTurn: (id: string) => void): Promise<TuningResult> {
  const { ctx } = engine
  const mic = await openMicrophone(ctx)
  try {
    const plan = await new Promise<{ at: number; every: number; order: string[] }>((resolve, reject) => {
      const off = session.on('tune', (m) => {
        off()
        clearTimeout(timer)
        resolve(m)
      })
      const timer = setTimeout(() => {
        off()
        reject(new Error(t.tuning.noAnswer))
      }, 4000)
      session.send({ t: 'tune' })
    })
    const { at, every, order } = plan
    const toLocal = performance.now() - session.now()
    const own = order.indexOf('host')
    if (own >= 0) engine.chirpAt(at + own * every + toLocal)
    for (const [i, id] of order.entries()) setTimeout(() => onTurn(id), Math.max(0, at + i * every - session.now()))
    // Audio time (microphone input) of each turn: the same shift for everyone, so it does not matter.
    const base = ctx.currentTime - performance.now() / 1000
    const turns = order.map((_, i) => base + (at + i * every + toLocal) / 1000)
    await new Promise((r) => setTimeout(r, at + order.length * every - session.now() + 300))
    const { recording, startedAt } = mic.stop()
    const delays = measureDelays(
      recording,
      ctx.sampleRate,
      turns.map((at) => at - startedAt),
    )

    const known = new Map(session.musicians.map((m) => [m.id, m.trim]))
    known.set('host', engine.trim)
    const heard = new Map(order.map((id, i) => [id, delays[i] ?? null]))
    const totals = new Map<string, number>()
    for (const [id, d] of heard) if (d !== null) totals.set(id, d + (known.get(id) ?? 0))
    const trims = totals.size > 0 ? trimsFrom(totals) : {}
    engine.trim = trims.host ?? engine.trim
    session.send({ t: 'trims', ms: trims })
    return { heard, trims }
  } catch (e) {
    mic.stop()
    throw e
  }
}
