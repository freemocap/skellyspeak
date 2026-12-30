import { expect, it } from 'vitest'
import type { GymComboView, GymLandedView } from '../../../generated/contracts'
import { run, stretches, type Fast, type Tools } from './speed'

const all = new AbortController().signal
function play(change: Partial<Tools> = {}) {
  const log: string[] = [], scenes: Fast[] = []
  let time = 0
  const tools: Tools = {
    show: scene => { scenes.push(scene) },
    prepare: async items => ({ nth: 0, itemId: items.join('-'), text: '', words: [], ends: [] } satisfies GymComboView),
    open: async combo => { log.push(`opens ${combo.itemId}`) }, said: async () => { time += 600; return true }, close: async () => { log.push('closes'); return { recordingId: 'take', text: '' } },
    land: async (combo, _, seconds) => { log.push(`lands after ${seconds}`); return { heard: true, transcript: '', hits: combo.itemId.split('-').map((_, nth) => ({ item: nth, score: nth === 1 ? 0 : 100, words: [] })), score: 50, coins: 2 } satisfies GymLandedView },
    tap: power => { log.push(`tap ${power}`) }, tick: count => { log.push(`${count}`) }, pay: coins => { log.push(`pays ${coins}`) }, now: () => time, wait: async (_, signal) => signal.throwIfAborted(), ...change,
  }
  return { tools, log, scenes }
}

it('counts down, shows one word after the other as each is said, and lands what came across', async () => {
  const { tools, log, scenes } = play()
  await run(['uno', 'dos', 'tres'], tools, all)
  expect(log).toEqual(['3', '2', '1', 'opens 0-1-2', 'tap 0.7', 'tap 0.7', 'tap 0.7', 'closes', 'lands after 1.8', 'tap 1', 'tap 1', 'pays 2'])
  expect(scenes.filter(({ turn }) => turn === 'learner').map(({ at }) => at)).toEqual([0, 1, 2])
  expect(scenes.at(-1)).toMatchObject({ turn: 'lands', hits: [{ score: 100 }, { score: 0 }, { score: 100 }] })
})

it('goes on without a voice, which hits nothing and takes no time', async () => {
  const { tools, log } = play({ said: async () => false })
  await run(['uno', 'dos'], tools, all)
  expect(log.filter(entry => entry === 'tap 0.7')).toEqual([])
  expect(log).toContain('lands after 0.5')
})

it('takes no more in one go than fits on a card', () => {
  expect(stretches(Array.from({ length: 23 }, () => 'sí')).map(part => part.length)).toEqual([10, 10, 3])
  const long = stretches(Array.from({ length: 9 }, () => 'x'.repeat(90)))
  expect(long.map(part => part.length)).toEqual([4, 4, 1])
  expect(long.flat()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
  expect(stretches([])).toEqual([])
})

it('stops where it is when somebody leaves', async () => {
  const gone = new AbortController()
  const { tools, log } = play({ said: async () => { gone.abort(); return true } })
  await expect(run(['uno', 'dos'], tools, gone.signal)).rejects.toThrow()
  expect(log).not.toContain('closes')
})
