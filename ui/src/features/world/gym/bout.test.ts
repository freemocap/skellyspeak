import { expect, it } from 'vitest'
import type { GymComboView, GymLandedView } from '../../../generated/contracts'
import { bout, type Bagged, type Thrown, type Tools } from './bout'
import type { Calls } from './calls'
import { createHands } from './hands'

const landed = (...scores: number[]): GymLandedView => ({ heard: true, transcript: 'all', hits: scores.map((score, item) => ({ item, score, words: ['came'] })), score: 80, coins: 1 })
const view = (order: readonly number[]): GymComboView => ({ nth: 0, itemId: order.join('-'), text: '', words: [], ends: [] })
function play(change: Partial<Tools> = {}) {
  const log: string[] = [], scenes: Bagged[] = [], known: Thrown[] = []
  const tools: Tools = {
    show: scene => { scenes.push(scene) },
    deal: async (_, hand) => { log.push(`deals ${hand.join(' ')}`) },
    call: async (punches, order, fresh, next) => { log.push(`calls ${punches.join(' ')}${fresh.size > 0 ? ` with ${[...fresh].join(' ')}` : ''}`); order.forEach((_, nth) => next(nth + 1)) },
    prepare: async order => view(order),
    listen: async (_, lines, said) => { for (let nth = 1; nth <= lines; nth += 1) said(nth); return { understood: Promise.resolve({ recordingId: 'take', text: '' }) } },
    land: async ({ itemId }) => landed(...itemId.split('-').map(() => 90)),
    punch: punch => { log.push(`punch ${punch}`) },
    know: one => { known.push(one) },
    rest: async () => { log.push('rests') },
    wait: async (_, signal) => signal.throwIfAborted(), ...change,
  }
  return { tools, log, scenes, known }
}
/** Always these combinations, in this order. */
const of = (...all: number[][]): [number, Calls] => { const left = [...all]; return [all.length, { next: () => left.shift()!, came: () => {} }] }
/** Six lines that stay, or more of them that come one after the other. */
const words = (items: number, each = 1) => Array.from({ length: items }, () => each)
const same = () => createHands(words(6), 6, false), changing = (items: number, each = 1) => createHands(words(items, each), 6, true)
const all = new AbortController().signal

it('calls one combination after the other, with the line of a number that is new, and throws a punch for each line that was said', async () => {
  const { tools, log, scenes, known } = play()
  await bout(...of([0, 1], [1, 0]), same(), tools, all)
  expect(log).toEqual(['deals 0 1 2 3 4 5', 'calls 0 1 with 0 1', 'punch 0', 'punch 1', 'calls 1 0', 'punch 1', 'punch 0'])
  expect(scenes.filter(({ nth }) => nth === 0).map(({ turn, called, said }) => [turn, called, said])).toEqual([['deals', 0, 0], ['calls', 0, 0], ['calls', 1, 0], ['calls', 2, 0], ['learner', 2, 0], ['learner', 2, 1], ['learner', 2, 2]])
  expect(known.map(({ nth, over, landed: came }) => [nth, over, came?.score ?? null])).toEqual(expect.arrayContaining([[0, false, null], [0, true, 80], [1, false, null], [1, true, 80]]))
})

it('calls the next one before the one before is understood', async () => {
  let understand = () => {}
  const first = new Promise<{ recordingId: string; text: string }>(done => { understand = () => done({ recordingId: 'one', text: '' }) })
  let turns = 0
  const { tools, log, known } = play({ listen: async () => { turns += 1; if (turns === 2) understand(); return { understood: turns === 1 ? first : Promise.resolve({ recordingId: 'two', text: '' }) } } })
  await bout(...of([0], [1]), same(), tools, all)
  expect(log.filter(entry => entry.startsWith('calls'))).toEqual(['calls 0 with 0', 'calls 1 with 1'])
  expect(known.filter(({ over }) => over)).toHaveLength(2)
})

it('throws what came across once it is known, also where the ear did not make it out', async () => {
  const { tools, log } = play({ listen: async (_, __, said) => { said(1); return { understood: Promise.resolve({ recordingId: 'take', text: '' }) } }, land: async () => ({ ...landed(), hits: [{ item: 0, score: 100, words: [] }, { item: 1, score: 90, words: [] }, { item: 2, score: 10, words: [] }] }) })
  await bout(...of([0, 1, 2]), same(), tools, all)
  expect(log).toEqual(['deals 0 1 2 3 4 5', 'calls 0 1 2 with 0 1 2', 'punch 0', 'punch 1'])
})

it('has one that was not heard come once more at the end, and not for ever', async () => {
  const { tools, log, known } = play({ land: async () => ({ ...landed(), heard: false }) })
  await bout(...of([0], [1]), same(), tools, all)
  expect(log.filter(entry => entry.startsWith('calls'))).toEqual(['calls 0 with 0', 'calls 1 with 1', 'calls 0', 'calls 1'])
  expect(known.every(({ landed: came }) => came === null)).toBe(true)
})

it('goes on without a word, and rests when nobody has said anything for a while', async () => {
  const { tools, log } = play({ listen: async () => null })
  await bout(...of([0], [1], [0], [1]), same(), tools, all)
  expect(log.filter(entry => !entry.startsWith('deals'))).toEqual(['calls 0 with 0', 'calls 1 with 1', 'calls 0', 'rests', 'calls 1'])
})

it('stops where it is when somebody leaves', async () => {
  const gone = new AbortController()
  const { tools, log } = play({ listen: async () => { gone.abort(); return { understood: Promise.resolve(null) } } })
  await expect(bout(...of([0], [1]), same(), tools, gone.signal)).rejects.toThrow()
  expect(log).toEqual(['deals 0 1 2 3 4 5', 'calls 0 with 0'])
})

it('has other lines on the punches every three combinations, and says each of them once', async () => {
  const { tools, log, known } = play()
  await bout(...of([0, 1], [1, 0], [0, 2], [0, 1], [1, 1]), changing(18), tools, all)
  expect(log.filter(entry => !entry.startsWith('punch'))).toEqual(['deals 0 1 2 3 4 5', 'calls 0 1 with 0 1', 'calls 1 0', 'calls 0 2 with 2', 'deals 6 7 8 9 10 11', 'calls 0 1 with 6 7', 'calls 1 1'])
  // It is the punches that are thrown, and the lines that are remembered.
  expect(log.slice(-2)).toEqual(['punch 1', 'punch 1'])
  expect(known.filter(({ over }) => over).map(({ punches, order }) => [punches, order])).toEqual([[[0, 1], [0, 1]], [[1, 0], [1, 0]], [[0, 2], [0, 2]], [[0, 1], [6, 7]], [[1, 1], [7, 7]]])
})

it('says nothing of other lines to whoever wants the same six', async () => {
  const { tools, log } = play()
  await bout(...of([0], [1], [2], [3]), same(), tools, all)
  expect(log.filter(entry => entry.startsWith('deals'))).toHaveLength(1)
})

it('begins short with new lines, and never has more to say than one can remember', async () => {
  const asked: [number, number, number][] = [], { tools } = play()
  const calls: Calls = { next: fits => { asked.push([2, 3, 5].map(many => Number(fits([0, 1, 2, 3, 4].slice(0, many)))) as [number, number, number]); return [0, 1] }, came: () => {} }
  // Of short lines three go together at first, and as many as there are after that. Of lines with seven words it is two.
  await bout(4, calls, changing(12, 2), tools, all)
  await bout(4, calls, changing(12, 7), tools, all)
  expect(asked).toEqual([[1, 1, 0], [1, 1, 1], [1, 1, 1], [1, 1, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0]])
})

it('brings back what did not land, and has the lines there again for a combination that comes once more', async () => {
  let turns = 0
  const { tools, log } = play({ land: async ({ itemId }) => { turns += 1; return turns === 1 ? landed(20, 90) : turns === 7 ? { ...landed(), heard: false } : landed(...itemId.split('-').map(() => 90)) } })
  await bout(...of([0, 1], [2, 3], [4, 5], [0, 1], [2, 3], [4, 5], [0, 1], [2, 3], [4, 5]), changing(24), tools, all)
  const deals = log.filter(entry => entry.startsWith('deals'))
  expect(deals.slice(0, 2)).toEqual(['deals 0 1 2 3 4 5', 'deals 6 7 8 9 10 11'])
  expect(deals[2]).toMatch(/deals (.* )?0( |$)/)
  // The one that was not heard is called again with the lines that were there then.
  expect(deals).toHaveLength(4)
  expect(log.filter(entry => entry.startsWith('calls'))).toHaveLength(10)
})
