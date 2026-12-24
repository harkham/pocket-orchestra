import { expect, it, vi } from 'vitest'
import { INSTRUMENTS } from '../shared/instruments'

vi.stubGlobal('navigator', { language: 'fr-FR' })
const { KEYS, letters, placesOn } = await import('../src/player/keys')

it('puts every key in the middle of a string, a bar or a drum, from the lowest to the highest', () => {
  for (const { id, cells } of INSTRUMENTS) {
    const places = placesOn(cells)
    expect(places, id).toEqual([...new Set(places)].sort((a, b) => a - b))
    expect(places, id).toHaveLength(cells === 0 ? KEYS.length : Math.min(cells, KEYS.length))
    if (cells === 0) continue
    for (const u of places) expect((u * cells) % 1, id).toBeCloseTo(0.5)
    expect(places[0], id).toBeCloseTo(0.5 / cells)
    expect(places.at(-1), id).toBeCloseTo(1 - 0.5 / cells)
  }
})

it('guesses the letters of a French keyboard in a browser that does not tell', () => {
  expect(letters.join('')).toBe('QSDFGHJKLM')
})
