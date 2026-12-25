/// Talks with villagers that are played through the app again; see test-fixtures/village-talks/README.md.
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const SAVE = 'skellyspeak.sqlite3'

export interface Run {
  /** Which of the native tests, by the beginning of their names or a part of it. */
  tests: string[]
  /** Tests that are only run by hand. */
  byHand: boolean
  env: Record<string, string>
}

const usage = `npm run talks                                plays the recorded sentences and talks
npm run talks -- record sentences            asks about the sentences again
npm run talks -- record <talk>… [--trust]    has talks; asks for what is not recorded yet
npm run talks -- take [save]                 takes your own talks out of a save (close the app first)
npm run talks -- own                         plays your own talks`

/** Where the app has its save on this kind of computer. */
export function ownSave(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, home: string): string {
  const data = platform === 'win32' ? env.APPDATA ?? join(home, 'AppData', 'Roaming')
    : platform === 'darwin' ? join(home, 'Library', 'Application Support')
      : env.XDG_DATA_HOME ?? join(home, '.local', 'share')
  return join(data, 'com.freemocap.skellyspeak', SAVE)
}

/** What a command line asks for. `take` is for whoever calls this to give a save that nobody is writing to. */
export function runFor(args: readonly string[]): Run {
  const [what, ...rest] = args
  if (what === undefined) return { tests: ['application::village_talks::', 'world::hearing::'], byHand: false, env: {} }
  if (what === 'own' && !rest.length) return { tests: ['talks_of_ones_own'], byHand: true, env: {} }
  if (what === 'take' && rest.length === 1) return { tests: ['takes_talks_out_of_a_save'], byHand: true, env: { SKELLY_SAVE: resolve(rest[0]) } }
  if (what === 'record') {
    const trust = rest.includes('--trust')
    const names = rest.filter(name => name !== '--trust')
    if (names.length === 1 && names[0] === 'sentences' && !trust) return { tests: ['records_what_is_heard_in_the_sentences'], byHand: true, env: {} }
    if (names.length && !names.includes('sentences') && !names.some(name => name.startsWith('-'))) {
      const talks = names.map(name => name.endsWith('.yaml') ? resolve(name) : name)
      return { tests: ['records_talks'], byHand: true, env: { SKELLY_TALKS: talks.join(','), ...(trust && { SKELLY_TRUST: '1' }) } }
    }
  }
  throw new Error(usage)
}

function play({ tests, byHand, env }: Run): number {
  const args = ['test', '--manifest-path', 'native/Cargo.toml', '--lib', '--', ...(byHand ? ['--ignored', '--nocapture'] : []), ...tests]
  const result = spawnSync('cargo', args, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } })
  if (result.error) throw result.error
  return result.status ?? 1
}

/** The app’s own save is never opened: what is read is a copy, and that is gone afterwards. */
function take(save: string): number {
  if (!existsSync(save)) throw new Error(`There is no save at ${save}.`)
  const folder = mkdtempSync(join(tmpdir(), 'skellyspeak-talks-'))
  try {
    for (const part of ['', '-wal', '-shm']) if (existsSync(save + part)) copyFileSync(save + part, join(folder, SAVE + part))
    return play(runFor(['take', join(folder, SAVE)]))
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  process.exitCode = args[0] === 'take' && args.length <= 2
    ? take(resolve(args[1] ?? ownSave(process.platform, process.env, homedir())))
    : play(runFor(args))
}
