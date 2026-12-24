import { type Browser, expect, type Page, test } from '@playwright/test'

interface Chairs {
  orchestra: { performer: { chairs: Set<{ inst: { id: string }; playing: boolean }> } }
}
/** Which parts a device leaves to somebody else. */
const silentOn = (page: Page) => () =>
  page.evaluate(() => {
    const { performer } = (window as unknown as Chairs).orchestra
    return [...performer.chairs].filter((c) => !c.playing).map((c) => c.inst.id)
  })

/** Counts the sounds that start on a page. */
const count = () => {
  const w = window as unknown as { sounds: number }
  w.sounds = 0
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (...args) {
    w.sounds++
    return start.apply(this, args)
  }
}
const soundsOn = (page: Page) => page.evaluate(() => (window as unknown as { sounds: number }).sounds)

/** On a busy machine, decoding the sounds of the whole orchestra takes a while. */
const loaded = (page: Page, id: string) =>
  page.waitForFunction((id) => {
    type Loading = { orchestra: { performer: { sampler: { isReady(id: string): boolean } } } }
    return (window as unknown as Loading).orchestra.performer.sampler.isReady(id)
  }, id)

const computer = async (browser: Browser) => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  await page.addInitScript(count)
  return page
}

async function openStage(browser: Browser): Promise<[page: Page, code: string]> {
  const page = await computer(browser)
  await page.goto('/')
  await page.getByRole('button', { name: 'Start the orchestra' }).click()
  const code = page.locator('[data-ref=code]')
  await expect(code).toHaveText(/^[B-Z]{4}$/)
  return [page, (await code.textContent()) ?? '']
}

test('two computers far apart play together: each hears the orchestra, and the other', async ({ browser }) => {
  const [stage, code] = await openStage(browser)

  // The second one was given the code over the phone.
  const friend = await computer(browser)
  await friend.goto('/')
  await friend.getByRole('button', { name: 'I have a code' }).click()
  const field = friend.getByRole('textbox', { name: 'Room code' })
  await field.fill('nope')
  await field.press('Enter')
  await expect(friend.getByText('A code is four letters long, without vowels.')).toBeVisible()
  await field.fill(code.toLowerCase())
  await field.press('Enter')
  await friend.getByRole('button', { name: 'I am somewhere else' }).click()

  // They see the stage beside their instrument, and pick another one there.
  await expect(friend.getByText('You are the first guest')).toBeVisible()
  await expect(friend.getByText('Canon in D')).toBeVisible()
  await friend.getByRole('button', { name: 'Change instrument' }).click()
  await friend.getByRole('button', { name: 'Marimba' }).click()
  await expect(friend.getByRole('heading', { name: 'Marimba' })).toBeVisible()
  await expect(stage.getByText('1 guest in the orchestra')).toBeVisible()

  // The stage keeps the part of someone it cannot hear; they hear everyone but themselves from the ensemble.
  await expect.poll(silentOn(friend)).toEqual(['marimba'])
  await expect.poll(silentOn(stage)).toEqual([])

  // The friend takes over: the stage swaps the score for their gestures.
  await stage.getByRole('button', { name: 'Pause' }).first().click()
  await stage.waitForTimeout(1500)
  await loaded(stage, 'marimba')
  const before = await soundsOn(stage)
  for (const key of ['KeyD', 'KeyF', 'KeyJ']) await friend.keyboard.press(key, { delay: 60 })
  await expect.poll(silentOn(stage)).toEqual(['marimba'])
  await expect.poll(async () => (await soundsOn(stage)) - before).toBe(3)

  // And the other way round: the conductor sits down, and the friend hears them.
  await stage.getByRole('button', { name: 'Play the glockenspiel' }).evaluate((b: HTMLButtonElement) => b.click())
  await expect(stage.getByRole('heading', { name: 'Glockenspiel' })).toBeVisible()
  await expect(friend.getByText('You and 1 other guest')).toBeVisible()
  await loaded(friend, 'glockenspiel')
  const heard = await soundsOn(friend)
  await stage.keyboard.press('KeyG', { delay: 60 })
  await expect.poll(silentOn(friend)).toEqual(expect.arrayContaining(['marimba', 'glockenspiel']))
  await expect.poll(async () => (await soundsOn(friend)) - heard).toBe(1)
})

test('in the same room, a computer shows the stage but only sounds its own instrument', async ({ browser }) => {
  const [stage, code] = await openStage(browser)
  const guest = await computer(browser)
  await guest.goto(`/#${code}`)
  await guest.getByRole('button', { name: 'I am in the room' }).click()
  await expect(guest.getByText('You are the first guest')).toBeVisible()
  await expect(guest.getByText('Or press the keys shown.', { exact: false })).toBeVisible()
  await expect.poll(silentOn(stage)).toEqual(['harp'])
  expect(await guest.evaluate(() => (window as unknown as Chairs).orchestra.performer)).toBeUndefined()
  // Squeezed until nothing of the instrument is left, it keeps quiet about it.
  const errors: string[] = []
  guest.on('pageerror', (e) => errors.push(String(e)))
  await guest.setViewportSize({ width: 30, height: 300 })
  await guest.waitForTimeout(300)
  expect(errors).toEqual([])
})

test('a distant musician hears the orchestra on a phone too, and a wrong code leads somewhere', async ({ browser }) => {
  const [stage, code] = await openStage(browser)
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const phone = await context.newPage()
  await phone.goto('/#ZZZZ')
  await expect(phone.getByRole('link', { name: 'Open a stage of your own' })).toHaveAttribute('href', /:4173\/$/)
  await phone.goto('about:blank')
  await phone.goto(`/#${code}`)
  await phone.getByRole('button', { name: 'I am somewhere else' }).click()
  await expect(phone.getByRole('heading', { name: 'Harp' })).toBeVisible()
  await expect(phone.locator('.stage')).toHaveCount(0)
  await expect.poll(silentOn(phone)).toEqual(['harp'])
  await expect.poll(silentOn(stage)).toEqual([])
  // Nothing to listen to with the microphone.
  await expect(stage.getByRole('button', { name: 'Tune' })).toBeHidden()
})
