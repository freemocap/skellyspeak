import { useId, useMemo, type ReactNode } from 'react'
import { ToolbarIcon, type ToolbarIconName } from '../../components/controls/ToolbarIcon'
import { useI18n } from '../../components/localization/i18n'
import { LineToSay } from '../../components/reading/LineToSay'
import { ReadingScopeContext, useReadingScope } from '../../components/reading/ReadingContext'
import { useReadAloud } from '../../components/reading/useReadAloud'
import { messageKey } from '../../domain/localization'
import { aloud, type LocalPhrases, type Phrase } from '../../domain/world/phrasebook'
import type { LanguageInfo } from '../../platform/ipc/tauri'
import { Glyph } from './PixelArt'

/** What taking a line does, as a sign and in words. */
export interface LineUse { icon: ToolbarIconName; about: string }
const TAKE: LineUse = { icon: 'plus', about: messageKey('Use this line') }
/** Whoever opens these wants to know how they sound and what they mean. */
const ALL = { meanings: true, sounds: true }

/** The first things to be able to say, one group open at a time. Each line can be heard and its words looked up, and
 * with `onWrite` the button at its end takes it for the next message. */
export function FirstWords({ phrases, language, varietyId, use = TAKE, onWrite }: {
  phrases: LocalPhrases
  language: LanguageInfo
  varietyId: string
  use?: LineUse
  onWrite?: (phrase: Phrase) => void
}) {
  const tr = useI18n()
  const together = useId()
  return <SpokenHere language={language.code} variety={varietyId}><div className="first-words folds">
    {phrases.groups.map((group, index) => <details key={group.id} name={together} open={index === 0}>
      <summary><Glyph name="onward" />{tr(group.label)}</summary>
      <ul>{group.phrases.map(phrase => <Line key={phrase.id} phrase={phrase} language={language} use={use} onWrite={onWrite} />)}</ul>
    </details>)}
  </div></SpokenHere>
}

/** Whatever is read aloud in here is read in this language, whichever one the app is on. */
export function SpokenHere({ language, variety, children }: { language: string; variety: string; children: ReactNode }) {
  const scope = useReadingScope()
  const here = useMemo(() => scope && { ...scope, language, variety }, [scope, language, variety])
  return <ReadingScopeContext value={here}>{children}</ReadingScopeContext>
}

function Line({ phrase, language, use, onWrite }: { phrase: Phrase; language: LanguageInfo; use: LineUse; onWrite?: (phrase: Phrase) => void }) {
  const tr = useI18n()
  const { text, romanized, meaning } = phrase
  return <li className="one-row">
    <LineToSay text={text} aloud={aloud(text)} about={{ romanized, meaning: tr(meaning) }} shown={ALL} lang={language.languageTag} dir={language.direction} />
    {onWrite && <button type="button" className="talk-say" aria-label={tr('Say: {text}', { text })} title={tr(use.about)} onClick={() => onWrite(phrase)}><ToolbarIcon name={use.icon} size={16} /></button>}
  </li>
}

/** Says something aloud. It is left out where nothing can be read aloud. */
export function Listen({ text }: { text: string }) {
  const tr = useI18n()
  const voice = useReadAloud(text)
  if (!voice) return null
  return <button type="button" className="world-button icon listen" aria-pressed={voice.playing} aria-label={voice.playing ? tr('Stop reading') : tr('Read aloud: {text}', { text })}
    onClick={voice.onToggle}><Glyph name={voice.playing ? 'cross' : 'voice'} /></button>
}
