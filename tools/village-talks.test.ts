import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { ownSave, runFor, tell, type Heard } from './village-talks.ts'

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

test('nobody has visits with the AI without saying what they may cost', () => {
  assert.deepEqual(runFor(['listen', 'visits.yaml', '--spend', '0.25']), {
    tests: ['listens_to_villagers'], byHand: true, env: { SKELLY_VISITS: resolve('visits.yaml'), SKELLY_SPEND: '0.25' },
  })
  for (const wrong of [[], ['visits.yaml'], ['visits.yaml', '--spend'], ['visits.yaml', '0.25'], ['visits.yaml', '--spend', '0'], ['visits.yaml', '--spend', 'all'], ['visits.yaml', '--spend', '-1'], ['--spend', '0.25', 'visits.yaml'], ['visits.txt', '--spend', '0.25']]) {
    assert.throws(() => runFor(['listen', ...wrong]), /npm run talks/, wrong.join(' '))
  }
})

test('tells what was said on each visit, in the order of the visits', () => {
  const visit = { language: 'french', variety: 'french-france', scene: 'arrive-riddle', level: 'absolute_zero' }
  const had: Heard[] = [
    { ...visit, nth: 1, at: 'Lyon', who: ['guide', 'Camille', null], lines: [{ villager: 'Bonjour !', heard: null, state: 'complete' }, { learner: 'Oui', phrase: 'yes' }, { villager: null, heard: 'answered', state: 'failed' }] },
    { ...visit, nth: 0, at: 'Riyadh', who: ['guide', 'طارق', 'Ṭāriq'], scene: '', lines: [] },
  ]
  assert.equal(tell(had), [
    '1. Riyadh, with طارق (Ṭāriq) the guide · nothing in particular · french-france, absolute_zero', '',
    '2. Lyon, with Camille the guide · arrive-riddle · french-france, absolute_zero', '   Bonjour !', '     > Oui', '   nobody answered (failed)   [answered]',
  ].join('\n'))
})

test('every test that is named here exists', () => {
  const source = ['native/src/application/tests/village_talks/mod.rs', 'native/src/application/tests/village_talks/listening.rs', 'native/src/world/hearing/tests/sentences.rs']
    .map(file => readFileSync(resolve(import.meta.dirname, '..', file), 'utf8')).join('\n')
  const named = [['own'], ['take', 'x'], ['record', 'x'], ['record', 'sentences'], ['listen', 'x.yaml', '--spend', '1']].flatMap(args => runFor(args).tests)
  for (const name of named) assert.match(source, new RegExp(`fn ${name}\\(`))
})
