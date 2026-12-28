import { useNavigationStore } from '../navigation/navigation'
import { create } from 'zustand'
import type { Preferences } from '../../generated/contracts'
import { preferredUiLocale } from '../../domain/localization/preferred-locale'
import { readWorkspace } from '../../platform/ipc/workspace'
import { deviceLanguages, updateOnboarding } from '../../platform/ipc/onboarding'
import { getSettings, languages } from '../../platform/ipc/tauri'
import { useSettingsStore } from './settings'

// Temporarily disabled while the guided tour is revised.
export const TOUR_ENABLED = false

/** A language somebody may practice, and the variety of it. */
export interface Wish { language: string; variety: string }

interface OnboardingState {
  preferences: Preferences | null
  busy: boolean
  /** Somebody who knows it already hears the beginning once more. */
  retelling: boolean
  initialize: () => Promise<void>
  /** Puts the app in another language, which is the one it explains things in as well. */
  speak: (locale: string) => Promise<void>
  /** The beginning has been told, or skipped. Somebody new begins with the first language they have chosen.
   * If they have not chosen any, nobody starts out practising the language they read the app in: whoever
   * would, practises `instead`. */
  finish: (instead: Wish, chosen?: readonly Wish[]) => Promise<void>
  showHelp: (show: boolean) => Promise<void>
  /** Tells the beginning once more. It changes nothing about the learner, and nothing of it is saved. */
  tellAgain: () => Promise<void>
}

const isNew = (preferences: Preferences) => preferences.onboarding === 'not_started' || preferences.onboarding === 'in_progress'

export const useOnboardingStore = create<OnboardingState>((set, get) => {
  async function write(change: (preferences: Preferences) => Preferences) {
    if (get().busy) throw new Error('Setup is already being saved.')
    set({ busy: true })
    try { set({ preferences: await updateOnboarding(change) }) }
    finally { set({ busy: false }) }
  }
  const explainedIn = (locale: string) => {
    const language = languages().find(item => item.code === locale)
    if (!language) throw new Error('The interface language is unavailable for explanations.')
    return { interfaceLocale: locale, explanationLanguage: language.code, explanationVarietyId: language.defaultVariety }
  }
  /** The conversation that is open explains things in the learner's language too. */
  async function explain({ explanationLanguage, explanationVarietyId }: Preferences) {
    const current = await getSettings()
    await useSettingsStore.getState().save({ ...current, native_language: explanationLanguage, native_variety: explanationVarietyId }, current)
  }
  return {
    preferences: null, busy: false, retelling: false,
    initialize: async () => {
      const snapshot = await readWorkspace()
      set({ preferences: snapshot.learner.preferences })
      // Only the untouched, explicitly marked new learner gets device defaults.
      // The revision guard also preserves the choice across interrupted launches.
      if (!snapshot.learner.preferences.onboardingRequired || snapshot.learner.revision !== 1) return
      const chosen = explainedIn(preferredUiLocale(await deviceLanguages()))
      await write(preferences => ({ ...preferences, ...chosen }))
    },
    speak: async locale => {
      const chosen = explainedIn(locale)
      await write(preferences => ({ ...preferences, ...chosen }))
      const { preferences } = get()
      if (preferences && !isNew(preferences)) await explain(preferences)
    },
    finish: async (instead, chosen = []) => {
      const { preferences, busy } = get()
      if (busy) return
      if (!preferences) throw new Error('The learner has not been read yet.')
      set({ busy: true })
      try {
        if (isNew(preferences)) {
          // One that an earlier version of the app asked for still counts.
          const earlier = preferences.onboardingLanguage
          const next = chosen[0] ?? (earlier ? { language: earlier, variety: preferences.targetVarieties[earlier]! } : (await getSettings()).target_language === preferences.explanationLanguage ? instead : null)
          if (next) await useSettingsStore.getState().selectLanguageVariety(next.language, next.variety)
          await explain(preferences)
        }
        for (const { language, variety } of chosen) if (!preferences.myLanguages.includes(language)) await useSettingsStore.getState().saveMyLanguage(language, variety)
        const saved = await updateOnboarding(fresh => ({ ...fresh, onboardingRequired: false, onboardingLanguage: null, onboarding: 'completed', onboardingHelp: false }))
        // It ends at home, the map. Choosing chat first forgets an open Practice.
        useNavigationStore.getState().setPracticeView('chat')
        useNavigationStore.getState().openWorld()
        set({ preferences: saved, retelling: false })
      } finally { set({ busy: false }) }
    },
    showHelp: async show => { await write(preferences => ({ ...preferences, onboardingHelp: show })) },
    tellAgain: async () => { set({ preferences: (await readWorkspace()).learner.preferences, retelling: true }) },
  }
})
