import { INSTRUMENTS, type Instrument, type InstrumentId, instrument } from '../../shared/instruments'
import { piece } from '../../shared/music/pieces'
import { MAX_STROKES, type Stroke } from '../../shared/protocol'
import { beatAt, segmentAt } from '../../shared/transport'
import type { AudioEngine } from '../audio/engine'
import { type Chair, Performer } from '../audio/performer'
import type { Sampler } from '../audio/sampler'
import { onLanguage, t } from '../i18n'
import type { Session } from '../net/session'
import { build, setText, setThemeColor } from '../ui/dom'
import { Hand } from './hand'
import { hasKeys, KEYS, learn, letters, placesOn } from './keys'
import { Surface } from './surface'

/** After this many silent bars, the instrument goes back to its score by itself. */
const REST_BARS = 2
/** Shortest time between two messages: the room would take us for a machine gone mad. */
const SEND_EVERY_MS = 40

export interface PlayerOptions {
  session: Session
  engine: AudioEngine
  sampler: Sampler
  /** Given when the player is a panel beside the stage rather than a phone in full screen. */
  onClose?: () => void
}

export interface PlayerView {
  root: HTMLElement
  tick(): void
  dispose(): void
}

/** The instrument in a musician's hands. The session must be open, and the sound unlocked. */
export function createPlayer({ session, engine, sampler, onClose }: PlayerOptions): PlayerView {
  const { root, $ } = build<HTMLElement>(`
    <section class="player">
      <canvas data-ref="canvas" aria-hidden="true"></canvas>
      <header class="player-head" data-ref="head">
        <h2 data-ref="name"></h2>
        <p data-ref="nick"></p>
      </header>
      <div class="player-tools">
        <button type="button" data-ref="swap"></button>
        <button type="button" data-ref="close" hidden></button>
      </div>
      <footer class="player-foot" data-ref="foot">
        <p data-ref="hint" class="player-hint"></p>
        <p data-ref="status" class="player-status" role="status"></p>
      </footer>
      <dialog class="sheet" data-ref="sheet">
        <ul data-ref="choices"></ul>
      </dialog>
    </section>`)
  const canvas = $<HTMLCanvasElement>('canvas')
  const sheet = $<HTMLDialogElement>('sheet')
  const state = () => session.state
  const now = () => session.now()
  const performer = new Performer(engine, sampler, (local) => session.clock.toRoom(local), state)

  let inst: Instrument = instrument(session.me?.instrument ?? 'harp')
  let chair: Chair = performer.add(inst.id)
  let live = false
  let touchedAt = 0
  let outbox: { at: number; pos: number; vel: number; ms: number; finger: number }[] = []
  let sentAt = 0

  /** Tells the room what the hand has done since the last time. */
  const flush = () => {
    const first = outbox[0]
    if (!first || performance.now() - sentAt < SEND_EVERY_MS) return
    const s = outbox
      .splice(0, MAX_STROKES)
      .map(({ at, pos, vel, ms, finger }): Stroke => [round(pos), round(vel), ms, Math.round(at - first.at), finger])
    session.send({ t: 'strokes', at: Math.round(first.at), s })
    sentAt = performance.now()
  }

  const surface = new Surface(canvas, inst, now, state, () => {
    const [head, foot] = [$('head'), $('foot')]
    // On a phone lying down, the words stand in a column and leave the instrument the full height.
    if (head.offsetWidth < root.clientWidth) return { top: 24, bottom: 24, left: head.offsetWidth }
    return { top: head.offsetHeight, bottom: foot.offsetHeight, left: 0 }
  })

  const makeHand = () =>
    new Hand({
      inst,
      engine,
      sampler,
      channel: chair.channel,
      now,
      state,
      onStroke: (pos, vel, ms, delay, finger) => {
        outbox.push({ at: now() + delay, pos, vel, ms, finger })
        // Without waiting for the next beat of the metronome, but with all the strings crossed at once.
        queueMicrotask(flush)
        if (vel === 0) return
        surface.add(pos, vel, ms, delay)
        if (inst.gesture === 'strike' && matchMedia('(pointer: coarse)').matches) navigator.vibrate?.(8)
      },
    })
  let hand = makeHand()

  const setLive = (on: boolean) => {
    if (live === on) return
    live = on
    surface.live = on
    if (on) performer.pause(chair)
    else chair.playing = true
    session.send({ t: 'live', on })
    describe()
  }

  const take = (id: InstrumentId) => {
    if (id === inst.id) return
    hand.releaseAll()
    // The room already sees us at the other instrument.
    outbox = []
    performer.remove(chair)
    inst = instrument(id)
    chair = performer.add(id)
    live = false
    surface.live = false
    surface.pressed.clear()
    surface.inst = inst
    hand = makeHand()
    void prepare()
  }

  let sound: 'loading' | 'ready' | 'failed' = 'loading'
  let retry = 0
  const prepare = async () => {
    clearTimeout(retry)
    const { id } = inst
    sound = 'loading'
    describe()
    const outcome = await sampler.load(id).then(
      () => 'ready' as const,
      () => 'failed' as const,
    )
    // Swapped in the meantime: the new instrument is loading on its own.
    if (inst.id !== id) return
    sound = outcome
    describe()
    if (sound === 'failed') retry = window.setTimeout(prepare, 2500)
  }

  function describe(): void {
    const words = t.instruments[inst.id]
    root.ariaLabel = t.player.title
    root.style.setProperty('--ink', inst.color)
    if (!onClose) setThemeColor(inst.color)
    setText($('name'), words.label)
    setText($('nick'), onClose ? t.player.here : t.player.nickname(session.me?.name ?? ''))
    surface.letters = hasKeys() ? letters : null
    setText($('hint'), hasKeys() ? `${words.hint} ${t.player.keys}` : words.hint)
    setText($('swap'), t.player.swap)
    setText($('close'), t.player.close)
    setText($('status'), statusLine())
  }

  function statusLine(): string {
    const playing = (session.state?.segments.at(-1)?.bpm ?? 0) > 0
    if (session.status === 'lost') return t.player.lost
    if (!engine.running) return t.player.asleep
    if (sound !== 'ready') return t.player[sound]
    if (!session.hosted) return playing ? t.player.abandoned : t.player.alone
    if (!playing) return t.player.waiting
    return live ? t.player.playing : t.player.following
  }

  const press = (id: number | string, u: number, v: number) => {
    void engine.unlock()
    touchedAt = performance.now()
    setLive(true)
    hand.down(id, u, v)
  }
  const at = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect()
    return surface.locate(e.clientX - r.left, e.clientY - r.top)
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    canvas.setPointerCapture(e.pointerId)
    press(e.pointerId, ...at(e))
  })
  canvas.addEventListener('pointermove', (e) => {
    touchedAt = hand.busy ? performance.now() : touchedAt
    // A 60 Hz screen merges movements; the harp needs every one of them.
    const steps = e.getCoalescedEvents?.() ?? []
    for (const step of steps.length > 0 ? steps : [e]) hand.move(e.pointerId, ...at(step))
  })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    canvas.addEventListener(type, (e) => hand.up(e.pointerId))
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())

  const onKey = (e: KeyboardEvent) => {
    const i = KEYS.indexOf(e.code)
    const place = placesOn(inst.cells)[i]
    if (place === undefined) return
    if (e.type === 'keyup') {
      surface.pressed.delete(i)
      return hand.up(e.code)
    }
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return
    learn(i, e)
    surface.pressed.add(i)
    press(e.code, place, 0.7)
  }
  addEventListener('keydown', onKey)
  addEventListener('keyup', onKey)
  const onBlur = () => {
    surface.pressed.clear()
    hand.releaseAll()
  }
  addEventListener('blur', onBlur)

  const choice = (i: Instrument) => {
    const li = document.createElement('li')
    li.innerHTML = `<button type="button" style="--ink:${i.color}">${t.instruments[i.id].label}</button>`
    const b = li.firstElementChild as HTMLButtonElement
    if (i.id === inst.id) {
      b.ariaCurrent = 'true'
      b.autofocus = true
      b.insertAdjacentHTML('beforeend', ` <small>${t.player.current}</small>`)
    }
    b.onclick = () => {
      sheet.close()
      session.send({ t: 'swap', instrument: i.id })
    }
    return li
  }
  $('swap').onclick = () => {
    sheet.ariaLabel = t.player.choose
    $('choices').replaceChildren(...INSTRUMENTS.map(choice))
    sheet.showModal()
  }
  sheet.addEventListener('click', (e) => e.target === sheet && sheet.close())
  if (onClose) {
    $('close').hidden = false
    $('close').onclick = onClose
  }

  const off = [
    session.on('me', (me) => {
      take(me.instrument)
      if (!onClose) engine.trim = me.trim
      describe()
    }),
    session.on('state', (s) => {
      if (!onClose) engine.setDynamics(s.dynamics)
      describe()
    }),
    session.on('status', describe),
    session.on('host', describe),
    engine.onChange(describe),
    onLanguage(describe),
    session.on('welcome', () => live && session.send({ t: 'live', on: true })),
  ]
  if (!onClose) {
    engine.trim = session.me?.trim ?? 0
    engine.setDynamics(session.state?.dynamics ?? 0.7)
  }
  void prepare()

  return {
    root,
    tick() {
      performer.tick()
      hand.tick()
      const at = performance.now()
      if (hand.busy) touchedAt = at
      flush()
      if (live && at - touchedAt > restMs()) setLive(false)
    },
    dispose() {
      clearTimeout(retry)
      hand.releaseAll()
      performer.remove(chair)
      surface.dispose()
      removeEventListener('keydown', onKey)
      removeEventListener('keyup', onKey)
      removeEventListener('blur', onBlur)
      for (const f of off) f()
      root.remove()
    },
  }

  /** The score takes over again at the start of a bar, never in the middle of a phrase. */
  function restMs(): number {
    const segments = session.state?.segments
    if (!segments) return 4000
    const s = segmentAt(segments, now())
    if (s.bpm === 0) return Number.POSITIVE_INFINITY
    const bar = piece(s.piece).beatsPerBar
    const beatMs = 60000 / s.bpm
    const nearBar = beatAt(segments, now()) % bar < 0.2
    return nearBar ? REST_BARS * bar * beatMs : Number.POSITIVE_INFINITY
  }
}

const round = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000
