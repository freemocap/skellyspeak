import assert from 'node:assert/strict'
import { test } from 'node:test'
import { faultsOf, type Measured } from './budgets.ts'

const fine: Measured = { rows: [{ name: 'talk-top', height: 44, over: 0 }], covered: [], broken: [], outOfBox: [], cut: [], uneven: [], words: 30, texts: [], messages: 0.8, picture: { height: 88, share: 0.78 }, over: 0 }

test('a screen within its budget has no faults', () => {
  assert.deepEqual(faultsOf('talk by voice', 'phone', fine, true), [])
})

test('a row that is too high or too narrow is named', () => {
  assert.deepEqual(faultsOf('town', 'phone', { ...fine, rows: [{ name: 'town-hud', height: 88, over: 0 }, { name: 'gift', height: 40, over: 12 }] }, true), [
    'the row town-hud is 88 px high, 50 at most', 'the row gift is 12 px too narrow for what stands in it',
  ])
})

test('words count in English only, the room of the messages in every language', () => {
  const full = { ...fine, words: 400, texts: [{ text: 'Say it', words: 2 }, { text: 'Rested tomorrow', words: 2 }, { text: 'Rested tomorrow', words: 2 }], messages: 0.4 }
  assert.deepEqual(faultsOf('talk by voice', 'phone', full, true), ['400 words, 45 at most: Rested tomorrow (2 times) | Say it', 'the messages have 40 % of the talk, at least 72 % is theirs'])
  assert.deepEqual(faultsOf('talk by voice', 'phone', full, false), ['the messages have 40 % of the talk, at least 72 % is theirs'])
  assert.deepEqual(faultsOf('talk by voice', 'phone', { ...fine, messages: null }, false), ['no talk to measure'])
})

test('the picture of what is said keeps its room, at rest and while it records', () => {
  for (const screen of ['talk by voice', 'talk with ideas', 'talk while recording']) {
    assert.deepEqual(faultsOf(screen, 'phone', { ...fine, picture: { height: 36, share: 0.5 } }, false), [
      'the picture of what is said is 36 px high, at least 88 are its own', 'the picture of what is said has 50 % of the width, at least 72 % is its own',
    ])
    assert.deepEqual(faultsOf(screen, 'phone', { ...fine, picture: null }, false), ['nothing to record with'])
  }
  assert.deepEqual(faultsOf('talk by typing', 'phone', { ...fine, picture: null }, false), [])
})

test('a button under something else is named', () => {
  assert.deepEqual(faultsOf('chat', 'phone', { ...fine, covered: ['Coach'] }, false), ['"Coach" is partly covered'])
})

test('a broken word and a text that goes over its box are named', () => {
  assert.deepEqual(faultsOf('difficulty', 'phone', { ...fine, broken: ['Intermediate'], outOfBox: ['0.00 s / 0.00 s'] }, false), [
    '"Intermediate" is broken in two', '"0.00 s / 0.00 s" goes over the edge of its box',
  ])
})

test('words that are cut through and lines of different sizes are named', () => {
  assert.deepEqual(faultsOf('talk by building', 'phone', { ...fine, cut: ['quiero I want'] }, false), ['"quiero I want" is cut through or lies over something'])
  assert.deepEqual(faultsOf('talk by picking', 'phone', { ...fine, uneven: ['16.8px 52', '20px 60'] }, false), ['the lines to pick from have different sizes: 16.8px 52, 20px 60'])
})

test('a screen without a budget is an error', () => {
  assert.throws(() => faultsOf('attic', 'phone', fine, true), /No budget/)
})
