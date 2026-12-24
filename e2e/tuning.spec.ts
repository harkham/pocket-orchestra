import { expect, test } from '@playwright/test'

interface Orchestra {
  engine: { ctx: AudioContext; trim: number; chirpAt(ms: number): void }
  session: () => { now(): number; on(type: 'tune', fn: (m: { at: number; every: number; order: string[] }) => void): void }
}

/**
 * The whole chain, from the conductor's order to the correction the phone receives. The microphone is replaced
 * with a loop on the output of the stage, where the phone's chirp is also played 180 ms late, as if it went
 * through a Bluetooth speaker.
 */
test('tuning by microphone corrects a phone that lags behind', async ({ page, browser }) => {
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect as (...a: unknown[]) => unknown
    const loops = new Map<BaseAudioContext, MediaStreamAudioDestinationNode>()
    const loopOf = (ctx: AudioContext) => {
      const loop = loops.get(ctx) ?? ctx.createMediaStreamDestination()
      loops.set(ctx, loop)
      return loop
    }
    AudioNode.prototype.connect = function (this: AudioNode, target: unknown, ...rest: unknown[]) {
      if (target instanceof AudioDestinationNode) connect.call(this, loopOf(this.context as AudioContext))
      return connect.call(this, target, ...rest)
    } as never
    navigator.mediaDevices.getUserMedia = async () => ([...loops.values()][0] as MediaStreamAudioDestinationNode).stream.clone()
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Start the orchestra' }).click()
  await expect(page.locator('[data-ref=code]')).toBeVisible()
  const code = await page.locator('[data-ref=code]').textContent()

  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  await phone.goto(`/#${code}`)
  await phone.getByRole('button', { name: 'I am in the room' }).click()
  await expect(page.getByText('1 guest in the orchestra')).toBeVisible()

  await page.evaluate(() => {
    const { engine, session } = (window as unknown as { orchestra: Orchestra }).orchestra
    const s = session()
    s.on('tune', ({ at, every, order }) => {
      const i = order.findIndex((id) => id !== 'host')
      engine.chirpAt(at + i * every + 180 - s.now() + performance.now())
    })
  })
  await page.waitForTimeout(1000)
  await page.getByRole('button', { name: 'Tune' }).click()
  await page.getByRole('button', { name: 'Listen to the room' }).click()
  await expect(page.getByText('The orchestra is in tune.', { exact: false })).toBeVisible({ timeout: 15_000 })
  const line = (await page.locator('[data-ref=tuneList] li').nth(1).textContent()) ?? ''
  const ms = Number(/: ([\d.]+)\u00a0ms earlier/.exec(line)?.[1])
  console.log(line)
  expect(Math.abs(ms - 180)).toBeLessThan(2)
  await expect
    .poll(() =>
      phone.evaluate(() => JSON.parse(Object.entries(sessionStorage).find(([k]) => k.startsWith('seat-'))?.[1] ?? '{}').trim),
    )
    .toBeCloseTo(ms, 1)
})
