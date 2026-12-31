// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGymStandIn, type GymStandIn } from '../../../../tests/fixtures/gym'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { createMicrophoneStandIn } from '../../../../tests/fixtures/microphone'
import { answerNative, type NativeStandIn } from '../../../../tests/fixtures/native'
import { pass, until } from '../../../../tests/fixtures/pace'
import { createPracticeStandIn } from '../../../../tests/fixtures/practice'
import { createWorldStandIn, type WorldStandIn } from '../../../../tests/fixtures/world'
import recordings from '../../../../tools/spectrogram-fixture.json'
import { I18nProvider } from '../../../components/localization/i18n'
import { ReadingLookupContext, ReadingScopeContext } from '../../../components/reading/ReadingContext'
import type { AudioInspection } from '../../../generated/contracts'
import { loadLanguages } from '../../../platform/ipc/tauri'
import { useLineHelpStore } from '../../../state/settings/line-help'
import { useWorldStore } from '../../../state/world/world'
import { GymScreen } from './GymScreen'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
/** Everything that is played, one after the other, and how much of it at once at the most. */
const said = vi.hoisted(() => [] as string[])
const playing = vi.hoisted(() => ({ now: 0, most: 0 }))
vi.mock('../../../platform/audio/reading-speech', async () => {
  const { saidIn } = await import('../../../../tests/fixtures/sounds')
  const speak = (whose: string, text: string, signal: AbortSignal) => new Promise<void>((done, gone) => {
    said.push(`${whose}: ${text}`)
    playing.now += 1; playing.most = Math.max(playing.most, playing.now)
    const left = () => { clearTimeout(timer); playing.now -= 1; gone(new DOMException('', 'AbortError')) }
    const timer = setTimeout(() => { signal.removeEventListener('abort', left); playing.now -= 1; done() }, 800)
    signal.addEventListener('abort', left, { once: true })
  })
  return {
    replaySelectionAudio: (sound: string, signal: AbortSignal, begins: () => void) => { begins(); return speak('voice', saidIn(sound) ?? 'several', signal) },
    speakSelection: ({ text }: { text: string }, signal: AbortSignal, begins: () => void) => { begins(); return speak('app', text, signal) },
  }
})
vi.setConfig({ testTimeout: 90_000 })
/** The round is over. It is found by its class, because looking for a role takes long and this is asked for hundreds of times. */
const isOver = () => expect(document.querySelector('.gym-result')).toBeInTheDocument()

const TAKE = { ...(recordings as unknown as AudioInspection[])[0] }
TAKE.spectrogram = { ...TAKE.spectrogram, bins: TAKE.spectrogram.bins.slice(0, 40) }
let world: WorldStandIn, gym: GymStandIn, native: NativeStandIn
/** What was asked about the meaning of lines, and whether there is an answer. */
const asks = { texts: [] as string[], fail: false }
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); said.length = 0; asks.texts.length = 0; asks.fail = false; Object.assign(playing, { now: 0, most: 0 }) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear(); useLineHelpStore.setState({ meanings: null, sounds: null, ideas: false }) })

/** Puts the gym in front, or another page of the app over it. */
let turnTo: (front: boolean) => void = () => {}
const goes = () => act(async () => { turnTo(false) }), comes = () => act(async () => { turnTo(true) })
/** With `speaks` the microphone hears whatever is to be said, as somebody would say it, and else always the same. */
async function enter(options: Parameters<typeof createGymStandIn>[1] = {}, begins = 'Begin', speaks = false, region = 'oaxaca-valley') {
  world = createWorldStandIn({ villages: [region], instead: 'gym', coins: 100 })
  gym = createGymStandIn(world, options)
  const parts = [gym, createPracticeStandIn(), createMicrophoneStandIn(TAKE, 'as it was said', (owner, recording, mode) => speaks && owner.kind === 'drillItem' ? gym.spoken(owner.id, recording, mode) : null), world]
  native = answerNative(async (command, args) => {
    if (command === 'get_snapshot') return { languages: bundledLanguages }
    for (const part of parts) { const answer = await part.answer(command, args); if (answer !== undefined) return answer }
    return undefined
  })
  await loadLanguages()
  await useWorldStore.getState().load()
  const onClose = vi.fn()
  const meanings = async ({ text, aid }: { text: string; aid: string }) => {
    asks.texts.push(text)
    if (asks.fail) throw new Error('Nobody knows.')
    return aid === 'word_gloss'
      ? { translation: null, gloss: { segments: [{ start: 0, end: text.length, kind: 'gloss', gloss: `means ${text}`, romanization: `read ${text}` }] }, explanations: null }
      : { translation: `means ${text}`, gloss: null, explanations: null }
  }
  function Host() {
    const { catalog, snapshot } = useWorldStore(), [front, setFront] = useState(true)
    turnTo = setFront
    return <I18nProvider locale="english"><ReadingScopeContext value={null}><ReadingLookupContext value={meanings as never}>
      <GymScreen village={snapshot!.villages[0]} catalog={catalog!} snapshot={snapshot!} active={front} onClose={onClose} />
    </ReadingLookupContext></ReadingScopeContext></I18nProvider>
  }
  render(<Host />)
  await until(() => expect(screen.getByRole('button', { name: begins })).toBeEnabled())
  return onClose
}
const heading = () => screen.getByRole('heading', { level: 1 }).textContent
const card = () => screen.getByRole('article')
const hall = () => screen.getByRole('region', { name: 'Gym' })
const press = (name: string | RegExp, where: HTMLElement = document.body) => fireEvent.click(within(where).getByRole('button', { name }))
const choose = (what: string, option: string) => fireEvent.click(within(screen.getByRole('radiogroup', { name: what })).getByRole('radio', { name: option }))
/** The key that leads on, whatever it is called. */
const onward = () => { const key = document.querySelector<HTMLButtonElement>('.gym-next:not(:disabled)'); if (key) fireEvent.click(key) }
/** To the first line, past the voice that says it. */
async function begin() {
  press('Begin')
  await until(() => expect(heading()).toBe('Set 1'))
  await until(() => { onward(); expect(screen.getByText('Say it out loud')).toBeInTheDocument() })
}
/** Somebody has said their line, and it was judged. */
const judged = async (lifts: number) => until(() => { expect(gym.lifts).toHaveLength(lifts); expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled() }, 60)

describe('the hall', () => {
  it('shows everything there is to do, how it goes, and what there is to choose', async () => {
    await enter()
    expect(within(screen.getByRole('group', { name: 'In this gym' })).getAllByRole('button').map(station => station.textContent)).toEqual(['Barbell ', 'Punching bag60', 'Speed bag40'])
    expect(within(hall()).getAllByRole('listitem').map(step => step.textContent)).toEqual(['Hear the line', 'Say it and compare', 'Covered words open for a coin'])
    expect(within(hall()).getAllByRole('radiogroup').map(group => group.getAttribute('aria-label'))).toEqual(['Covered words', 'Seconds to think', 'Lines', 'Length'])
    press('More')
    expect(within(hall()).getAllByRole('radiogroup')).toHaveLength(6)
  })

  it('follows how it goes, until somebody sets how hard it is', async () => {
    await enter()
    const slider = () => within(hall()).getByRole('slider', { name: 'Difficulty' }), follows = () => within(hall()).getByRole('button', { name: 'Adaptive' })
    expect(slider()).toHaveValue('40')
    expect(follows()).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(slider(), { target: { value: '80' } })
    fireEvent.keyUp(slider())
    expect(slider()).toHaveValue('80')
    expect(follows()).toHaveAttribute('aria-pressed', 'false')
    press('Begin')
    await until(() => expect(native.asked('start_gym_round')).toMatchObject([{ input: { challenge: 80 } }]))
    // It belongs to this language and to what one does in it.
    expect(Object.keys(localStorage).filter(key => key.includes('challenge'))).toEqual(['skellyspeak_challenge:bar:spanish'])
  })

  it('adds what is not there yet, for what it costs', async () => {
    await enter()
    press(/^Punching bag/)
    expect(within(hall()).queryByRole('button', { name: 'Begin' })).toBeNull()
    await act(async () => { press(/^Add it to the gym/) })
    expect(native.asked('add_gym_equipment')).toEqual([{ sessionId: 'fixture-session', input: { villageId: 'village-1', station: 'bag' } }])
    await until(() => expect(screen.getByRole('button', { name: 'Begin' })).toBeEnabled())
    expect(useWorldStore.getState().snapshot!.coinBalance).toBe(40)
    // It is not enough for the other one any more.
    press(/^Speed bag/)
    await until(() => expect(screen.getByRole('button', { name: /^Add it to the gym/ })).toBeEnabled())
    await act(async () => { press(/^Add it to the gym/) })
    expect(useWorldStore.getState().snapshot!.coinBalance).toBe(0)
  })

  it('says how much is missing for whoever cannot pay for it', async () => {
    await enter()
    world.earn('village-1', -70, 'test')
    await act(async () => { await useWorldStore.getState().load() })
    press(/^Punching bag/)
    expect(screen.getByRole('button', { name: /^Still missing/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /^Still missing/ })).toHaveTextContent('30')
  })
})

describe('at the bar', () => {
  /** For those who would rather press than have it go on by itself. */
  const presses = () => localStorage.setItem('skellyspeak_gym_onward', 'press')

  it('has a line heard right before it is said for the first time, in the voice of the talk, with what it means and how it looks', async () => {
    await enter()
    press('Begin')
    await until(() => expect(said).toEqual(['voice: Mi tienda ya está abierta.']))
    expect(card()).toHaveTextContent('Campeche')
    await until(() => expect(card()).toHaveTextContent('means Mi tienda ya está abierta.'))
    expect([...document.querySelectorAll('.gym-track .timed-word')].map(word => word.textContent)).toEqual(['Mi', 'tienda', 'ya', 'está', 'abierta'])
    // Nobody is recorded while others speak.
    expect(native.asked('mic_listen_start')).toEqual([])
    await until(() => expect(native.asked('mic_listen_start')).toHaveLength(1))
    await until(() => expect(said).toHaveLength(4), 90)
    expect(said.map(line => line.split(' ')[1])).toEqual(['Mi', '¿Tienes', 'Son', 'Hay'])
    await until(() => expect(heading()).toBe('Set 2'), 60)
    expect(said).toHaveLength(4)
    expect(playing.most).toBe(1)
  })

  it('opens the microphone by itself, and shows what was said under the voice, word by word, with a score', async () => {
    presses()
    await enter({ says: text => text.replace('tienda', 'tierra') })
    await begin()
    const before = said.length
    await until(() => expect(native.asked('mic_listen_start')).toHaveLength(1))
    expect(native.asked('mic_listen_start')[0]).toMatchObject({ owner: { kind: 'drillItem', id: 'line-0' }, captureMode: 'once' })
    expect(native.asked('enter_drill_visit')).toHaveLength(1)
    await judged(1)
    expect(gym.lifts[0]).toMatchObject({ roundId: 'round-1', itemId: 'line-0', nth: 0, covered: 0 })
    expect(card().querySelectorAll('[data-outcome=came]')).toHaveLength(4)
    expect(document.querySelector('.gym-score')).toHaveTextContent('80%')
    const [target, take] = [...document.querySelectorAll('.gym-track')].map(track => [...track.querySelectorAll('.timed-word')].map(word => `${word.textContent} ${word.getAttribute('data-outcome')}`))
    expect(target).toEqual(['Mi same', 'tienda missing', 'ya same', 'está same', 'abierta same'])
    expect(take).toEqual(['Mi same', 'tierra missing', 'ya same', 'está same', 'abierta same'])
    // Nothing is played that nobody has asked for, and it waits for them.
    await pass(20)
    expect(said).toHaveLength(before)
    expect(gym.lifts).toHaveLength(1)
    press('Next')
    await until(() => expect(screen.getByRole('img', { name: '1 of 12 lifts' })).toBeInTheDocument())
  })

  it('plays either of them, and one word out of both', async () => {
    presses()
    await enter()
    await begin()
    await judged(1)
    await until(() => expect(screen.getByRole('button', { name: 'Play You' })).toBeEnabled())
    said.length = 0
    press('Play You')
    await until(() => expect(said).toEqual(['voice: Mi tienda ya está abierta.']))
    press('Stop You')
    await until(() => expect(screen.getByRole('button', { name: 'Play You' })).toBeInTheDocument())
    fireEvent.click(within(document.querySelector<HTMLElement>('.gym-track')!).getByRole('button', { name: /^está/ }))
    await until(() => expect(said).toHaveLength(3))
    expect(playing.most).toBe(1)
    press('Line up the words')
    expect(screen.getByRole('button', { name: 'Line up the words' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('tells everything that was measured of a take', async () => {
    presses()
    await enter({ says: text => text.replace('tienda', 'tierra') })
    await begin()
    await judged(1)
    await until(() => expect(document.querySelector('button.gym-score')).toBeInTheDocument())
    fireEvent.click(document.querySelector('button.gym-score')!)
    const report = await until(() => screen.getByRole('dialog', { name: 'What was measured' }))
    await until(() => expect(within(report).getByRole('group', { name: 'Words' }).querySelectorAll('.drill-word-pair')).toHaveLength(5))
    expect(within(report).getAllByRole('rowheader').map(row => row.textContent)).toEqual(['Length', 'Speaking time', 'Pace', 'Pauses inside'])
  })

  it('has a line said once more for whoever wants that', async () => {
    presses()
    const answers = ['Mi tienda', undefined]
    await enter({ says: text => answers.shift() ?? text })
    await begin()
    await judged(1)
    expect(document.querySelector('.gym-score')).toHaveTextContent('40%')
    press('Say it again')
    await judged(2)
    expect(gym.lifts.map(({ itemId, nth }) => [itemId, nth])).toEqual([['line-0', 0], ['line-0', 0]])
    expect(document.querySelector('.gym-score')).toHaveTextContent('New best')
    // Both of them can be seen.
    press('Attempt 1: 40%')
    expect(document.querySelector('.gym-score')).toHaveTextContent('40%')
  })

  it('covers more words each time that it went well, and shows one that is pressed', async () => {
    await enter({ says: text => text })
    await begin()
    await until(() => { onward(); expect(heading()).toBe('Set 2') }, 90)
    await until(() => expect(screen.getByText('Fill the gaps and say it')).toBeInTheDocument())
    const covered = () => within(card()).queryAllByRole('button', { name: /^Show word/ })
    expect(covered()).toHaveLength(1)
    // It cannot be read in the picture either.
    expect([...document.querySelectorAll('.gym-track .timed-word')].filter(word => word.textContent === '•••')).toHaveLength(1)
    // A look costs a coin out of the purse of the round, and not one of their own.
    expect(within(card()).getByText('Purse').parentElement).toHaveTextContent('Purse12')
    fireEvent.click(covered()[0])
    expect(covered()).toHaveLength(0)
    expect(gym.peeks).toHaveLength(1)
    expect(gym.peeks[0]).toMatchObject({ roundId: 'round-1', nth: 1 })
    // What that has cost can still be seen, although nothing is covered any more.
    await until(() => expect(within(card()).getByText('Purse').parentElement).toHaveTextContent('Purse11'))
    await until(() => expect(gym.lifts.at(-1)).toMatchObject({ nth: 1, covered: 1 }))
  })

  it('waits as long as it is told to, and is only as hard as it should be', async () => {
    await enter({ says: text => text })
    choose('Seconds to think', '5')
    choose('Covered words', 'All')
    choose('Lines', '2')
    press('Begin')
    await until(() => { onward(); expect(heading()).toBe('Set 1') })
    await until(() => expect(native.asked('mic_listen_start')).toHaveLength(1))
    expect(native.asked('mic_listen_start')[0]).toMatchObject({ settings: { pauseMs: 5000 } })
    expect(native.asked('start_gym_round')).toMatchObject([{ input: { lines: 2, length: 'any' } }])
    await until(() => expect(gym.lifts[0]).toMatchObject({ covered: 3 }))
    // It is the same the next time.
    expect(localStorage.getItem('skellyspeak_gym_pause')).toBe('5')
  })

  it('leaves the microphone to whoever would rather press', async () => {
    await enter()
    choose('Seconds to think', 'I press')
    await begin()
    await pass(5)
    expect(native.asked('mic_start')).toEqual([])
    press('Say it')
    await until(() => expect(native.asked('mic_start')).toHaveLength(1))
    await until(() => expect(screen.getByRole('button', { name: 'Stop recording' })).toBeEnabled())
    press('Stop recording')
    await judged(1)
  })

  it('goes on by itself, after a longer look at what did not go well, but not from under somebody who listens', async () => {
    const answers = [undefined, 'Tienes un poco']
    await enter({ says: text => answers.shift() ?? text })
    await begin()
    await judged(1)
    await pass(3)
    expect(screen.getByRole('img', { name: '1 of 12 lifts' })).toBeInTheDocument()
    await judged(2)
    await pass(3)
    expect(screen.getByRole('img', { name: '1 of 12 lifts' })).toBeInTheDocument()
    await until(() => expect(screen.getByRole('button', { name: 'Play You' })).toBeEnabled())
    press('Play You')
    await pass(15)
    expect(gym.lifts).toHaveLength(2)
  })

  it('asks again without counting it when nothing of the line was heard', async () => {
    const answers = ['Buenas noches', '']
    await enter({ says: text => answers.shift() ?? text })
    await begin()
    await until(() => expect(card()).toHaveTextContent('Heard: Buenas noches'))
    await until(() => expect(card()).toHaveTextContent('Not heard. Say it again.'))
    await judged(3)
    expect(new Set(gym.lifts.map(({ recordingId }) => recordingId)).size).toBe(3)
  })

  it('lets a line be heard before it is said, with the microphone off meanwhile', async () => {
    await enter()
    await begin()
    await until(() => expect(native.asked('mic_listen_start')).toHaveLength(1))
    const before = said.length
    press('Play', card())
    await until(() => expect(said).toHaveLength(before + 1))
    expect(native.asked('mic_cancel').length).toBeGreaterThan(0)
    expect(gym.lifts).toHaveLength(0)
    // It is still their turn after that.
    await until(() => expect(native.asked('mic_listen_start')).toHaveLength(2))
  })

  it('puts another line in the place of one that is thrown out', async () => {
    await enter()
    await begin()
    await until(() => expect(native.asked('mic_listen_start')).toHaveLength(1))
    press('Never this line again')
    await until(() => expect(card()).toHaveTextContent('¿Te gusta la comida picante?'))
    expect(native.asked('leave_out_gym_line')).toEqual([{ sessionId: 'fixture-session', input: { roundId: 'round-1', itemId: 'line-0' } }])
  })

  it('says what went wrong, and goes on from there', async () => {
    await enter()
    await begin()
    native.refuse('lift_gym_line', 'The bar is stuck.')
    await until(() => expect(screen.getByRole('alert')).toHaveTextContent('The bar is stuck.'))
    expect(gym.lifts).toHaveLength(0)
    press('Retry')
    await until(() => expect(gym.lifts).toHaveLength(1))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('has a line read aloud whose voice is gone', async () => {
    await enter({ voices: false })
    press('Begin')
    await until(() => expect(said).toEqual(['voice: Mi tienda ya está abierta.']))
    expect(native.asked('begin_reading')).toEqual(expect.arrayContaining([expect.objectContaining({ input: expect.objectContaining({ aid: 'speech', text: 'Mi tienda ya está abierta.' }) })]))
  })

  it('ends with a score, a medal, what it paid, and every take, which can be seen once more', async () => {
    await enter({ says: (text, take, line) => line === 3 && take > 0 ? text.split(' ').slice(0, 2).join(' ') : text })
    await begin()
    await until(() => { onward(); isOver() }, 240)
    const round = screen.getByRole('region', { name: 'Round' })
    expect(within(round).getByRole('heading')).toHaveTextContent('Silver')
    expect(round).toHaveTextContent('88%')
    // Nobody has looked at anything that was covered, so all of the purse is theirs.
    expect(round).toHaveTextContent('+40')
    expect(within(round).getByTitle('What was left in your purse')).toHaveTextContent('12')
    const lines = within(round).getAllByRole('listitem')
    const attempts = (...scores: number[]) => scores.map((score, nth) => `Attempt ${nth + 1}: ${score}%`)
    expect(lines.map(line => within(line).getAllByRole('button', { name: /^Attempt/ }).map(take => take.getAttribute('aria-label')))).toEqual([attempts(100, 100, 100), attempts(100, 100, 100), attempts(100, 100, 100), attempts(100, 29, 29)])
    // Its number is there once it is open.
    expect(lines[3]).not.toHaveTextContent('29%')
    press('Attempt 2: 29%', lines[3])
    expect(lines[3]).toHaveTextContent('29%')
    await until(() => expect(lines[3].querySelectorAll('.gym-track')).toHaveLength(2))
    // What was counted on the way is in the purse once, and not twice.
    expect(useWorldStore.getState().snapshot!.coinBalance).toBe(140)
    expect(document.querySelector('.gym-head .world-coins')).toHaveTextContent('140')
    press('Something else')
    expect(hall()).toHaveTextContent('88%')
  })

  it('counts what was lifted when somebody leaves in the middle', async () => {
    const onClose = await enter()
    await begin()
    await judged(1)
    press('Leave the gym')
    expect(onClose).toHaveBeenCalledOnce()
    await until(() => expect(native.asked('finish_gym_round')).toEqual([{ sessionId: 'fixture-session', roundId: 'round-1' }]))
    await until(() => expect(useWorldStore.getState().snapshot!.coinBalance).toBe(103))
    const started = native.asked('mic_listen_start').length
    await pass(5)
    expect(native.asked('mic_listen_start')).toHaveLength(started)
  })
})

describe('behind another page', () => {
  const asked = (command: string) => native.asked(command).length

  it('nobody at the bar is spoken to or recorded, and it goes on where it was', async () => {
    await enter()
    press('Begin')
    await until(() => expect(playing.now).toBe(1))
    await goes()
    await pass(40)
    expect([playing.now, said.length, asked('mic_listen_start'), gym.lifts.length]).toEqual([0, 1, 0, 0])
    await comes()
    await judged(1)
    // What came of it stays there for whoever looks at something else just then.
    await goes()
    await pass(40)
    expect([asked('mic_listen_start'), gym.lifts.length, screen.getByRole('button', { name: 'Next' }).hasAttribute('disabled')]).toEqual([1, 1, false])
    await comes()
    press('Next')
    await until(() => expect(asked('mic_listen_start')).toBe(2), 60)
  })

  it('a take that was said before is still understood, and the bar goes on after it', async () => {
    await enter()
    await begin()
    await until(() => expect(asked('mic_listen_start')).toBe(1))
    await goes()
    await until(() => expect(asked('mic_cancel')).toBe(1))
    await pass(20)
    expect(gym.lifts).toHaveLength(0)
    await comes()
    // The microphone is on again by itself.
    await until(() => expect(asked('mic_listen_start')).toBe(2))
    await judged(1)
  })

  it('no combination is called out at the bag, and whoever is back hears all of it', async () => {
    localStorage.setItem('skellyspeak_gym_station', 'bag')
    await enter({ equipment: ['bag'], says: text => text }, 'Begin', true)
    press('Begin')
    await until(() => expect(playing.now).toBe(1))
    await goes()
    await pass(60)
    expect([playing.now, said.length, asked('mic_listen_start'), gym.landed.length]).toEqual([0, 1, 0, 0])
    await comes()
    await until(() => expect(said).toHaveLength(2))
    await until(() => expect(gym.landed).toHaveLength(1), 60)
    expect(playing.most).toBe(1)
  })

  it('no word goes by at the speed bag, and the one that was up waits', async () => {
    localStorage.setItem('skellyspeak_gym_station', 'speed_bag')
    await enter({ equipment: ['speed_bag'] }, 'Begin', true)
    const now = () => document.querySelector('.speed-now .answer-text')?.textContent ?? null
    press('Begin')
    await until(() => expect(document.querySelectorAll('.gym-belt > li').length).toBeGreaterThan(1), 60)
    await goes()
    await pass(1)
    const word = now(), many = document.querySelectorAll('.gym-belt > li').length
    await pass(60)
    expect([now(), document.querySelectorAll('.gym-belt > li').length, asked('mic_listen_start')]).toEqual([word, many, 1])
    await comes()
    await until(() => expect(asked('mic_listen_start')).toBe(2))
    await until(() => expect(document.querySelectorAll('.gym-belt > li').length).toBeGreaterThan(many), 30)
  })

  it('a round ends with what was lifted by then where practice has ended it', async () => {
    await enter()
    await begin()
    await judged(1)
    native.refuse('enter_drill_visit', 'This drill session or phrase is no longer active.', { code: 'conflict' })
    press('Next')
    await until(isOver, 60)
    expect(asked('finish_gym_round')).toBe(1)
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
  })
})

describe('at the bag', () => {
  const box = async (options: Parameters<typeof createGymStandIn>[1] = {}, speaks = false, region = 'oaxaca-valley') => { localStorage.setItem('skellyspeak_gym_station', 'bag'); await enter({ equipment: ['bag'], ...options }, 'Begin', speaks, region) }
  const cards = () => [...document.querySelectorAll('.ring-card')].map(entry => entry.querySelector('.answer-text')!.textContent)

  it('has other lines on the punches every three combinations, unless somebody wants the same six', async () => {
    await box({ says: text => text }, true)
    press('Begin')
    const hands: string[] = []
    await until(() => { const now = cards().join(' · '); if (cards().length === 6 && hands.at(-1) !== now) hands.push(now); isOver() }, 300)
    expect(hands).toHaveLength(3)
    expect(new Set(hands.flatMap(hand => hand.split(' · '))).size).toBe(18)
    expect(native.asked('start_gym_bout')).toMatchObject([{ input: { kind: 'mixed', combos: 9 } }])
    // Voices are got for what comes next, and not for what never comes.
    expect(gym.landed).toHaveLength(9)
    expect(playing.most).toBe(1)
  })

  it('puts six lines on six punches, and another one where somebody wants that', async () => {
    await box()
    choose('Lines', 'Same six')
    const lines = (list: HTMLElement) => [...list.querySelectorAll('.answer-text')].map(line => line.textContent), six = () => lines(screen.getByRole('list', { name: 'First up' }))
    expect(six()).toHaveLength(6)
    const [first, , third] = six()
    press('Change 3, Left hook')
    const others = screen.getByRole('list', { name: 'Instead' }), other = lines(others)[1]
    fireEvent.click(within(others).getAllByRole('button', { name: 'Take it' })[1])
    expect(six()).toEqual([first, six()[1], other, ...six().slice(3)])
    expect(six()).not.toContain(third)
    choose('Practice', 'Sentences')
    await until(() => { expect(six()).toHaveLength(6); expect(six()).not.toContain(first) })
    press('Begin')
    await until(() => expect(native.asked('start_gym_bout')).toHaveLength(1))
    expect(native.asked('start_gym_bout')).toMatchObject([{ input: { station: 'bag', kind: 'sentences', picks: Array.from({ length: 6 }, () => expect.anything()) } }])
  })

  it('asks once for what a line means, however often that fails', async () => {
    localStorage.setItem('skellyspeak_gym_kind', 'sentences')
    asks.fail = true
    await box()
    press('Meanings')
    await pass(6)
    expect(asks.texts.length).toBeGreaterThan(0)
    expect(new Set(asks.texts).size).toBe(asks.texts.length)
  })

  it('calls numbers out, throws a punch for each line, and has the next ones come without a press', async () => {
    localStorage.setItem('skellyspeak_gym_hands', 'same')
    await box({ says: text => text }, true)
    const clicks = vi.fn()
    press('Begin')
    document.addEventListener('click', clicks)
    await until(() => expect(cards()).toHaveLength(6))
    await until(() => expect(said).toHaveLength(1))
    // Nobody is asked to listen to all of it before anything happens.
    expect(native.asked('mic_listen_start')).toEqual([])
    await until(() => expect(screen.getByText('Say those lines, in order')).toBeInTheDocument())
    await until(() => expect(within(screen.getByRole('list', { name: 'Combination' })).getAllByRole('listitem').every(number => number.hasAttribute('data-said'))).toBe(true))
    await until(() => expect(gym.landed).toHaveLength(1))
    // What came of it stands there while the next one is called out already.
    await until(() => expect(document.querySelectorAll('.gym-track .inspection-plot')).toHaveLength(2))
    expect(document.querySelector('.gym-score')).toHaveTextContent('100%')
    expect(document.querySelector('.ring-stamp')).toHaveTextContent('100%')
    await until(() => isOver(), 240)
    const round = screen.getByRole('region', { name: 'Round' })
    expect(round).toHaveTextContent('100%')
    expect(gym.landed).toHaveLength(9)
    expect(new Set(native.asked('mic_listen_start').map(asked => (asked as { owner: { id: string } }).owner.id)).size).toBe(1)
    expect(native.asked('finish_gym_bout')).toHaveLength(1)
    expect(clicks).not.toHaveBeenCalled()
    expect(playing.most).toBe(1)
    // The two that went worst can be seen once more at once, and all others for a press.
    const combos = () => within(within(round).getByRole('list', { name: 'Combinations' })).getAllByRole('button')
    expect(combos()).toHaveLength(2)
    press('More', round)
    expect(combos()).toHaveLength(9)
    fireEvent.click(combos()[0])
    await until(() => expect(round.querySelectorAll('.gym-track .inspection-plot')).toHaveLength(2))
  })

  it('has a combination come again that was not heard, and says so', async () => {
    const answers = ['', undefined]
    await box({ says: text => answers.shift() ?? text }, true)
    press('Begin')
    await until(() => expect(gym.landed).toHaveLength(1))
    await until(() => expect(screen.getByText('Not heard. It comes again.')).toBeInTheDocument())
    await until(() => isOver(), 240)
    expect(gym.landed).toHaveLength(10)
  })

  it('shows romanization on all six cards whenever Letters is on, with meanings on a separate line', async () => {
    await box({ says: text => text }, true, 'levant-hills')
    press('Begin')
    const romans = () => [...document.querySelectorAll('.ring-card')].map(entry => entry.querySelector('.line-roman')?.textContent ?? null)
    const meanings = () => [...document.querySelectorAll('.ring-card')].map(entry => entry.querySelector('.line-meaning')?.textContent ?? null)
    await until(() => { expect(cards()).toHaveLength(6); expect(romans().every(note => note !== null && note.length > 0)).toBe(true) })
    await until(() => expect(gym.landed).toHaveLength(1))
    expect(romans().every(note => note !== null && note.length > 0)).toBe(true)
    press('Meanings')
    await until(() => expect(meanings().every(note => note !== null && note.length > 0)).toBe(true))
    expect(romans().every(note => note !== null && !note.includes('·'))).toBe(true)
    press('Letters')
    expect(romans().every(note => note === null)).toBe(true)
    expect(meanings().every(note => note !== null && note.length > 0)).toBe(true)
    press('Letters')
    await until(() => expect(romans().every(note => note !== null && note.length > 0)).toBe(true))
  })

  it('shows the lines that went worst at the end, and all of them for a press', async () => {
    await box({ says: (text, take) => take === 0 ? text.split(' ')[0] : text }, true)
    press('Begin')
    await until(() => isOver(), 300)
    const scores = () => within(screen.getByRole('list', { name: 'Lines' })).getAllByRole('listitem').map(line => parseInt(line.querySelector('.gym-small-score')!.textContent!, 10))
    expect(scores()).toHaveLength(3)
    const [worst] = scores()
    press('More')
    expect(scores().length).toBeGreaterThan(4)
    expect(scores()).toEqual([...scores()].sort((one, other) => one - other))
    expect(scores()[0]).toBe(worst)
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull()
  })

  it('shows numbers alone to whoever wants to know the lines by heart, and a line for a press', async () => {
    await box()
    press('More')
    choose('While boxing', 'Numbers only')
    press('Begin')
    await until(() => { onward(); expect(screen.getByRole('list', { name: 'Combination' })).toBeInTheDocument() }, 60)
    const hidden = () => [...document.querySelectorAll('.ring-card')].filter(entry => entry.querySelector('[data-covered]')).length
    expect(hidden()).toBe(6)
    fireEvent.click(document.querySelector('.ring-card [data-covered]')!)
    expect(hidden()).toBe(5)
  })
})

describe('at the speed bag', () => {
  const run = async (options: Parameters<typeof createGymStandIn>[1] = {}, speaks = true) => {
    localStorage.setItem('skellyspeak_gym_station', 'speed_bag'); localStorage.setItem('skellyspeak_gym_kind', 'words')
    await enter({ equipment: ['speed_bag'], ...options }, 'Begin', speaks)
  }
  const now = () => document.querySelector('.speed-now .answer-text')?.textContent ?? null
  const belt = () => [...document.querySelectorAll('.gym-belt > li')].map(word => word.querySelector('.answer-text')!.textContent)

  it('brings the next word as soon as one has been said, and marks each of them while it goes on', async () => {
    await run({ says: text => text.replace('la silla', 'la salsa') })
    const words = [...screen.getByRole('list', { name: 'First up' }).querySelectorAll('.answer-text')].map(word => word.textContent)
    // The first few are enough to see what is coming.
    expect(words).toHaveLength(6)
    press('Begin')
    await until(() => expect(document.querySelector('.speed-count')).toHaveTextContent('3'))
    expect(now()).toBeNull()
    expect(belt()).toEqual([])
    await until(() => expect(now()).toBe(words[0]))
    const seen: string[] = []
    let marked = 0
    await until(() => {
      const word = now()
      // Nobody can say two of them at once, because what is still to come is not there to read.
      if (word) { if (seen.at(-1) !== word) seen.push(word); expect(belt()).toEqual(seen.slice(0, -1)); marked = Math.max(marked, document.querySelectorAll('.gym-belt .gym-small-score').length) }
      expect(gym.hits).toHaveLength(10)
    }, 90)
    expect(seen).toHaveLength(10)
    expect(seen.slice(0, 6)).toEqual(words)
    // Most of them had their mark before the last one was said.
    expect(marked).toBeGreaterThan(6)
    expect(native.asked('mic_listen_start')).toHaveLength(1)
    expect(native.asked('mic_listen_start')[0]).toMatchObject({ captureMode: 'flow', settings: { pauseMs: 300 } })
    expect(said).toEqual([])
    await until(() => isOver(), 60)
    const round = screen.getByRole('region', { name: 'Round' })
    expect(round).toHaveTextContent(/\d+ a minute/)
    // Both voices are there for each word, and can be looked at more closely.
    expect(belt()).toEqual(seen)
    expect(round.querySelectorAll('.gym-belt canvas')).toHaveLength(20)
    expect([...round.querySelectorAll('.gym-belt-text')].map(word => word.textContent)).toContain('la silla50%')
    fireEvent.click(within(round).getAllByRole('button', { name: 'See it once more' })[1])
    await until(() => expect(round.querySelectorAll('.gym-track .inspection-plot')).toHaveLength(2))
  })

  it('goes on after the time there is for a word, also where it is never quiet', async () => {
    await run({}, false)
    choose('Time for each', '2s')
    press('Begin')
    await until(() => expect(now()).not.toBeNull())
    const first = now()
    await pass(5)
    expect(now()).not.toBe(first)
    // A press does so at once.
    const second = now()
    fireEvent.click(document.querySelector('.voice-pad')!)
    await pass(0.4)
    expect(now()).not.toBe(second)
  })

  it('leaves nothing behind when somebody goes', async () => {
    await run()
    press('Begin')
    await until(() => expect(now()).not.toBeNull())
    press('Leave the gym')
    await until(() => expect(native.asked('finish_gym_bout')).toHaveLength(1))
    expect(native.asked('mic_cancel').length).toBeGreaterThan(0)
  })
})
