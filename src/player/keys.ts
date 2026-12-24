/** The middle row of keys, whatever the keyboard layout. */
export const KEYS = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon']

/** Where each key falls on an instrument, from 0 to 1: always right on a string, a bar or a drum. */
export function placesOn(cells: number): number[] {
  if (cells === 0) return KEYS.map((_, i) => (i + 0.5) / KEYS.length)
  const n = Math.min(cells, KEYS.length)
  return Array.from({ length: n }, (_, i) => (Math.round((i * (cells - 1)) / (n - 1)) + 0.5) / cells)
}

/** What is printed on those keys. A guess at first, for browsers that will not tell. */
export const letters = [...(navigator.language.startsWith('fr') ? 'QSDFGHJKLM' : 'ASDFGHJKL;')]

type Layout = { getLayoutMap?: () => Promise<Map<string, string>> }
;(navigator as { keyboard?: Layout }).keyboard?.getLayoutMap?.().then(
  (map) => {
    for (const [i, code] of KEYS.entries()) letters[i] = map.get(code)?.toUpperCase() ?? (letters[i] as string)
  },
  () => {},
)

/** A key pressed says for sure what is printed on it. */
export function learn(key: number, e: KeyboardEvent): void {
  if (e.key.length === 1 && !e.shiftKey) letters[key] = e.key.toUpperCase()
}

/** A device without a mouse is a phone or a tablet: it has no keys to press. */
export const hasKeys = () => matchMedia('(any-pointer: fine)').matches
