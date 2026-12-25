import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { ownSave, runFor } from './village-talks.ts'

const home = resolve('/home/somebody')

test('the save of the app is looked for where each kind of computer has it', () => {
  const file = ['com.freemocap.skellyspeak', 'skellyspeak.sqlite3']
  assert.equal(ownSave('win32', { APPDATA: join(home, 'Data') }, home), join(home, 'Data', ...file))
  assert.equal(ownSave('win32', {}, home), join(home, 'AppData', 'Roaming', ...file))
  assert.equal(ownSave('darwin', {}, home), join(home, 'Library', 'Application Support', ...file))
  assert.equal(ownSave('linux', {}, home), join(home, '.local', 'share', ...file))
  assert.equal(ownSave('linux', { XDG_DATA_HOME: join(home, 'data') }, home), join(home, 'data', ...file))
})

test('nothing but what is asked for by name goes to the AI', () => {
  assert.equal(runFor([]).byHand, false)
  assert.deepEqual(runFor(['record', 'cafe-morning', 'mine.yaml', '--trust']), {
    tests: ['records_talks'], byHand: true, env: { SKELLY_TALKS: `cafe-morning,${resolve('mine.yaml')}`, SKELLY_TRUST: '1' },
  })
  assert.deepEqual(runFor(['record', 'sentences']).tests, ['records_what_is_heard_in_the_sentences'])
  for (const wrong of [['record'], ['record', '--trust'], ['record', 'sentences', '--trust'], ['record', '--all'], ['play'], ['own', 'x']]) {
    assert.throws(() => runFor(wrong), /npm run talks/)
  }
})

test('every test that is named here exists', () => {
  const source = ['native/src/application/tests/village_talks/mod.rs', 'native/src/world/hearing/tests/sentences.rs']
    .map(file => readFileSync(resolve(import.meta.dirname, '..', file), 'utf8')).join('\n')
  const named = [['own'], ['take', 'x'], ['record', 'x'], ['record', 'sentences']].flatMap(args => runFor(args).tests)
  for (const name of named) assert.match(source, new RegExp(`fn ${name}\\(`))
})
