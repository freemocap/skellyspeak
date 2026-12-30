import { ToolbarIcon } from '../../../../components/controls/ToolbarIcon'
import { useI18n } from '../../../../components/localization/i18n'
import { LineToSay } from '../../../../components/reading/LineToSay'
import { answersIn, type AnswerLinesView } from '../../../../domain/conversation/answer-lines'
import { LINE_USES, type TakeLine } from '../../../../domain/conversation/answer-ways'
import { aloud, hasGap } from '../../../../domain/world/phrasebook'
import type { Shown } from '../../../../state/settings/line-help'
import { HelpStatus } from '../HelpRequest'
import type { Script } from './PickLines'
import { useAnswerLines } from './useAnswerLines'

/** Whole answers to what was just said, for somebody who talks or writes and would not know what to say: the lines that
 * answer among those to pick from. Each can be heard, to be said after, and the key at its end takes it for the message.
 * They are written as soon as this is on the screen, and are the same ones that wait for whoever goes over to picking. */
export function AnswerIdeas({ way, message, script, shown, active, onTake }: {
  way: 'said' | 'typed'
  /** The partner's message that they answer. */
  message: { id: string; lines: AnswerLinesView | undefined }
  script: Script
  shown: Shown
  active: boolean
  onTake: TakeLine
}) {
  const tr = useI18n()
  const wanted = useAnswerLines('pick', message.id, message.lines, active)
  const lane = message.lines?.picked, use = LINE_USES[way]
  return <ul className="answer-ideas" aria-label={tr('Suggested replies')}>
    {wanted.state !== 'there' && <li className="answer-idea-wait"><HelpStatus lane={{ state: wanted.state === 'failed' ? 'failed' : lane?.state ?? null, error: wanted.error }} pending={wanted.state === 'coming' && lane?.state !== 'held'}
      label={tr('Writing reply ideas…')} subject={tr("Couldn't load the replies")} onRetry={wanted.again} /></li>}
    {answersIn(message.lines).map(({ text, romanized, meaning }) => <li key={text} className="answer-idea">
      <LineToSay text={text} aloud={aloud(text)} about={{ romanized, meaning }} shown={shown} lang={script.lang} dir={script.dir} />
      <button type="button" className="idea-take" aria-label={tr('Say: {text}', { text })} title={tr(use.about)} onClick={() => onTake(text, !hasGap(text), { romanized, meaning })}><ToolbarIcon name={use.icon} size={16} /></button>
    </li>)}
  </ul>
}
