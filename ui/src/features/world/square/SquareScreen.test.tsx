// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { answerNative, type NativeStandIn } from '../../../../tests/fixtures/native'
import { pass, until } from '../../../../tests/fixtures/pace'
import { createSquareStandIn, type SquareStandIn } from '../../../../tests/fixtures/square'
import { createWordCards, wordCard, type WordCards } from '../../../../tests/fixtures/word-cards'
import { createWorldStandIn, worldCatalog, type WorldStandIn } from '../../../../tests/fixtures/world'
import { I18nProvider } from '../../../components/localization/i18n'
import type { SquareRoundView } from '../../../generated/contracts'
import { setPlaybackAllowed } from '../../../platform/audio/speech'
import { loadLanguages } from '../../../platform/ipc/tauri'
import { useLineHelpStore } from '../../../state/settings/line-help'
import { useWorldStore } from '../../../state/world/world'
import { wait } from '../going'
import type { SquareStage, SquareStageOptions } from './scene'
import { SquareScreen } from './SquareScreen'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
/** Everything that is said aloud, one after the other. */
const said = vi.hoisted(() => [] as string[])
const speaking = vi.hoisted(() => ({ now: 0, most: 0 }))
vi.mock('../../../platform/audio/reading-speech', () => ({
  replaySelectionAudio: (_: string, signal: AbortSignal, begins: () => void, _rate: number, _volume: number, { sourceText }: { sourceText: string }) => new Promise<void>((done, gone) => {
    begins(); said.push(sourceText)
    speaking.now += 1; speaking.most = Math.max(speaking.most, speaking.now)
    const timer = setTimeout(() => { speaking.now -= 1; done() }, 1600)
    signal.addEventListener('abort', () => { clearTimeout(timer); speaking.now -= 1; gone(new DOMException('', 'AbortError')) }, { once: true })
  }),
}))
/** What the picture was told, and whether it stands still. */
const drawn = vi.hoisted(() => [] as string[])
vi.mock('./stage', () => ({
  createSquareStage: (_canvas: unknown, _plan: unknown, { still, onSpots, onBubble }: SquareStageOptions): SquareStage => {
    let [there, out]: [number[], number[]] = [[], []]
    const note = (what: string) => { drawn.push(what) }, walk = () => still ? Promise.resolve() : wait(400, new AbortController().signal)
    const tell = () => onSpots(there.filter(person => !out.includes(person)).map((person, nth) => ({ person, x: nth % 3 * 100, y: Math.floor(nth / 3) * 100, width: 90, height: 90 })))
    note(still ? 'still' : 'moving')
    return {
      stroll: () => { note('stroll'); there = []; tell() },
      gather: async (_, from) => { note('gather'); await walk(); there = [...from]; out = []; tell() },
      arrive: async ({ name }) => { note(`arrive ${name}`); await walk(); onBubble({ x: 60, y: 200 }) },
      speak: on => note(on ? 'speaks' : 'quiet'),
      wrong: person => { note('wrong'); out.push(person); tell() },
      clear: () => { note('clear'); out = []; tell() },
      wave: person => note(person === null ? 'waves no more' : 'waves'),
      found: async (person, comes) => { note('found'); there = there.filter(one => one !== person); tell(); await walk(); onBubble(null); if (comes !== null) there.push(comes); tell() },
      cheer: much => note(much ? 'cheers a lot' : 'cheers'),
      point: person => note(person === null ? 'points at nobody' : 'points'),
      purse: () => ({ x: 60, y: 200 }), setActive: on => note(on ? 'goes on' : 'stands still'), resize() {}, dispose() {},
    }
  },
}))
vi.setConfig({ testTimeout: 30_000 })

const { square: policy } = worldCatalog.behavioralShaping
let world: WorldStandIn, square: SquareStandIn, native: NativeStandIn, words: WordCards, rounds: SquareRoundView[]
/** Puts the square in front, or another page of the app over it. */
let turnTo: (front: boolean) => void = () => {}
/** Nobody can read anything aloud. */
let silent = false
beforeEach(() => { silent = false; vi.useFakeTimers(); vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); said.length = 0; drawn.length = 0; Object.assign(speaking, { now: 0, most: 0 }); useLineHelpStore.setState({ meanings: null, sounds: null }) })
afterEach(() => { cleanup(); setPlaybackAllowed(true); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear() })

async function enter(options: Parameters<typeof createSquareStandIn>[1] = {}, before: () => void = () => {}) {
  world = createWorldStandIn({ villages: ['oaxaca-valley'], coins: 100 })
  square = createSquareStandIn(world, options)
  words = createWordCards(); rounds = []
  native = answerNative(async (command, args) => {
    if (command === 'get_snapshot') return { languages: bundledLanguages }
    if (command === 'run_reading' && silent) throw { code: 'provider', message: 'No voice today.', retryable: false }
    const answer = await square.answer(command, args)
    if (command === 'prepare_square_round') rounds.push(answer as SquareRoundView)
    return answer === undefined ? world.answer(command, args) : answer
  })
  before()
  await loadLanguages()
  await useWorldStore.getState().load()
  const onClose = vi.fn()
  function Host() {
    const { catalog, snapshot } = useWorldStore(), [front, setFront] = useState(true)
    turnTo = setFront
    return <I18nProvider locale="english"><words.Around><SquareScreen village={snapshot!.villages[0]} catalog={catalog!} snapshot={snapshot!} active={front} now={new Date('2026-12-30T18:00:00Z')} onClose={onClose} /></words.Around></I18nProvider>
  }
  render(<Host />)
  await until(() => expect(key('Begin')).toBeEnabled())
  return onClose
}
const key = (name: string | RegExp) => screen.getByRole('button', { name })
/** The one in the panel. The bubble over whoever speaks is another. */
const hearAgain = () => document.querySelector<HTMLButtonElement>('.square-again')!
const press = async (name: string | RegExp) => { await act(async () => { fireEvent.click(key(name)) }) }
const people = () => [...document.querySelectorAll<HTMLButtonElement>('.square-person')], person = (one: number) => document.querySelector<HTMLButtonElement>(`.square-person[data-person="${one}"]`)!
const pick = async (one: number) => { await act(async () => { fireEvent.click(person(one)) }) }
/** Somebody who is there and is not the one. */
const other = () => Number(people().find(one => one.dataset.person !== String(square.meant()))!.dataset.person)
/** So many things were said by now. */
const heard = (many: number) => until(() => expect(said).toHaveLength(many), 12)
const panel = () => document.querySelector<HTMLElement>('.square-panel')!, covered = () => [...panel().querySelectorAll<HTMLButtonElement>('button[data-covered]')]
/** What is there to read, as long as nothing of it is covered. */
const line = () => covered().length > 0 ? null : panel().querySelector('.square-said .line-to-say .answer-text')?.textContent ?? null
const purse = () => document.querySelector('.gym-head .world-coins')!
const begin = async () => { await press('Begin'); await heard(1) }
/** Finds everybody from now on with the first press. */
const findAll = async (from = 1, many = policy.calls) => { for (let nth = from; nth <= many; nth += 1) { await heard(nth); await pick(square.meant()!) } }
const board = () => until(() => screen.getByRole('region', { name: 'Round' }))

describe('the way in', () => {
  it('says how it goes, and has a round written at once, with the voices of the first two', async () => {
    await enter()
    const door = screen.getByRole('region', { name: 'Square' })
    expect(within(door).getByRole('heading')).toHaveTextContent('Who are they looking for?')
    expect(within(door).getAllByRole('listitem').map(step => step.textContent)).toEqual(['They describe a person', 'Press that person', 'Sooner pays more'])
    expect(within(door).getByRole('slider', { name: 'Difficulty' })).toHaveValue('25')
    expect(door).not.toHaveTextContent('Best')
    expect(drawn).toContain('stroll')
    await until(() => expect(native.asked('run_reading')).toHaveLength(2))
    expect(square.prepared).toEqual([{ villageId: 'village-1', challenge: null, explanation: 'english', explanationVariety: null }])
    expect(native.asked('begin_reading').map(asked => (asked as { input: { text: string; voice: string } }).input)).toMatchObject(rounds[0].calls.slice(0, 2).map(({ text }) => ({ text, voice: 'coral', aid: 'speech' })))
    // Nothing has begun by that.
    expect(native.asked('begin_square_round')).toEqual([])
    expect(said).toEqual([])
  })

  it('shows the best round to whoever has had one, and keeps to itself how it goes', async () => {
    await enter({ rounds: 4 })
    const door = screen.getByRole('region', { name: 'Square' })
    expect(door).toHaveTextContent('Best 17')
    expect(within(door).queryAllByRole('listitem')).toEqual([])
    await press('How it goes')
    expect(within(door).getAllByRole('listitem')).toHaveLength(3)
  })

  it('has another round written once the slider has rested, and only the last one', async () => {
    await enter()
    await until(() => expect(square.prepared).toHaveLength(1))
    const slider = screen.getByRole('slider', { name: 'Difficulty' })
    for (const value of ['50', '60', '70']) { fireEvent.change(slider, { target: { value } }); fireEvent.keyUp(slider); await pass(0.2) }
    expect(square.prepared).toHaveLength(1)
    await pass(0.6)
    expect(square.prepared.map(({ challenge }) => challenge)).toEqual([null, 70])
    await begin()
    expect(square.prepared).toHaveLength(2)
    expect(native.asked('begin_square_round')).toEqual([{ sessionId: 'fixture-session', roundId: rounds[1].id }])
  })

  it('goes by where the slider is now, however short that has been so', async () => {
    await enter()
    await until(() => expect(square.prepared).toHaveLength(1))
    const slider = screen.getByRole('slider', { name: 'Difficulty' })
    fireEvent.change(slider, { target: { value: '90' } }); fireEvent.keyUp(slider)
    await begin()
    await pass(1)
    expect(square.prepared.map(({ challenge }) => challenge)).toEqual([null, 90])
    expect(native.asked('begin_square_round')).toMatchObject([{ roundId: rounds[1].id }])
  })

  it('lets somebody begin before the round is there, and says that people are coming', async () => {
    await enter({ takes: 4000 })
    await press('Begin')
    expect(screen.getByRole('status')).toHaveTextContent('People are coming…')
    await pass(2)
    expect(native.asked('begin_square_round')).toEqual([])
    await heard(1)
    expect(screen.queryByText('People are coming…')).toBeNull()
    expect(square.prepared).toHaveLength(1)
  })

  it('says why no round could be written, and tries again', async () => {
    await enter({}, () => native.refuse('prepare_square_round', 'Nobody can write now.', { code: 'provider', times: 2 }))
    await until(() => expect(native.asked('prepare_square_round')).toHaveLength(1))
    // As long as nobody wants to begin, nobody has to know.
    expect(screen.queryByRole('alert')).toBeNull()
    await press('Begin')
    const trouble = await until(() => screen.getByRole('alert'))
    expect(trouble).toHaveTextContent('Nobody can write now.')
    await act(async () => { fireEvent.click(within(trouble).getByRole('button', { name: /Retry|Try again/ })) })
    await heard(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('has nobody notice what failed only once', async () => {
    await enter({}, () => native.refuse('prepare_square_round', 'Nobody can write now.', { code: 'provider' }))
    await until(() => expect(native.asked('prepare_square_round')).toHaveLength(1))
    await begin()
    expect(native.asked('prepare_square_round')).toHaveLength(2)
  })
})

describe('a round', () => {
  it('goes from one villager to the next by itself, and pays for everybody who was found', async () => {
    await enter()
    await begin()
    // Nothing of what they say is there to read, and nothing tells what somebody looks like.
    expect(line()).toBeNull()
    expect(covered()).toHaveLength(said[0].match(/\p{L}+/gu)!.length)
    expect(people().map(one => one.getAttribute('aria-label'))).toEqual(['Person 1', 'Person 2', 'Person 3', 'Person 4', 'Person 5', 'Person 6'])
    expect(screen.getByRole('img', { name: '0 of 8 found' })).toBeInTheDocument()
    await pick(square.meant()!)
    expect(speaking.now).toBe(0)
    expect(square.picked).toEqual([{ roundId: rounds[0].id, nth: 0, person: rounds[0].calls[0].person, early: true, read: false, seconds: expect.any(Number) }])
    // What they said can be read now, until the next one begins.
    expect(line()).toBe(rounds[0].calls[0].text)
    await until(() => expect(purse()).toHaveTextContent('103'))
    await heard(2)
    expect(line()).toBeNull()
    expect(screen.getByRole('img', { name: '1 of 8 found' })).toBeInTheDocument()
    await findAll(2)
    const round = await board()
    expect(within(round).getByRole('heading', { level: 2 })).toHaveTextContent('8 found at once')
    expect(round).toHaveTextContent('8 before the last wordBest 27')
    expect(round).toHaveTextContent('100%8/8')
    // Two for each, one more for being early, and three because all of them were found at once.
    expect(round).toHaveTextContent('+27')
    expect(useWorldStore.getState().snapshot!.coinBalance).toBe(127)
    expect(purse()).toHaveTextContent('127')
    expect(drawn.at(-1)).toBe('cheers a lot')
    expect(speaking.most).toBe(1)
  })

  it('says it again for whoever has pressed somebody else, then in words, and in the end that person waves', async () => {
    await enter()
    await begin()
    await pick(other())
    expect(speaking.now).toBe(0)
    expect(line()).toBeNull()
    expect(people()).toHaveLength(5)
    await heard(2)
    expect(said[1]).toBe(said[0])
    await pick(other())
    expect(line()).toBe(said[0])
    expect(drawn).not.toContain('waves')
    await heard(3)
    await pick(other())
    expect(drawn.filter(what => what.includes('waves'))).toEqual(['waves'])
    await heard(4)
    await pick(square.meant()!)
    expect(square.picked.map(({ nth, read }) => [nth, read])).toEqual([[0, false], [0, false], [0, true], [0, true]])
    await heard(5)
    // Everybody is back for the next one, and it is only to be heard again.
    expect(people()).toHaveLength(6)
    expect(line()).toBeNull()
    expect(drawn.filter(what => ['found', 'clear'].includes(what))).toEqual(['found', 'clear'])
    await until(() => expect(purse()).toHaveTextContent('101'))
  })

  it('shows how many coins there are to be earned, and has them melt away', async () => {
    await enter()
    await begin()
    const coins = () => [...document.querySelectorAll('.square-stake > i')], left = () => coins().filter(coin => !coin.hasAttribute('data-gone')).length
    expect([left(), coins().length]).toEqual([3, 3])
    // Everything was said.
    await pass(2)
    expect(left()).toBe(2)
    await pick(other())
    expect(left()).toBe(1)
    await heard(2)
    await pick(square.meant()!)
    await heard(3)
    expect(left()).toBe(3)
    // Whoever reads knows it sooner, and that brings nothing.
    await act(async () => { fireEvent.click(covered()[1]) })
    expect(left()).toBe(2)
  })

  it('counts those who are found at once in a row', async () => {
    await enter()
    await findAllBegun(2)
    expect(document.querySelector('.garden-row')).toHaveTextContent('2 in a row')
    await heard(3)
    expect(document.querySelector('.garden-row')).toBeNull()
  })
  const findAllBegun = async (many: number) => { await press('Begin'); await findAll(1, many) }

  it('begins the next one at once, because that was written meanwhile', async () => {
    await enter()
    await begin()
    await findAll()
    await board()
    await until(() => expect(square.prepared).toHaveLength(2))
    await pass(0.4)
    await press('Another round')
    expect(screen.queryByText('People are coming…')).toBeNull()
    await heard(9)
    expect(native.asked('begin_square_round')).toMatchObject([{ roundId: rounds[0].id }, { roundId: rounds[1].id }])
    expect(square.prepared).toHaveLength(2)
    // A round that is worse than the best one brings no more than its coins.
    expect(purse()).toHaveTextContent('127')
  })

  it('leads back to where it is chosen how hard the next one is, which is written already', async () => {
    await enter()
    await begin()
    await findAll()
    const round = await board()
    await until(() => expect(square.prepared).toHaveLength(2))
    await act(async () => { fireEvent.click(within(round).getByRole('button', { name: 'Difficulty' })) })
    expect(screen.queryByRole('region', { name: 'Round' })).toBeNull()
    expect(screen.getByRole('slider', { name: 'Difficulty' })).toBeEnabled()
    expect(drawn.at(-1)).toBe('stroll')
    await press('Begin')
    await heard(9)
    expect(native.asked('begin_square_round')).toHaveLength(2)
    expect(square.prepared).toHaveLength(2)
  })

  it('shows what was worth another look first, three lines at most, each with whoever was meant', async () => {
    await enter()
    await begin()
    await pick(square.meant()!)
    await heard(2)
    await pick(other())
    await heard(3)
    await pick(square.meant()!)
    await findAll(4, 9)
    const round = await board(), lines = () => within(within(round).getByRole('list', { name: 'What they said' })).getAllByRole('listitem')
    expect(round).toHaveTextContent('88%7/8')
    expect(lines()).toHaveLength(3)
    expect(lines()[0]).toHaveTextContent(rounds[0].calls[1].text)
    expect(within(lines()[0]).getByRole('img', { name: 'Not that' })).toBeInTheDocument()
    expect(within(lines()[1]).getByRole('img', { name: 'Right at once' })).toBeInTheDocument()
    // What it means was asked for while they were still looking for somebody.
    await until(() => expect(lines()[0]).toHaveTextContent(`means ${rounds[0].calls[1].text}`))
    fireEvent.click(within(round).getByRole('button', { name: 'More' }))
    expect(lines()).toHaveLength(8)
    const before = said.length
    await act(async () => { fireEvent.click(within(lines()[0]).getByRole('button', { name: /^Read aloud/ })) })
    await heard(before + 1)
    expect(said.at(-1)).toBe(rounds[0].calls[1].text)
  })
})

describe('the words', () => {
  it('are there for whoever wants to read, also the next time, and that is told', async () => {
    await enter()
    await begin()
    expect(screen.queryByRole('group', { name: 'Help' })).toBeNull()
    await press('Words')
    expect(key('Words')).toHaveAttribute('aria-pressed', 'true')
    expect(line()).toBe(said[0])
    expect(localStorage.getItem('skellyspeak_square_words')).toBe('shown')
    // Whoever hides them again has read them all the same, and being early brings nothing more then.
    await press('Words')
    expect(line()).toBeNull()
    await pick(square.meant()!)
    expect(square.picked[0]).toMatchObject({ early: true, read: true })
    await until(() => expect(purse()).toHaveTextContent('102'))
  })

  it('do not say what they mean before somebody was found, unless somebody asks for it', async () => {
    await enter()
    await begin()
    await press('Words')
    expect(key('Meanings')).toHaveAttribute('aria-pressed', 'false')
    expect(panel()).not.toHaveTextContent('means')
    await press('Meanings')
    expect(key('Meanings')).toHaveAttribute('aria-pressed', 'true')
    await until(() => expect(panel()).toHaveTextContent(`means ${said[0]}`))
    await press('Meanings')
    expect(panel()).not.toHaveTextContent('means')
    await press('Meanings')
    await pick(square.meant()!)
    expect(panel()).toHaveTextContent(`means ${said[0]}`)
    // The next one is a new one.
    await heard(2)
    expect(line()).toBe(said[1])
    expect(panel()).not.toHaveTextContent('means')
    await pick(square.meant()!)
    expect(key('Meanings')).toHaveAttribute('aria-pressed', 'true')
    await until(() => expect(panel()).toHaveTextContent(`means ${said[1]}`))
    // Nor does it stay for the same place in another round.
    await heard(3)
    await press('Meanings')
    await findAll(3)
    await board()
    await press('Another round')
    await findAll(9, 10)
    await heard(11)
    expect(line()).toBe(said[10])
    expect(panel()).not.toHaveTextContent('means')
    await pick(square.meant()!)
    // Whoever wants none of it at all says so there.
    await press('Meanings')
    await heard(12)
    await pick(square.meant()!)
    expect(panel()).not.toHaveTextContent('means')
  })

  it('open, and whoever presses beside the card of one has pressed nobody', async () => {
    await enter()
    await begin()
    await press('Words')
    await act(async () => { fireEvent.click(within(panel()).getByRole('button', { name: 'Busco' })) })
    expect(wordCard()).not.toBeNull()
    const touch = async (one: number) => { await act(async () => { fireEvent.pointerDown(person(one)) }); await act(async () => { fireEvent.pointerUp(person(one)); fireEvent.click(person(one), { detail: 1 }) }) }
    await touch(other())
    expect(wordCard()).toBeNull()
    expect(square.picked).toEqual([])
    await pass(1)
    await touch(square.meant()!)
    expect(square.picked).toHaveLength(1)
  })

  it('can be uncovered one by one, which is told as well', async () => {
    await enter()
    await begin()
    const many = covered().length
    await act(async () => { fireEvent.click(covered()[1]) })
    expect(covered()).toHaveLength(many - 1)
    expect(within(panel()).getByRole('button', { name: 'a' })).toHaveClass('reading-word')
    // What all of it means stays out of sight.
    expect(panel()).not.toHaveTextContent('means')
    await pick(square.meant()!)
    expect(square.picked[0].read).toBe(true)
    await heard(2)
    expect(covered()).toHaveLength(said[1].match(/\p{L}+/gu)!.length)
    await pick(square.meant()!)
    expect(square.picked[1].read).toBe(false)
  })

  it('open, and nobody goes on for as long as the card of one is there', async () => {
    const onClose = await enter()
    await begin()
    await pick(square.meant()!)
    await act(async () => { fireEvent.click(within(panel()).getByRole('button', { name: 'Busco' })) })
    expect(wordCard()).toHaveTextContent('sense of Busco')
    await pass(20)
    expect(said).toHaveLength(1)
    expect(line()).toBe(said[0])
    // Escape is for the card first, and nobody drops a round with it.
    await act(async () => { fireEvent.keyDown(document.body, { key: 'Escape' }) })
    expect(wordCard()).toBeNull()
    await heard(2)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    await findAll(2)
    await board()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
  }, 40_000)

  it('stand there where nobody can be heard, with the reason, and the round goes on', async () => {
    silent = true
    await enter()
    await press('Begin')
    await until(() => expect(line()).toBe(rounds[0].calls[0].text))
    expect(within(panel()).getByRole('alert')).toHaveTextContent('No voice today.')
    await pick(square.meant()!)
    expect(square.picked[0]).toMatchObject({ early: false, read: true })
    await until(() => expect(line()).toBe(rounds[0].calls[1].text))
    // As soon as somebody can be heard again there is nothing to say about that. What was there to read stays there.
    silent = false
    await act(async () => { fireEvent.click(hearAgain()) })
    await heard(1)
    expect(panel().querySelector('[role="alert"]')).toBeNull()
    expect(line()).toBe(rounds[0].calls[1].text)
  })
})

describe('with the keys', () => {
  const down = (code: string, on: Element = document.activeElement ?? document.body) => fireEvent.keyDown(on, { code, key: code === 'Space' ? ' ' : code })

  it('goes to somebody with the arrows, and says it again with the space bar, also from there', async () => {
    await enter()
    await begin()
    down('ArrowRight')
    expect(document.activeElement).toHaveAccessibleName('Person 1')
    down('ArrowRight')
    expect(document.activeElement).toHaveAccessibleName('Person 2')
    down('ArrowDown')
    expect(document.activeElement).toHaveAccessibleName('Person 5')
    expect(down('Space')).toBe(false)
    await heard(2)
    expect(square.picked).toEqual([])
  })

  it('leaves the space bar to any other key that has the focus', async () => {
    await enter()
    await begin()
    key('Words').focus()
    expect(down('Space')).toBe(true)
    await pass(0.4)
    expect(said).toHaveLength(1)
  })
})

describe('whoever is not there', () => {
  it('is not spoken to behind another page, and hears it once more when they are back', async () => {
    await enter()
    await begin()
    await act(async () => { turnTo(false) })
    expect(speaking.now).toBe(0)
    await pass(60)
    expect(said).toHaveLength(1)
    await act(async () => { turnTo(true) })
    await heard(2)
    expect(said[1]).toBe(said[0])
    await pick(square.meant()!)
    // The time that they were away for does not count.
    expect(square.picked[0].seconds).toBeLessThan(3)
  }, 40_000)

  it('is not spoken to while another window is in front', async () => {
    await enter()
    await begin()
    await pick(square.meant()!)
    act(() => setPlaybackAllowed(false))
    await pass(20)
    expect(said).toHaveLength(1)
    expect(screen.queryByRole('alert')).toBeNull()
    act(() => setPlaybackAllowed(true))
    await heard(2)
  }, 40_000)
})

describe('the end of it', () => {
  it('comes for whoever leaves in the middle, and pays for those who were found', async () => {
    const onClose = await enter()
    await begin()
    await pick(square.meant()!)
    await heard(2)
    await press('Leave the square')
    expect(onClose).toHaveBeenCalledOnce()
    await until(() => expect(native.asked('finish_square_round')).toEqual([{ sessionId: 'fixture-session', roundId: rounds[0].id }]))
    await until(() => expect(useWorldStore.getState().snapshot!.coinBalance).toBe(103))
    await pass(10)
    expect(said).toHaveLength(2)
    expect(speaking.now).toBe(0)
  })

  it('counts what somebody has pressed right before they leave', async () => {
    await enter()
    await begin()
    const release = native.hold('pick_square_person')
    await pick(other())
    await heard(2)
    await pick(square.meant()!)
    await press('Leave the square')
    await pass(1)
    expect(native.asked('finish_square_round')).toEqual([])
    release()
    await until(() => expect(native.asked('finish_square_round')).toHaveLength(1))
    expect(square.picked).toHaveLength(2)
    expect(useWorldStore.getState().snapshot!.coinBalance).toBe(101)
  })

  it('begins nothing for whoever leaves before the round is there', async () => {
    await enter({ takes: 4000 })
    await press('Begin')
    await press('Leave the square')
    await pass(6)
    expect(native.asked('begin_square_round')).toEqual([])
    expect(native.asked('finish_square_round')).toEqual([])
  })

  it('comes to what was done by then where the core has ended it meanwhile', async () => {
    await enter()
    await begin()
    await pick(square.meant()!)
    await heard(2)
    native.refuse('pick_square_person', 'That round is over.', { code: 'conflict' })
    await pick(square.meant()!)
    const round = await board()
    expect(round).toHaveTextContent('1 found')
    expect(drawn.at(-1)).toBe('cheers')
    await pass(10)
    expect(said).toHaveLength(2)
  })
})

it('goes on in another picture where somebody wants it to stand still from now on', async () => {
  await enter()
  await begin()
  await pick(other())
  drawn.length = 0
  await act(async () => { document.documentElement.dataset.motion = 'reduced' })
  await until(() => expect(drawn).toContain('still'), 3)
  await until(() => expect(people()).toHaveLength(5))
  await pick(square.meant()!)
  await heard(3)
  delete document.documentElement.dataset.motion
})
