import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { en } from '../src/i18n/en'
import { fr } from '../src/i18n/fr'

/** Every text of a dictionary, by its path. Functions are called with arguments of their own name. */
function texts(words: unknown, path = ''): [path: string, text: string][] {
  if (typeof words === 'string') return [[path, words]]
  if (typeof words === 'function') return [[path, words(...['‹a›', '‹b›'].slice(0, words.length))]]
  if (typeof words !== 'object' || words === null) return []
  return Object.entries(words).flatMap(([key, value]) => texts(value, path ? `${path}.${key}` : key))
}

describe('the two languages', () => {
  it('leave nothing untranslated', () => {
    const french = new Map(texts(fr))
    const same = texts(en).filter(([path, text]) => french.get(path) === text)
    // The name, and words that are written alike in both languages.
    expect(same.map(([, text]) => text)).toEqual(['Tutti', 'Tutti', 'Tempo', 'Instrument', 'Glockenspiel', 'Marimba'])
  })

  it('leave nothing blank, and use the same arguments', () => {
    const slots = (text = '') => [...text.matchAll(/‹\w›/g)].map(String).sort()
    const french = new Map(texts(fr))
    for (const [path, text] of texts(en)) {
      expect(text.trim(), path).not.toBe('')
      expect(french.get(path)?.trim(), path).not.toBe('')
      expect(slots(french.get(path)), path).toEqual(slots(text))
    }
  })

  it('count one guest in the singular', () => {
    for (const { stage } of [en, fr]) {
      expect(stage.guests(1)).not.toBe(stage.guests(2).replace('2', '1'))
      expect(stage.withYou(1)).not.toBe(stage.withYou(2).replace('2', '1'))
    }
  })

  it('follow the typography of each', () => {
    for (const [path, text] of texts(fr)) {
      expect(text, `fr ${path}`).not.toMatch(/ [:;?!»]|« |'/)
      expect(text, `fr ${path}`).not.toMatch(/[^\s\u00a0][:;?!»](\s|$)/)
    }
    for (const [path, text] of texts(en)) expect(text, `en ${path}`).not.toMatch(/\s[:;?!]|'/)
  })
})

describe('the two pages', () => {
  const page = (path: string) => readFileSync(path, 'utf8')
  /** The tags of a page, without what is meant to be read. */
  const skeleton = (html: string) =>
    html
      .replace(/(content|lang)="[^"]*"/g, '$1')
      .replace(/>[^<\n]+</g, '><')
      .replaceAll('"../', '"./')
      .split('\n')

  it('only differ by their language', () => {
    expect(skeleton(page('fr/index.html'))).toEqual(skeleton(page('index.html')))
  })

  it('bear the name the application gives itself', () => {
    expect(page('index.html')).toContain(`<title>${en.name}</title>`)
    expect(page('fr/index.html')).toContain(`<title>${fr.name}</title>`)
  })
})
