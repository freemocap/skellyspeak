// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { answerNative } from '../../../../tests/fixtures/native'
import type { GardenPlantView, GardenRoundView, WaterGardenPlantInput } from '../../../generated/contracts'
import type { GardenStage } from './stage'
import { useWater } from './useWater'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
vi.mock('../session', () => ({ worldSession: () => 'session' }))
// A round is a good many turns, which takes a slow machine a while.
vi.setConfig({ testTimeout: 30_000 })
afterEach(cleanup)

const plant = (id: number, step: number): GardenPlantView => ({
  id, itemId: `card-${id}`, text: `palabra ${id}`, words: [{ start: 0, end: 7 }], varietyId: 'spanish-mexico', gloss: 'word', label: null, thing: null, who: null, step, dueInDays: 0, lookedUp: false, isNew: step === 0,
})
/** A round of these plants. Nobody waits for anything in it but for whoever speaks, and `says` is what they do when it is their turn. */
function water(plants: readonly GardenPlantView[], says: (id: number, turn: number) => 'well' | 'nothing' | { rather: number }) {
  const asked: string[] = [], waters: WaterGardenPlantInput[] = [], steps: (readonly number[])[] = []
  answerNative(async (command, args) => {
    if (command !== 'water_garden_plant') return null
    const { input } = args as { input: WaterGardenPlantInput }
    waters.push(input)
    return { heard: true, transcript: '', words: ['came'], score: 100, best: null, coins: 0, grows: !input.helped }
  })
  const stage = { pots: vi.fn((shown: readonly { step: number }[]) => { steps.push(shown.map(({ step }) => step)) }), pour: vi.fn(async () => {}), grow: vi.fn(async () => {}), visits: vi.fn() }
  let turn = 0
  const hook = renderHook(() => useWater({
    stage: { current: stage as unknown as GardenStage }, present: { here: () => true, reads: () => {}, back: async () => {} },
    takes: { skip: vi.fn(), take: vi.fn(async ({ itemId }: { itemId: string }) => {
      const id = Number(itemId.slice(5)), does = says(id, turn += 1)
      asked.push(`${id}${does === 'well' ? '' : ' left'}`)
      if (typeof does === 'object') hook.result.current.turnTo(plants.findIndex(one => one.id === does.rather))
      return does === 'well' ? { recordingId: `take-${turn}`, text: '' } : null
    }) } as never,
    look: { look: vi.fn(async () => 'on'), choose: vi.fn() } as never,
    insist: async work => await work(), say: async () => true, onPaid: () => {},
  }))
  const round = { id: 'round', sessionId: 'session', itemId: null, game: 'watering', challenge: 40, plants: [...plants] } satisfies GardenRoundView
  return { asked, waters, steps, stage, hook, play: () => act(async () => { await hook.result.current.play(round, new AbortController().signal) }) }
}

it('tells a new one first and asks for it later, and whatever is known grows at once and has a visitor', async () => {
  const { asked, waters, stage, steps, play, hook } = water([plant(1, 2), plant(2, 0)], () => 'well')
  await play()
  expect(asked).toEqual(['1', '2', '2'])
  expect(waters.map(({ helped }) => helped)).toEqual([false, true, false])
  // The new one has only been read the first time.
  expect(stage.grow.mock.calls).toEqual([[0, 3], [1, 1]])
  expect(steps).toEqual([[2, 0], [3, 0], [3, 0]])
  expect(stage.visits).toHaveBeenCalledTimes(3)
  expect(hook.result.current).toMatchObject({ scores: [100, 100, 100], guests: 3, all: 3, pot: null })
})

it('goes on with the one that somebody would rather have next, and comes back to the one that was left', async () => {
  // At the first one they would rather have the third, which is new.
  const { asked, waters, play } = water([plant(1, 2), plant(2, 3), plant(3, 0)], (_, turn) => turn === 1 ? { rather: 3 } : 'well')
  await play()
  // Whatever is new is asked for without help only once it was told, and after all the others.
  expect(asked).toEqual(['1 left', '3', '2', '1', '3'])
  expect(waters.map(({ plant: id, helped }) => [id, helped])).toEqual([[3, true], [2, false], [1, false], [3, false]])
})

it('leaves one out for whoever has nothing to say to it', async () => {
  const { asked, play, hook } = water([plant(1, 2), plant(2, 3)], id => id === 1 ? 'nothing' : 'well')
  await play()
  expect(asked).toEqual(['1 left', '2'])
  expect(hook.result.current.scores).toEqual([null, 100])
})
