import { createContext, useContext, useMemo, type CSSProperties, type ReactNode } from 'react'
import { languageFor } from '../../platform/ipc/tauri'
import type { Settings } from '../../types'

export const ReadingPreferencesContext = createContext<{ autoTranslate: boolean; alwaysPronunciation: boolean; alwaysRomanize: boolean; supportsRomanization?: boolean; scriptScales?: Record<string, number> }>({
  autoTranslate: false,
  alwaysPronunciation: false,
  alwaysRomanize: false,
})

export function ReadingPreferencesProvider({ settings, children }: { settings: Settings | null; children: ReactNode }) {
  const value = useMemo(() => ({
    scriptScales: settings?.script_scales,
    supportsRomanization: settings != null && languageFor(settings.target_language, settings.target_variety)?.romanization != null,
    autoTranslate: settings?.auto_translate ?? false,
    alwaysPronunciation: settings?.always_pronunciation ?? false,
    alwaysRomanize: settings?.always_romanize ?? false,
  }), [settings])
  return <ReadingPreferencesContext value={value}>{children}</ReadingPreferencesContext>
}

export function useReadingPreferences() {
  const preferences = useContext(ReadingPreferencesContext)
  const supportsRomanization = preferences.supportsRomanization ?? true
  return { ...preferences, supportsRomanization, alwaysRomanize: preferences.alwaysRomanize && supportsRomanization }
}

/** Reserve the requested gloss and sound rows before their text is available.
 * Romanization and pronunciation share a row, as in SavedGlossText. */
export function useReadingAidSpace(reveal = false): CSSProperties {
  const { autoTranslate, alwaysRomanize, alwaysPronunciation } = useReadingPreferences()
  return { '--reading-aid-rows': Number(reveal || autoTranslate) + Number(reveal || alwaysRomanize || alwaysPronunciation) } as CSSProperties
}
