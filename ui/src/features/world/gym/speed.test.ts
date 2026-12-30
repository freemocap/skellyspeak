import { expect, it } from 'vitest'
import { candidates, run, type Tools } from './speed'

const all = new AbortController().signal
function play(change: Partial<Tools> = {}) {
  const log: string[] = []
  const tools: Tools = {
    count: left => { if (left === null) log.push('begins') }, tick: count => { log.push(`${count}`) }, open: async () => { log.push('opens') }, comes: place => { log.push(`comes ${place}`) },
    said: async () => true, close: async () => { log.push('closes') }, tap: () => { log.push('tap') }, miss: () => { log.push('miss') }, wait: async (_, signal) => signal.throwIfAborted(), ...change,
  }
  return { tools, log }
}

it('counts down with the microphone going on, and brings one word after the other as each is said', async () => {
  const { tools, log } = play()
  await run(3, tools, all)
  expect(log).toEqual(['opens', '3', '2', '1', 'begins', 'comes 0', 'tap', 'comes 1', 'tap', 'comes 2', 'tap', 'comes 3', 'closes'])
})

it('goes on without a voice, which hits nothing', async () => {
  const { tools, log } = play({ said: async () => false })
  await run(2, tools, all)
  expect(log.filter(entry => entry === 'tap')).toEqual([])
  expect(log.at(-1)).toBe('closes')
})

it('stops where it is when somebody leaves', async () => {
  const gone = new AbortController()
  const { tools, log } = play({ said: async () => { gone.abort(); return true } })
  await expect(run(2, tools, gone.signal)).rejects.toThrow()
  expect(log).not.toContain('closes')
})

it('knows which words something can have been', () => {
  const ups = [{ place: 0, from: 1 }, { place: 1, from: 2.4 }, { place: 2, from: 3.9 }]
  expect(candidates(ups, 1.2, 10)).toEqual([0, 1])
  // One can begin a little before one can tell.
  expect(candidates(ups, 2.2, 10)).toEqual([1, 0, 2])
  expect(candidates(ups, 9, 3)).toEqual([2, 1])
  expect(candidates(ups, 0.1, 10)).toEqual([0, 1])
  expect(candidates([], 1, 10)).toEqual([])
})
