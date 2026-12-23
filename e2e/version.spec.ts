import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import pkg from '../package.json' with { type: 'json' }

test('backstage shows the version from package.json and the commit that was built', async ({ page }) => {
  const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()
  await page.goto('/')
  await page.getByRole('button', { name: 'Backstage' }).click()
  await expect(page.locator('.colophon')).toContainText(`Version ${pkg.version} (${commit}`)
})
