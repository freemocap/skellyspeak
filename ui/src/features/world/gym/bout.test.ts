import { expect, it } from 'vitest'
import type { GymComboView, GymLandedView } from '../../../generated/contracts'
import { bout, shadow, type Bagged, type Tools } from './bout'

const landed = (...scores: number[]): GymLandedView => ({ heard: true, transcript: 'all', hits: scores.map((score, item) => ({ item, score, words: ['came'] })), score: 80, coins: 1 })
function play(change: Partial<Tools> = {}) {
  const log: string[] = [], scenes: Bagged[] = []
  const tools: Tools = {
    show: scene => { scenes.push(scene) },
    say: async item => { log.push(`says ${item}`) },
    call: async (order, next) => { log.push(`calls ${order.join(' ')}`); order.forEach((_, nth) => next(nth + 1)) },
    prepare: async order => ({ nth: 0, itemId: order.join('-'), text: '', words: [], ends: [] } satisfies GymComboView),
    take: async combo => { log.push(`asks ${combo.itemId}`); return { recordingId: 'take', text: '' } },
    land: async () => landed(100, 40),
    punch: async (item, power) => { log.push(`punch ${item} ${power}`) },
    look: async () => 'on', pay: coins => { log.push(`pays ${coins}`) }, done: (nth, score) => { log.push(`done ${nth} ${score}`) },
    wait: async (_, signal) => signal.throwIfAborted(), ...change,
  }
  return { tools, log, scenes }
}
const all = new AbortController().signal

it('says every line once with its punch', async () => {
  const { tools, log } = play()
  await shadow(2, tools, all)
  expect(log).toEqual(['says 0', 'punch 0 0.5', 'says 1', 'punch 1 0.5'])
})

it('calls a combination, waits for it, and lands each part as hard as it came across', async () => {
  const { tools, log, scenes } = play()
  await bout([[0, 1]], tools, all)
  expect(log).toEqual(['calls 0 1', 'asks 0-1', 'punch 0 1', 'punch 1 0.4', 'pays 1', 'done 0 80'])
  expect(scenes.map(({ turn, called, hits }) => [turn, called, hits.length])).toEqual([['calls', 0, 0], ['calls', 1, 0], ['calls', 2, 0], ['learner', 2, 0], ['lands', 2, 1], ['lands', 2, 2], ['look', 2, 2]])
})

it('asks again as often as nothing was heard, and lets somebody go on without', async () => {
  const answers = [{ ...landed(), heard: false, transcript: 'something else' }, landed(90)]
  const { tools, log, scenes } = play({ land: async () => answers.shift()! })
  await bout([[0]], tools, all)
  expect(log.filter(entry => entry.startsWith('asks'))).toHaveLength(2)
  expect(scenes.find(({ unheard }) => unheard !== null)?.unheard).toBe('something else')
  const skipped = play({ take: async () => null })
  await bout([[0], [1]], skipped.tools, all)
  expect(skipped.log).toEqual(['calls 0', 'done 0 null', 'calls 1', 'done 1 null'])
})

it('has the same combination said once more for whoever wants that, and keeps the better one', async () => {
  const wants = ['again', 'on'] as const, scores = [{ ...landed(50), score: 50 }, { ...landed(30), score: 30 }]
  let [looks, takes] = [0, 0]
  const { tools, log } = play({ look: async () => wants[looks++], land: async () => scores[takes++] })
  await bout([[0]], tools, all)
  expect(log.filter(entry => entry.startsWith('calls'))).toHaveLength(1)
  expect(log.at(-1)).toBe('done 0 50')
})

it('stops where it is when somebody leaves', async () => {
  const gone = new AbortController()
  const { tools, log } = play({ land: async () => { gone.abort(); return landed(100) } })
  await expect(bout([[0], [1]], tools, gone.signal)).rejects.toThrow()
  expect(log).toEqual(['calls 0', 'asks 0'])
})
