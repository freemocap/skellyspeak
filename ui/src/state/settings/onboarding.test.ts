import { beforeEach, expect, it, vi } from 'vitest'
import { DEFAULT_EXECUTION, DEFAULT_APPEARANCE, type Preferences, type Snapshot } from '../../generated/contracts'
import { useOnboardingStore } from './onboarding'

const mocks = vi.hoisted(() => ({ read: vi.fn(), update: vi.fn(), device: vi.fn(), refresh: vi.fn(), select: vi.fn(), save: vi.fn(), settings: vi.fn(), practice: vi.fn(), world: vi.fn(), mine: vi.fn() }))
vi.mock('../navigation/navigation', () => ({ useNavigationStore: { getState: () => ({ setPracticeView: mocks.practice, openWorld: mocks.world }) } }))
vi.mock('../../platform/ipc/workspace', () => ({ readWorkspace: mocks.read }))
vi.mock('../../platform/ipc/onboarding', () => ({ updateOnboarding: mocks.update, deviceLanguages: mocks.device }))
vi.mock('../../platform/ipc/tauri', () => ({
  getSettings: mocks.settings,
  languages: () => ['english', 'spanish'].map(code => ({ code, defaultVariety: `${code}-default`, varieties: [{ id: `${code}-default` }] })),
}))
vi.mock('./settings', () => ({ useSettingsStore: { getState: () => ({ refresh: mocks.refresh, selectLanguageVariety: mocks.select, save: mocks.save, saveMyLanguage: mocks.mine }) } }))
/** What somebody practises who would otherwise practise their own language. */
const INSTEAD = { language: 'arabic', variety: 'arabic-default' }
let preferences: Preferences
beforeEach(() => {
  vi.clearAllMocks()
  preferences = { theme: 'light', execution: { ...DEFAULT_EXECUTION }, appearance: { ...DEFAULT_APPEARANCE }, textSize: 85, textSpacing: 0, highContrast: false, interfaceLocale: 'english', explanationLanguage: 'english', explanationVarietyId: 'english-default',
    myLanguages: [], targetVarieties: {}, onboarding: 'not_started', onboardingRequired: true, onboardingLanguage: null, onboardingHelp: false,
  }
  mocks.read.mockImplementation(async () => ({ learner: { revision: 1, preferences } }) as Snapshot)
  mocks.device.mockResolvedValue(['es-MX'])
  mocks.update.mockImplementation(async change => { preferences = change(preferences); return preferences })
  mocks.settings.mockResolvedValue({ target_language: 'spanish', native_language: 'english' })
  useOnboardingStore.setState({ preferences: null, busy: false, retelling: false })
})
it('selects device language only for an untouched new workspace', async () => {
  await useOnboardingStore.getState().initialize()
  expect(preferences.interfaceLocale).toBe('spanish')
  expect(preferences.explanationLanguage).toBe('spanish')
  expect(mocks.select).not.toHaveBeenCalled()
})
it('does not change existing learners, even with the old not_started status', async () => {
  preferences.onboardingRequired = false
  await useOnboardingStore.getState().initialize()
  expect(mocks.device).not.toHaveBeenCalled()
  expect(mocks.update).not.toHaveBeenCalled()
})
it('preserves confirmed preferences after an interrupted launch', async () => {
  mocks.read.mockResolvedValue({ learner: { revision: 2, preferences } })
  await useOnboardingStore.getState().initialize()
  expect(mocks.update).not.toHaveBeenCalled()
})
it('puts the app and its explanations in another language, and leaves what is being learned alone', async () => {
  await useOnboardingStore.getState().initialize()
  await useOnboardingStore.getState().speak('english')
  expect(preferences).toMatchObject({ interfaceLocale: 'english', explanationLanguage: 'english', explanationVarietyId: 'english-default', myLanguages: [], onboardingRequired: true })
  expect(mocks.select).not.toHaveBeenCalled()
  // Nothing is written into a conversation before the learner has got that far.
  expect(mocks.save).not.toHaveBeenCalled()
  await expect(useOnboardingStore.getState().speak('klingon')).rejects.toThrow('unavailable')
})
it('ends on the map, with the first conversation explained in the learner\'s language', async () => {
  await useOnboardingStore.getState().initialize()
  mocks.settings.mockResolvedValue({ target_language: 'arabic', native_language: 'english' })
  await useOnboardingStore.getState().finish(INSTEAD)
  expect(preferences).toMatchObject({ onboardingRequired: false, onboarding: 'completed', onboardingLanguage: null, onboardingHelp: false })
  expect(mocks.select).not.toHaveBeenCalled()
  expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ target_language: 'arabic', native_language: 'spanish', native_variety: 'spanish-default' }), expect.objectContaining({ native_language: 'english' }))
  expect(mocks.practice).toHaveBeenCalledWith('chat')
  // Choosing a practice view shows it, so going home has to come last.
  expect(mocks.world.mock.invocationCallOrder[0]).toBeGreaterThan(mocks.practice.mock.invocationCallOrder[0])
})
it('has nobody start out practising the language they read the app in', async () => {
  await useOnboardingStore.getState().initialize()
  await useOnboardingStore.getState().finish(INSTEAD)
  expect(mocks.select).toHaveBeenCalledWith('arabic', 'arabic-default')
})
it('begins with the first language that was chosen, and keeps them all', async () => {
  await useOnboardingStore.getState().initialize()
  await useOnboardingStore.getState().finish(INSTEAD, [{ language: 'spanish', variety: 'spanish-default' }, { language: 'english', variety: 'english-default' }])
  expect(mocks.select).toHaveBeenCalledExactlyOnceWith('spanish', 'spanish-default')
  expect(mocks.mine.mock.calls).toEqual([['spanish', 'spanish-default'], ['english', 'english-default']])
})
it('adds what somebody chooses who hears the beginning again, and leaves alone what they practice', async () => {
  Object.assign(preferences, { onboardingRequired: true, onboarding: 'completed', myLanguages: ['english'], targetVarieties: { english: 'english-default' } })
  await useOnboardingStore.getState().initialize()
  await useOnboardingStore.getState().finish(INSTEAD, [{ language: 'english', variety: 'english-default' }, { language: 'spanish', variety: 'spanish-default' }])
  expect(mocks.select).not.toHaveBeenCalled()
  expect(mocks.mine.mock.calls).toEqual([['spanish', 'spanish-default']])
})
it('still honours a language that an earlier version asked for and never got to use', async () => {
  Object.assign(preferences, { onboarding: 'in_progress', onboardingLanguage: 'spanish', targetVarieties: { spanish: 'spanish-mexico' } })
  mocks.read.mockResolvedValue({ learner: { revision: 3, preferences } })
  await useOnboardingStore.getState().initialize()
  await useOnboardingStore.getState().finish(INSTEAD)
  expect(mocks.select).toHaveBeenCalledWith('spanish', 'spanish-mexico')
  expect(preferences).toMatchObject({ onboardingRequired: false, onboardingLanguage: null })
})
it('can be finished again when it could not be saved', async () => {
  await useOnboardingStore.getState().initialize()
  mocks.select.mockRejectedValueOnce(new Error('Save failed'))
  await expect(useOnboardingStore.getState().finish(INSTEAD)).rejects.toThrow('Save failed')
  expect(preferences.onboardingRequired).toBe(true)
  expect(useOnboardingStore.getState().busy).toBe(false)
  await useOnboardingStore.getState().finish(INSTEAD)
  expect(preferences.onboardingRequired).toBe(false)
})
it('tells the beginning once more without changing anything about the learner', async () => {
  Object.assign(preferences, { onboardingRequired: false, onboarding: 'completed', myLanguages: ['english'], targetVarieties: { english: 'english-default' } })
  await useOnboardingStore.getState().initialize()
  // They have put the app in another language since it was started.
  preferences = { ...preferences, interfaceLocale: 'spanish' }
  const before = { ...preferences }
  await useOnboardingStore.getState().tellAgain()
  expect(useOnboardingStore.getState()).toMatchObject({ retelling: true, preferences: { interfaceLocale: 'spanish' } })
  // Whoever closes the app in the middle of it is not somebody new the next time.
  expect(mocks.update).not.toHaveBeenCalled()
  await useOnboardingStore.getState().finish(INSTEAD)
  expect(useOnboardingStore.getState().retelling).toBe(false)
  expect(preferences).toEqual(before)
  expect(mocks.select).not.toHaveBeenCalled()
  expect(mocks.save).not.toHaveBeenCalled()
})
it('has the open conversation follow when an old hand changes the language there', async () => {
  Object.assign(preferences, { onboardingRequired: true, onboarding: 'completed' })
  await useOnboardingStore.getState().initialize()
  await useOnboardingStore.getState().speak('spanish')
  expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ native_language: 'spanish', native_variety: 'spanish-default' }), expect.anything())
})
