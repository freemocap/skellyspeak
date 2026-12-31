// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createCafeStandIn, type CafeStandIn } from '../../../../tests/fixtures/cafe'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { createMicrophoneStandIn } from '../../../../tests/fixtures/microphone'
import { answerNative, type NativeStandIn } from '../../../../tests/fixtures/native'
import { pass, until } from '../../../../tests/fixtures/pace'
import { createPracticeStandIn } from '../../../../tests/fixtures/practice'
import { createWordCards, wordCard, type WordCards } from '../../../../tests/fixtures/word-cards'
import { createWorldStandIn, type WorldStandIn } from '../../../../tests/fixtures/world'
import recordings from '../../../../tools/spectrogram-fixture.json'
import { I18nProvider } from '../../../components/localization/i18n'
import type { AudioInspection, CafeItem } from '../../../generated/contracts'
import { loadLanguages } from '../../../platform/ipc/tauri'
import { useLineHelpStore } from '../../../state/settings/line-help'
import { useWorldStore } from '../../../state/world/world'
import { CafeScreen } from './CafeScreen'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
/** Everything that is said aloud, one after the other. */
const said = vi.hoisted(() => [] as string[])
const speaking = vi.hoisted(() => ({ now: 0, most: 0 }))
vi.mock('../../../platform/audio/reading-speech', () => {
  const speak = (whose: string, text: string, signal: AbortSignal) => new Promise<void>((done, gone) => {
    said.push(`${whose}: ${text}`)
    speaking.now += 1; speaking.most = Math.max(speaking.most, speaking.now)
    const timer = setTimeout(() => { speaking.now -= 1; done() }, 800)
    signal.addEventListener('abort', () => { clearTimeout(timer); speaking.now -= 1; gone(new DOMException('', 'AbortError')) }, { once: true })
  })
  return { replaySelectionAudio: (_: string, signal: AbortSignal, begins: () => void, _rate: number, _volume: number, { sourceText }: { sourceText: string }) => { begins(); return speak('voice', sourceText, signal) } }
})
vi.setConfig({ testTimeout: 30_000 })

const TAKE = { ...(recordings as unknown as AudioInspection[])[0] }
TAKE.spectrogram = { ...TAKE.spectrogram, bins: TAKE.spectrogram.bins.slice(0, 40) }
let world: WorldStandIn, cafe: CafeStandIn, native: NativeStandIn, words: WordCards
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); said.length = 0; Object.assign(speaking, { now: 0, most: 0 }); useLineHelpStore.setState({ meanings: null, sounds: null }) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear(); useLineHelpStore.setState({ meanings: null, sounds: null, ideas: false }) })

/** Puts the café in front, or another page of the app over it. */
let turnTo: (front: boolean) => void = () => {}
async function enter(options: Parameters<typeof createCafeStandIn>[1] = {}, village = 'oaxaca-valley') {
  world = createWorldStandIn({ villages: [village], tiers: { cafe: 1 }, coins: 100 })
  cafe = createCafeStandIn(world, options)
  words = createWordCards()
  const parts = [cafe, createPracticeStandIn(), createMicrophoneStandIn(TAKE, 'as it was said'), world]
  native = answerNative(async (command, args) => {
    if (command === 'get_snapshot') return { languages: bundledLanguages }
    for (const part of parts) { const answer = await part.answer(command, args); if (answer !== undefined) return answer }
    return undefined
  })
  await loadLanguages()
  await useWorldStore.getState().load()
  const onClose = vi.fn()
  function Host() {
    const { catalog, snapshot } = useWorldStore(), [front, setFront] = useState(true)
    turnTo = setFront
    return <I18nProvider locale="english"><words.Around>
      <CafeScreen village={snapshot!.villages[0]} catalog={catalog!} snapshot={snapshot!} active={front} now={new Date('2026-12-29T15:00:00Z')} onClose={onClose} />
    </words.Around></I18nProvider>
  }
  render(<Host />)
  await until(() => expect(key('Begin')).toBeEnabled())
  return onClose
}
const key = (name: string | RegExp) => screen.getByRole('button', { name })
const press = (name: string | RegExp) => fireEvent.click(key(name))
const shelf = () => screen.getByRole('group', { name: 'On the menu' })
const guests = () => screen.queryAllByRole('button', { name: /^Give it to/ })
const LABELS: Record<string, string> = { coffee: 'Coffee', tea: 'Tea', water: 'Water', cake: 'Cake', juice: 'Orange juice', sandwich: 'Sandwich' }
const take = (items: readonly CafeItem[]) => { for (const { good, count } of items) for (let nth = 0; nth < count; nth += 1) fireEvent.click(within(shelf()).getByRole('button', { name: LABELS[good] })) }
/** The guest at the counter has said what they want. */
const told = async (nth: number) => { await until(() => expect(said).toHaveLength(nth), 40); await pass(1) }
const bubble = () => document.querySelector<HTMLElement>('.cafe-bubble')!
const begin = async (name = 'Begin') => { press(name); await until(() => expect(guests()).not.toHaveLength(0)) }
const serve = async () => { take(cafe.wanted()!); await act(async () => { press('Serve') }) }

it('has everything on the menu say what it is called, and each of its words open', async () => {
  await enter()
  const menu = screen.getByRole('list', { name: 'On the menu' })
  expect(within(menu).getAllByRole('listitem').map(good => good.textContent)).toEqual(['un café', 'un té', 'un vaso de agua'])
  await act(async () => { press('Read aloud: un café') })
  await until(() => expect(said).toEqual(['voice: un café']))
  await act(async () => { fireEvent.click(within(menu).getByRole('button', { name: 'vaso' })) })
  expect(wordCard()).toHaveTextContent('sense of vaso')
  // What things mean came with them.
  press('Meanings')
  expect(within(menu).getAllByRole('listitem')[2]).toHaveTextContent('un vaso de aguaWater')
  expect(words.asked).toEqual(['word_gloss un vaso de agua'])
  expect(screen.queryByRole('button', { name: /^Rush/ })).toBeNull()
})

it('has the letters stand with everything where people write with others, and asks for each of them once', async () => {
  await enter({}, 'levant-hills')
  const menu = () => screen.getByRole('list', { name: 'On the menu' })
  await until(() => expect(menu().querySelectorAll('small')).toHaveLength(3))
  const names = [...menu().querySelectorAll('.answer-text')].map(name => name.textContent!)
  expect([...words.asked].sort()).toEqual(names.map(name => `word_gloss ${name}`).sort())
  await begin()
  press('Words')
  await until(() => expect(shelf().querySelectorAll('small')).toHaveLength(3))
  expect(words.asked.filter(ask => names.some(name => ask === `word_gloss ${name}`))).toHaveLength(3)
  press('Letters')
  expect(shelf().querySelector('small')).toBeNull()
  // What the letters are for the whole app stays as somebody has chosen it here.
  expect(useLineHelpStore.getState()).toMatchObject({ sounds: false, meanings: null })
})

it('has orders as long as somebody wants them, and else as long as suits them', async () => {
  await enter()
  const slider = screen.getByRole('slider', { name: 'Difficulty' })
  expect(slider).toHaveValue('1')
  expect(key('Adaptive')).toHaveAttribute('aria-pressed', 'true')
  fireEvent.change(slider, { target: { value: '6' } })
  fireEvent.keyUp(slider)
  await begin()
  expect(native.asked('start_cafe_shift')).toMatchObject([{ input: { step: 6 } }])
  expect(shelf().querySelectorAll('.cafe-good')).toHaveLength(8)
})

it('says how it goes, and what comes next until the first guest has been served', async () => {
  await enter()
  const steps = () => screen.queryByRole('list', { name: 'How it goes' })
  expect([...steps()!.querySelectorAll('li')].map(step => step.textContent)).toEqual(['Listen to the guest', 'Press what they want', 'Serve it'])
  press('How it goes')
  expect(steps()).toBeNull()
  await begin()
  const next = () => document.querySelector('.how-to-next')?.textContent
  expect(next()).toBe('1Listen to the guest')
  await told(1)
  await until(() => expect(next()).toBe('2Press what they want'))
  take(cafe.wanted()!)
  expect(next()).toBe('3Serve it')
  await act(async () => { press('Serve') })
  await until(() => expect(screen.getByText('Gracias')).toBeInTheDocument())
  await told(2)
  expect(next()).toBeUndefined()
})

it('keeps to itself how it goes from whoever has served often, until they ask', async () => {
  await enter({ shifts: 5 })
  expect(screen.queryByRole('list', { name: 'How it goes' })).toBeNull()
  press('How it goes')
  expect(screen.getByRole('list', { name: 'How it goes' })).toBeInTheDocument()
})

it('serves one guest after the other by ear, and pays for them', async () => {
  await enter()
  await begin()
  await told(1)
  expect(said).toEqual(['voice: Un café, por favor.'])
  // Nothing of it is there to read.
  expect(screen.queryByText(/por favor/)).toBeNull()
  expect(key('Serve')).toBeDisabled()
  await serve()
  expect(cafe.served).toEqual([{ shiftId: 'shift-1', nth: 0, tray: [{ good: 'coffee', count: 1 }], read: false }])
  await until(() => expect(screen.getByText('Gracias')).toBeInTheDocument())
  await until(() => expect(screen.getByRole('img', { name: '1 of 6 guests' })).toBeInTheDocument())
  expect(document.querySelector('.gym-head .world-coins')).toHaveTextContent('102')
  await told(2)
  // His tray is empty again.
  expect(key('Serve')).toBeDisabled()
})

it('has somebody say it again who was brought something else, first in words and then in pictures', async () => {
  await enter()
  await begin()
  await told(1)
  take([{ good: 'tea', count: 1 }])
  await act(async () => { press('Serve') })
  await told(2)
  await until(() => expect(document.querySelector('.cafe-bubble')).toHaveTextContent('Un café, por favor.'))
  expect(screen.queryByRole('img', { name: 'What they want' })).toBeNull()
  // Nobody wanted the tea, so it is not on the tray any more.
  expect(key('Serve')).toBeDisabled()
  take([{ good: 'water', count: 1 }])
  await act(async () => { press('Serve') })
  await until(() => expect(screen.getByRole('img', { name: 'What they want' })).toBeInTheDocument())
  await serve()
  expect(cafe.served.at(-1)).toMatchObject({ read: true, tray: [{ good: 'coffee', count: 1 }] })
})

it('shows the words to whoever wants to read them, also the next time', async () => {
  await enter()
  await begin()
  press('Words')
  await until(() => expect(bubble()).toHaveTextContent('Un café, por favor.'))
  expect(within(shelf()).getByText('un café')).toBeInTheDocument()
  expect(localStorage.getItem('skellyspeak_cafe_words')).toBe('shown')
})

it('opens every word that a guest has said, and lets nobody go on meanwhile', async () => {
  await enter()
  await begin()
  // There is nothing to read, so there is nothing to choose about that either.
  expect(screen.queryByRole('group', { name: 'Help' })).toBeNull()
  press('Words')
  await told(1)
  press('Meanings')
  await until(() => expect(bubble()).toHaveTextContent('Un café, por favor.means Un café, por favor.'))
  await serve()
  const thanks = await until(() => within(bubble()).getByRole('button', { name: 'Gracias' }))
  expect(bubble()).toHaveTextContent('GraciasThank you')
  await act(async () => { fireEvent.click(thanks) })
  expect(wordCard()).toHaveTextContent('sense of Gracias')
  await pass(20)
  expect(bubble()).toHaveTextContent('Gracias')
  expect(said).toHaveLength(1)
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(wordCard()).toBeNull()
  await told(2)
})

it('keeps what somebody has said in the rush there for as long as one of its words is open, and stops the clock', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(1200)
  await enter({ shifts: 1 })
  press('Rush, 90 s')
  press(await until(() => key('Words').textContent!))
  const word = await until(() => within(bubble()).getByRole('button', { name: 'favor' }))
  await act(async () => { fireEvent.click(word) })
  const [left, others] = [screen.getByRole('timer').textContent, guests().length]
  await pass(20)
  expect(wordCard()).toHaveTextContent('sense of favor')
  expect(bubble()).toHaveTextContent('Un café, por favor.')
  expect(screen.getByRole('timer')).toHaveTextContent(left!)
  expect(guests()).toHaveLength(others)
  expect(said).toHaveLength(1)
  fireEvent.keyDown(document, { key: 'Escape' })
  await until(() => expect(said.length).toBeGreaterThan(1))
  await until(() => expect(screen.getByRole('timer').textContent).not.toBe(left))
})

it('has a name under each picture that opens, and puts nothing on the tray', async () => {
  await enter()
  press('Begin')
  await until(() => expect(shelf()).toBeInTheDocument())
  press('Words')
  const name = within(shelf()).getByRole('button', { name: 'un vaso de agua' })
  expect(name.closest('.cafe-good')).toBeNull()
  await act(async () => { fireEvent.click(name) })
  // That is known without asking anybody.
  expect(wordCard()).toHaveTextContent('Water')
  expect(words.asked).not.toContain('word_gloss un vaso de agua')
  expect(document.querySelector('.cafe-many')).toBeNull()
  fireEvent.click(within(shelf()).getByRole('button', { name: 'Water' }))
  expect(document.querySelector('.cafe-many')).toHaveTextContent('1')
})

it('listens to an order that is said back, and brings a tip for it', async () => {
  await enter()
  await begin()
  await told(1)
  press('Say it back')
  await until(() => expect(native.asked('mic_listen_start')).toHaveLength(1))
  expect(native.asked('enter_drill_visit')).toHaveLength(1)
  expect(native.asked('mic_listen_start')[0]).toMatchObject({ owner: { kind: 'drillItem', id: 'shift-1-0' }, captureMode: 'once' })
  await until(() => expect(screen.getByText('Understood')).toBeInTheDocument())
  expect(cafe.said).toMatchObject([{ shiftId: 'shift-1', nth: 0 }])
  await until(() => expect(document.querySelector('.gym-head .world-coins')).toHaveTextContent('101'))
  // After that the shelf is there again.
  await until(() => expect(shelf()).not.toHaveAttribute('data-away'))
})

it('says what was heard when an order was not understood, and lets it be said again', async () => {
  await enter({ hears: () => 'Buenas noches' })
  await begin()
  await told(1)
  press('Say it back')
  const heard = await until(() => { const text = document.querySelector<HTMLElement>('.cafe-back .heard-instead'); expect(text).toHaveTextContent('Buenas noches'); return text! })
  expect(document.querySelector('.gym-head .world-coins')).toHaveTextContent('100')
  // Both can be looked into, and what they were to say can be heard.
  await act(async () => { fireEvent.click(within(heard).getByRole('button', { name: 'noches' })) })
  expect(wordCard()).toHaveTextContent('sense of noches')
  const back = document.querySelector<HTMLElement>('.cafe-back > .line-to-say')!
  expect(back).toHaveTextContent('un café')
  await act(async () => { press('Read aloud: un café') })
  await until(() => expect(said.at(-1)).toBe('voice: un café'))
  await until(() => expect(document.querySelector('.voice-pad')).toHaveAccessibleName('Go on'))
  fireEvent.click(document.querySelector('.voice-pad')!)
  await until(() => expect(native.asked('mic_listen_start')).toHaveLength(2))
})

it('ends with what it paid and what is new on the menu', async () => {
  await enter()
  await begin()
  for (let nth = 1; nth <= 6; nth += 1) { await told(nth); await serve() }
  const board = await until(() => screen.getByRole('region', { name: 'Shift' }))
  expect(within(board).getByRole('heading', { level: 2 })).toHaveTextContent('6 guests served')
  expect(board).toHaveTextContent('6 right at once')
  expect(board).toHaveTextContent('+15')
  expect(within(within(board).getByRole('list', { name: 'New on the menu' })).getByRole('button', { name: 'Read aloud: una rebanada de pastel' })).toBeInTheDocument()
  // What was counted on the way is in the purse once, and not twice.
  expect(useWorldStore.getState().snapshot!.coinBalance).toBe(115)
  expect(document.querySelector('.gym-head .world-coins')).toHaveTextContent('115')
  // All of them were right, so what they had ordered is there for whoever asks.
  const orders = () => within(board).queryByRole('list', { name: 'What they ordered' })
  expect(orders()).toBeNull()
  press('What they ordered')
  expect(within(orders()!).getAllByRole('listitem')).toHaveLength(6)
  press('Another shift')
  await until(() => expect(within(shelf()).getAllByRole('button')).toHaveLength(4))
})

it('ends with the orders that somebody was brought something else for', async () => {
  await enter()
  await begin()
  await told(1)
  take([{ good: 'tea', count: 1 }])
  await act(async () => { press('Serve') })
  await told(2)
  await serve()
  for (let nth = 3; nth <= 7; nth += 1) { await told(nth); await serve() }
  const board = await until(() => screen.getByRole('region', { name: 'Shift' }))
  expect(within(within(board).getByRole('list', { name: 'What they ordered' })).getAllByRole('listitem').map(order => order.textContent)).toEqual(['Un café, por favor.'])
})

it('has three of them come in the rush, one voice at a time, until the clock has run out', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(1200)
  await enter({ shifts: 1, step: 3 })
  await begin('Rush, 90 s')
  await until(() => expect(guests()).toHaveLength(3), 60)
  expect(screen.queryByRole('button', { name: 'Say it back' })).toBeNull()
  await serve()
  await until(() => expect(screen.getByRole('timer')).toHaveTextContent('1'))
  await pass(100)
  const board = await until(() => screen.getByRole('region', { name: 'Shift' }))
  expect(board).toHaveTextContent('1 guest served')
  expect(board).toHaveTextContent('Best 1')
  expect(speaking.most).toBe(1)
})

it('serves somebody while their order is being said back, and hears the next one after that', async () => {
  await enter()
  await begin()
  await told(1)
  take(cafe.wanted()!)
  press('Say it back')
  await until(() => expect(native.asked('mic_listen_start')).toHaveLength(1))
  await act(async () => { press('Serve') })
  await until(() => expect(native.asked('mic_cancel')).toHaveLength(1))
  // The next guest is heard, and an order can be said back again.
  await told(2)
  await until(() => expect(key('Say it back')).toBeEnabled())
})

it('stands still behind another page, and whoever was speaking says it again', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(1200)
  await enter({ shifts: 1 })
  await begin('Rush, 90 s')
  await until(() => expect(speaking.now).toBe(1), 40)
  const [heard, left] = [said.length, screen.getByRole('timer').textContent]
  await act(async () => { turnTo(false) })
  await pass(60)
  expect([speaking.now, said.length, screen.getByRole('timer').textContent]).toEqual([0, heard, left])
  await act(async () => { turnTo(true) })
  await until(() => expect(said).toHaveLength(heard + 1))
  expect(said.at(-1)).toBe(said.at(-2))
  expect(speaking.most).toBe(1)
})

it('ends the shift with whoever was served by then where practice has ended it', async () => {
  await enter()
  await begin()
  await told(1)
  await serve()
  await told(2)
  native.refuse('serve_cafe_guest', 'That shift is over.', { code: 'conflict' })
  await serve()
  await until(() => expect(screen.getByRole('region', { name: 'Shift' })).toHaveTextContent('1 guest served'))
  const heard = said.length
  await pass(20)
  expect(said).toHaveLength(heard)
})

it('goes on with words where nobody can be heard', async () => {
  await enter({ voices: false })
  await begin()
  await until(() => expect(document.querySelector('.cafe-bubble')).toHaveTextContent('Un café, por favor.'))
  expect(screen.getByRole('alert')).toBeInTheDocument()
  await serve()
  await until(() => expect(screen.getByRole('img', { name: '1 of 6 guests' })).toBeInTheDocument())
})

it('takes the keys of a till', async () => {
  await enter()
  await begin()
  await told(1)
  fireEvent.keyDown(window, { code: 'Space' })
  await told(2)
  fireEvent.keyDown(window, { code: 'Digit2' })
  fireEvent.keyDown(window, { code: 'Backspace' })
  fireEvent.keyDown(window, { code: 'Digit1' })
  await act(async () => { fireEvent.keyDown(window, { code: 'Enter' }) })
  await until(() => expect(cafe.served).toHaveLength(1))
  expect(cafe.served[0].tray).toEqual([{ good: 'coffee', count: 1 }])
})

it('pays for whoever was served when somebody leaves in the middle', async () => {
  const onClose = await enter()
  await begin()
  await told(1)
  await serve()
  press('Leave the counter')
  expect(onClose).toHaveBeenCalledOnce()
  await until(() => expect(native.asked('finish_cafe_shift')).toEqual([{ sessionId: 'fixture-session', shiftId: 'shift-1' }]))
  await until(() => expect(useWorldStore.getState().snapshot!.coinBalance).toBe(102))
  const heard = said.length
  await pass(5)
  expect(said).toHaveLength(heard)
})

it('shows romanization and meanings on separate lines for ordered lines at the end of a shift', async () => {
  await enter({}, 'levant-hills')
  await begin()
  await told(1)
  // Serve the wrong thing once so the order appears in What they ordered, then end the shift.
  fireEvent.click(within(shelf()).getByRole('button', { name: LABELS.tea }))
  await act(async () => { press('Serve') })
  await told(2)
  native.refuse('serve_cafe_guest', 'That shift is over.', { code: 'conflict' })
  await serve()
  const result = await until(() => screen.getByRole('region', { name: 'Shift' }))
  await until(() => expect(result.querySelector('.line-roman')).toBeInTheDocument())
  press('Meanings')
  await until(() => expect(result.querySelector('.line-meaning')).toBeInTheDocument())
  expect(result.querySelector('.line-roman')?.textContent).not.toContain('·')
})
