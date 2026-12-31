import type { LineAbout, Shown } from '../../domain/conversation/answer-ways'
import { ToolbarIcon } from '../controls/ToolbarIcon'
import { useI18n } from '../localization/i18n'
import { TargetText } from './TargetText'
import type { MessagePlay } from './MessageTools'
import { useReadAloud } from './useReadAloud'

/** A line for the learner to say, in a row among others: it can be heard, each of its words opens like any other word, and
 * how it is read and what it means stand beside it as far as they are wanted. By itself it is a message (MessageToSay.tsx). */
export function LineToSay({ text, aloud = text, voice, about, shown, lang, dir }: {
  text: string
  /** What is said of it, where that is not all of it. */
  aloud?: string
  /** Who says it, where that is not the voice for reading aloud. None where nothing may be heard. */
  voice?: MessagePlay | null
  about?: LineAbout
  shown: Shown
  lang?: string
  dir?: 'ltr' | 'rtl'
}) {
  const romanized = shown.sounds && about?.romanized ? about.romanized : null
  const meaning = shown.meanings && about?.meaning ? about.meaning : null
  return <span className="line-to-say">
    {voice === undefined ? <ReadLine text={aloud} /> : voice && <HearLine text={aloud} voice={voice} />}
    <span className="line-words">
      <span className="answer-text" lang={lang} dir={dir}><TargetText text={text} /></span>
      {(romanized || meaning) && <span className="line-aids">
        {romanized && <small className="line-roman" dir="auto">{romanized}</small>}
        {meaning && <small className="line-meaning" dir="auto">{meaning}</small>}
      </span>}
    </span>
  </span>
}

/** Says a line aloud, to say it after. It is left out where nothing can be read aloud. */
function ReadLine({ text }: { text: string }) {
  const voice = useReadAloud(text)
  return voice && <HearLine text={text} voice={voice} />
}

function HearLine({ text, voice }: { text: string; voice: MessagePlay }) {
  const tr = useI18n()
  return <button type="button" className="hear-line" aria-pressed={voice.playing} disabled={voice.disabled} aria-label={voice.playing ? tr('Stop reading') : tr('Read aloud: {text}', { text })} title={voice.playing ? tr('Stop reading') : tr('Listen to it')}
    onClick={event => { event.stopPropagation(); voice.onToggle() }}><ToolbarIcon name={voice.playing ? 'stop' : 'voice'} size={16} /></button>
}
