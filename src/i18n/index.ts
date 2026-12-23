import { PAGE_LANGUAGE } from '../site'
import { lasting } from '../ui/dom'
import { en, type Words } from './en'
import { fr } from './fr'

export type Language = 'en' | 'fr'
const WORDS: Record<Language, Words> = { en, fr }

const isLanguage = (v: unknown): v is Language => v === 'en' || v === 'fr'

/** What the visitor chose, else French on the French page, else whichever their browser would rather read. */
function preferred(): Language {
  const chosen = lasting.get('language')
  if (isLanguage(chosen)) return chosen
  if (PAGE_LANGUAGE === 'fr') return 'fr'
  return navigator.languages.map((tag) => tag.slice(0, 2)).find(isLanguage) ?? 'en'
}

export let language = preferred()
/** Every text on the page. A live binding: whoever imports it always reads the current language. */
export let t = WORDS[language]

const listeners = new Set<() => void>()

/** Calls `speak` each time the language changes. Returns what stops it. */
export function onLanguage(speak: () => void): () => void {
  listeners.add(speak)
  return () => listeners.delete(speak)
}

function speak(): void {
  document.documentElement.lang = language
  document.title = t.name
  for (const fn of listeners) fn()
}
speak()

/** Makes `button` switch to the other language. It is written in that language, for whoever needs it. */
export function languageSwitch(button: HTMLElement): void {
  const show = () => {
    button.lang = language === 'en' ? 'fr' : 'en'
    button.textContent = WORDS[button.lang as Language].itself
  }
  button.onclick = () => {
    language = button.lang as Language
    t = WORDS[language]
    lasting.set('language', language)
    speak()
  }
  onLanguage(show)
  show()
}

export const decimal = (v: number) =>
  v.toLocaleString(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).replace('-', '−')
