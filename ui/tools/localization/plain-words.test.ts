import assert from 'node:assert/strict'
import { test } from 'node:test'
import { audit, telltales, WORDS } from './plain-words.ts'
import { standings, wordsIn } from './standing.ts'

const view = (jsx: string) => [{ path: 'ui/src/View.tsx', text: `const view = ${jsx}` }]
const long = 'one two three four five six seven eight nine ten eleven twelve thirteen'

test('a text is as long as its place allows', () => {
  const roles = (jsx: string) => standings('View.tsx', `const view = ${jsx}`).map(({ key, role }) => `${key}: ${role}`)
  assert.deepEqual(roles(`<button title={tr('b')}>{tr('a')}</button>`), ['b: tip', 'a: label'])
  assert.deepEqual(roles(`<img aria-label={tr('a')} />`), ['a: spoken'])
  assert.deepEqual(roles(`<p>{tr('a')}</p>`), ['a: note'])
  assert.deepEqual(roles(`<h2><span>{open ? tr('a') : tr('b')}</span></h2>`), ['a: label', 'b: label'])
  assert.equal(wordsIn('{open} of {all} places, 3 left'), 6)
})

test('a label with a sentence in it is found, with what it may have', () => {
  const problems = audit(view(`<button>{tr('Show runs from the rest of the app')}</button>`), {}, {})
  assert.deepEqual(problems, [`ui/src/View.tsx:1: 8 words where a label has at most ${WORDS.label}: "Show runs from the rest of the app"`])
  assert.deepEqual(audit(view(`<button>{tr('All runs')}</button>`), {}, {}), [])
})

test('the words that are counted are those on the screen', () => {
  const english = { short: long }
  assert.equal(audit(view(`<p>{tr('short')}</p>`), english, {}).length, 1)
  assert.equal(audit(view(`<p>{tr('short', { count: 2 })}</p>`), { short: { one: 'one', other: long } }, {}).length, 1)
})

test('an exception has a reason, and goes when nothing needs it', () => {
  assert.deepEqual(audit(view(`<p>{tr('${long}')}</p>`), {}, { [long]: 'It warns before everything is deleted.' }), [])
  assert.deepEqual(audit(view(`<p>{tr('Gone')}</p>`), {}, { Gone: 'It was long.' }), ['ui/tools/localization/plain-words.ts: "Gone" needs no exception any more; take it out'])
})

test('the telltales of machine writing are found', () => {
  const found = (text: string) => telltales(text).map(({ name }) => name)
  assert.deepEqual(found('Not only a map, but a journey'), ['not X but Y', 'hype'])
  assert.deepEqual(found('It is a map, not a game'), ['not X but Y'])
  assert.deepEqual(found('Home — World'), ['dash'])
  assert.deepEqual(found('These numbers, on GitHub'), ['tail'])
  assert.deepEqual(found('Words light up, making it really clear'), ['trailing -ing', 'filler'])
  assert.deepEqual(found('This helps you learn'), ['things that act'])
  assert.deepEqual(found('Somebody is waiting'), ['vague people'])
  assert.deepEqual(found('Great job!'), ['praise'])
  assert.deepEqual(found('Here’s your progress'), ['here is'])
  assert.deepEqual(found('Oops, please try again'), ['apology', 'filler'])
  assert.deepEqual(found('Saved; the rest stays'), ['semicolon'])
})

test('plain texts have none, nor have ranges of numbers', () => {
  for (const text of ['Revisions {value0}–{value1}', '2–4 words', '—', 'Not saved: check the logs', 'Where do you want to start?', 'I want to learn', 'No speech, no score', 'Everything here is open.'])
    assert.deepEqual(telltales(text), [], text)
})

test('dashes and semicolons are looked for in every language', () => {
  const problems = audit(view(`<p>{tr('Home')}</p>`), { Home: 'Home' }, {}, { german: { Home: 'Start — Welt' } })
  assert.deepEqual(problems, ['german: "Start — Welt" has a dash: write two sentences, or a colon'])
})
