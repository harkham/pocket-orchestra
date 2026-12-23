/** Finds an element of the template by its `data-ref`. */
export type Refs = <E extends Element = HTMLElement>(ref: string) => E

/** Builds a fragment from a static template, and finds its named elements. */
export function build<T extends HTMLElement>(html: string): { root: T; $: Refs } {
  const template = document.createElement('template')
  template.innerHTML = html.trim()
  const root = template.content.firstElementChild as T
  return {
    root,
    $: <E extends Element>(ref: string) => {
      const found = root.querySelector<E>(`[data-ref="${ref}"]`)
      if (!found) throw new Error(`Missing element: ${ref}`)
      return found
    },
  }
}

/** Writes only when the text changes, so that screen readers do not repeat themselves. */
export function setText(el: Element, text: string): void {
  if (el.textContent !== text) el.textContent = text
}

/** Tints the edges of a mobile browser, so that the color reaches the very end of the screen. */
export function setThemeColor(color: string): void {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
}

export function randomId(length = 16): string {
  // getRandomValues rather than randomUUID, which does not exist over http on a local network.
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), (b) => (b % 36).toString(36)).join('')
}

/** Spaces calls out, without losing the last one. */
export function throttle<A extends unknown[]>(fn: (...args: A) => void, ms: number): (...args: A) => void {
  let last = 0
  let timer = 0
  return (...args) => {
    clearTimeout(timer)
    const wait = last + ms - performance.now()
    const run = () => {
      last = performance.now()
      fn(...args)
    }
    if (wait <= 0) run()
    else timer = window.setTimeout(run, wait)
  }
}

const memory = (storage: () => Storage) => ({
  get<T>(key: string): T | null {
    try {
      return JSON.parse(storage().getItem(key) ?? 'null')
    } catch {
      return null
    }
  },
  set(key: string, value: unknown): void {
    try {
      storage().setItem(key, JSON.stringify(value))
    } catch {
      // Private browsing: we will do without a memory.
    }
  },
})

/** What this tab remembers until it closes. */
export const store = memory(() => sessionStorage)
/** What this browser remembers from one visit to the next. */
export const lasting = memory(() => localStorage)
