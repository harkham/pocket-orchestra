import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'

const check = (title: string) => spawnSync(process.execPath, ['scripts/check-commits.mjs', '--title', title]).status

describe('commit messages', () => {
  it.each([
    'fix: tune the harp',
    'feat(stage): add the clarinet',
    'feat!: change the room format',
    'chore(main): release 0.1.0',
    'feat: change the rooms\n\nBREAKING CHANGE: reload the page',
  ])('accepts “%s”', (title) => expect(check(title)).toBe(0))

  it.each([
    'Tune the harp',
    'fix : tune the harp',
    'fix:tune the harp',
    'Fix: tune the harp',
    'harp: tune',
    'Revert "feat: add the clarinet"',
    'feat: change the rooms\n\nBREAKING CHANGE : reload the page',
  ])('refuses “%s”', (title) => expect(check(title)).toBe(1))
})
