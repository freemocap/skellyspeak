// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { answerNative } from '../../../../tests/fixtures/native'
import { until } from '../../../../tests/fixtures/pace'
import { createWorkspaceStandIn } from '../../../../tests/fixtures/workspace'
import { I18nProvider } from '../../../components/localization/i18n'
import { t } from '../../../domain/localization'
import type { Command, Preferences } from '../../../generated/contracts'
import * as sound from '../../../platform/audio/world/world-sound'
import { loadLanguages } from '../../../platform/ipc/tauri'
import { initStores } from '../../../state/init'
import { useOnboardingStore } from '../../../state/settings/onboarding'
import { useSettingsStore } from '../../../state/settings/settings'
import { useWorldStore } from '../../../state/world/world'
import { TUNES } from '../sound/tunes'
import { Beginning } from './Beginning'
import { ASKS, STORY } from './story'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
vi.setConfig({ testTimeout: 30_000 })
// The globe is read from a picture, which nothing here has.
vi.mock('../overland/project', async importOriginal => ({
  ...await importOriginal<typeof import('../overland/project')>(),
  loadOverlandGlobe: async () => ({ globe: {}, packed: { land: new Uint8Array(), outlines: new Uint8Array([0]) } }),
}))

let refused: string[] = []
beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(console, 'debug').mockImplementation(() => {}); vi.spyOn(console, 'info').mockImplementation(() => {})
  refused = []
  useWorldStore.setState({ catalog: null, snapshot: null, error: null })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear() })

const HELLO = STORY[0].says
async function open(preferences: Partial<Preferences> = { onboarding: 'not_started', onboardingRequired: true, myLanguages: [] }, again = false) {
  const workspace = createWorkspaceStandIn({ preferences })
  answerNative((command, args) => {
    const what = command === 'execute_command' ? (args as { command: Command }).command.action.kind : command
    if (refused.includes(what)) throw { code: 'storage', message: `No ${what} today.`, retryable: true }
    return workspace.answer(command, args)
  })
  await loadLanguages()
  await initStores()
  if (again) await useOnboardingStore.getState().tellAgain()
  function Host() { return <I18nProvider locale={useOnboardingStore(state => state.preferences!.interfaceLocale)}><Beginning /></I18nProvider> }
  render(<Host />)
}
/** What is being said. Letter by letter it is only for the eye; here it is as it is read aloud. */
const told = () => document.querySelector('.opening-story .sr-only')?.textContent
const press = async (name: string) => { fireEvent.click(await until(() => { const button = screen.getByRole('button', { name }); expect(button).toBeEnabled(); return button })) }

it('has music from the first moment on, and a way to turn it down before anything is told', async () => {
  const went = vi.spyOn(sound, 'goToPlace')
  await open()
  await until(() => expect(went.mock.lastCall?.[0]?.tune).toBe(TUNES.map))
  expect(screen.getByRole('button', { name: 'Begin' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Volume' })).toBeInTheDocument()
})

it('is told at once to somebody who asks for it again', async () => {
  await open({ onboarding: 'completed', onboardingRequired: false, myLanguages: ['spanish'] }, true)
  await until(() => expect(told()).toBe(HELLO))
  // They have pressed a button for it already.
  expect(screen.queryByRole('button', { name: 'Begin' })).not.toBeInTheDocument()
  await press('Skip')
  await until(() => expect(useOnboardingStore.getState().retelling).toBe(false))
})

it('is told in another language as soon as one is chosen', async () => {
  await open()
  await until(() => expect(screen.getByRole('button', { name: 'Begin' })).toBeEnabled())
  const languages = screen.getByRole('combobox', { name: 'App language' })
  // Each by its own name: whoever cannot read this one finds theirs.
  expect([...languages.querySelectorAll('option')].map(option => option.textContent)).toContain('العربية')
  fireEvent.change(languages, { target: { value: 'french' } })
  await press('Commencer')
  expect(told()).toBe(t('french', HELLO))
})

it('lets the learner choose the languages they would like, and begins with the first of them', async () => {
  await open()
  await press('Begin')
  expect(told()).toBe(HELLO)
  // Step through every story beat, checking the instructional visual samples along the way.
  await press('Continue')
  expect(told()).toContain('Babel brambles')
  await press('Continue')
  expect(document.querySelector('.intro-sample-talk')).toBeInTheDocument()
  await press('Continue')
  expect(document.querySelector('.intro-sample-network')).toBeInTheDocument()
  // Stepping back returns to the previous beat and sample cleanly.
  await press('Back')
  expect(document.querySelector('.intro-sample-talk')).toBeInTheDocument()
  await press('Continue')
  await press('Continue')
  expect(document.querySelector('.intro-sample-board')).toBeInTheDocument()
  await press('Continue')
  expect(told()).toBe(ASKS)
  // Nobody is sent anywhere without having said where to.
  expect(screen.getByRole('button', { name: 'Jump down' })).toBeDisabled()
  const choice = (name: RegExp) => screen.getByRole('button', { name })
  for (const name of [/Arabic/, /French/, /Spanish/]) fireEvent.click(choice(name))
  expect(choice(/French/)).toHaveAttribute('aria-pressed', 'true')
  // It can be taken back.
  fireEvent.click(choice(/French/))
  expect(choice(/French/)).toHaveAttribute('aria-pressed', 'false')
  // Whatever is not among the first is there for whoever asks for it.
  expect(screen.queryByRole('button', { name: /Irish/ })).not.toBeInTheDocument()
  await press('More languages')
  fireEvent.click(choice(/Irish/))
  await press('Jump down')
  await until(() => expect(useOnboardingStore.getState().preferences?.onboardingRequired).toBe(false))
  const { settings } = useSettingsStore.getState()
  expect(settings?.target_language).toBe('arabic')
  expect([...settings!.my_languages].sort()).toEqual(['arabic', 'irish', 'spanish'])
})

it('offers optional Learn more pauses for games, building, ranks, and translators without slowing the fast path', async () => {
  await open()
  await press('Begin')
  // Beat 0 and 1 have no extra branch so the start stays brisk.
  expect(screen.queryByRole('button', { name: 'Learn more' })).not.toBeInTheDocument()
  await press('Continue')
  expect(screen.queryByRole('button', { name: 'Learn more' })).not.toBeInTheDocument()
  // Beat 2: clearing towns -> optional 2-card deep dive on town games and building range.
  await press('Continue')
  expect(screen.getByRole('button', { name: 'Learn more' })).toBeInTheDocument()
  await press('Learn more')
  expect(document.querySelector('.intro-sample-games')).toBeInTheDocument()
  expect(told()).toContain('square, café, gym, and garden')
  // Advancing to sub-beat 2 shows building & range, and Back returns cleanly.
  await press('Next')
  expect(told()).toContain('range farther')
  await press('Back')
  expect(document.querySelector('.intro-sample-games')).toBeInTheDocument()
  // Move on jumps straight to Beat 3 (SkellyNet roads).
  await press('Move on')
  expect(document.querySelector('.intro-sample-network')).toBeInTheDocument()
  // Beat 3 -> Learn more shows hub ranks & sea cables.
  await press('Learn more')
  expect(document.querySelector('.intro-sample-ranks')).toBeInTheDocument()
  await press('Move on')
  // Beat 4 -> Learn more shows connected line & hiring translators.
  expect(document.querySelector('.intro-sample-board')).toBeInTheDocument()
  await press('Learn more')
  expect(told()).toContain('connected line first')
  await press('Move on')
  expect(told()).toBe(ASKS)
})

it('has the languages there already that somebody chose before, when they hear it again', async () => {
  await open({ onboarding: 'completed', onboardingRequired: true, myLanguages: ['spanish'] })
  await press('Begin')
  while (screen.queryByRole('button', { name: 'Continue' })) await press('Continue')
  expect(screen.getByRole('button', { name: /Spanish/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Jump down' })).toBeEnabled()
})

it('says whose gift this is, and where its code can be read', async () => {
  await open()
  expect(screen.getByRole('button', { name: 'FreeMoCap Foundation' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'GitHub' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Donate' })).toBeInTheDocument()
})

it('can be skipped faster than the clouds have parted', async () => {
  // The clouds take their time here, as they do on a screen.
  const { animate } = HTMLElement.prototype
  HTMLElement.prototype.animate = (() => ({ finished: new Promise(done => { setTimeout(done, 900) }), cancel() {} })) as never
  try {
    await open()
    await press('Begin')
    expect(document.querySelector('.passage')).toHaveAttribute('data-state', 'opening')
    await press('Skip')
    await until(() => expect(useOnboardingStore.getState().preferences?.onboardingRequired).toBe(false), 5)
  } finally { HTMLElement.prototype.animate = animate }
})

it('says what went wrong when it could not be put behind them, and tries again', async () => {
  await open()
  refused = ['updateLearner']
  await press('Begin')
  await press('Skip')
  expect(await until(() => screen.getByRole('alert'))).toHaveTextContent('No updateLearner today.')
  expect(useOnboardingStore.getState().preferences?.onboardingRequired).toBe(true)
  refused = []
  await press('Try again')
  await until(() => expect(useOnboardingStore.getState().preferences?.onboardingRequired).toBe(false))
})

it('tries the language again, and not something else, when it could not be saved', async () => {
  await open()
  await until(() => expect(screen.getByRole('button', { name: 'Begin' })).toBeEnabled())
  refused = ['updateLearner']
  fireEvent.change(screen.getByRole('combobox', { name: 'App language' }), { target: { value: 'spanish' } })
  expect(await until(() => screen.getByRole('alert'))).toHaveTextContent('No updateLearner today.')
  refused = []
  await press('Try again')
  await until(() => expect(screen.getByRole('button', { name: 'Empezar' })).toBeEnabled())
  expect(useOnboardingStore.getState().preferences).toMatchObject({ interfaceLocale: 'spanish', onboardingRequired: true })
})

it('waits for a world that could not be read, and begins once it can be', async () => {
  refused = ['get_world_catalog']
  await open()
  expect(await until(() => screen.getByRole('alert'))).toHaveTextContent('No get_world_catalog today.')
  expect(screen.getByRole('button', { name: 'Begin' })).toBeDisabled()
  refused = []
  await press('Try again')
  await press('Begin')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
