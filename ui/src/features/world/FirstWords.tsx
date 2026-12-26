import { useId, useMemo, type ReactNode } from 'react'
import { useI18n } from '../../components/localization/i18n'
import { ReadingScopeContext, useReadingScope } from '../../components/reading/ReadingContext'
import { useReadAloud } from '../../components/reading/useReadAloud'
import { aloud, type LocalPhrases, type Phrase } from '../../domain/world/phrasebook'
import type { AnswerWay } from '../../generated/contracts'
import type { LanguageInfo } from '../../platform/ipc/tauri'
import { Glyph } from './PixelArt'

/** What pressing a line does, by how the learner answers. */
export const pressing = (tr: ReturnType<typeof useI18n>, way: AnswerWay): string => way === 'said' ? tr('Press a line to read it aloud.')
  : way === 'typed' ? tr('Press a line to write it in your message.') : tr('Press a line to say it.')

/** The first things to be able to say, one group open at a time. Each line can be
 * heard, and with `onWrite` it can be pressed to answer with it. */
export function FirstWords({ phrases, language, varietyId, onWrite }: {
  phrases: LocalPhrases
  language: LanguageInfo
  varietyId: string
  onWrite?: (phrase: Phrase) => void
}) {
  const tr = useI18n()
  const together = useId()
  return <SpokenHere language={language.code} variety={varietyId}><div className="first-words">
    {phrases.groups.map((group, index) => <details key={group.id} name={together} open={index === 0}>
      <summary><Glyph name="onward" />{tr(group.label)}</summary>
      <ul>{group.phrases.map(phrase => <Line key={phrase.id} phrase={phrase} language={language} onWrite={onWrite} />)}</ul>
    </details>)}
  </div></SpokenHere>
}

/** Whatever is read aloud in here is read in this language, whichever one the app is on. */
export function SpokenHere({ language, variety, children }: { language: string; variety: string; children: ReactNode }) {
  const scope = useReadingScope()
  const here = useMemo(() => scope && { ...scope, language, variety }, [scope, language, variety])
  return <ReadingScopeContext value={here}>{children}</ReadingScopeContext>
}

function Line({ phrase, language, onWrite }: { phrase: Phrase; language: LanguageInfo; onWrite?: (phrase: Phrase) => void }) {
  const tr = useI18n()
  const { text, romanized, meaning } = phrase
  const words = <>
    <strong lang={language.languageTag} dir={language.direction}>{text}</strong>
    {romanized && <span className="phrase-sound" dir="ltr">{romanized}</span>}
    <span className="world-note">{tr(meaning)}</span>
  </>
  return <li>
    <Listen text={aloud(text)} />
    {onWrite ? <button type="button" className="phrase" title={tr('Use this line')} onClick={() => onWrite(phrase)}>{words}</button> : <div className="phrase">{words}</div>}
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
