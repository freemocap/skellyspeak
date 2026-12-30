import { useI18n } from '../../../components/localization/i18n'
import { TargetText } from '../../../components/reading/TargetText'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { SpokenHere } from '../FirstWords'

/** What was understood where something else was to be said. Its words open like any others, for whoever wants to know what they have
 * said there. */
export function HeardInstead({ text, language, varietyId }: { text: string; language: LanguageInfo; varietyId: string }) {
  const tr = useI18n()
  if (!text.trim()) return tr('Not heard. Say it again.')
  return <span>{tr('Heard:')} <SpokenHere language={language.code} variety={varietyId}><i className="heard-instead" lang={language.languageTag} dir={language.direction}><TargetText text={text} /></i></SpokenHere></span>
}
