import { expect, type Page, test } from '@playwright/test'
import { PAGES } from '../playwright.config'
import { en } from '../src/i18n/en'

/** Every fixed text of a dictionary. */
function fixed(words: unknown): string[] {
  if (typeof words === 'string') return [words.trim()]
  return typeof words === 'object' && words !== null ? Object.values(words).flatMap(fixed) : []
}
/** Written alike in both languages. */
const ALIKE = ['Tempo', 'Instrument', 'Glockenspiel', 'Marimba']
const ENGLISH = new Set(fixed({ ...en, itself: '' }).filter((text) => !ALIKE.includes(text)))

/** Whatever English is left on a page, for the eye or for screen readers. */
async function englishOn(page: Page): Promise<string[]> {
  const texts = await page.evaluate(() => {
    const out = [document.title]
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) out.push(walker.currentNode.nodeValue ?? '')
    for (const el of document.querySelectorAll('[aria-label]')) out.push(el.ariaLabel ?? '')
    return out.map((text) => text.trim())
  })
  return texts.filter((text) => text !== '' && ENGLISH.has(text))
}

const start = async (page: Page, name: string) => {
  await page.getByRole('button', { name }).click()
  await expect(page.locator('[data-ref=code]')).toHaveText(/^[B-Z]{4}$/)
}

test('the stage changes language in the middle of a concert, without missing a beat', async ({ page }) => {
  await page.goto('/')
  await start(page, 'Start the orchestra')
  await page.getByRole('button', { name: 'Play the harp' }).evaluate((b: HTMLButtonElement) => b.click())
  await expect(page.getByRole('heading', { name: 'Harp', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Backstage' }).click()
  await expect(page.getByRole('heading', { name: 'Backstage' })).toBeVisible()
  expect((await englishOn(page)).length).toBeGreaterThan(40)
  await page.evaluate(() => {
    type Orchestra = { engine: { ctx: AudioContext }; session: () => object }
    const { engine, session } = (window as unknown as { orchestra: Orchestra }).orchestra
    const before = session()
    const events: string[] = []
    engine.ctx.addEventListener('statechange', () => events.push(engine.ctx.state))
    Object.assign(window, { unmoved: () => session() === before && events.length === 0 })
  })

  await page.getByRole('button', { name: 'Français' }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
  await expect(page).toHaveTitle('Orchestre de poche')
  await expect(page.getByRole('heading', { name: 'Harpe', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Coulisses' })).toBeVisible()
  await expect(page.getByRole('slider', { name: 'Nuance' })).toBeVisible()
  expect(await englishOn(page)).toEqual([])
  expect(await page.evaluate(() => (window as unknown as { unmoved: () => boolean }).unmoved())).toBe(true)

  await page.reload()
  await expect(page.getByRole('button', { name: 'Reprendre le concert' })).toBeVisible()
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('button', { name: 'Resume the concert' })).toBeVisible()
})

test('the French page speaks French to anyone, and its QR code leads to the page every phone shares', async ({ page }) => {
  const missing: string[] = []
  page.on('response', (r) => r.status() >= 400 && missing.push(r.url()))
  for (const site of ['http://localhost:4173/', PAGES]) {
    await page.goto(`${site}fr/`)
    await expect(page.getByRole('heading', { name: 'Orchestre de poche' })).toBeVisible()
    await page.getByRole('button', { name: 'Lancer l’orchestre' }).click()
    await expect(page.getByRole('button', { name: 'Mettre en pause' }).first()).toBeVisible()
    expect(await englishOn(page)).toEqual([])
  }
  expect(missing).toEqual([])
  await page.goto('/fr/')
  await start(page, 'Lancer l’orchestre')
  const code = await page.locator('[data-ref=code]').textContent()
  await expect(page.locator('[data-ref=qr]')).toHaveAttribute('href', `http://localhost:4173/#${code}`)
})

test.describe('in a French browser', () => {
  test.use({ locale: 'fr-FR' })

  test('the stage speaks French, and every phone its own language', async ({ page, browser }) => {
    await page.goto('/')
    await start(page, 'Lancer l’orchestre')
    const code = await page.locator('[data-ref=code]').textContent()
    // Neither French nor English: such a phone gets English.
    const phone = await (await browser.newContext({ locale: 'pt-BR', viewport: { width: 390, height: 844 } })).newPage()
    await phone.goto(`/#${code}`)
    await expect(phone.getByRole('button', { name: 'Go on stage' })).toBeVisible()
    await expect(phone.getByRole('heading', { name: 'the harp' })).toBeVisible()
    await phone.getByRole('button', { name: 'Français' }).click()
    await expect(phone.getByRole('heading', { name: 'la harpe' })).toBeVisible()
    await phone.getByRole('button', { name: 'Entrer en scène' }).click()
    await expect(phone.getByText('L’instrument suit la partition.', { exact: false })).toBeVisible()
    expect(await englishOn(phone)).toEqual([])
    await expect(page.getByText('1 téléphone dans l’orchestre')).toBeVisible()
    expect(await englishOn(page)).toEqual([])
  })
})
