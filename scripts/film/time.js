/**
 * Film time. Loaded into every page before any other script, it replaces the clock, the timers, the network
 * and the sound card with versions that the projector advances frame by frame. A frame may take a second to
 * compute: on screen, it only lasts its sixtieth.
 */
;(() => {
  const RATE = 48000
  /** Trip to the room, which runs in the page of the film set. */
  const NETWORK_MS = 8
  const film = window.top.film ?? createFilm()
  window.top.film = film

  function createFilm() {
    const { port1, port2 } = new MessageChannel()
    const waiting = []
    port1.onmessage = () => waiting.shift()?.()
    const breathe = () => new Promise((resolve) => port2.postMessage(waiting.push(resolve)))
    let seed = 11
    return {
      now: 0,
      seconds: 60,
      busy: 0,
      nextId: 1,
      room: null,
      memory: {},
      contexts: [],
      timers: new Map(),
      frames: new Map(),
      /** Always the same chance, so that two shoots give the same film. */
      random() {
        seed = (seed + 0x6d2b79f5) | 0
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
      },
      breathe,
      /** Lets promises finish, then real loads: they will seem instantaneous. */
      async settle() {
        do for (let i = 0; i < 4; i++) await breathe()
        while (this.busy > 0)
      },
      async advance(to, draw = true) {
        for (;;) {
          let next = null
          for (const t of this.timers.values()) if (t.due <= to && (!next || t.due < next.due)) next = t
          if (!next) break
          this.now = Math.max(this.now, next.due)
          if (next.every) next.due += next.every
          else this.timers.delete(next.id)
          next.run()
          await this.settle()
        }
        this.now = to
        if (draw) {
          const frames = [...this.frames.values()]
          this.frames.clear()
          for (const run of frames) run(to)
        }
        await this.settle()
      },
    }
  }

  const schedule = (fn, ms, every, args) => {
    const id = film.nextId++
    film.timers.set(id, { id, due: film.now + Math.max(0, ms || 0), every, run: () => fn(...args) })
    return id
  }
  window.setTimeout = (fn, ms, ...args) => schedule(fn, ms, 0, args)
  window.setInterval = (fn, ms, ...args) => schedule(fn, ms, Math.max(1, ms || 0), args)
  window.clearTimeout = window.clearInterval = (id) => void film.timers.delete(id)
  window.requestAnimationFrame = (fn) => {
    film.frames.set(film.nextId, fn)
    return film.nextId++
  }
  window.cancelAnimationFrame = (id) => void film.frames.delete(id)
  performance.now = () => film.now
  Date.now = () => 1.8e12 + film.now
  Math.random = () => film.random()
  crypto.getRandomValues = (a) => a.map((_, i) => (a[i] = film.random() * 256))
  // Gestures are simulated: the browser does not know these fingers.
  Element.prototype.setPointerCapture = () => {}

  // The only use of a Worker in the application: beating every 25 ms.
  window.Worker = class {
    timer = setInterval(() => this.onmessage?.({}), 25)
    terminate() {
      clearInterval(this.timer)
    }
  }

  // A phone has no mouse, and so no keyboard whose letters would be drawn on the instrument.
  const media = window.matchMedia.bind(window)
  window.matchMedia = (query) => media(query === '(any-pointer: fine)' && window.name !== 'stage' ? 'not all' : query)

  const memory = new Map(Object.entries(film.memory[window.name] ?? {}))
  const sessionStorage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) }
  Object.defineProperty(window, 'sessionStorage', { value: sessionStorage })

  const load = window.fetch.bind(window)
  window.fetch = async (...args) => {
    film.busy++
    try {
      const res = await load(...args)
      return new Response(await res.arrayBuffer(), res)
    } finally {
      film.busy--
    }
  }

  window.WebSocket = class {
    static OPEN = 1
    readyState = 0
    wire = {
      send: (message) => {
        const data = JSON.stringify(message)
        setTimeout(() => this.readyState === 1 && this.onmessage?.({ data }), NETWORK_MS)
      },
      close: () => {
        this.readyState = 3
      },
    }
    constructor() {
      setTimeout(() => {
        this.readyState = 1
        film.room.connect(this.wire)
        this.onopen?.()
      }, NETWORK_MS)
    }
    send(raw) {
      setTimeout(() => film.room.receive(this.wire, raw), NETWORK_MS)
    }
    close() {
      this.wire.close()
      film.room.disconnect(this.wire)
    }
  }

  /** The score is written during the shoot; the sound is computed in one go at the end. */
  window.AudioContext = class extends OfflineAudioContext {
    #born = film.now
    #state = 'suspended'
    constructor() {
      super(2, RATE * film.seconds, RATE)
      film.contexts.push({ name: window.name, at: film.now, ctx: this })
    }
    get currentTime() {
      return (film.now - this.#born) / 1000
    }
    get state() {
      return this.#state
    }
    async resume() {
      this.#state = 'running'
      this.dispatchEvent(new Event('statechange'))
    }
    async decodeAudioData(data) {
      film.busy++
      try {
        return await super.decodeAudioData(data)
      } finally {
        film.busy--
      }
    }
  }
  const { start } = AudioBufferSourceNode.prototype
  const { stop } = AudioScheduledSourceNode.prototype
  AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0) {
    const at = Math.max(when, this.context.currentTime)
    this.endsAt = this.loop ? Number.POSITIVE_INFINITY : at + (this.buffer.duration - offset) / this.playbackRate.value
    const watch = () => {
      const left = this.endsAt - this.context.currentTime
      if (left > 1e-3) setTimeout(watch, Math.min(left, 1) * 1000)
      else this.onended?.()
    }
    setTimeout(watch, 500)
    start.call(this, at, offset)
  }
  AudioScheduledSourceNode.prototype.stop = function (when = 0) {
    const at = Math.max(when, this.context.currentTime)
    this.endsAt = Math.min(this.endsAt, at)
    stop.call(this, at)
  }
  // Disconnecting now would erase a sound already played but not yet computed.
  AudioNode.prototype.disconnect = () => {}
})()
