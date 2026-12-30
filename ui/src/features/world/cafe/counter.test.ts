import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CafeGuestView, CafeItem, CafeShiftView } from '../../../generated/contracts'
import { openCounter, type Counter, type Scene, type Tools } from './counter'

const wants = (good: string, count = 1): CafeItem[] => [{ good, count }]
const guest = (nth: number, good: string): CafeGuestView => ({
  nth, text: `Un ${good}, por favor.`, back: `un ${good}`, itemId: `item-${nth}`, wants: wants(good),
  who: { npcId: `npc-${nth}`, name: `Guest ${nth}`, romanizedName: null, look: {} as never, town: 'Copán', voice: 'coral' },
})
const shiftOf = (goods: readonly string[], change: Partial<CafeShiftView> = {}): CafeShiftView =>
  ({ id: 'shift', sessionId: 'session', varietyId: 'spanish-mexico', seconds: null, atOnce: 1, menu: [], guests: goods.map((good, nth) => guest(nth, good)), ...change })
const wait = (ms: number, signal: AbortSignal) => new Promise<void>((done, gone) => {
  if (signal.aborted) { gone(signal.reason); return }
  const timer = setTimeout(done, ms)
  signal.addEventListener('abort', () => { clearTimeout(timer); gone(signal.reason) }, { once: true })
})
const SAYS_MS = 1000

let heard: string[], open: number, most: number, scenes: Scene[], paid: number
function play(shift: CafeShiftView, { seats = 3, say = SAYS_MS, walk = 0 }: { seats?: number; say?: number; walk?: number } = {}): { counter: Counter; leave: () => void; now: () => Scene } {
  const own = new AbortController()
  const tools: Tools = {
    show: scene => { scenes.push(scene) },
    ready: async () => {},
    arrive: (_, signal) => wait(walk, signal),
    say: async ({ who }, signal) => {
      heard.push(who.name); open += 1; most = Math.max(most, open)
      try { await wait(say, signal) } finally { open -= 1 }
    },
    serve: async (one, tray) => { const right = JSON.stringify(tray) === JSON.stringify(one.wants); return { right, coins: right ? 2 : 0 } },
    pay: coins => { paid += coins },
    wait,
    now: () => performance.now(),
  }
  return { counter: openCounter(shift, () => seats, tools, own.signal), leave: () => own.abort(new DOMException('', 'AbortError')), now: () => scenes.at(-1)! }
}
const names = (scene: Scene) => scene.standing.map(({ guest: { who } }) => who.name)
beforeEach(() => { vi.useFakeTimers(); [heard, open, most, scenes, paid] = [[], 0, 0, [], 0] })
afterEach(() => vi.useRealTimers())

it('has one guest after the other come, say what they want, and go with it', async () => {
  const { counter, now } = play(shiftOf(['café', 'té']))
  await vi.advanceTimersByTimeAsync(600)
  expect(names(now())).toEqual(['Guest 0'])
  expect(now().speaking).toBe(0)
  await vi.advanceTimersByTimeAsync(SAYS_MS)
  expect(now()).toMatchObject({ speaking: null, served: 0, left: null })
  expect(now().standing[0]).toMatchObject({ told: true, mood: 'waiting' })
  expect(await counter.hand(0, wants('café'))).toBe(true)
  expect(now().standing[0].mood).toBe('glad')
  expect(paid).toBe(2)
  await vi.advanceTimersByTimeAsync(2000)
  expect(names(now())).toEqual(['Guest 1'])
  expect(heard).toEqual(['Guest 0', 'Guest 1'])
  await counter.hand(1, wants('té'))
  await vi.advanceTimersByTimeAsync(2000)
  await counter.over
  expect(now()).toMatchObject({ served: 2, standing: [] })
})

it('has somebody say it again who was brought something else', async () => {
  const { counter, now } = play(shiftOf(['café']))
  await vi.advanceTimersByTimeAsync(2000)
  expect(await counter.hand(0, wants('té'))).toBe(false)
  expect(now().standing[0]).toMatchObject({ mood: 'puzzled', misses: 1 })
  await vi.advanceTimersByTimeAsync(300)
  expect(heard).toEqual(['Guest 0', 'Guest 0'])
  await vi.advanceTimersByTimeAsync(SAYS_MS)
  expect(now().standing[0].mood).toBe('waiting')
  expect(paid).toBe(0)
})

it('never has two of them speak at once, and lets the one who is asked go first', async () => {
  const { counter, now } = play(shiftOf(['café', 'té', 'agua', 'pan'], { seconds: 60, atOnce: 3 }))
  await vi.advanceTimersByTimeAsync(3000)
  expect(names(now())).toEqual(['Guest 0', 'Guest 1', 'Guest 2'])
  expect(heard).toEqual(['Guest 0', 'Guest 1', 'Guest 2'])
  // The third is still speaking when the first is asked again.
  counter.again(0)
  await vi.advanceTimersByTimeAsync(300)
  expect(heard.at(-1)).toBe('Guest 0')
  counter.again(1)
  counter.again(2)
  await vi.advanceTimersByTimeAsync(5000)
  expect(most).toBe(1)
  // The last one asked is heard first, and nobody who was asked is left out.
  expect(heard.slice(-2)).toEqual(['Guest 2', 'Guest 1'])
})

it('ends with the clock, which begins with the first guest', async () => {
  const { counter, now } = play(shiftOf(Array.from({ length: 30 }, () => 'café'), { seconds: 5, atOnce: 3 }))
  await vi.advanceTimersByTimeAsync(2100)
  await counter.hand(1, wants('café'))
  expect(now().left).toBeLessThan(5)
  await vi.advanceTimersByTimeAsync(6000)
  await counter.over
  expect(now()).toMatchObject({ left: 0, served: 1, standing: [], speaking: null })
  expect(await counter.hand(2, wants('café'))).toBeNull()
})

it('has only as many come as there is room for', async () => {
  const { now } = play(shiftOf(['café', 'té', 'agua'], { seconds: 60, atOnce: 3 }), { seats: 2 })
  await vi.advanceTimersByTimeAsync(8000)
  expect(names(now())).toEqual(['Guest 0', 'Guest 1'])
})

it('is quiet while somebody else speaks, and goes on after that', async () => {
  const { counter, now } = play(shiftOf(['café']))
  await vi.advanceTimersByTimeAsync(300)
  counter.hush(true)
  await vi.advanceTimersByTimeAsync(3000)
  expect([open, now().speaking]).toEqual([0, null])
  counter.again(0)
  await vi.advanceTimersByTimeAsync(3000)
  expect(heard).toHaveLength(1)
  counter.hush(false)
  await vi.advanceTimersByTimeAsync(300)
  expect(heard).toHaveLength(2)
})

it('stops at once when somebody leaves', async () => {
  const { counter, leave } = play(shiftOf(['café', 'té']))
  await vi.advanceTimersByTimeAsync(300)
  leave()
  await expect(counter.over).rejects.toMatchObject({ name: 'AbortError' })
  expect(open).toBe(0)
  await vi.advanceTimersByTimeAsync(5000)
  expect(heard).toHaveLength(1)
})

it('lets nobody say anything on the way to the counter, nor somebody who was served there', async () => {
  const { counter, now } = play(shiftOf(['café', 'té']), { walk: 900 })
  await vi.advanceTimersByTimeAsync(600)
  expect(names(now())).toEqual(['Guest 0'])
  expect(now().speaking).toBeNull()
  await vi.advanceTimersByTimeAsync(400)
  expect(now().speaking).toBe(0)
  await counter.hand(0, wants('café'))
  // The next one gets it before they are there.
  while (names(now())[0] !== 'Guest 1') await vi.advanceTimersByTimeAsync(50)
  expect(await counter.hand(1, wants('té'))).toBe(true)
  await vi.advanceTimersByTimeAsync(3000)
  await counter.over
  expect(heard).toEqual(['Guest 0'])
  expect(now().served).toBe(2)
})
