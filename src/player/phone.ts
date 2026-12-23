import { instrument } from '../../shared/instruments'
import type { Refusal } from '../../shared/protocol'
import { AudioEngine } from '../audio/engine'
import { heartbeat } from '../audio/performer'
import { Sampler } from '../audio/sampler'
import { languageSwitch, onLanguage, t } from '../i18n'
import { overWebSocket, Session } from '../net/session'
import { FIELD } from '../ui/color'
import { build, randomId, setText, setThemeColor, store } from '../ui/dom'
import { createPlayer } from './player'
import { Surface } from './surface'

/** The page the QR code opens. */
export function mountPhone(app: HTMLElement, code: string): void {
  const { root, $ } = build<HTMLElement>(`
    <main class="door">
      <canvas data-ref="canvas" aria-hidden="true" hidden></canvas>
      <button type="button" class="door-language" data-ref="language"></button>
      <p class="door-lead" data-ref="lead"></p>
      <h1 data-ref="title"></h1>
      <p class="door-text" data-ref="text"></p>
      <button type="button" class="door-go" data-ref="go" hidden></button>
    </main>`)
  app.replaceChildren(root)

  const seat = store.get<{ id: string }>(`seat-${code}`) ?? { id: randomId() }
  store.set(`seat-${code}`, seat)
  const session = new Session(overWebSocket(code), { role: 'player', ...seat })
  const engine = new AudioEngine('small')
  const sampler = new Sampler(engine)
  let entered = false
  let refusal: Refusal | null = null
  /** Puts the instrument away and comes back to the door. */
  let leave = () => {}
  /** Behind the door, the instrument is already playing in silence, in time with the room. */
  let preview: Surface | null = null

  function speak(): void {
    const { me } = session
    let lead = session.status === 'lost' ? t.door.noAnswer : t.door.seeking
    let title = t.name
    let text = ''
    if (refusal) {
      lead = ''
      ;[title, text] = t.door.refusals[refusal]
    } else if (me) {
      lead = t.door.youPlay(me.name)
      title = t.instruments[me.instrument].the
      text = t.door.volume
    }
    setText($('lead'), lead)
    setText($('title'), title)
    // The title fills the width, sized on its longest word.
    $('title').style.setProperty('--longest', String(Math.max(...title.split(' ').map((w) => w.length))))
    setText($('text'), text)
    setText($('go'), t.door.enter)
    $('go').hidden = !me || refusal !== null
  }
  languageSwitch($('language'))
  onLanguage(speak)
  speak()

  session.on('me', (me) => {
    store.set(`seat-${code}`, { id: me.id, want: me.instrument, name: me.name, trim: me.trim })
    if (entered) return
    const inst = instrument(me.instrument)
    // The sound loads while the musician reads the screen.
    sampler.load(inst.id).catch(() => {})
    document.documentElement.style.setProperty('--phone', inst.color)
    setThemeColor(inst.color)
    root.classList.add('is-ready')
    speak()
    if (preview) preview.inst = inst
    else {
      const canvas = $<HTMLCanvasElement>('canvas')
      canvas.hidden = false
      preview = new Surface(
        canvas,
        inst,
        () => session.now(),
        () => session.state,
        () => {
          const { offsetTop, offsetLeft, offsetWidth } = $('lead')
          // On a phone lying down, the words take the left half of the screen.
          if (offsetLeft + offsetWidth < root.clientWidth * 0.6) return { top: 64, bottom: 24, left: root.clientWidth / 2 + 14 }
          return { top: 64, bottom: root.clientHeight - offsetTop + 36, left: 0 }
        },
      )
    }
  })
  session.on('refused', (why) => {
    refusal = why
    entered = false
    leave()
    setThemeColor(FIELD)
    root.classList.remove('is-ready')
    preview?.dispose()
    preview = null
    $('canvas').hidden = true
    speak()
  })
  session.on('status', speak)

  /**
   * Locked, in a pocket or on a call, a phone no longer holds its chair. It tells the room so,
   * and the stage screen plays its part until it comes back.
   */
  const report = () => {
    const on = entered && engine.running && !document.hidden
    if ((session.identity.ready ?? false) === on) return
    session.identity.ready = on
    session.send({ t: 'ready', on })
  }
  engine.onChange(report)
  document.addEventListener('visibilitychange', () => {
    if (!entered) return
    if (document.hidden) engine.rest()
    // Back from a call or a locked screen, the sound sometimes waits for a gesture.
    else void engine.unlock().catch(() => {})
    report()
  })

  $('go').onclick = async () => {
    if (entered) return
    entered = true
    await engine.unlock()
    if (!entered) return
    report()
    const player = createPlayer({ session, engine, sampler })
    preview?.dispose()
    app.replaceChildren(player.root)
    const stop = heartbeat(() => player.tick())
    leave = () => {
      stop()
      player.dispose()
      engine.rest()
      app.replaceChildren(root)
    }
    session.on('tune', ({ at, every, order }) => {
      const i = order.indexOf(seat.id)
      if (i >= 0) engine.chirpAt(at + i * every - session.now() + performance.now())
    })
    keepAwake()
  }
}

function keepAwake(): void {
  const ask = () => {
    if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {})
  }
  ask()
  document.addEventListener('visibilitychange', ask)
}
