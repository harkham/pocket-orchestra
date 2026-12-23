/**
 * Checks commit messages. release-please draws the version number and the CHANGELOG from them, and silently
 * ignores those it cannot read.
 *
 *   node scripts/check-commits.mjs --file .git/COMMIT_EDITMSG   the message being written, from the hook
 *   node scripts/check-commits.mjs --range main..HEAD           the commits of a branch
 *   node scripts/check-commits.mjs --title "feat: …"            the title of a pull request
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const TYPES = ['feat', 'fix', 'perf', 'revert', 'docs', 'style', 'refactor', 'test', 'build', 'ci', 'chore']
const HEADER = new RegExp(`^(${TYPES.join('|')})(\\([^()]+\\))?!?: \\S`)

const HELP = `
Expected, in English: type: description, or type(scope): description
  fix: start the sound on iPhone        patch release
  feat: add the clarinet                minor release
  feat!: change the room format         major release
Types: ${TYPES.join(', ')}.
No space before the colon. To undo a commit: “revert: …”.
`

const git = (args, input) => execFileSync('git', args, { encoding: 'utf8', input })

/** What is wrong with a message, or null. */
function problem(message) {
  const [header = '', ...body] = message.split('\n')
  if (!HEADER.test(header)) return 'the first line does not follow the format'
  // Written any other way, it would pass for an ordinary sentence, and a breaking change would go out as a patch.
  const breaking = body.find((l) => /^breaking[ -]change/i.test(l) && !/^BREAKING[ -]CHANGE: \S/.test(l))
  if (breaking) return `“${breaking.trim()}” must be written “BREAKING CHANGE: description”`
  return null
}

/** The message as Git will record it: without the editor's comments, nor the diff of “commit -v”. */
const clean = (raw) => git(['stripspace', '--strip-comments'], raw.split(/^. -+ >8 -+$/m)[0])

/** Merges, and commits to be squashed before pushing: Git writes these messages itself. */
const isAutomatic = (message) => /^(Merge |(fixup|squash|amend)! )/.test(message)

function messages(mode, value) {
  if (mode === '--title') return [value]
  if (mode === '--file') return [clean(readFileSync(value, 'utf8'))].filter((m) => !isAutomatic(m))
  if (mode === '--range') return git(['log', '--no-merges', '--reverse', '--format=%B%x00', value]).split('\0').slice(0, -1)
  throw new Error('Usage: check-commits.mjs --file <file> | --range <a..b> | --title <title>')
}

const [mode, value = ''] = process.argv.slice(2)
let refused = 0
for (const message of messages(mode, value).map((m) => m.trim())) {
  const why = problem(message)
  if (why) refused++
  if (why || mode !== '--file')
    console.log(`${why ? 'refused ' : 'accepted'}  ${message.split('\n')[0]}${why ? `\n          ${why}` : ''}`)
}
if (refused > 0) {
  console.error(HELP)
  process.exitCode = 1
}
