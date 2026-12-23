export const FIELD = '#6a0f2b'
export const DEEP = '#3d0518'
export const PALE = '#ffe6e1'

const rgb = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.slice(1), 16)
  return [n >> 16, (n >> 8) & 255, n & 255]
}

const cache = new Map<string, string>()

/** Mixes two colors; `t` = share of the second. Memoized: called hundreds of times per frame. */
export function mix(a: string, b: string, t: number): string {
  const step = Math.round(Math.max(0, Math.min(1, t)) * 48)
  const key = a + b + step
  let out = cache.get(key)
  if (!out) {
    const x = rgb(a)
    const y = rgb(b)
    const c = x.map((v, i) => Math.round(v + ((y[i] as number) - v) * (step / 48)))
    out = `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`
    cache.set(key, out)
  }
  return out
}
