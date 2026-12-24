import { useEffect, useRef } from 'react'
import { useSettingsStore } from '../../state/settings/settings'

/** Reports the language a learner chooses while the world is on screen. A switch made
 * for another page is not such a choice: a chat brings its own language along, and the
 * statistics of a language open in it. */
export function useLanguageChoice(active: boolean, onChoose: (language: string, variety: string) => void): void {
  const language = useSettingsStore(state => state.settings?.target_language ?? null)
  const variety = useSettingsStore(state => state.settings?.target_variety ?? '')
  // A language is written first and its variety after it.
  const saving = useSettingsStore(state => state.savingLanguage)
  const known = useRef(language)
  const report = useRef(onChoose)
  report.current = onChoose
  useEffect(() => {
    if (saving) return
    const before = known.current
    known.current = language
    if (!active || !before || !language || before === language) return
    // Whoever switched may be leaving for another page in the same breath.
    const told = setTimeout(() => report.current(language, variety), 0)
    return () => clearTimeout(told)
  }, [active, saving, language, variety])
}
