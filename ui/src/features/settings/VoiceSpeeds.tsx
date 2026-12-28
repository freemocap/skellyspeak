import { VoiceSpeed } from '../../components/controls/VoiceSpeed'
import { useI18n } from '../../components/localization/i18n'
import { languageLabel } from '../../domain/language/language-label'
import { voiceSpeed } from '../../domain/language/voice-speed'
import { languages } from '../../platform/ipc/tauri'
import type { Settings } from '../../types'

/** How fast each language is played: a row for each of the learner's languages, and one for all the others. */
export function VoiceSpeeds({ value, onChange }: { value: Settings; onChange: (change: Pick<Settings, 'voice_speeds'> | Pick<Settings, 'tts_rate'>) => void }) {
  const tr = useI18n()
  const own = [...new Set([value.target_language, ...value.my_languages ?? [], ...Object.keys(value.voice_speeds ?? {})])]
  return <fieldset className="voice-speeds"><legend>{tr('Voice speed')}</legend>
    {own.map(code => {
      const language = languages().find(entry => entry.code === code)
      const name = language ? languageLabel(language, tr.locale) : code
      return <div key={code}><span>{name}</span><VoiceSpeed label={tr('Voice speed in {language}', { language: name })} speed={voiceSpeed(value, code)} onChange={speed => onChange({ voice_speeds: { ...value.voice_speeds, [code]: speed } })} /></div>
    })}
    <div><span>{tr('Every other language')}</span><VoiceSpeed label={tr('Voice speed in every other language')} speed={value.tts_rate} onChange={tts_rate => onChange({ tts_rate })} /></div>
  </fieldset>
}
