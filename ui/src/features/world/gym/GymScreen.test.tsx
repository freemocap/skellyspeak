// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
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
    const timer = setTimeout(() => { playing.now -= 1; done() }, 800)
    signal.addEventListener('abort', () => { clearTimeout(timer); playing.now -= 1; gone(new DOMException('', 'AbortError')) }, { once: true })
  })
  return {
    replaySelectionAudio: (sound: string, signal: AbortSignal, begins: () => void) => { begins(); return speak('voice', saidIn(sound) ?? 'several', signal) },
    speakSelection: ({ text }: { text: string }, signal: AbortSignal, begins: () => void) => { begins(); return speak('app', text, signal) },
  }
})
vi.setConfig({ testTimeout: 40_000 })

const TAKE = { ...(recordings as unknown as AudioInspection[])[0] }
TAKE.spectrogram = { ...TAKE.spectrogram, bins: TAKE.spectrogram.bins.slice(0, 40) }
let world: WorldStandIn, gym: GymStandIn, native: NativeStandIn
/** What was asked about the meaning of lines, and whether there is an answer. */
const asks = { texts: [] as string[], fail: false }
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); said.length = 0; asks.texts.length = 0; asks.fail = false; Object.assign(playing, { now: 0, most: 0 }) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear() })

/** With `speaks` the microphone hears whatever is to be said, as somebody would say it, and else always the same. */
async function enter(options: Parameters<typeof createGymStandIn>[1] = {}, begins = 'Lift 4 lines', speaks = false) {
  world = createWorldStandIn({ villages: ['oaxaca-valley'], instead: 'gym', coins: 100 })
  gym = createGymStandIn(world, options)
  const parts = [gym, createPracticeStandIn(), createMicrophoneStandIn(TAKE, 'as it was said', (owner, recording) => speaks && owner.kind === 'drillItem' ? gym.spoken(owner.id, recording) : null), world]
  native = answerNative(async (command, args) => {
    if (command === 'get_snapshot') return { languages: bundledLanguages }
    for (const part of parts) { const answer = await part.answer(command, args); if (answer !== undefined) return answer }
    return undefined
  })
  await loadLanguages()
  await useWorldStore.getState().load()
  const onClose = vi.fn()
  const meanings = async ({ text }: { text: string }) => { asks.texts.push(text); if (asks.fail) throw new Error('Nobody knows.'); return { translation: `means ${text}`, gloss: null, explanations: null } }
  function Host() {
    const { catalog, snapshot } = useWorldStore()
    return <I18nProvider locale="english"><ReadingScopeContext value={null}><ReadingLookupContext value={meanings as never}>
      <GymScreen village={snapshot!.villages[0]} catalog={catalog!} snapshot={snapshot!} active onClose={onClose} />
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
/** Past the warm-up, to the first line. */
async function begin() {
  press('Lift 4 lines')
  await until(() => expect(heading()).toBe('Warm-up'))
  press('Go on', document.querySelector<HTMLElement>('.gym-keys')!)
  await until(() => expect(heading()).toBe('Set 1'))
}
/** Somebody has said their line, and it was judged. */
const judged = async (lifts: number) => until(() => { expect(gym.lifts).toHaveLength(lifts); expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled() }, 60)

describe('the hall', () => {
  it('shows everything there is to do, how it goes, and what there is to choose', async () => {
    await enter()
    expect(within(screen.getByRole('group', { name: 'In this gym' })).getAllByRole('button').map(station => station.textContent)).toEqual(['Barbell ', 'Punching bag60', 'Speed bag40'])
    expect(within(hall()).getAllByRole('listitem').map(step => step.textContent)).toEqual(['Hear the line', 'Say it and compare', 'Then some words are covered'])
    expect(within(hall()).getAllByRole('radiogroup').map(group => group.getAttribute('aria-label'))).toEqual(['Difficulty', 'Thinking time', 'Lines', 'Length'])
    press('More')
    expect(within(hall()).getAllByRole('radiogroup')).toHaveLength(6)
  })

  it('adds what is not there yet, for what it costs', async () => {
    await enter()
    press(/^Punching bag/)
    expect(within(hall()).queryByRole('button', { name: 'Start' })).toBeNull()
    await act(async () => { press(/^Add it to the gym/) })
    expect(native.asked('add_gym_equipment')).toEqual([{ sessionId: 'fixture-session', input: { villageId: 'village-1', station: 'bag' } }])
    await until(() => expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled())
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
  it('has everybody say their line first, in the voice of the talk, with what it means and how it looks', async () => {
    await enter()
    press('Lift 4 lines')
    await until(() => expect(said).toEqual(['voice: Mi tienda ya está abierta.']))
    expect(card()).toHaveTextContent('Campeche')
    await until(() => expect(card()).toHaveTextContent('means Mi tienda ya está abierta.'))
    expect([...document.querySelectorAll('.gym-track .timed-word')].map(word => word.textContent)).toEqual(['Mi', 'tienda', 'ya', 'está', 'abierta'])
    await until(() => expect(said).toHaveLength(4))
    // Nobody is recorded while others speak.
    expect(native.asked('mic_listen_start')).toEqual([])
    expect(playing.most).toBe(1)
  })

  it('opens the microphone by itself, and shows what was said under the voice, word by word, with a score', async () => {
    await enter({ says: text => text.replace('tienda', 'tierra') })
    await begin()
    expect(screen.getByText('Say it out loud')).toBeInTheDocument()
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
    fireEvent.click(covered()[0])
    expect(covered()).toHaveLength(0)
    await until(() => expect(gym.lifts.at(-1)).toMatchObject({ nth: 1, covered: 1 }))
  })

  it('waits as long as it is told to, and is only as hard as it should be', async () => {
    await enter({ says: text => text })
    choose('Thinking time', '5s')
    choose('Difficulty', 'Hard')
    choose('Lines', '2')
    press('Lift 2 lines')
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
    choose('Thinking time', 'I press')
    await begin()
    await pass(5)
    expect(native.asked('mic_start')).toEqual([])
    press('Say it')
    await until(() => expect(native.asked('mic_start')).toHaveLength(1))
    await until(() => expect(screen.getByRole('button', { name: 'Stop recording' })).toBeEnabled())
    press('Stop recording')
    await judged(1)
  })

  it('goes on by itself for whoever wants that, but not from under somebody who listens', async () => {
    await enter()
    press('More')
    choose('Next line', 'By itself')
    await begin()
    await judged(1)
    await judged(2)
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
    press('Hear it')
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
    press('Lift 4 lines')
    await until(() => expect(said).toEqual(['voice: Mi tienda ya está abierta.']))
    expect(native.asked('begin_reading')).toEqual(expect.arrayContaining([expect.objectContaining({ input: expect.objectContaining({ aid: 'speech', text: 'Mi tienda ya está abierta.' }) })]))
  })

  it('ends with a score, a medal, what it paid, and every take, which can be seen once more', async () => {
    await enter({ says: (text, take, line) => line === 3 && take > 0 ? text.split(' ').slice(0, 2).join(' ') : text })
    await begin()
    await until(() => { onward(); expect(screen.getByRole('region', { name: 'Round' })).toBeInTheDocument() }, 240)
    const round = screen.getByRole('region', { name: 'Round' })
    expect(within(round).getByRole('heading')).toHaveTextContent('Silver')
    expect(round).toHaveTextContent('88%')
    expect(round).toHaveTextContent('+30')
    const lines = within(round).getAllByRole('listitem')
    expect(lines.map(line => [...line.querySelectorAll('.gym-small-score')].map(score => score.textContent))).toEqual([['100%', '100%', '100%'], ['100%', '100%', '100%'], ['100%', '100%', '100%'], ['100%', '29%', '29%']])
    expect(lines[0]).toHaveTextContent('Rested tomorrow')
    press('Attempt 2: 29%', lines[3])
    await until(() => expect(lines[3].querySelectorAll('.gym-track')).toHaveLength(2))
    // What was counted on the way is in the purse once, and not twice.
    expect(useWorldStore.getState().snapshot!.coinBalance).toBe(130)
    expect(document.querySelector('.gym-head .world-coins')).toHaveTextContent('130')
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
    await until(() => expect(useWorldStore.getState().snapshot!.coinBalance).toBe(102))
    const started = native.asked('mic_listen_start').length
    await pass(5)
    expect(native.asked('mic_listen_start')).toHaveLength(started)
  })
})

describe('at the bag', () => {
  const box = async (options: Parameters<typeof createGymStandIn>[1] = {}) => { localStorage.setItem('skellyspeak_gym_station', 'bag'); await enter({ equipment: ['bag'], ...options }, 'Start') }
  const cards = () => [...document.querySelectorAll('.ring-card')].map(entry => entry.querySelector('[lang]')!.textContent)

  it('puts six lines on six punches, and another one where somebody wants that', async () => {
    await box()
    const six = () => [...document.querySelectorAll('.gym-pick')].map(pick => pick.querySelector('[lang]')!.textContent)
    expect(six()).toHaveLength(6)
    const [first, , third] = six()
    press('Change 3, Left hook')
    const others = within(screen.getByRole('list', { name: 'Instead' })).getAllByRole('button')
    const other = others[1].textContent!
    fireEvent.click(others[1])
    expect(six()).toEqual([first, six()[1], other, ...six().slice(3)])
    expect(six()).not.toContain(third)
    choose('Practice', 'Words')
    await until(() => { expect(six()).toHaveLength(6); expect(six()).not.toContain(first) })
    press('Start')
    await until(() => expect(native.asked('start_gym_bout')).toHaveLength(1))
    expect(native.asked('start_gym_bout')).toMatchObject([{ input: { station: 'bag', kind: 'words' } }])
  })

  it('asks once for what a line means, however often that fails', async () => {
    localStorage.setItem('skellyspeak_gym_kind', 'sentences')
    asks.fail = true
    await box()
    await pass(6)
    expect(asks.texts.length).toBeGreaterThan(0)
    expect(new Set(asks.texts).size).toBe(asks.texts.length)
  })

  it('says each line with its punch, calls numbers out, and lands what was said in that order', async () => {
    await box({ says: text => text })
    press('Start')
    await until(() => expect(cards()).toHaveLength(6))
    await until(() => expect(said).toHaveLength(6), 40)
    expect(said).toEqual(cards().map(text => `voice: ${text}`))
    await until(() => expect(said.at(-1)).toBe('app: uno, dos'))
    expect(screen.getByRole('img', { name: '0 of 8 combinations' })).toBeInTheDocument()
    await until(() => expect(screen.getByText('Say those lines, in order')).toBeInTheDocument())
    await until(() => expect(gym.landed).toHaveLength(1))
    await until(() => expect(within(screen.getByRole('list', { name: 'Combination' })).getAllByRole('listitem').map(number => number.textContent)).toEqual(['1100%', '2100%']))
    await until(() => expect(document.querySelectorAll('.gym-track .inspection-plot')).toHaveLength(2))
    expect(document.querySelector('.gym-score')).toHaveTextContent('100%')
    press('Next')
    await until(() => expect(screen.getByRole('img', { name: '1 of 8 combinations' })).toBeInTheDocument())
    expect(playing.most).toBe(1)
  })

  it('shows numbers alone to whoever wants to know the lines by heart, and a line for a press', async () => {
    await box()
    choose('While boxing', 'Numbers only')
    press('Start')
    await until(() => { onward(); expect(screen.getByRole('list', { name: 'Combination' })).toBeInTheDocument() }, 60)
    expect(screen.getAllByRole('button', { name: /^Show line/ })).toHaveLength(6)
    press('Show line 2')
    expect(screen.getAllByRole('button', { name: /^Show line/ })).toHaveLength(5)
  })

  it('ends with how much of it landed, and which lines did', async () => {
    await box({ says: text => text })
    press('Start')
    await until(() => { onward(); expect(screen.getByRole('region', { name: 'Round' })).toBeInTheDocument() }, 400)
    const round = screen.getByRole('region', { name: 'Round' })
    expect(round).toHaveTextContent('100%')
    expect(within(round).getAllByRole('listitem')).toHaveLength(6)
    expect(gym.landed).toHaveLength(8)
    expect(native.asked('finish_gym_bout')).toHaveLength(1)
  })
})

describe('at the speed bag', () => {
  const run = async (options: Parameters<typeof createGymStandIn>[1] = {}, speaks = true) => {
    localStorage.setItem('skellyspeak_gym_station', 'speed_bag'); localStorage.setItem('skellyspeak_gym_kind', 'words')
    await enter({ equipment: ['speed_bag'], ...options }, 'Start', speaks)
  }
  const now = () => document.querySelector('.speed-now > strong')?.textContent ?? null
  /** What there is to read besides the word that is to be said now. */
  const others = () => [...document.querySelectorAll('.speed-words > li:not([data-ahead])')].map(word => word.textContent)

  it('brings the next word as soon as one has been said, and counts what was right to the minute', async () => {
    await run({ says: text => text.replace('la silla', 'la salsa') })
    const words = document.querySelector('.gym-words-ahead')!.textContent!.split(' · ')
    expect(words).toHaveLength(10)
    press('Start')
    await until(() => expect(document.querySelector('.speed-count')).toHaveTextContent('3'))
    expect(now()).toBeNull()
    expect(others()).toEqual([])
    await until(() => expect(now()).toBe(words[0]))
    const seen: string[] = []
    await until(() => {
      const word = now()
      // Nobody can say two of them at once, because what is still to come is not there to read.
      if (word) { if (seen.at(-1) !== word) seen.push(word); expect(others()).toEqual(seen.slice(0, -1)) }
      expect(gym.landed).toHaveLength(1)
    }, 60)
    expect(seen).toEqual(words)
    expect(native.asked('mic_start')).toHaveLength(1)
    expect(gym.landed[0].seconds).toBeGreaterThan(3)
    await until(() => expect(screen.getByRole('region', { name: 'Round' })).toBeInTheDocument(), 60)
    const round = screen.getByRole('region', { name: 'Round' })
    expect(round).toHaveTextContent(/\d+ a minute/)
    expect(within(round).getAllByRole('listitem').map(word => word.textContent)).toContain('la silla50%')
  })

  it('goes on after the time there is for a word, also where it is never quiet', async () => {
    await run({}, false)
    choose('Time for each', '2s')
    press('Start')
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
    press('Start')
    await until(() => expect(now()).not.toBeNull())
    press('Leave the gym')
    await until(() => expect(native.asked('finish_gym_bout')).toHaveLength(1))
    expect(native.asked('mic_cancel').length).toBeGreaterThan(0)
  })
})
