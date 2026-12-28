import type { LineAbout } from '../../domain/conversation/answer-ways'
import { ToolbarIcon } from '../controls/ToolbarIcon'
import { useI18n } from '../localization/i18n'
import { TargetText } from './TargetText'
import { useReadAloud } from './useReadAloud'

/** A line for the learner to say, in a row among others: it can be heard, each of its words opens like any other word, and
 * how it is read and what it means stand beside it as far as they are wanted. By itself it is a message (MessageToSay.tsx). */
export function LineToSay({ text, aloud = text, about, shown, lang, dir }: {
  text: string
  /** What is said of it, where that is not all of it. */
  aloud?: string
  about?: LineAbout
  shown: { meanings: boolean; sounds: boolean }
  lang?: string
  dir?: 'ltr' | 'rtl'
}) {
  const under = about ? [shown.sounds && about.romanized, shown.meanings && about.meaning].filter(Boolean).join(' · ') : ''
  return <span className="line-to-say">
    <HearLine text={aloud} />
    <span className="line-words">
      <span className="answer-text" lang={lang} dir={dir}><TargetText text={text} /></span>
      {under && <small dir="auto">{under}</small>}
    </span>
  </span>
}

/** Says a line aloud, to say it after. It is left out where nothing can be read aloud. */
function HearLine({ text }: { text: string }) {
  const tr = useI18n()
  const voice = useReadAloud(text)
  if (!voice) return null
  return <button type="button" className="hear-line" aria-pressed={voice.playing} aria-label={voice.playing ? tr('Stop reading') : tr('Read aloud: {text}', { text })} title={voice.playing ? tr('Stop reading') : tr('Listen to it')}
    onClick={event => { event.stopPropagation(); voice.onToggle() }}><ToolbarIcon name={voice.playing ? 'stop' : 'voice'} size={16} /></button>
}
