import { useEffect, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from 'react'
import { IdeasKey } from '../../../../components/controls/IdeasKey'
import { useI18n } from '../../../../components/localization/i18n'
import { useUiDirection } from '../../../../components/localization/useUiDirection'
import type { AnswerLinesView } from '../../../../domain/conversation/answer-lines'
import type { Shown } from '../../../../domain/conversation/answer-ways'
import { possible } from '../../../../domain/conversation/building'
import type { LineIdea, StarterGreeting } from '../../../../generated/contracts'
import { useLineHelpStore } from '../../../../state/settings/line-help'
import { HelpStatus } from '../HelpRequest'
import { ComposerInput } from '../ComposerInput'
import { AnswerIdeas } from './AnswerIdeas'
import { AnswerPanel, SendPad } from './AnswerPanel'
import { BuildLine } from './BuildLine'
import { Goals, IdeasShelf } from './IdeasShelf'
import { PickLines, type Script } from './PickLines'
import type { Answering } from './useAnswering'
import { useAnswerLines } from './useAnswerLines'
import { useKeptHeight } from './useKeptHeight'

type Voice = Omit<ComponentProps<typeof ComposerInput>, 'lead' | 'controls' | 'offered' | 'shown' | 'script' | 'onSendUnsaid' | 'onDropOffered'>

/** The next message, made in whichever way is in use: said, written, put together or picked. Each of them has the
 * same row of controls under it. */
export function AnswerComposer({ answering, message, greeting, script, shown, busy, active, voice, lead, controls }: {
  answering: Pick<Answering, 'way' | 'offered' | 'take' | 'sendUnsaid' | 'clear' | 'pick' | 'puzzle' | 'build'>
  /** The partner's message that is answered, once there is one, and the lines that came with it. */
  message: { id: string; lines: AnswerLinesView | undefined } | null
  /** What can be said to begin with, while nobody has said anything. */
  greeting: StarterGreeting | null
  script: Script
  /** What stands with everything that can be said. */
  shown: Shown
  /** Something is on its way to the partner. */
  busy: boolean
  /** It is on the screen, so that lines are worth asking for. */
  active: boolean
  voice: Voice
  /** What else could be said right now, with the whole answers in it that are written for the message, as long as somebody
   * wants those. It stands above whatever the answer is made with. */
  lead?: (written: ReactNode) => ReactNode
  /** The row under it, around whatever a way to answer has of its own: the words to build with bring ideas. */
  controls: (own?: ReactNode) => ReactNode
}) {
  const tr = useI18n()
  const direction = useUiDirection()
  const { way } = answering
  const field = useRef<HTMLTextAreaElement>(null)
  const was = useRef(way)
  const wanted = useAnswerLines(way === 'picked' ? 'pick' : way === 'built' ? 'build' : null, busy ? null : message?.id ?? null, message?.lines, active)
  const lines = message?.lines, there = wanted.state === 'there' && message !== null
  const { ideas: unfolded, show } = useLineHelpStore()
  const words = way === 'built' && there ? lines?.built.lines ?? null : null
  const goals = useMemo(() => words ? possible(words) : [], [words])
  /** What they are looking for the words for, as long as it is about the same message. */
  const [aim, setAim] = useState<{ about: string; goal: LineIdea } | null>(null)
  const goal = aim && aim.about === message?.id ? aim.goal : null
  const { answer, kept } = useKeptHeight(there && (way === 'built' || way === 'picked'))
  const waiting = voice.recording || voice.transcribing || voice.starting === true
  // Whoever goes over to writing wants to write. Whoever comes back to it has not asked for the keyboard.
  useEffect(() => { if (way === 'typed' && was.current !== way) field.current?.focus({ preventScroll: true }); was.current = way }, [way])

  // Whoever picks has them in front of them already, and whoever builds has ideas for the words that lie there.
  const written = unfolded && message && !busy && (way === 'said' || way === 'typed')
    ? <AnswerIdeas key={message.id} way={way} message={message} script={script} shown={shown} active={active} onTake={answering.take} /> : null
  const ideas = lead ? lead(written) : written
  const shelf = (ideas || goals.length > 0) && <IdeasShelf>{unfolded && goals.length > 0 && <Goals ideas={goals} goal={goal} onGoal={goal => setAim(goal && { about: message!.id, goal })} />}{ideas}</IdeasShelf>
  if (way === 'said') return <ComposerInput {...voice} lead={shelf} controls={controls} offered={answering.offered} shown={shown} script={script} onSendUnsaid={answering.sendUnsaid} onDropOffered={answering.clear} />
  const label = tr('Message')
  if (way === 'typed') {
    const { input, onInput, onSend, available, sending, targetLanguageName, targetLanguageTag } = voice
    const canSend = available && !sending && !waiting && input.trim().length > 0
    return <AnswerPanel way="typed" label={label} lead={shelf} controls={controls()}>
      <form className="answer-row" onSubmit={event => { event.preventDefault(); if (canSend) onSend(input) }}>
        <textarea ref={field} rows={3} aria-label={label} title={tr('Shift+Enter: new line')} className="field composer-input voice-text" value={input} disabled={!available}
          placeholder={targetLanguageName ? tr('Write in {value0}…', { value0: targetLanguageName }) : tr('Write…')} lang={targetLanguageTag} dir={input ? 'auto' : direction} enterKeyHint="send" autoCorrect="off" spellCheck={false}
          onChange={event => onInput(event.target.value)} onKeyDown={event => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
            event.preventDefault(); event.currentTarget.form?.requestSubmit()
          }} />
        <SendPad submit label={tr('Send')} disabled={!canSend} />
      </form>
    </AnswerPanel>
  }
  const lane = way === 'picked' ? lines?.picked : lines?.built
  const status = <HelpStatus lane={{ state: wanted.state === 'failed' ? 'failed' : lane?.state ?? null, error: wanted.error }} pending={wanted.state === 'coming' && lane?.state !== 'held'}
    label={way === 'built' ? tr('Choosing your words…') : tr('Writing your lines…')} subject={way === 'built' ? tr("Couldn't load the words") : tr("Couldn't load the replies")} onRetry={wanted.again} />
  const built = way === 'built'
  // They are about to say something, or what can be answered to it is on its way.
  const coming = busy || wanted.state !== 'nothing'
  return <AnswerPanel way={way} label={label} body={answer} lead={shelf} controls={controls(goals.length > 0 ? <IdeasKey open={unfolded} onToggle={() => show({ ideas: !unfolded })} /> : undefined)}>
    {there && way === 'picked' && lines?.picked.lines && <PickLines key={message.id} lines={lines.picked.lines.lines} script={script} shown={shown} disabled={!voice.available || busy} onPick={answering.pick} onMiss={answering.puzzle} />}
    {/* A line belongs to the words it was begun with. Their forms can still come. */}
    {there && built && lines?.built.lines && <BuildLine key={`${message.id} ${lines.built.lines.words.map(word => word.text).join(' ')}`} words={lines.built.lines} goal={goal} onDropGoal={() => setAim(null)} forms={wanted.forms} script={script} shown={shown} disabled={!voice.available || busy} onAgain={wanted.again} onSend={answering.build} />}
    {!there && <div className={built ? 'build' : undefined} data-coming={coming || undefined} style={coming && kept ? { '--kept-height': `${kept}px` } as CSSProperties : undefined}>
      {/* The line lies there already, and the words come under it. */}
      {built && <><div className="build-line" /><SendPad label={tr('Send this line')} disabled /></>}
      {coming && <div className="answer-wait">{busy ? null : status}</div>}
      {!coming && greeting && <PickLines lines={[{ ...greeting, meaning: '', answers: true, instead: null }]} script={script} shown={shown} disabled={!voice.available} onPick={answering.pick} onMiss={answering.puzzle} />}
    </div>}
  </AnswerPanel>
}
