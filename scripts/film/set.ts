/**
 * The film set: the real stage and real phones, each in its own frame, connected to a real room.
 * Nothing is drawn for the film but the fingers, the captions and the camera moves.
 */
import '../../src/ui/style.css'
import './set.css'
import type { InstrumentId } from '../../shared/instruments'
import { piece } from '../../shared/music/pieces'
import { PROTOCOL } from '../../shared/protocol'
import { Room, type Wire } from '../../shared/room'
import { type Language, language } from '../../src/i18n'

interface Film {
  now: number
  seconds: number
  busy: number
  room: Room
  breathe(): Promise<void>
  memory: Record<string, Record<string, string>>
  contexts: { name: string; at: number; ctx: OfflineAudioContext }[]
}
const { film } = window as unknown as { film: Film & Record<string, unknown> }

/** The site being filmed: the home page, two folders above the set. */
const SITE = new URL('../..', location.href).href
/** On the screen, a code that no room can have: scanned from the film, it opens a stage (src/main.ts). */
const CODE = 'OPUS'
/** The one the phones of the film are given, so that they join. */
const ROOM = 'BRVS'
/** Time to load everything and set the clocks, before the first frame. */
const WARM_UP_MS = 4000
const { bpm } = piece('canon')
/** The music starts a little before the film, which opens on the violins' fast passage and ends as the theme returns. */
const MUSIC_BEAT = 60
const FIRST_BEAT = 64
const LAST_BEAT = 102
const PHONES: readonly InstrumentId[] = ['harp', 'violin', 'marimba']
const CROWD = 40

const timeOf = (beat: number) => WARM_UP_MS + ((beat - FIRST_BEAT) * 60000) / bpm
const cue = (beat: number, run: () => void) => setTimeout(run, timeOf(beat) - film.now)

film.seconds = timeOf(LAST_BEAT) / 1000 + 1
film.memory = { stage: { key: '"film"', code: `"${CODE}"` } }
film.room = new Room(Date.now, Math.random, undefined, {
  key: 'film',
  state: { segments: [{ t: Date.now() + timeOf(MUSIC_BEAT), beat: MUSIC_BEAT, bpm, piece: 'canon' }], bpm, dynamics: 0.56 },
})

// ——— Scenery ———

interface View {
  x: number
  y: number
  scale: number
}
/** A move: from beat `from` to beat `to`, toward `view`. */
type Move = [from: number, to: number, view: View]

const ease = (k: number) => (k < 0.5 ? 8 * k ** 4 : 1 - (-2 * k + 2) ** 4 / 2)

class Prop {
  readonly el = document.createElement('div')
  readonly frame = document.createElement('iframe')

  constructor(
    readonly name: string,
    width: number,
    height: number,
    private readonly start: View,
    private readonly moves: readonly Move[],
  ) {
    this.el.className = 'frame'
    this.frame.name = name
    this.frame.width = String(width)
    this.frame.height = String(height)
    this.el.append(this.frame)
    document.body.append(this.el)
    this.place(0)
  }

  get doc(): Document {
    return this.frame.contentDocument as Document
  }

  viewAt(beat: number): View {
    let view = this.start
    for (const [from, to, next] of this.moves) {
      if (beat < from) break
      const k = ease(Math.min(1, (beat - from) / (to - from)))
      const mix = (a: number, b: number) => a + (b - a) * k
      view = { x: mix(view.x, next.x), y: mix(view.y, next.y), scale: mix(view.scale, next.scale) }
    }
    return view
  }

  place(beat: number): void {
    const { x, y, scale } = this.viewAt(beat)
    this.el.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
    if (this.name === 'stage') this.el.style.borderRadius = `${Math.min(1, (1 - scale) * 8) * 22}px`
  }

  /** Opens the page, and holds back film time until it is there. */
  async open(url: string, sign: string): Promise<void> {
    film.busy++
    this.frame.src = url
    await new Promise((resolve) => this.frame.addEventListener('load', resolve, { once: true }))
    while (!this.doc.querySelector(sign)) await film.breathe()
    const still = this.doc.createElement('style')
    still.textContent = '*, ::before, ::after { transition: none !important; animation: none !important }'
    this.doc.head.append(still)
    await this.doc.fonts.load('600 16px "Archivo Variable"')
    film.busy--
  }

  click(selector: string): void {
    this.doc.querySelector<HTMLElement>(selector)?.click()
  }
}

/** A single phone beside the stage; then three, to its right. */
const ALONE = 0.86
const TRIO = 0.63
const inTrio = (i: number, y: number): View => ({ x: 743 + i * 277, y, scale: TRIO })
const hidden = (scale: number, y: number): View => ({ x: 1640, y, scale })

const stage = new Prop('stage', 1600, 900, { x: 0, y: 0, scale: 1 }, [
  [67.2, 68.9, { x: 46, y: 79, scale: 0.655 }],
  [79.2, 80.9, { x: 46, y: 187, scale: 0.41 }],
  [91.4, 93.2, { x: 0, y: 0, scale: 1 }],
])
const phones = PHONES.map((id, i) => {
  const first = i === 0
  const entrance = first ? 79.2 : 79.6 + i * 0.9
  const prop = new Prop(id, 390, 844, first ? hidden(ALONE, 79) : hidden(TRIO, 100), [
    ...(first ? [[67.4, 69.1, { x: 1203, y: 79, scale: ALONE }] as Move] : []),
    [entrance, entrance + 1.7, inTrio(i, 100)],
    [91.2 + i * 0.15, 92.7 + i * 0.15, inTrio(i, 940)],
  ])
  prop.el.classList.add('device')
  film.memory[id] = { [`seat-${ROOM}`]: JSON.stringify({ id: `film-${id}`, want: id }) }
  return prop
})

const caption = document.createElement('p')
caption.className = 'caption'
document.body.append(caption)
const CAPTIONS: readonly [from: number, to: number, text: Record<Language, string>][] = [
  [68.4, 72.6, { en: 'A phone scans the code.', fr: 'Un téléphone scanne le code.' }],
  [
    73,
    79.2,
    {
      en: 'The harp leaves the screen.\nIt is in this phone now.',
      fr: 'La harpe quitte l’écran.\nElle est dans ce téléphone.',
    },
  ],
  [80.6, 91.3, { en: 'One instrument each, all on the same beat.', fr: 'Chacun son instrument, tous au même instant.' }],
]

// ——— Gestures ———

/** Shows a finger on `prop`, and calls `move` at each step of the gesture for the position of the finger. */
function gesture(prop: Prop, from: number, to: number, move: (k: number) => [x: number, y: number]): void {
  const finger = document.createElement('div')
  finger.className = 'finger'
  const step = (k: number) => {
    const [x, y] = move(k)
    finger.style.left = `${x}px`
    finger.style.top = `${y}px`
  }
  cue(from, () => {
    prop.el.append(finger)
    step(0)
  })
  for (let b = from + 0.02; b < to; b += 0.02) cue(b, () => step((b - from) / (to - from)))
  cue(to, () => {
    step(1)
    finger.remove()
  })
}

/** Plays on a phone along `path`, given in fractions of the screen. */
function play(phone: Prop, from: number, to: number, path: (k: number) => [u: number, v: number]): void {
  gesture(phone, from, to, (k) => {
    const [u, v] = path(k)
    const [clientX, clientY] = [u * 390, v * 844]
    const type = k === 0 ? 'pointerdown' : k === 1 ? 'pointerup' : 'pointermove'
    const { PointerEvent } = phone.frame.contentWindow as Window & typeof globalThis
    const event = new PointerEvent(type, { pointerId: 7, bubbles: true, clientX, clientY })
    phone.doc.querySelector('.player canvas')?.dispatchEvent(event)
    return [clientX, clientY]
  })
}
const between = (a: number, b: number, k: number) => a + (b - a) * k
/** Back and forth, in `n` crossings. */
const sweep = (k: number, n: number) => 0.5 - 0.5 * Math.cos(Math.PI * n * k)

// ——— Running order ———

/** The phone opens on its door, then goes on stage. */
const join = (i: number, scan: number, enter: number) => {
  const phone = phones[i] as Prop
  cue(scan, () => void phone.open(`${SITE}#${ROOM}`, '.door'))
  cue(enter, () => phone.click('.door-go'))
}
join(0, 67.3, 71.6)
play(phones[0] as Prop, 73, 75, (k) => [between(0.12, 0.9, sweep(k, 1)), 0.5 - 0.06 * k])
play(phones[0] as Prop, 75.1, 79, (k) => [between(0.9, 0.14, sweep(k, 3)), 0.44 + 0.08 * Math.sin(k * 5)])
join(1, 80, 82.4)
join(2, 80.9, 83.4)
play(phones[0] as Prop, 84.4, 88, (k) => [between(0.12, 0.88, sweep(k, 3)), 0.46])
play(phones[2] as Prop, 85, 91, (k) => [0.5, between(0.68, 0.3, sweep(k, 2))])

/** The rest of the room: connections without a screen, which follow the score. */
for (let i = PHONES.length; i < CROWD; i++) {
  cue(92.6 + (i - PHONES.length) * 0.16, () => {
    const wire: Wire = { send() {}, close() {} }
    film.room.connect(wire)
    film.room.receive(wire, JSON.stringify({ t: 'hello', v: PROTOCOL, role: 'player', id: `crowd-${i}`, ready: true }))
  })
}

/** The conductor brings the dynamics up as the room fills. */
gesture(stage, 93.8, 98.4, (k) => {
  const dynamics = stage.doc.querySelector('[data-ref=dynamics]') as HTMLInputElement
  dynamics.value = String(between(0.56, 0.96, ease(k)))
  dynamics.dispatchEvent(new Event('input'))
  const { left, top, width, height } = dynamics.getBoundingClientRect()
  return [left + width * dynamics.valueAsNumber, top + height / 2]
})

// ——— For the projector ———

interface Orchestra {
  performer: { pause(chair: { inst: { id: InstrumentId } }): void }
}

Object.assign(film, {
  firstFrame: timeOf(FIRST_BEAT),
  lastFrame: timeOf(LAST_BEAT),

  async open() {
    await stage.open(SITE, '.stage')
    setTimeout(() => {
      stage.click('[data-ref=start]')
      // The room has no speakers in this film: the screen keeps its parts, except those of the three phones.
      const { performer } = (stage.frame.contentWindow as unknown as { orchestra: Orchestra }).orchestra
      const pause = performer.pause.bind(performer)
      performer.pause = (chair) => PHONES.includes(chair.inst.id) && pause(chair)
    }, 800)
  },

  /** Sets the camera and the captions for the present instant. */
  frame() {
    const beat = FIRST_BEAT + ((film.now - WARM_UP_MS) * bpm) / 60000
    for (const prop of [stage, ...phones]) prop.place(beat)
    const line = CAPTIONS.find(([from, to]) => beat >= from && beat < to)
    caption.textContent = line?.[2][language] ?? ''
    if (line) caption.style.opacity = String(Math.min(1, (beat - line[0]) * 4, (line[1] - beat) * 4))
  },

  /** Mixes what someone in the middle of the room would hear. Returns 16-bit PCM in base64. */
  async mix() {
    const rate = 48000
    const from = timeOf(FIRST_BEAT)
    const length = Math.round(((timeOf(LAST_BEAT) - from) / 1000) * rate)
    const mix = new Float32Array(length * 2)
    // Small speakers within reach, against the loudspeakers of the stage.
    const LEVELS: Record<string, [left: number, right: number]> = {
      stage: [1, 1],
      harp: [0.34, 0.5],
      violin: [0.38, 0.38],
      marimba: [0.16, 0.28],
    }
    for (const { name, at, ctx } of film.contexts) {
      const buffer = await ctx.startRendering()
      const shift = Math.round(((from - at) / 1000) * rate)
      const level = LEVELS[name] ?? [0, 0]
      for (const ch of [0, 1] as const) {
        const data = buffer.getChannelData(ch)
        for (let i = Math.max(0, -shift); i < length; i++)
          mix[i * 2 + ch] = (mix[i * 2 + ch] as number) + (data[i + shift] ?? 0) * level[ch]
      }
    }
    const peak = mix.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
    const pcm = new Uint8Array(Int16Array.from(mix, (v) => (v / peak) * 32000).buffer)
    let text = ''
    for (let i = 0; i < pcm.length; i += 32768) text += String.fromCharCode(...pcm.subarray(i, i + 32768))
    return btoa(text)
  },
})
