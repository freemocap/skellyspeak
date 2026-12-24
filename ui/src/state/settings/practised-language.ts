import { reportFault } from '../../platform/diagnostics/faults'
import { useSettingsStore } from './settings'

/** Make a language the one being practised, as choosing it at the top of the window
 * does, and keep it among the learner's languages. The chat this opens is the last one
 * in that language, just as it was left. A failure is reported rather than thrown:
 * whoever asked has something of their own to show. */
export async function practise(language: string, variety: string): Promise<void> {
  const { settings, saveMyLanguage, setLanguage } = useSettingsStore.getState()
  if (!settings || settings.target_language === language) return
  try {
    if (!settings.my_languages.includes(language)) await saveMyLanguage(language, settings.target_varieties[language] ?? variety)
    await setLanguage('target_language', language)
  } catch (error) {
    reportFault('Switching language', error)
  }
}
