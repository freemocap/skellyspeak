import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SquareCallView, SquarePolicy, SquareRoundView } from '../../../generated/contracts'
import { gone, orGone, wait } from '../going'
import { canRead, NOBODY, openCalls, stakeOf, type Calls, type Press, type Said, type Scene, type Tools } from './calls'

const call = (nth: number, person: number, comes: number | null): SquareCallView =>
  ({ nth, person, comes, text: `Busco a la persona ${person}.`, who: { npcId: `npc-${nth}`, name: `Villager ${nth}`, romanizedName: null, look: {} as never, town: 'Copán', voice: 'coral' } })
/** Four stand there, and one more comes for everybody who is found but the last. */
const ROUND: SquareRoundView = { id: 'round', languageId: 'spanish', varietyId: 'spanish-mexico', challenge: 0, people: [], there: [0, 1, 2, 3], calls: [call(0, 2, 4), call(1, 0, 5), call(2, 5, null)] }
const [SAYS_MS, WALKS_MS] = [2000, 600]

let said: string[], drawn: string[], pressed: Press[], fetched: number[], scenes: Scene[], voices: { now: number; most: number }
/** What becomes of somebody who is to say something, as long as it is no usual voice. */
let hears: () => Said | null
let calls: Calls, leave: () => void
const now = () => scenes.at(-1)!, pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)
/** Until so many things were said, and a moment longer. */
const heard = async (many: number) => { for (let left = 200; said.length < many && left > 0; left -= 1) await pass(100); expect(said).toHaveLength(many); await pass(100) }

function play({ walks = WALKS_MS }: { walks?: number } = {}): void {
  const own = new AbortController(), draw = (what: string) => { drawn.push(what) }, walk = (what: string) => { draw(what); return wait(walks, new AbortController().signal) }
  const tools: Tools = {
    picture: {
      gather: (_, there) => walk(`gather ${there.join(' ')}`), arrive: ({ name }) => walk(`arrive ${name}`), found: (person, comes) => walk(`found ${person}, ${comes} comes`),
      speak: on => draw(on ? 'speaks' : 'quiet'), wrong: person => draw(`wrong ${person}`), clear: () => draw('clear'), wave: person => draw(`wave ${person}`),
    },
    show: scene => { scenes.push(scene) }, ready: ({ nth }) => { if (!fetched.includes(nth)) fetched.push(nth) }, pressed: press => { pressed.push(press) }, wait, now: () => performance.now(),
    say: async ({ text }, begins, signal) => {
      const other = hears()
      if (other) { await pause(signal); return other }
      said.push(text); voices.now += 1; voices.most = Math.max(voices.most, voices.now); begins()
      try { await orGone(wait(SAYS_MS, signal), signal); return 'whole' } finally { voices.now -= 1 }
    },
  }
  const pause = (signal: AbortSignal) => wait(50, signal)
  calls = openCalls(ROUND, 3, tools, own.signal); leave = () => own.abort(gone())
}
beforeEach(() => { vi.useFakeTimers(); [said, drawn, pressed, fetched, scenes, voices, hears] = [[], [], [], [], [NOBODY], { now: 0, most: 0 }, () => null] })
afterEach(() => { leave(); vi.useRealTimers() })

describe('a round', () => {
  it('has one after the other come, and ends once everybody was found', async () => {
    play()
    await heard(1)
    expect(drawn).toEqual(['gather 0 1 2 3', 'arrive Villager 0', 'speaks'])
    calls.press(2)
    await heard(2)
    expect(drawn.slice(3)).toEqual(['quiet', 'found 2, 4 comes', 'clear', 'arrive Villager 1', 'speaks'])
    calls.press(0)
    await heard(3)
    calls.press(5)
    await pass(2 * WALKS_MS)
    await calls.over
    expect(now()).toMatchObject({ found: [0, 0, 0], row: 3, open: false, speaking: false })
    expect(pressed.map(({ nth, person, right, row }) => [nth, person, right, row])).toEqual([[0, 2, true, 1], [1, 0, true, 2], [2, 5, true, 3]])
    expect(voices.most).toBe(1)
  })

  it('gets every voice while the one before is still asking', async () => {
    play()
    await heard(1)
    expect(fetched).toEqual([0, 1])
    calls.press(2)
    await heard(2)
    expect(fetched).toEqual([0, 1, 2])
  })

  it('has nobody be pressed before the voice has begun, nor after somebody was found', async () => {
    play()
    for (let nth = 0; nth < 10; nth += 1) { calls.press(2); await pass(100) }
    expect(pressed).toEqual([])
    await heard(1)
    calls.press(2)
    calls.press(1)
    await pass(100)
    calls.press(0)
    expect(pressed).toHaveLength(1)
  })

  it('knows only those who stand there', async () => {
    play()
    await heard(1)
    calls.press(4)
    expect(pressed).toEqual([])
    calls.press(2)
    await heard(2)
    calls.press(4)
    expect(pressed.at(-1)).toMatchObject({ person: 4, right: false })
  })

  it('is over for whoever leaves in the middle', async () => {
    play()
    await heard(1)
    const many = scenes.length
    leave()
    await expect(calls.over).rejects.toMatchObject({ name: 'AbortError' })
    await pass(30_000)
    expect(said).toHaveLength(1)
    // It is only told that nobody speaks any more.
    expect(scenes.slice(many).every(({ speaking }) => !speaking)).toBe(true)
  })
})

describe('somebody else is pressed', () => {
  it('ends the voice, and has it said again after half a second', async () => {
    play()
    await heard(1)
    calls.press(1)
    expect(now()).toMatchObject({ misses: 1, open: true })
    expect(drawn.at(-1)).toBe('wrong 1')
    await pass(400)
    expect(voices.now).toBe(0)
    await pass(200)
    expect(said).toHaveLength(2)
    expect(said[1]).toBe(said[0])
  })

  it('counts nobody twice', async () => {
    play()
    await heard(1)
    calls.press(1); calls.press(1)
    expect(pressed).toHaveLength(1)
  })

  it('has the words there after the second one, and the right one wave after the third', async () => {
    play()
    await heard(1)
    expect(canRead(now(), false)).toBe(false)
    calls.press(1)
    expect(canRead(now(), false)).toBe(false)
    calls.press(0)
    expect(canRead(now(), false)).toBe(true)
    expect(drawn).not.toContain('wave 2')
    calls.press(3)
    expect(drawn.at(-1)).toBe('wave 2')
    calls.press(2)
    await pass(0)
    expect(drawn.slice(-2)).toEqual(['wave null', 'found 2, 4 comes'])
    expect(now()).toMatchObject({ found: [3], row: 0 })
    // The next one is only to be heard again.
    await heard(2)
    expect(canRead(now(), false)).toBe(false)
  })

  it('begins a new row with whoever is found at once after that', async () => {
    play()
    await heard(1)
    calls.press(2)
    await heard(2)
    calls.press(1); calls.press(0)
    expect(now().row).toBe(0)
    await heard(3)
    calls.press(5)
    expect(now()).toMatchObject({ found: [0, 1, 0], row: 1 })
  })
})

describe('what is told of a press', () => {
  it('says how long it took since the first word, and whether that was before the last', async () => {
    play()
    await heard(1)
    await pass(900)
    calls.press(2)
    expect(pressed[0].early).toBe(true)
    expect(pressed[0].seconds).toBeCloseTo(1, 0)
    await heard(2)
    await pass(SAYS_MS)
    calls.press(0)
    expect(pressed[1].early).toBe(false)
  })

  it('is not early any more once all of it was heard, also while it is said again', async () => {
    play()
    await heard(1)
    await pass(SAYS_MS)
    calls.again()
    await pass(100)
    expect(voices.now).toBe(1)
    calls.press(2)
    expect(pressed[0].early).toBe(false)
  })
})

describe('nobody is pressed', () => {
  it('is said again after six seconds, twice at most, and waits quietly after that', async () => {
    play()
    await heard(1)
    await pass(SAYS_MS + 5700)
    expect(said).toHaveLength(1)
    await pass(400)
    expect(said).toHaveLength(2)
    await pass(SAYS_MS + 6100)
    expect(said).toHaveLength(3)
    await pass(120_000)
    expect(said).toHaveLength(3)
    // Whoever does something again is spoken to again.
    calls.press(1)
    await pass(600)
    expect(said).toHaveLength(4)
    await pass(SAYS_MS + 6100)
    expect(said).toHaveLength(5)
  })
})

describe('hearing it again', () => {
  it('begins anew at once, one voice at a time', async () => {
    play()
    await heard(1)
    calls.again()
    await pass(10)
    expect(said).toHaveLength(2)
    expect(voices).toEqual({ now: 1, most: 1 })
  })

  it('has nothing to say before the first one speaks', async () => {
    play()
    calls.again()
    await pass(200)
    expect(said).toEqual([])
  })

  it('goes on for somebody who was found, and the next one waits for that', async () => {
    play({ walks: 100 })
    await heard(1)
    calls.press(2)
    await pass(0)
    calls.again()
    await pass(1500)
    expect(said).toEqual(['Busco a la persona 2.', 'Busco a la persona 2.'])
    expect(now()).toMatchObject({ open: false, call: ROUND.calls[0] })
    await pass(800)
    expect(said[2]).toBe('Busco a la persona 0.')
    expect(voices.most).toBe(1)
  })
})

describe('a voice', () => {
  it('that is cut off by something else says it again, and somebody can be pressed meanwhile', async () => {
    let cut = 2
    hears = () => cut-- > 0 ? 'cut' : null
    play()
    await heard(1)
    expect(now().open).toBe(true)
    expect(cut).toBeLessThan(1)
  })

  it('that nobody can hear leaves the words there to read, and the round goes on', async () => {
    hears = () => 'mute'
    play()
    await pass(2 * WALKS_MS + 200)
    expect(now()).toMatchObject({ mute: true, open: true, call: ROUND.calls[0] })
    expect(canRead(now(), false)).toBe(true)
    await pass(60_000)
    expect(said).toEqual([])
    calls.press(2)
    expect(pressed[0]).toMatchObject({ right: true, early: false })
    // With the next one it may be there again.
    hears = () => null
    await heard(1)
    expect(now()).toMatchObject({ mute: false, call: ROUND.calls[1] })
  })
})

it('tells another picture of everybody who is there, and of whoever was pressed', async () => {
  play()
  await heard(1)
  calls.press(2)
  await heard(2)
  for (const person of [1, 3, 4]) calls.press(person)
  drawn.length = 0
  calls.redraw()
  await pass(WALKS_MS)
  expect(drawn.filter(what => what !== 'speaks' && what !== 'quiet')).toEqual(['gather 0 1 4 3', 'arrive Villager 1', 'wrong 1', 'wrong 3', 'wrong 4', 'wave 0'])
})

describe('what there is to be earned', () => {
  const step = (from: number, at_once: number) => ({ from, at_once }) as SquarePolicy['steps'][number]
  const policy = { steps: [step(0, 2), step(60, 3)], coins: { later: 1, early: 1, all_at_once: 3, record: 5 } } as SquarePolicy, begins = { misses: 0, told: false, mute: false }
  it('is most before they have finished, and least after somebody else', () => {
    expect([begins, { ...begins, told: true }, { ...begins, misses: 1 }, { ...begins, misses: 3, told: true }].map(scene => stakeOf(policy, 25, scene, false))).toEqual([3, 2, 1, 1])
  })
  it('has nothing on top for whoever reads it, or cannot hear it', () => {
    expect(stakeOf(policy, 25, begins, true)).toBe(2)
    expect(stakeOf(policy, 25, { ...begins, mute: true }, false)).toBe(2)
  })
  it('is more where it is harder', () => {
    expect([0, 59, 60, 100].map(challenge => stakeOf(policy, challenge, begins, false))).toEqual([3, 3, 4, 4])
  })
  it('goes down once everything was said, and not before', async () => {
    play()
    await heard(1)
    expect(now().told).toBe(false)
    await pass(SAYS_MS)
    expect(now()).toMatchObject({ told: true, open: true })
    calls.press(2)
    await heard(2)
    expect(now().told).toBe(false)
  })
})
