// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createCafeStandIn, type CafeStandIn } from '../../../../tests/fixtures/cafe'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { createMicrophoneStandIn } from '../../../../tests/fixtures/microphone'
import { answerNative, type NativeStandIn } from '../../../../tests/fixtures/native'
import { pass, until } from '../../../../tests/fixtures/pace'
import { createPracticeStandIn } from '../../../../tests/fixtures/practice'
import { createWorldStandIn, type WorldStandIn } from '../../../../tests/fixtures/world'
import recordings from '../../../../tools/spectrogram-fixture.json'
import { I18nProvider } from '../../../components/localization/i18n'
import type { AudioInspection, CafeItem } from '../../../generated/contracts'
import { loadLanguages } from '../../../platform/ipc/tauri'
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
  return {
    replaySelectionAudio: (_: string, signal: AbortSignal, _begins: () => void, _rate: number, _volume: number, { sourceText }: { sourceText: string }) => speak('guest', sourceText, signal),
    speakSelection: ({ text }: { text: string }, signal: AbortSignal) => speak('app', text, signal),
  }
})
vi.setConfig({ testTimeout: 30_000 })

const TAKE = { ...(recordings as unknown as AudioInspection[])[0] }
TAKE.spectrogram = { ...TAKE.spectrogram, bins: TAKE.spectrogram.bins.slice(0, 40) }
let world: WorldStandIn, cafe: CafeStandIn, native: NativeStandIn
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); said.length = 0; Object.assign(speaking, { now: 0, most: 0 }) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear() })

async function enter(options: Parameters<typeof createCafeStandIn>[1] = {}) {
  world = createWorldStandIn({ villages: ['oaxaca-valley'], tiers: { cafe: 1 }, coins: 100 })
  cafe = createCafeStandIn(world, options)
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
    const { catalog, snapshot } = useWorldStore()
    return <I18nProvider locale="english"><CafeScreen village={snapshot!.villages[0]} catalog={catalog!} snapshot={snapshot!} active now={new Date('2026-12-29T15:00:00Z')} onClose={onClose} /></I18nProvider>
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
const told = async (nth: number) => { await until(() => expect(said.filter(line => line.startsWith('guest'))).toHaveLength(nth), 40); await pass(1) }
const begin = async (name = 'Begin') => { press(name); await until(() => expect(guests()).not.toHaveLength(0)) }
const serve = async () => { take(cafe.wanted()!); await act(async () => { press('Serve') }) }

it('has the menu say what everything on it is called', async () => {
  await enter()
  press('un café: Coffee')
  expect(said).toEqual(['app: un café'])
  expect(screen.queryByRole('button', { name: /^Rush/ })).toBeNull()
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
  expect(said).toEqual(['guest: Un café, por favor.'])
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
  // The tea is still on the tray, and goes back on the shelf.
  press('Take one back')
  expect(key('Serve')).toBeDisabled()
  take([{ good: 'water', count: 1 }])
  await act(async () => { press('Serve') })
  await until(() => expect(screen.getByRole('img', { name: 'What they want' })).toBeInTheDocument())
  press('Take one back')
  await serve()
  expect(cafe.served.at(-1)).toMatchObject({ read: true, tray: [{ good: 'coffee', count: 1 }] })
})

it('shows the words to whoever wants to read them, also the next time', async () => {
  await enter()
  await begin()
  press('Words')
  await until(() => expect(document.querySelector('.cafe-bubble')).toHaveTextContent('Un café, por favor.'))
  expect(within(shelf()).getByText('un café')).toBeInTheDocument()
  expect(localStorage.getItem('skellyspeak_cafe_words')).toBe('shown')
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
  await until(() => expect(screen.getByText('Buenas noches')).toBeInTheDocument())
  expect(document.querySelector('.gym-head .world-coins')).toHaveTextContent('100')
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
  expect(within(board).getByRole('button', { name: 'una rebanada de pastel: Cake' })).toBeInTheDocument()
  // What was counted on the way is in the purse once, and not twice.
  expect(useWorldStore.getState().snapshot!.coinBalance).toBe(115)
  expect(document.querySelector('.gym-head .world-coins')).toHaveTextContent('115')
  press('Another shift')
  await until(() => expect(within(shelf()).getAllByRole('button')).toHaveLength(4))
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
