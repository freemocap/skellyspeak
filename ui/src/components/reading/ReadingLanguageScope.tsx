import { useContext, useMemo, type ReactNode, type CSSProperties } from 'react'
import { ReadingScopeContext } from './ReadingContext'
import { ReadingPreferencesContext } from './ReadingPreferences'
import { languageFor } from '../../platform/ipc/tauri'

/** Read inspected content in its own language, independently of the active chat. */
export function ReadingLanguageScope({ language, variety, explanation, children }: { language: string; explanation?: string; variety?: string | null; children: ReactNode }) {
  const parent = useContext(ReadingScopeContext)
  const preferences = useContext(ReadingPreferencesContext)
  const definition = parent && languageFor(language, variety ?? undefined), supportsRomanization = definition?.romanization != null
  const scope = useMemo(() => parent && { ...parent, language, variety: variety ?? null, explanation: explanation ?? parent.explanation, explanationVariety: explanation && explanation !== parent.explanation ? null : parent.explanationVariety },
    [parent, language, variety, explanation])
  const here = useMemo(() => ({ ...preferences, supportsRomanization }), [preferences, supportsRomanization])
  if (!scope) return <>{children}</>
  return <ReadingScopeContext value={scope}>
    <ReadingPreferencesContext value={here}>
      <div style={{'--script-scale': preferences.scriptScales?.[language] ?? definition?.fontScale ?? 1} as CSSProperties} className="reading-language-scope" lang={definition?.languageTag} data-reading-language={language} data-reading-variety={variety ?? undefined}>{children}</div>
    </ReadingPreferencesContext>
  </ReadingScopeContext>
}
