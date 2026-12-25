import { useI18n } from '../../../components/localization/i18n'
import { translatedName } from '../../../domain/localization'
import type { LanguageInfo } from '../../../platform/ipc/tauri'

/** What people in a place would say hello with, and what language that is. */
export function Greeting({ language, varietyId }: { language: LanguageInfo; varietyId: string }) {
  const tr = useI18n()
  const variety = language.varieties.find(entry => entry.id === varietyId)
  return <div className="place-speech">
    <p className="greeting"><span lang={language.languageTag} dir={language.direction}>{language.greeting.text}</span></p>
    <p className="world-note">{language.greeting.romanized && <>{language.greeting.romanized}<br /></>}{translatedName(tr.locale, language.name)}{variety && ` · ${translatedName(tr.locale, variety.label)}`}</p>
  </div>
}
