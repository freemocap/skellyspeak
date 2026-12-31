// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGardenStandIn, type GardenStandIn } from '../../../../tests/fixtures/garden'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { createMicrophoneStandIn } from '../../../../tests/fixtures/microphone'
import { answerNative, type NativeStandIn } from '../../../../tests/fixtures/native'
import { pass, until } from '../../../../tests/fixtures/pace'
import { createPracticeStandIn } from '../../../../tests/fixtures/practice'
import { humOf } from '../../../../tests/fixtures/sounds'
import { createWorldStandIn, type WorldStandIn } from '../../../../tests/fixtures/world'
import recordings from '../../../../tools/spectrogram-fixture.json'
import { I18nProvider } from '../../../components/localization/i18n'
import { ReadingActionsContext, ReadingLookupContext, ReadingScopeContext } from '../../../components/reading/ReadingContext'
import type { AudioInspection } from '../../../generated/contracts'
import { loadLanguages } from '../../../platform/ipc/tauri'
import { microphoneHeld } from '../../../platform/audio/speech'
import { useLineHelpStore } from '../../../state/settings/line-help'
import { useWorldStore } from '../../../state/world/world'
import { GardenScreen } from './GardenScreen'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
/** Everything that is played, one after the other, and how much of it at once at the most. */
const said = vi.hoisted(() => [] as string[])
const playing = vi.hoisted(() => ({ now: 0, most: 0 }))
vi.mock('../../../platform/audio/reading-speech', async () => {
  const { saidIn } = await import('../../../../tests/fixtures/sounds')
  return {
    replaySelectionAudio: (sound: string, signal: AbortSignal, begins: () => void) => { begins(); return new Promise<void>((done, gone) => {
      said.push(saidIn(sound) ?? 'several')
      playing.now += 1; playing.most = Math.max(playing.most, playing.now)
      const left = () => { clearTimeout(timer); playing.now -= 1; gone(new DOMException('', 'AbortError')) }
      const timer = setTimeout(() => { signal.removeEventListener('abort', left); playing.now -= 1; done() }, 700)
      signal.addEventListener('abort', left, { once: true })
    }) },
  }
})
vi.setConfig({ testTimeout: 90_000 })
/** The round is over. It is found by its class, because looking for a role takes long and this is asked for hundreds of times. */
const isOver = () => expect(document.querySelector('.gym-result')).toBeInTheDocument()

const TAKE = { ...(recordings as unknown as AudioInspection[])[0] }
TAKE.spectrogram = { ...TAKE.spectrogram, bins: TAKE.spectrogram.bins.slice(0, 40) }
let world: WorldStandIn, garden: GardenStandIn, native: NativeStandIn
beforeEach(() => { mute = { times: 0, error: null }; vi.useFakeTimers(); vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); said.length = 0; Object.assign(playing, { now: 0, most: 0 }) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear(); useLineHelpStore.setState({ meanings: null, sounds: null, ideas: false }) })

/** So many times nobody can read anything aloud, and why. */
let mute = { times: 0, error: { code: 'provider', message: 'The voice is gone.' } as unknown }
async function enter(options: Parameters<typeof createGardenStandIn>[1] = {}, region = 'oaxaca-valley') {
  world = createWorldStandIn({ villages: [region], tiers: { garden: 1 }, coins: 100 })
  garden = createGardenStandIn(world, options)
  const parts = [garden, createPracticeStandIn(), createMicrophoneStandIn(TAKE, 'as it was said', (owner, recording, mode) => owner.kind === 'drillItem' ? garden.spoken(owner.id, recording, mode) : null), world]
  const reads = new Map<string, string>()
  native = answerNative(async (command, args) => {
    if (command === 'get_snapshot') return { languages: bundledLanguages }
    if (command === 'begin_reading') { const { input } = args as { input: { text: string } }, id = `reading-${reads.size}`; reads.set(id, input.text); return id }
    if (command === 'run_reading' && mute.times > 0) { mute.times -= 1; throw mute.error }
    if (command === 'run_reading') { const { audioBase64, alignment } = humOf(reads.get((args as { id: string }).id)!); return { gloss: null, audioBase64, audioAlignment: alignment, translation: null, explanations: null, receipt: null } }
    for (const part of parts) { const answer = await part.answer(command, args); if (answer !== undefined) return answer }
    return undefined
  })
  await loadLanguages()
  await useWorldStore.getState().load()
  const onClose = vi.fn(), actions = { inspect: vi.fn(), speak: vi.fn(), stop: vi.fn(), speaking: null }
  const lookup = async ({ text, aid }: { text: string; aid: string }) => aid === 'word_gloss'
    ? { translation: null, gloss: { segments: [{ start: 0, end: text.length, kind: 'gloss', gloss: 'meaning', romanization: `read ${text}` }] }, explanations: null }
    : { translation: 'meaning', gloss: null, explanations: null }
  function Host() {
    const { catalog, snapshot } = useWorldStore()
    return <I18nProvider locale="english"><ReadingScopeContext value={{ language: 'spanish', variety: 'spanish-mexico', explanation: 'english', explanationVariety: null }}><ReadingActionsContext value={actions}><ReadingLookupContext value={lookup as never}>
      <GardenScreen village={snapshot!.villages[0]} catalog={catalog!} snapshot={snapshot!} active onClose={onClose} />
    </ReadingLookupContext></ReadingActionsContext></ReadingScopeContext></I18nProvider>
  }
  render(<Host />)
  await until(() => expect(hall().querySelector('.gym-hall > .primary')).toBeEnabled())
  return onClose
}
const hall = () => screen.getByRole('region', { name: 'Garden' })
const press = (name: string | RegExp, where: HTMLElement = document.body) => fireEvent.click(within(where).getByRole('button', { name }))
const signs = () => [...document.querySelectorAll<HTMLElement>('.bug-sign')]
const shoot = (sign: HTMLElement) => fireEvent.pointerDown(sign.querySelector('button')!)
/** What somebody would hit who has understood the word that is called now. */
const meant = () => { const word = said.at(-1), plant = garden.plants().find(({ text }) => text === word), means = plant?.gloss ?? plant?.label; return signs().find(sign => sign.querySelector('button')!.getAttribute('aria-label') === means) }
const night = async () => { press('Begin'); await until(() => expect(signs().length).toBeGreaterThan(0), 30) }

describe('by day', () => {
  it('shows what there is to do, how hard it is, and how much could grow', async () => {
    await enter({ grown: 2.4, many: 14 })
    expect(within(screen.getByRole('group', { name: 'In this garden' })).getAllByRole('button').map(tool => tool.textContent)).toEqual(['Slingshot ', 'Megaphone ', 'Watering can '])
    expect(within(hall()).getByRole('slider', { name: 'Difficulty' })).toHaveValue('40')
    press(/^Megaphone/)
    expect(within(hall()).getByRole('slider', { name: 'Difficulty' })).toHaveValue('30')
    expect(within(hall()).getAllByRole('listitem').map(step => step.textContent)).toEqual(['Read what they carry', 'Shout its name', 'Press a sign for its name'])
  })
})

describe('at night with the slingshot', () => {
  it('has the word there to read where nobody can say it, until somebody is heard again', async () => {
    await enter({ grown: 3 })
    mute = { times: Infinity, error: { code: 'provider', message: 'The voice is gone.' } }
    await night()
    await until(() => expect(document.querySelector('.garden-called .reading-word')).toBeInTheDocument(), 10)
    expect(document.querySelector('.gym-trouble')).toHaveTextContent('The voice is gone.')
    expect(said).toEqual([])
    mute.times = 0
    press('Hear it again')
    await until(() => expect(said).toHaveLength(1), 10)
    expect(document.querySelector('.gym-trouble')).toBeNull()
  })

  it('asks somebody who is busy once more, and nobody hears of that', async () => {
    await enter({ grown: 3 })
    mute = { times: 1, error: { code: 'rate_limit', message: 'Too many requests.' } }
    await night()
    await until(() => expect(said.length).toBeGreaterThan(0), 10)
    expect(document.querySelector('.gym-trouble')).toBeNull()
  })

  it('waits for whoever does nothing for a while, and goes on when they are back', async () => {
    await enter()
    await night()
    await until(() => expect(document.querySelector('.garden-paused')).toBeInTheDocument(), 40)
    const heard = said.length
    await pass(8)
    expect(said).toHaveLength(heard)
    press('Go on', document.querySelector<HTMLElement>('.garden-paused')!)
    await until(() => expect(said.length).toBeGreaterThan(heard), 10)
  })

  it('has a wrong shot cost a moment, in which nothing can be hit', async () => {
    await enter()
    await night()
    await until(() => { expect(meant()).toBeDefined(); expect(signs().length).toBeGreaterThan(1) }, 30)
    const other = signs().find(sign => sign !== meant())!
    await act(async () => { shoot(other) })
    expect(document.querySelector('.garden')).toHaveAttribute('data-reloads')
    await act(async () => { shoot(meant()!) })
    expect(garden.calls).toHaveLength(1)
    await until(() => expect(document.querySelector('.garden')).not.toHaveAttribute('data-reloads'), 6)
    await until(() => expect(meant()).toBeDefined(), 10)
    await act(async () => { shoot(meant()!) })
    expect(garden.calls).toHaveLength(2)
  })

  it('calls a word, and frees the beetle that carries it, one voice at a time', async () => {
    await enter()
    await night()
    await until(() => expect(said.length).toBeGreaterThan(0), 20)
    // One that is new to them comes with its name, and a word there is the app's own word.
    await until(() => expect(document.querySelector('.garden-called .reading-word')).toBeInTheDocument(), 10)
    for (let nth = 0; nth < 6; nth += 1) { await until(() => expect(meant()).toBeDefined(), 30); await act(async () => { shoot(meant()!) }); await pass(1.2) }
    expect(garden.calls.length).toBeGreaterThanOrEqual(5)
    expect(garden.calls.every(({ plant, taken }) => plant === taken)).toBe(true)
    expect(Number(document.querySelector('.garden-freed')!.textContent)).toBeGreaterThan(3)
    expect(playing.most).toBe(1)
    expect(native.asked('mic_listen_start')).toEqual([])
  })

  it('tells what the wrong one is called, and says the word once more for whoever asks', async () => {
    await enter()
    await night()
    await until(() => { expect(signs().length).toBeGreaterThan(1); expect(meant()).toBeDefined() }, 40)
    const other = signs().find(sign => sign !== meant())!
    await act(async () => { shoot(other) })
    await until(() => expect(garden.calls).toHaveLength(1))
    expect(garden.calls[0].taken).not.toBe(garden.calls[0].plant)
    const before = said.length, word = said.at(-1)
    await pass(1)
    press('Hear it again')
    await until(() => expect(said.length).toBeGreaterThan(before))
    expect(said.at(-1)).toBe(word)
  })

  it('stands still while somebody wants that', async () => {
    await enter()
    await night()
    press('Pause')
    await pass(1)
    const before = [said.length, signs().length]
    await pass(12)
    expect([said.length, signs().length]).toEqual(before)
    press('Go on', document.querySelector<HTMLElement>('.garden-paused')!)
    await until(() => expect(said.length).toBeGreaterThan(before[0]), 30)
  })

  it('ends by day, with what has become of every word', async () => {
    await enter()
    await night()
    await until(() => { const one = meant(); if (one && playing.now === 0) shoot(one); isOver() }, 400)
    const round = screen.getByRole('region', { name: 'Round' })
    expect(round).toHaveTextContent(/\d+ freed/)
    // Those that are worth another look are there at once, and the others for a press.
    const words = () => within(within(round).getByRole('list', { name: 'Your words' })).getAllByRole('listitem')
    expect(words()).toHaveLength(7)
    press('More')
    expect(words().length).toBeGreaterThan(8)
    expect(native.asked('finish_garden_round')).toHaveLength(1)
    expect(useWorldStore.getState().snapshot!.coinBalance).toBeGreaterThan(100)
    expect(playing.most).toBe(1)
    press('Something else')
    expect(hall()).toBeInTheDocument()
  })

  it('tells of the words that beetles got through with, and not of the plants in whose bed they were', async () => {
    await enter()
    await night()
    const gone = new Set<string>()
    let there = new Set<string>()
    for (let nth = 0; nth < 400 && gone.size < 2; nth += 1) {
      // Somebody is there and listens, but hits nobody.
      if (nth % 20 === 0) press('Hear it again')
      const now = new Set(signs().map(sign => sign.querySelector('button')!.getAttribute('aria-label')!))
      for (const word of there) if (!now.has(word)) gone.add(word)
      there = now
      await pass(0.2)
    }
    expect(gone.size).toBeGreaterThan(1)
    press('Leave the garden')
    await until(() => expect(native.asked('finish_garden_round')).toHaveLength(1))
    const [{ input: { eaten } }] = native.asked('finish_garden_round') as [{ input: { eaten: number[] } }]
    const meanings = eaten.map(id => { const plant = garden.plants().find(one => one.id === id)!; return plant.gloss ?? plant.label })
    expect(new Set(meanings)).toEqual(gone)
  })

  it('ends with what was known by then where practice has ended it', async () => {
    await enter()
    await night()
    await until(() => expect(meant()).toBeDefined(), 30)
    native.refuse('note_garden_call', 'That round is over.', { code: 'conflict' })
    await act(async () => { shoot(meant()!) })
    await until(isOver, 10)
    expect(native.asked('finish_garden_round')).toHaveLength(1)
  })

  it('counts what was known by then when somebody leaves', async () => {
    const onClose = await enter()
    await night()
    press('Leave the garden')
    expect(onClose).toHaveBeenCalledOnce()
    await until(() => expect(native.asked('finish_garden_round')).toHaveLength(1))
  })
})

describe('at night with the megaphone', () => {
  it('listens on, frees whoever carries what was said, and is silent meanwhile', async () => {
    await enter()
    press(/^Megaphone/)
    await night()
    await until(() => expect(native.asked('mic_listen_start')).toHaveLength(1))
    expect(native.asked('mic_listen_start')[0]).toMatchObject({ captureMode: 'flow', owner: { kind: 'drillItem', id: 'garden-card' } })
    await until(() => expect(Number(document.querySelector('.garden-freed')!.textContent)).toBeGreaterThan(3), 60)
    expect(garden.heard.length).toBeGreaterThan(3)
    expect(said).toEqual([])
    // Whoever asks for a name can read it on the sign, and it is told that they had help.
    await until(() => expect(signs().length).toBeGreaterThan(0))
    await until(() => expect(document.querySelector('.garden-shouted .reading-word')).toBeInTheDocument(), 20)
  })

  it('shows romanization on named beetle signs and shouted words when Letters is on', async () => {
    await enter({ grown: -3 }, 'levant-hills')
    press(/^Megaphone/)
    await night()
    await until(() => expect(document.querySelector('.bug-sign-name .line-roman')).toBeInTheDocument(), 30)
    await until(() => expect(document.querySelector('.garden-shouted .line-roman')).toBeInTheDocument(), 30)
    press('Letters')
    expect(document.querySelector('.bug-sign-name .line-roman')).toBeNull()
    expect(document.querySelector('.garden-shouted .line-roman')).toBeNull()
    press('Letters')
    await until(() => expect(document.querySelector('.garden-shouted .line-roman')).toBeInTheDocument())
  })

  it('has the microphone on before anything comes, and off while it stands still', async () => {
    await enter()
    press(/^Megaphone/)
    press('Begin')
    await until(() => expect(native.asked('mic_listen_start')).toHaveLength(1))
    await until(() => expect(signs().length).toBeGreaterThan(0), 30)
    // The recorder's own key holds the night as well.
    fireEvent.click(document.querySelector('.voice-pad[aria-label="Pause"]')!)
    await until(() => expect(native.asked('mic_cancel').length).toBeGreaterThan(0))
    press('Go on', document.querySelector<HTMLElement>('.garden-paused')!)
    await until(() => expect(native.asked('mic_listen_start')).toHaveLength(2))
  })
})

describe('with the megaphone in a hurry', () => {
  it('has the microphone off while it stands still, however quickly somebody changes their mind', async () => {
    await enter()
    press(/^Megaphone/)
    await night()
    await until(() => expect(microphoneHeld()).toBe(true))
    const halt = () => press('Pause', document.querySelector<HTMLElement>('.gym-head')!)
    halt()
    await pass(0.4)
    expect(microphoneHeld()).toBe(false)
    // On and off again before it was on.
    halt(); halt()
    await pass(3)
    expect(document.querySelector('.garden-paused')).toBeInTheDocument()
    expect(microphoneHeld()).toBe(false)
    press('Go on', document.querySelector<HTMLElement>('.garden-paused')!)
    await until(() => expect(microphoneHeld()).toBe(true))
    await pass(3)
    expect(microphoneHeld()).toBe(true)
  })
})

describe('with the watering can', () => {
  it('has the microphone off for as long as the card of a word is open, and on once after that', async () => {
    await enter({ grown: -3, many: 8 })
    press(/^Watering can/)
    press('Begin')
    await until(() => expect(microphoneHeld()).toBe(true), 20)
    const starts = () => native.asked('mic_listen_start').length, before = starts(), word = document.querySelector<HTMLElement>('.gym-words .reading-word')!
    await act(async () => { fireEvent.click(word) })
    await until(() => expect(microphoneHeld()).toBe(false))
    await pass(12)
    expect([microphoneHeld(), starts()]).toEqual([false, before])
    await act(async () => { fireEvent.keyDown(document, { key: 'Escape' }); fireEvent.pointerDown(document.body) })
    await until(() => expect(microphoneHeld()).toBe(true), 5)
    expect(starts()).toBe(before + 1)
  })

  it('goes on at once for whoever has seen enough while the voice still speaks', async () => {
    await enter({ grown: -3, many: 8 })
    press(/^Watering can/)
    press('Begin')
    await until(() => expect(garden.watered).toHaveLength(1), 30)
    await until(() => expect(playing.now).toBe(1))
    press('Next')
    await until(() => expect(document.querySelector('.gym-count')).toHaveTextContent('2/8'), 2)
    expect(playing.most).toBe(1)
  })

  it('says a new word first, and asks for it once more at the end without that', async () => {
    await enter({ grown: -3, many: 8 })
    press(/^Watering can/)
    press('Begin')
    await until(() => expect(said).toHaveLength(1))
    await until(() => expect(garden.watered).toHaveLength(1), 30)
    expect(garden.watered[0]).toMatchObject({ helped: true })
    // The right voice comes right after one's own.
    await until(() => expect(said).toHaveLength(2))
    expect(said[1]).toBe(said[0])
    await until(() => isOver(), 400)
    // Four of the eight are new ones that come up in one round, and each of them twice.
    expect(garden.watered).toHaveLength(8)
    expect(garden.watered.slice(4).every(({ helped }) => !helped)).toBe(true)
    expect(screen.getByRole('region', { name: 'Round' })).toHaveTextContent('All watered')
    expect(playing.most).toBe(1)
  })

  it('has it grow as soon as its voice is over, and has a visitor for whoever said it well', async () => {
    await enter({ grown: 2, many: 8 })
    press(/^Watering can/)
    press('Begin')
    await until(() => expect(document.querySelector('.gym-who .garden-steps[data-grew]')).toBeInTheDocument(), 120)
    // Nobody speaks any more by then, and it was known without any help.
    expect(playing.now).toBe(0)
    const { plant, helped } = garden.watered.at(-1)!, before = garden.plants().find(({ id }) => id === plant)!.step
    expect(helped).toBe(false)
    expect(document.querySelectorAll('.gym-who .garden-steps > [data-on]')).toHaveLength(before + 1)
    expect(Number(document.querySelector('.garden-freed')!.textContent)).toBe(garden.watered.length)
  })

  it('covers a word that has grown before, until somebody wants to read it', async () => {
    await enter({ grown: 3, many: 8 })
    press(/^Watering can/)
    press('Begin')
    await until(() => expect(document.querySelector('.gym-words[data-hides] [data-covered]')).toBeInTheDocument())
    expect(said).toEqual([])
    fireEvent.click(document.querySelector('.gym-words [data-covered]')!)
    expect(document.querySelector('.gym-words [data-covered]')).toBeNull()
    await until(() => expect(garden.watered).toHaveLength(1), 30)
    expect(garden.watered[0]).toMatchObject({ helped: true })
  })
})
