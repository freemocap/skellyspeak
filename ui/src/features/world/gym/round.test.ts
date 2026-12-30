import { expect, it, vi } from 'vitest'
import type { GymLiftView, GymLineView } from '../../../generated/contracts'
import { lifts, warmUp, type Scene, type Take, type Tools } from './round'

const line = (itemId: string, words = 4): GymLineView => ({ itemId, text: itemId, varietyId: 'here', words: Array.from({ length: words }, () => ({ start: 0, end: 1 })), who: null, rested: true, fresh: true, best: null, held: 0 })
const whole: GymLiftView = { heard: true, transcript: 'all of it', words: ['came', 'came', 'came', 'came'], score: 100, best: null, lamps: 3, coins: 2 }

/** Runs a round and writes down what happens in it. */
function round(names: string[], change: Partial<Tools> = {}) {
  const lines = names.map(name => line(name)), log: string[] = [], scenes: Scene[] = []
  let take = 0
  const tools: Tools = {
    show: scene => { scenes.push(scene) },
    say: async ({ itemId }, signal) => { if (!signal.aborted) log.push(`voice ${itemId}`) },
    take: async ({ itemId }, covered) => { log.push(`asks ${itemId} ${covered}`); return { recordingId: `take-${++take}`, text: itemId } },
    lift: async ({ itemId }, set, covered) => { log.push(`lifts ${itemId} ${set} ${covered}`); return whole },
    look: async () => 'on', done: ({ itemId }, set, score) => { log.push(`done ${itemId} ${set} ${score}`) },
    load: vi.fn(), plate: vi.fn(), light: vi.fn(), lower: vi.fn(), pay: vi.fn(), wait: async (_, signal) => signal.throwIfAborted(),
    ...change,
  }
  return { lines, tools, log, scenes }
}
const all = new AbortController().signal, usual = { load: 'normal', times: 3 } as const

it('lets everybody say their line once before anything is lifted', async () => {
  const { lines, tools, log, scenes } = round(['a', 'b'])
  await warmUp(() => lines, tools, all)
  expect(log).toEqual(['voice a', 'voice b'])
  expect(scenes.map(({ set, turn }) => [set, turn])).toEqual([[null, 'voice'], [null, 'voice']])
})

it('ends the warm-up at once when somebody would rather begin', async () => {
  const enough = new AbortController()
  const { lines, tools, log } = round(['a', 'b'], { say: async ({ itemId }) => { log.push(itemId); enough.abort() } })
  await expect(warmUp(() => lines, tools, enough.signal)).rejects.toThrow()
  expect(log).toEqual(['a'])
})

it('has every line said three times, with more of it covered each time that it went well, and says nothing itself', async () => {
  const { lines, tools, log } = round(['a', 'b'])
  await lifts(() => lines, usual, tools, all)
  expect(log).toEqual([0, 1, 2].flatMap(set => ['a', 'b'].flatMap(name => [`asks ${name} ${set}`, `lifts ${name} ${set} ${set}`, `done ${name} ${set} 100`])))
  expect(tools.light).toHaveBeenCalledTimes(3 * 6)
  expect(tools.pay).toHaveBeenCalledTimes(6)
})

it('covers no more of a line that did not go well', async () => {
  const scores = [90, 30, 60]
  const { lines, tools, log } = round(['a'], { lift: async (_, set) => ({ ...whole, score: scores[set] }) })
  await lifts(() => lines, usual, tools, all)
  expect(log.filter(entry => entry.startsWith('asks'))).toEqual(['asks a 0', 'asks a 1', 'asks a 0'])
})

it('goes through a line word by word, and leaves in sight what came of it until somebody goes on', async () => {
  const { lines, tools, scenes } = round(['a'], { lift: async () => ({ ...whole, words: ['came', 'missed'], score: 50, lamps: 1 }) })
  await lifts(() => lines, { load: 'normal', times: 1 }, tools, all)
  expect(scenes.map(({ turn, outcomes }) => [turn, ...outcomes])).toEqual([['learner'], ['bar', 'came'], ['bar', 'came', 'missed'], ['look', 'came', 'missed']])
  expect(scenes.at(-1)).toMatchObject({ take: { recordingId: 'take-1' }, lift: { score: 50 } })
  expect(vi.mocked(tools.plate).mock.calls).toEqual([[0, 'came'], [1, 'missed']])
})

it('has a line said once more at the same weight for whoever wants that, and counts the better of both', async () => {
  const wants = ['again', 'on'] as const, scores = [80, 40]
  let [looks, takes] = [0, 0]
  const { lines, tools, log } = round(['a'], { look: async () => wants[looks++], lift: async () => ({ ...whole, score: scores[takes++] }) })
  await lifts(() => lines, { load: 'normal', times: 1 }, tools, all)
  expect(log).toEqual(['asks a 0', 'asks a 0', 'done a 0 80'])
  expect(tools.lower).toHaveBeenCalledTimes(2)
})

it('asks for a line again as often as it was not heard, and says what was heard instead', async () => {
  const answers: GymLiftView[] = [{ ...whole, heard: false, transcript: 'something else', score: 0, lamps: 0, coins: 0 }, { ...whole, heard: false, transcript: '', score: 0, lamps: 0, coins: 0 }]
  const { lines, tools, log, scenes } = round(['a'], { lift: async () => answers.shift() ?? whole })
  await lifts(() => lines, { load: 'normal', times: 1 }, tools, all)
  expect(log).toEqual(['asks a 0', 'asks a 0', 'asks a 0', 'done a 0 100'])
  expect(scenes.slice(0, 3).map(({ unheard }) => unheard)).toEqual([null, 'something else', ''])
})

it('goes on without a take', async () => {
  const { lines, tools, log } = round(['a'], { take: async (): Promise<Take | null> => null })
  await lifts(() => lines, usual, tools, all)
  expect(log).toEqual(['done a 0 null', 'done a 1 null', 'done a 2 null'])
  expect(tools.pay).not.toHaveBeenCalled()
})

it('leaves out a line that is thrown out while it has its turn, and takes in the one that comes for it', async () => {
  const { lines, tools, log } = round(['a', 'b'], { take: async ({ itemId }) => {
    if (itemId === 'a') { lines.splice(0, 1, line('new')); return null }
    log.push(`asks ${itemId}`)
    return { recordingId: itemId, text: '' }
  }, lift: async () => whole })
  await lifts(() => lines, usual, tools, all)
  expect(log.filter(entry => entry.startsWith('asks'))).toEqual(['asks new', 'asks b', 'asks new', 'asks b', 'asks new', 'asks b'])
  expect(log.some(entry => entry.startsWith('done a'))).toBe(false)
})

it('stops where it is when somebody leaves', async () => {
  const gone = new AbortController()
  const { lines, tools, log } = round(['a', 'b'], { lift: async () => { gone.abort(); return whole } })
  await expect(lifts(() => lines, usual, tools, gone.signal)).rejects.toThrow()
  expect(log).toEqual(['asks a 0'])
})
