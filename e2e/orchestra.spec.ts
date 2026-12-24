import { type Browser, expect, type Page, test } from '@playwright/test'
import pkg from '../package.json' with { type: 'json' }
import { NODE, PAGES } from '../playwright.config'

interface Heard {
  id: string
  /** When the note comes out of the speaker, on the clock shared by the whole machine. */
  at: number
}

/** Records when each note scheduled by a page really comes out. */
const listen = () => {
  const w = window as unknown as { heard: Heard[] }
  w.heard = []
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (when = 0, ...rest) {
    const { ctx } = { ctx: this.context as AudioContext }
    const stamp = ctx.getOutputTimestamp()
    const at = performance.timeOrigin + (stamp.performanceTime ?? 0) + (when - (stamp.contextTime ?? 0)) * 1000
    w.heard.push({ id: `${this.playbackRate.value.toFixed(3)}`, at })
    return start.call(this, when, ...rest)
  }
}

async function openStage(page: Page, url = '/'): Promise<string> {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(url)
  await page.getByRole('button', { name: 'Start the orchestra' }).click()
  await expect(page.getByRole('button', { name: 'Pause' }).first()).toBeVisible()
  const code = page.locator('[data-ref=code]')
  // Without a server, there is no code to show.
  if (!url.startsWith(PAGES)) await expect(code).toHaveText(/^[B-Z]{4}$/)
  expect(errors).toEqual([])
  return (await code.textContent()) ?? ''
}

async function openPhone(
  browser: Browser,
  code: string,
  instrument: string,
  prepare?: (page: Page) => Promise<unknown>,
  site = '/',
): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  await prepare?.(page)
  await page.goto(`${site}#${code}`)
  await page.getByRole('button', { name: 'I am in the room' }).click()
  await page.getByRole('button', { name: 'Change instrument' }).click()
  await page.getByRole('button', { name: instrument }).click()
  await expect(page.getByRole('heading', { name: instrument })).toBeVisible()
  return page
}

/** Samples the background color, in a corner, at every frame shown. */
const watch = () => {
  const colors = new Set<string>()
  Object.assign(window, { colors })
  const { port1, port2 } = new MessageChannel()
  port1.onmessage = () => {
    const canvas = document.querySelector<HTMLCanvasElement>('.is-ready canvas, .player canvas')
    if (canvas?.width) colors.add(canvas.getContext('2d')?.getImageData(2, 2, 1, 1).data.slice(0, 3).join() ?? '')
  }
  const loop = () => {
    requestAnimationFrame(loop)
    // This message only arrives once the frame is rendered, hence after any resizing.
    port2.postMessage(0)
  }
  loop()
}

/** As if the phone were being locked, or woken up. */
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { value, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)

test('a phone takes a musician’s seat, falls asleep, comes back, then gives it back', async ({ page, browser }) => {
  const code = await openStage(page)
  expect(code).toMatch(/^[B-Z]{4}$/)
  const phone = await openPhone(browser, code, 'Harp')
  await expect(page.getByText('1 guest in the orchestra')).toBeVisible()
  const heldByPhones = () =>
    page.evaluate(() => {
      const { performer } = (
        window as unknown as { orchestra: { performer: { chairs: Set<{ inst: { id: string }; playing: boolean }> } } }
      ).orchestra
      return [...performer.chairs].filter((c) => !c.playing).map((c) => c.inst.id)
    })
  await expect.poll(heldByPhones).toEqual(['harp'])
  await setHidden(phone, true)
  await expect.poll(heldByPhones).toEqual([])
  await expect(page.getByText('1 guest in the orchestra')).toBeVisible()
  await setHidden(phone, false)
  await expect.poll(heldByPhones).toEqual(['harp'])
  await phone.close()
  await expect(page.getByText('No guests yet')).toBeVisible()
  await expect.poll(heldByPhones).toEqual([])
})

test('playing: the gesture reaches the podium and the score falls silent', async ({ page, browser }) => {
  const code = await openStage(page)
  const phone = await openPhone(browser, code, 'Marimba')
  await phone.mouse.move(200, 400)
  await phone.mouse.down()
  await expect(phone.getByText('It is in your hands.')).toBeVisible()
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { orchestra: { session: () => { musicians: { live: boolean }[] } } }).orchestra.session()
            .musicians[0]?.live,
      ),
    )
    .toBe(true)
  await phone.mouse.up()
  await expect(phone.getByText('The instrument is following the score.', { exact: false })).toBeVisible({ timeout: 12_000 })
})

test('the phone screen never goes black', async ({ page, browser }) => {
  const phone = await openPhone(browser, await openStage(page), 'Harp', (p) => p.addInitScript(watch))
  await phone.setViewportSize({ width: 844, height: 390 })
  await phone.waitForTimeout(300)
  const colors = await phone.evaluate(() => [...(window as unknown as { colors: Set<string> }).colors])
  expect(colors.length).toBeGreaterThan(1)
  expect(colors).not.toContain('0,0,0')
})

test('two phones play the same note at the same instant', async ({ page, browser }) => {
  const code = await openStage(page)
  const harp = () => openPhone(browser, code, 'Harp', (p) => p.addInitScript(listen))
  const phones = await Promise.all([harp(), harp()])
  await page.waitForTimeout(5000)
  for (const p of phones) await p.evaluate(() => ((window as unknown as { heard: Heard[] }).heard = []))
  await page.waitForTimeout(5000)
  const [a, b] = (await Promise.all(phones.map((p) => p.evaluate(() => (window as unknown as { heard: Heard[] }).heard)))) as [
    Heard[],
    Heard[],
  ]
  const gaps = a.flatMap((x) => {
    const twins = b.filter((y) => y.id === x.id && Math.abs(y.at - x.at) < 60)
    return twins.length ? [Math.min(...twins.map((y) => Math.abs(y.at - x.at)))] : []
  })
  gaps.sort((x, y) => x - y)
  const median = gaps[gaps.length >> 1] ?? Number.POSITIVE_INFINITY
  console.log(`${gaps.length} notes in common, median gap ${median.toFixed(2)} ms, worst ${gaps.at(-1)?.toFixed(2)} ms`)
  expect(gaps.length).toBeGreaterThan(10)
  expect(gaps.length).toBeGreaterThan(a.length * 0.85)
  // Below 1 ms on a quiet machine. A busy one disturbs the clocks, but never to the point of being heard.
  expect(median).toBeLessThan(10)
})

test('a phone reconnects and finds its seat again', async ({ page, browser }) => {
  const code = await openStage(page)
  const phone = await openPhone(browser, code, 'Horn')
  const nick = await phone.getByText('On stage, you are', { exact: false }).textContent()
  await phone.reload()
  await expect(phone.getByRole('heading', { name: 'the horn' })).toBeVisible()
  await phone.getByRole('button', { name: 'I am in the room' }).click()
  await expect(phone.getByText(nick ?? '')).toBeVisible()
  await expect(page.getByText('1 guest in the orchestra')).toBeVisible()
})

test('a reloaded stage finds its room and the ongoing concert again', async ({ page, browser }) => {
  const code = await openStage(page)
  const phone = await openPhone(browser, code, 'Flute')
  await page.goto('about:blank')
  await expect(phone.getByText('The stage screen has gone dark.', { exact: false })).toBeVisible()
  await page.goto('/')
  await page.getByRole('button', { name: 'Resume the concert' }).click()
  await expect(page.locator('[data-ref=code]')).toHaveText(code)
  await expect(page.getByText('1 guest in the orchestra')).toBeVisible()
  await expect(phone.getByText('The instrument is following the score.', { exact: false })).toBeVisible()
})

test('an unknown room says so plainly', async ({ page }) => {
  await page.goto('/#ZZZZ')
  await expect(page.getByRole('heading', { name: 'This room is empty' })).toBeVisible()
})

test('a phone forgotten in a pocket learns that the concert is over', async ({ page, browser }) => {
  let forget = () => {}
  const phone = await openPhone(browser, await openStage(page), 'Harp', (p) =>
    p.routeWebSocket(/\/ws\//, (ws) => {
      ws.connectToServer()
      forget = () => {
        void p.routeWebSocket(/\/ws\//, (next) => next.onMessage(() => next.send('{"t":"refused","why":"empty"}')))
        void ws.close()
      }
    }),
  )
  forget()
  await expect(phone.getByRole('heading', { name: 'This room is empty' })).toBeVisible()
  await expect(phone.getByRole('heading', { name: 'Harp' })).toBeHidden()
})

test('an outdated stage says so, without knocking at every door', async ({ page }) => {
  let knocks = 0
  await page.routeWebSocket(/\/ws\//, (ws) => {
    knocks++
    ws.onMessage(() => ws.send('{"t":"refused","why":"version"}'))
  })
  await page.goto('/')
  await expect(page.getByText('This page is out of date. Reload it.')).toBeVisible()
  await page.waitForTimeout(500)
  expect(knocks).toBe(1)
})

test('on a slow network, a double click takes a single seat', async ({ page }) => {
  await page.routeWebSocket(/\/ws\//, (ws) => {
    const server = ws.connectToServer()
    ws.onMessage((m) => setTimeout(() => server.send(m), 250))
  })
  await openStage(page)
  await page.getByRole('button', { name: 'Play the harp' }).evaluate((b: HTMLButtonElement) => {
    b.click()
    b.click()
  })
  const harps = page.getByRole('heading', { name: 'Harp' })
  await expect(harps.first()).toBeVisible()
  await page.waitForTimeout(600)
  await expect(harps).toHaveCount(1)
})

/** Holds back everything the server says to `page`, until the returned function is called. */
async function slowServer(page: Page): Promise<() => void> {
  const held: (() => void)[] = []
  let slow = true
  await page.routeWebSocket(/\/ws\//, (ws) => {
    ws.connectToServer().onMessage((m) => (slow ? held.push(() => ws.send(m)) : ws.send(m)))
  })
  return () => {
    slow = false
    for (const send of held) send()
  }
}

test('with a slow server, the concert starts in the tab, then moves to the room', async ({ page, browser }) => {
  const answer = await slowServer(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Play the harp' }).evaluate((b: HTMLButtonElement) => b.click())
  await expect(page.getByText('The code will appear as soon as the server answers.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Harp' })).toBeVisible()
  await expect(page.getByText('The instrument is following the score.', { exact: false })).toBeVisible()
  const satie = page.getByRole('radio', { name: 'Gymnopédie No. 1' })
  await page.getByText('Gymnopédie No. 1').click()
  await expect(satie).toBeChecked()

  answer()
  const code = page.locator('[data-ref=code]')
  await expect(code).toHaveText(/^[B-Z]{4}$/)
  await expect(page.getByText('No guests yet')).toBeVisible()
  await expect(satie).toBeChecked()
  await expect(page.getByRole('button', { name: 'Pause' }).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Harp' })).toHaveCount(1)
  await openPhone(browser, (await code.textContent()) ?? '', 'Flute')
  await expect(page.getByText('1 guest in the orchestra')).toBeVisible()
})

test('a slow server does not make a reloaded stage start its concert over', async ({ page }) => {
  const code = await openStage(page)
  const beginning = () =>
    page.evaluate(() => {
      type Orchestra = { session: () => { state: { segments: { t: number }[] } } }
      return (window as unknown as { orchestra: Orchestra }).orchestra.session().state.segments.at(-1)?.t
    })
  const before = await beginning()
  const answer = await slowServer(page)
  await page.reload()
  await page.getByRole('button', { name: 'Start the orchestra' }).click()
  await expect(page.getByText('The code will appear as soon as the server answers.')).toBeVisible()
  expect(await beginning()).not.toBe(before)
  answer()
  await expect(page.locator('[data-ref=code]')).toHaveText(code)
  await page.waitForTimeout(300)
  expect(await beginning()).toBe(before)
})

test('on a tablet, taking an instrument does not make the layout dither', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await openStage(page)
  await page.getByRole('button', { name: 'Play the harp' }).evaluate((b: HTMLButtonElement) => b.click())
  await expect(page.getByRole('heading', { name: 'Harp' })).toBeVisible()
  const layouts = await page.evaluate(async () => {
    const seen = new Set<string>()
    for (let i = 0; i < 30; i++) {
      await new Promise(requestAnimationFrame)
      seen.add(`${document.querySelector('.stage')?.className} ${document.querySelector('canvas')?.clientWidth}`)
    }
    return [...seen]
  })
  expect(layouts).toHaveLength(1)
})

test('a room only opens to its own page', async ({ request, baseURL }) => {
  const knock = async (origin: string) => {
    const headers = { Connection: 'Upgrade', Upgrade: 'websocket', Origin: origin }
    return (await request.get(`${baseURL}/ws/BCDF`, { headers })).status()
  }
  expect(await knock('https://elsewhere.example')).toBe(403)
  expect(await knock('null')).toBe(403)
})

test('on a server of one’s own, phones join, play and leave', async ({ page, browser }) => {
  const code = await openStage(page, NODE)
  await expect(page.locator('[data-ref=qr]')).toHaveAttribute('href', `${NODE}#${code}`)
  const harp = await openPhone(browser, code, 'Harp', undefined, NODE)
  const flute = await openPhone(browser, code, 'Flute', undefined, NODE)
  await expect(page.getByText('2 guests in the orchestra')).toBeVisible()
  await page.getByRole('button', { name: 'Pause' }).first().click()
  await expect(harp.getByText('The instrument is following the score.', { exact: false })).toBeHidden()
  await flute.close()
  await expect(page.getByText('1 guest in the orchestra')).toBeVisible()
})

test('alone, without a server: the orchestra plays and has a seat to offer', async ({ page }) => {
  await openStage(page, PAGES)
  await expect(page.getByText('Solo room, no server')).toBeVisible()
  await page.getByRole('button', { name: 'Play the harp' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Harp' })).toBeVisible()
  await page.keyboard.down('KeyD')
  await expect(page.getByText('It is in your hands.')).toBeVisible()
  await page.keyboard.up('KeyD')
  await page.getByRole('button', { name: 'Give the seat back' }).click()
  await expect(page.getByRole('heading', { name: 'Harp' })).toBeHidden()
})

test('without a server, the page knocks at no door and tells how to have phones join', async ({ page }) => {
  const noise: string[] = []
  page.on('console', (m) => m.type() === 'error' && noise.push(m.text()))
  page.on('websocket', (ws) => noise.push(ws.url()))
  await page.goto(PAGES)
  await expect(page.getByText('You can take the place of any one of them.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Invite' }).click()
  await expect(page.getByRole('dialog', { name: 'Invite musicians' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'See how to run it' })).toHaveAttribute(
    'href',
    `${pkg.repository}#run-it-at-home`,
  )
  expect(noise).toEqual([])
})

test('the code of the film leads to an orchestra of one’s own, with or without a server', async ({ page }) => {
  expect(await openStage(page, '/#OPUS')).toMatch(/^[B-Z]{4}$/)
  await page.goto('about:blank')
  await openStage(page, `${PAGES}#OPUS`)
  await expect(page.getByText('Solo room, no server')).toBeVisible()
})

/** A small phone, with the bars of the browser, in the language with the longest words. */
const SMALL = { viewport: { width: 375, height: 553 }, locale: 'fr-FR', hasTouch: true, isMobile: true }

test('on a phone, the orchestra fills the screen, then steps back to let the controls in', async ({ browser }) => {
  const page = await (await browser.newContext(SMALL)).newPage()
  await page.goto(PAGES)
  const start = page.getByRole('button', { name: 'Lancer l’orchestre' })
  const podium = async () => (await page.locator('.podium').boundingBox())?.width
  await expect.poll(podium).toBeGreaterThan(84)
  const margin = await start.evaluate((button) => {
    const circle = button.getBoundingClientRect()
    const text = document.createRange()
    text.selectNodeContents(button.querySelector('span') as HTMLElement)
    const corners = [...text.getClientRects()].flatMap((r) =>
      [r.left, r.right].flatMap((x) =>
        [r.top, r.bottom].map((y) => Math.hypot(x - circle.x - circle.width / 2, y - circle.y - circle.height / 2)),
      ),
    )
    return circle.width / 2 - Math.max(...corners)
  })
  expect(margin).toBeGreaterThan(4)
  await start.click()
  await expect.poll(podium).toBeLessThan(70)
})

/** Words with something drawn behind them, or out of the screen. */
const clashes = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector('canvas') as HTMLCanvasElement
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
    const scale = canvas.width / canvas.clientWidth
    const words = [
      ...document.querySelectorAll(
        '.stage-title span, h2, .door > *, .player p, .player-tools button, .pieces span, .dial > p, .tools > *',
      ),
    ]
    return words
      .filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .filter((el) => {
        const text = document.createRange()
        text.selectNodeContents(el)
        return [...text.getClientRects()].some(({ left, right, top, bottom, width, height }) => {
          if (width === 0) return false
          if (left < 0 || right > innerWidth || top < 0 || bottom > innerHeight) return true
          const { data } = ctx.getImageData(left * scale, top * scale, width * scale, height * scale)
          return new Uint32Array(data.buffer).some((pixel, _, all) => pixel !== all[0])
        })
      })
      .map((el) => el.textContent?.trim())
  })

test('on a phone, upright or lying down, no drawing runs into the words', async ({ browser }) => {
  const stage = await (await browser.newContext(SMALL)).newPage()
  await stage.goto('/')
  await expect(stage.locator('canvas')).toBeVisible()
  const check = async (...pages: Page[]) => {
    for (const [width, height] of [
      [320, 454],
      [375, 553],
      [390, 664],
      [667, 331],
      [844, 340],
    ] as const)
      for (const page of pages) {
        await page.setViewportSize({ width, height })
        await expect.poll(() => clashes(page)).toEqual([])
      }
  }
  await check(stage)
  await stage.getByRole('button', { name: 'Lancer l’orchestre' }).click()
  const code = stage.locator('[data-ref=code]')
  await expect(code).toHaveText(/^[B-Z]{4}$/)
  const phone = await (await browser.newContext(SMALL)).newPage()
  await phone.goto(`/#${await code.textContent()}`)
  await phone.getByRole('button', { name: 'Je suis dans la salle' }).click()
  // Of all the instruments, the lowest drum of the timpani comes closest to the words.
  await phone.getByRole('button', { name: 'Changer d’instrument' }).click()
  await phone.getByRole('button', { name: 'Timbales' }).click()
  await expect(phone.getByRole('heading', { name: 'Timbales' })).toBeVisible()
  await check(phone)
  // Back at the door, the phone finds its instrument again, with a name on two lines.
  await phone.reload()
  await expect(phone.getByRole('heading', { name: 'les timbales' })).toBeVisible()
  await check(stage, phone)
})

test('on a phone, an instrument taken on the stage fills the screen, upright or lying down', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  await openStage(page, PAGES)
  await page.getByRole('button', { name: 'Play the violins' }).evaluate((b: HTMLButtonElement) => b.click())
  const player = page.locator('.player')
  await expect(player).toContainText('Slide back and forth like a bow.')
  await expect(player).not.toContainText('press the keys')
  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => player.evaluate((p) => [p.clientWidth, p.clientHeight])).toEqual([width, height])
  }
})
