// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { layOut, recordCanvases } from '../../../../tests/fixtures/canvas'
import { sequence } from '../../../domain/world/noise'
import { countedResources } from '../../../platform/diagnostics/resources'
import { FLIES, startNight, type Bug, type Game, type Night, type NightEvent, type Playing } from './night'
import { createGarden, createGardenStage, lastsFor, momentsOf, type Garden, type Noise, type Shown } from './stage'

// A whole night is played picture by picture, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 60_000 })

const SIZES = {
  phone: { width: 412, height: 430 }, desk: { width: 1264, height: 620 }, flat: { width: 1264, height: 380 }, wide: { width: 1680, height: 860 },
} as const
const WORDS = 12, SIGN = { width: 96, height: 44 }
const beds = (many: number): Shown[] => Array.from({ length: many }, (_, nth) => ({ seed: nth * 3 + 1, step: nth % 5 }))
const running: Garden[] = []
let canvases: ReturnType<typeof recordCanvases>

beforeEach(() => {
  canvases = recordCanvases()
  // Whoever writes a word needs a pen as well, which the recorder has not.
  const own = vi.mocked(HTMLCanvasElement.prototype.getContext).getMockImplementation()!
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, kind: string) {
    const context = own.call(this, kind as never) as unknown as Record<string, unknown>
    return Object.assign(context, {
      measureText: (text: string) => ({ width: text.length * 9 }), fillText: () => {},
      getImageData: (_: number, __: number, width: number, height: number) => new ImageData(new Uint8ClampedArray(width * height * 4).fill(255), width, height),
    }) as never
  })
})
afterEach(() => { for (const garden of running.splice(0)) garden.dispose(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

function open(size: { width: number; height: number }, { still = false, onTick = () => {} }: { still?: boolean; onTick?: (seconds: number) => void } = {}) {
  const parent = document.createElement('div'), canvas = layOut(document.createElement('canvas'), size)
  parent.append(canvas); document.body.append(parent)
  const garden = createGarden(canvas, { still, loud: () => 0.6, onTick, byHand: true })
  running.push(garden)
  return { garden, canvas, parent }
}
/** Where a sign is by now, or null while it is folded. */
function placed(element: HTMLElement): { left: number; top: number; right: number; bottom: number } | null {
  const [, x, y] = /^translate\((-?\d+)px, (-?\d+)px\)$/.exec(element.style.transform) ?? []
  return x === undefined ? null : { left: Number(x), top: Number(y), right: Number(x) + SIGN.width, bottom: Number(y) + SIGN.height }
}

/** Every word of whoever can still be met has a sign, as on the screen. */
function signsOf(garden: Garden, parent: HTMLElement) {
  const signs = new Map<string, HTMLElement>()
  return {
    signs,
    carry(night: Night) {
      const now = new Map(
        night.bugs.filter(({ state }) => state === 'comes' || state === 'eats' || state === 'struck')
          .flatMap(({ id, words }) => words.map(word => [`${id} ${word}`, [id, word] as const]))
      )
      for (const [name, element] of signs) if (!now.has(name)) {
        const [bug, word] = name.split(' ').map(Number)
        garden.tag(bug, word, null); element.remove(); signs.delete(name)
      }
      for (const [name, [bug, word]] of now) if (!signs.has(name)) {
        const element = layOut(document.createElement('div'), SIGN)
        parent.append(element); signs.set(name, element); garden.tag(bug, word, element)
      }
    },
  }
}
/** None of them lies on another one, and all of them are in the picture. It says how many there are. */
function apart(signs: ReadonlyMap<string, HTMLElement>, { width, height }: { width: number; height: number }): number {
  const all = [...signs.values()].flatMap(element => placed(element) ?? [])
  all.forEach((one, nth) => {
    if (one.top < 0 || one.bottom > height || one.left < 0 || one.right > width) throw new Error(`${JSON.stringify(one)} is not in the picture`)
    for (const other of all.slice(nth + 1)) if (
      one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom
    ) throw new Error(`${JSON.stringify(one)} lies on ${JSON.stringify(other)}`)
  })
  return all.length
}

const bugOf = (id: number, more: Partial<Bug> = {}): Bug => ({ id, kind: 'walker', lane: 0, words: [id], at: 0.5, state: 'comes', since: 0, dazed: 0, ...more })
/** A night that is put together by hand, so that what has to happen in it happens whatever the rules are. */
function made(size: { width: number; height: number }, { still = false, ...more }: Partial<Night> & { still?: boolean } = {}) {
  const { garden, canvas, parent } = open(size, { still }), lanes = garden.rows(), { signs, carry } = signsOf(garden, parent)
  const night: Night = {
    game: 'slingshot', lanes, time: 20, length: 60, phase: 'night', bugs: [], leaves: Array.from({ length: lanes }, () => 3), call: null,
    chain: 0, longest: 0, freed: 0, swarm: 0, tempo: 1, reloads: 0, ...more,
  }
  garden.night(night, beds(lanes))
  /** So many seconds go by. Whoever comes makes so much of the way in each of them. */
  const go = (seconds: number, speed: (bug: Bug) => number = () => 0, each = () => {}) => {
    for (let left = seconds; left > 1e-6; left -= 1 / 20) {
      for (const bug of night.bugs) { bug.since += 1 / 20; if (bug.state === 'comes') bug.at = Math.min(1, bug.at + speed(bug) / 20) }
      garden.step(1 / 20); carry(night); each()
    }
  }
  const become = (bug: Bug, state: Bug['state']) => { bug.state = state; bug.since = 0 }
  /** One word is taken off its back, and with the last one it is free. */
  const takes = (bug: Bug, word: number) => {
    const last = bug.words.length === 1
    garden.aim(bug.id); garden.tell({ kind: 'hit', bug, word, chain: 1, last })
    if (last) become(bug, 'struck')
    go(FLIES)
    bug.words = bug.words.filter(other => other !== word)
    garden.tell({ kind: 'off', bug, word })
    if (last) { become(bug, 'free'); garden.tell({ kind: 'freed', bug, worth: 1 }) }
  }
  return { garden, canvas, night, signs, go, become, takes }
}

/** Somebody plays a whole night by the rules as they are. */
function play(game: Game, size: { width: number; height: number }, { still = false, seed = 4 } = {}) {
  let playing: Playing | null = null
  const dice = sequence(seed), tell = (events: readonly NightEvent[]) => events.forEach(event => garden.tell(event))
  const { garden, canvas, parent } = open(size, { still, onTick: seconds => { if (playing) tell(playing.step(seconds)) } })
  const { signs, carry } = signsOf(garden, parent)
  playing = startNight({ game, lanes: garden.rows(), words: WORDS, hard: 0.5, random: sequence(seed) })
  garden.night(playing.night, beds(garden.rows()))
  let [wait, most] = [2, 0]
  for (let clock = 0; clock < 200 && playing.night.phase !== 'over'; clock += 1 / 12) {
    garden.step(1 / 12); carry(playing.night); most = Math.max(most, apart(signs, size))
    if ((wait -= 1 / 12) > 0) continue
    wait = 0.9 + dice() * 1.4
    const { night } = playing, there = night.bugs.filter(({ state, words }) => (state === 'comes' || state === 'eats') && words.length > 0), [one] = there
    if (!one) continue
    if (game === 'slingshot') {
      const wanted = there.find(({ words }) => night.call && words.includes(night.call.word)) ?? one
      garden.aim(wanted.id)
      tell(playing.shoot(wanted.id, dice() < 0.8 && night.call ? night.call.word : wanted.words[0]))
    } else { garden.speak(true); garden.says('una palabra'); if (dice() < 0.8) tell(playing.said(one.words[0])); else garden.falls(); garden.speak(false) }
  }
  return { garden, canvas, playing, most }
}

describe('the garden at night', () => {
  it.each([['slingshot', 'phone'], ['megaphone', 'desk']] as const)('shows whatever can happen there, with the %s on a %s', (game, size) => {
    const { garden, canvas, night, go, become, takes } = made(SIZES[size], { game, swarm: 3 })
    const [walker, twin, eater, caught, gold] = [
      bugOf(1, { at: 0.02 }), bugOf(2, { kind: 'twin', lane: 1, words: [2, 3], at: 0.4 }), bugOf(4, { lane: 2, at: 0.97 }),
      bugOf(5, { kind: 'runner', lane: 3, at: 0.98 }), bugOf(6, { kind: 'gold', lane: 1, at: 0 }),
    ]
    night.bugs = [walker]; garden.tell({ kind: 'comes', bug: walker }); go(0.5, () => 0.2)
    night.bugs = [walker, twin, eater, caught, gold]; garden.tell({ kind: 'called', word: 1, again: false }); go(0.4, () => 0.1)
    garden.speak(true); garden.says('una palabra'); takes(walker, 1); garden.speak(false); go(0.6)
    garden.tell({ kind: 'bounced', bug: twin, word: 2 }); go(0.6); takes(twin, 2); go(0.3)
    become(eater, 'eats')
    for (const left of [2, 1, 0]) { go(0.9); night.leaves[2] = left; garden.tell({ kind: 'bites', bug: eater, left }) }
    become(eater, 'full'); become(caught, 'carried'); garden.tell({ kind: 'saved', bug: caught }); night.swarm = 0; become(gold, 'flees'); go(2.2)
    const king = bugOf(9, { kind: 'king', lane: (night.lanes - 1) / 2, words: [7, 8], at: 0 })
    night.phase = 'king'; night.bugs = [twin, king]; garden.tell({ kind: 'king', bug: king }); go(1.2, () => 0.3)
    takes(king, 8); go(0.4); takes(king, 7); night.phase = 'dawn'; become(twin, 'flees'); garden.tell({ kind: 'dawn' }); go(2.4)
    night.bugs = []; night.phase = 'over'; garden.tell({ kind: 'over' }); go(0.5)
    expect(canvases.on(canvas).length).toBeGreaterThan(5_000)
    expect(Array.from({ length: 40 }, (_, nth) => garden.hit(nth * SIZES[size].width / 40, SIZES[size].height * 0.6)).every(hit => hit === null)).toBe(true)
  })

  it.each(['slingshot', 'megaphone'] as const)('is played through with the %s by the rules as they are, and no sign ever lies on another one', game => {
    const { playing, most } = play(game, SIZES.phone)
    expect(playing.night.phase).toBe('over'); expect(most).toBeGreaterThan(1)
  })

  it.each(['phone', 'flat', 'desk'] as const)('never lets a sign lie on another one, whoever comes, on a %s', size => {
    const { night, signs, go, takes } = made(SIZES[size]), looks = () => { expect(apart(signs, SIZES[size])).toBeLessThan(12) }
    const kinds = ['walker', 'twin', 'runner'] as const
    night.bugs = Array.from({ length: night.lanes }, (_, lane) => {
      const id = lane * 2 + 1
      return bugOf(id, { lane, kind: kinds[lane] ?? 'walker', words: lane === 1 ? [id, id + 1] : [id], at: lane * 0.13 })
    })
    go(2, ({ id }) => 0.1 + id * 0.02, looks)
    expect(apart(signs, SIZES[size])).toBeGreaterThan(3)
    // One of gold runs across everybody else, and then the king comes with all that he has, which is taken off him in no order.
    night.bugs.push(bugOf(20, { kind: 'gold', lane: 1, words: [20], at: 0 })); go(2.4, ({ kind }) => kind === 'gold' ? 0.42 : 0.05, looks)
    const king = bugOf(30, { kind: 'king', lane: (night.lanes - 1) / 2, words: [30, 31, 32, 33, 34], at: 0 })
    night.phase = 'king'; night.bugs = [...night.bugs.filter(({ kind }) => kind !== 'gold').slice(0, 1), king]
    go(2, ({ kind }) => kind === 'king' ? 0.3 : 0.05, looks)
    for (const word of [32, 30, 34, 31]) { takes(king, word); go(0.5, ({ kind }) => kind === 'king' ? 0.1 : 0.05, looks) }
  })

  it('knows which beetle somebody means who presses its sign, the beetle itself, or right beside it', () => {
    const { garden, night, signs, go } = made(SIZES.desk)
    night.bugs = [bugOf(1, { lane: 0, at: 0.7 }), bugOf(2, { lane: 2, at: 0.5 }), bugOf(3, { lane: 4, kind: 'twin', words: [3, 4], at: 0.3 })]; go(1)
    expect(signs.size).toBe(4)
    for (const [name, element] of signs) {
      const at = placed(element)!, [bug, word] = name.split(' ').map(Number), { x, y } = garden.spot({ bug })
      expect(garden.hit((at.left + at.right) / 2, (at.top + at.bottom) / 2)).toEqual({ bug, word })
      expect(garden.hit(word === 4 ? at.right + 8 : at.left - 8, at.top + 6)).toEqual({ bug, word })
      expect(garden.hit(x, y + 14)?.bug).toBe(bug)
    }
    expect(garden.hit(600, 12)).toBeNull()
  })

  it('goes on in simple steps for whoever does not want to see things move', () => {
    const { night, go, become, takes } = made(SIZES.phone, { still: true }), [one, other] = [bugOf(1, { at: 0.3 }), bugOf(2, { lane: 2, at: 0.6 })]
    night.bugs = [one, other]; go(1, () => 0.1); takes(one, 1); become(other, 'eats'); go(2); become(other, 'full'); go(2)
    expect(night.bugs.length).toBe(2)
  })

  it('has as many rows as there is room for', () => {
    expect(Object.fromEntries(Object.entries(SIZES).map(([name, size]) => [name, open(size).garden.rows()]))).toEqual({ phone: 4, flat: 4, desk: 5, wide: 6 })
  })
})

describe('the garden by day', () => {
  it.each([0, 3, 48, 90])('has room for %i plants, and knows which one somebody presses', many => {
    const { garden } = open(SIZES.phone)
    garden.day(Array.from({ length: many }, (_, nth) => ({ seed: nth + 1, step: 4 }))); garden.step(1 / 20)
    const at = Array.from({ length: many }, (_, plant) => garden.spot({ plant }))
    expect(new Set(at.map(({ x, y }) => `${x} ${y}`)).size).toBe(many)
    for (const { x, y } of at) {
      expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(SIZES.phone.width); expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(SIZES.phone.height)
    }
    expect(at.filter(({ x, y }, nth) => garden.plantAt(x, y) === nth).length).toBeGreaterThanOrEqual(Math.floor(many * 0.8))
    expect(garden.plantAt(4, 4)).toBeNull()
  })

  it('waters a plant in a pot, and it grows; its flower is picked, and it is a bud again', async () => {
    const { garden } = open(SIZES.desk)
    const go = async (work: Promise<void>) => {
      let over = false
      void work.then(() => { over = true })
      let seconds = 0
      while (!over && seconds < 5) { garden.step(1 / 30); seconds += 1 / 30; await Promise.resolve(); await Promise.resolve() }
      return seconds
    }
    garden.pots(beds(5), 2); garden.step(1 / 30)
    const before = garden.spot({ plant: 2 })
    expect(await go(garden.pour(1))).toBeGreaterThan(0.4)
    expect(await go(garden.grow(2, 4))).toBeGreaterThan(0.6)
    expect(garden.spot({ plant: 2 }).y).toBeLessThan(before.y)
    expect(await go(garden.pluck(2))).toBeLessThan(2)
    // The next one hops in from the right.
    garden.pots(beds(5), 3); garden.step(1 / 30)
    const coming = garden.spot({ plant: 3 }).x
    for (let nth = 0; nth < 40; nth += 1) garden.step(1 / 30)
    expect(garden.spot({ plant: 3 }).x).toBeLessThan(coming - 100)
  })
})

describe('a small scene after a night', () => {
  /** Until it is over, or for so many seconds. It says how long that was. */
  async function until(garden: Garden, over: () => boolean, most = 12): Promise<number> {
    let seconds = 0
    while (!over() && seconds < most) { garden.step(1 / 30); seconds += 1 / 30; await Promise.resolve() }
    return seconds
  }

  const scenes = [[0, 'phone'], [1, 'phone'], [2, 'phone'], [0, 'desk'], [1, 'wide'], [2, 'flat']] as const
  it.each(scenes)('is told in five to eight seconds, with every noise at its moment: %i on a %s', async (nth, size) => {
    const { garden, canvas } = open(SIZES[size]), heard: { at: number; kind: Noise }[] = []
    let [seconds, over] = [0, false]
    void garden.interlude(nth, kind => heard.push({ at: seconds, kind })).then(() => { over = true })
    while (!over && seconds < 12) { seconds += 1 / 30; garden.step(1 / 30); await Promise.resolve() }
    expect(seconds).toBeGreaterThan(5); expect(seconds).toBeLessThan(8.1); expect(Math.abs(seconds - lastsFor(nth))).toBeLessThan(0.1)
    const wanted = [...momentsOf(nth)].sort((one, other) => one.at - other.at)
    expect(wanted.length).toBeGreaterThan(8)
    expect(heard.map(({ at }) => at).every((at, which) => Math.abs(at - wanted[which].at) < 0.07)).toBe(true)
    expect(heard.map(({ kind }) => kind).sort()).toEqual(wanted.map(({ kind }) => kind).sort())
    // Whatever moves in it, moves in whole pixels, and nothing of it is nowhere.
    expect(canvases.on(canvas).filter(({ x, y, width, height }) => ![x, y, width, height].every(Number.isInteger)).slice(0, 3)).toEqual([])
  })

  it('is another one for each number, and they come round again', () => {
    const all = [0, 1, 2].map(nth => JSON.stringify(momentsOf(nth)))
    expect(new Set(all).size).toBe(3)
    expect([3, 4, 5, -1].map(nth => JSON.stringify(momentsOf(nth)))).toEqual([...all, all[2]])
  })

  it('can be cut short at any moment, and whatever comes next is there at once', async () => {
    const { garden } = open(SIZES.phone)
    for (const after of [0, 0.1, 0.27, 1.4, 4.2, 7.6]) {
      let over = false
      void garden.interlude(after * 10, () => {}).then(() => { over = true })
      await until(garden, () => false, after); expect(over).toBe(false)
      garden.skip(); await Promise.resolve(); expect(over).toBe(true)
      garden.day(beds(6)); garden.step(1 / 30)
      expect(garden.plantAt(garden.spot({ plant: 2 }).x, garden.spot({ plant: 2 }).y)).toBe(2)
    }
    // A night, a new scene and somebody who leaves put an end to it as well.
    const ends: string[] = [], begins = (name: string) => { void garden.interlude(1).then(() => ends.push(name)) }
    begins('night'); await until(garden, () => false, 2)
    garden.night(
      {
        game: 'slingshot', lanes: 4, time: 0, length: 60, phase: 'night', bugs: [], leaves: [3, 3, 3, 3], call: null, chain: 0, longest: 0,
        freed: 0, swarm: 0, tempo: 1, reloads: 0,
      },
      beds(4)
    )
    await Promise.resolve()
    begins('another'); await until(garden, () => false, 1); begins('left'); await Promise.resolve(); expect(ends).toEqual(['night', 'another'])
    await until(garden, () => false, 1); garden.setActive(false); await Promise.resolve()
    expect(ends).toEqual(['night', 'another', 'left'])
  })

  it('is over at once where nothing moves, where nothing can be drawn, and where nobody looks', async () => {
    const heard = vi.fn(), { garden } = open(SIZES.phone, { still: true })
    await garden.interlude(0, heard)
    const { garden: other } = open(SIZES.phone)
    other.setActive(false)
    await other.interlude(1, heard)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    await open(SIZES.phone).garden.interlude(2, heard)
    expect(heard).not.toHaveBeenCalled()
  })
})

describe('what the garden leaves behind', () => {
  it('is nothing: it gives back all of its pictures', () => {
    const { garden, canvas, night, go } = made(SIZES.phone)
    night.bugs = [bugOf(1, { at: 0.1 }), bugOf(2, { kind: 'king', lane: 1.5, words: [2, 3], at: 0 })]; go(3, () => 0.2)
    const counted = () => countedResources().find(({ name }) => name === 'garden')
    expect(counted()!.bytes).toBeGreaterThan(500_000)
    // It never has more than a phone can spare.
    expect(counted()!.bytes).toBeLessThan(16_000_000)
    garden.dispose()
    expect(counted()).toBeUndefined()
    expect(canvas.width).toBe(0)
  })

  it('is nobody who waits: not where nothing can be drawn, and not when it is left', async () => {
    const { garden } = open(SIZES.phone)
    garden.pots(beds(3), 0)
    const waits = Promise.all([garden.pour(1), garden.grow(0, 3)])
    garden.setActive(false)
    await expect(waits).resolves.toBeDefined()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const stage = createGardenStage(layOut(document.createElement('canvas'), SIZES.phone), { still: false, loud: () => 0, onTick: () => {} })
    stage.day(beds(4)); stage.hold('megaphone'); stage.says('nadie'); stage.falls(); await stage.pluck(1); stage.resize()
    expect(stage.spot('him')).toEqual({ x: expect.any(Number), y: expect.any(Number) })
    stage.dispose()
  })

  it('moves the night on by itself, once before every picture, as long as somebody looks', async () => {
    const ticks: number[] = []
    const canvas = layOut(document.createElement('canvas'), SIZES.phone)
    const stage = createGardenStage(canvas, { still: false, loud: () => 0, onTick: seconds => { ticks.push(seconds) } })
    await vi.waitFor(() => expect(ticks.length).toBeGreaterThan(3), 5000)
    expect(Math.max(...ticks)).toBeLessThanOrEqual(0.1)
    stage.setActive(false)
    const { length } = ticks
    await new Promise(done => setTimeout(done, 80))
    expect(ticks.length).toBe(length)
    stage.dispose()
  })
})
