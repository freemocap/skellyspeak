import { reportFault } from '../../platform/diagnostics/faults'
import { watchConversation } from '../../platform/ipc/workspace'
import { useSettingsStore } from './settings'

/** Make a language the one being practised, as choosing it at the top of the window
 * does, and keep it among the learner's languages. The chat this opens is the last one
 * in that language. One where something has been said stays just as it was left; an
 * empty one, like the one setup leaves behind, takes on the variety spoken here. A
 * failure is reported rather than thrown: whoever asked has something of their own to
 * show. */
export async function practise(language: string, variety: string): Promise<void> {
  const { settings, saveMyLanguage, setLanguage, selectLanguageVariety } = useSettingsStore.getState()
  if (!settings) return
  try {
    if (settings.target_language !== language) {
      if (!settings.my_languages.includes(language)) await saveMyLanguage(language, settings.target_varieties[language] ?? variety)
      await setLanguage('target_language', language)
    }
    const open = useSettingsStore.getState().settings
    if (!open?.scope || open.target_language !== language || open.target_variety === variety) return
    const { messages } = await watchConversation(open.scope.conversationId)
    if (messages.length === 0) await selectLanguageVariety(language, variety)
  } catch (error) {
    reportFault('Switching language', error)
  }
}
