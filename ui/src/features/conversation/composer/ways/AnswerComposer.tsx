import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { ToolbarIcon } from '../../../../components/controls/ToolbarIcon'
import { useI18n } from '../../../../components/localization/i18n'
import type { AnswerLinesView } from '../../../../domain/conversation/answer-lines'
import type { StarterGreeting } from '../../../../generated/contracts'
import { HelpStatus } from '../HelpRequest'
import { ComposerInput } from '../ComposerInput'
import { AnswerPanel, SendPad } from './AnswerPanel'
import type { WaysPay } from './AnswerSwitch'
import { BuildLine } from './BuildLine'
import { PickLines, type Script } from './PickLines'
import type { Answering } from './useAnswering'
import { useAnswerLines } from './useAnswerLines'

type Voice = Omit<ComponentProps<typeof ComposerInput>, 'beside' | 'offered' | 'onSendUnsaid' | 'pay'>

/** The next message, made in whichever way is in use: said, written, put together or picked. */
export function AnswerComposer({ answering, message, greeting, script, easy, pays, busy, active, voice, beside }: {
  answering: Pick<Answering, 'way' | 'offered' | 'sendUnsaid' | 'pick' | 'puzzle' | 'build'>
  /** The partner's message that is answered, once there is one, and the lines that came with it. */
  message: { id: string; lines: AnswerLinesView | undefined } | null
  /** What can be said to begin with, while nobody has said anything. */
  greeting: StarterGreeting | null
  script: Script
  /** The very first level: everything says what it means. */
  easy: boolean
  pays: WaysPay | null
  /** Something is on its way to the partner. */
  busy: boolean
  /** It is on the screen, so that lines are worth asking for. */
  active: boolean
  voice: Voice
  beside?: ReactNode
}) {
  const tr = useI18n()
  const { way } = answering
  const [explained, setExplained] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const was = useRef(way)
  const wanted = useAnswerLines(way, busy ? null : message?.id ?? null, message?.lines, active)
  const waiting = voice.recording || voice.transcribing || voice.starting === true
  // Whoever goes over to writing wants to write. Whoever comes back to it has not asked for the keyboard.
  useEffect(() => { if (way === 'typed' && was.current !== way) field.current?.focus({ preventScroll: true }); was.current = way }, [way])
  const pay = pays?.draw(pays.coins[way])

  if (way === 'said') return <ComposerInput {...voice} beside={beside} pay={pay} offered={answering.offered} onSendUnsaid={answering.sendUnsaid} />
  const label = tr('Message')
  if (way === 'typed') {
    const { input, onInput, onSend, available, sending, targetLanguageName, targetLanguageTag } = voice
    const canSend = available && !sending && !waiting && input.trim().length > 0
    return <AnswerPanel way="typed" label={label} controls={beside}>
      <form className="answer-row" onSubmit={event => { event.preventDefault(); if (canSend) onSend(input) }}>
        <textarea ref={field} rows={2} aria-label={label} title={tr('Shift+Enter: new line')} className="field composer-input voice-text" value={input} disabled={!available}
          placeholder={targetLanguageName ? tr('Write in {value0}…', { value0: targetLanguageName }) : tr('Write…')} lang={targetLanguageTag} dir="auto" enterKeyHint="send" autoCorrect="off" spellCheck={false}
          onChange={event => onInput(event.target.value)} onKeyDown={event => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
            event.preventDefault(); event.currentTarget.form?.requestSubmit()
          }} />
        <SendPad submit label={tr('Send')} pay={pay} disabled={!canSend} />
      </form>
    </AnswerPanel>
  }
  const lines = message?.lines, meanings = easy || explained, there = wanted.state === 'there' && message !== null
  const lane = way === 'picked' ? lines?.picked : lines?.built
  const status = <HelpStatus lane={{ state: wanted.state === 'failed' ? 'failed' : lane?.state ?? null, error: wanted.error }} pending={wanted.state === 'coming' && lane?.state !== 'held'}
    label={way === 'built' ? tr('Choosing your words…') : tr('Writing your lines…')} subject={way === 'built' ? tr('No words came') : tr('No lines came')} onRetry={wanted.again} />
  const explain = there && !easy && <button type="button" className="voice-mini answer-explain" aria-pressed={explained} title={tr('What they mean')} onClick={() => setExplained(!explained)}><ToolbarIcon name="translate" size={15} /><span>{tr('What they mean')}</span></button>
  return <AnswerPanel way={way} label={label} controls={(beside || explain) && <>{beside}{explain}</>}>
    {there && way === 'picked' && lines?.picked.lines && <PickLines key={message.id} lines={lines.picked.lines.lines} script={script} meanings={meanings} disabled={!voice.available || busy} onPick={answering.pick} onMiss={answering.puzzle} />}
    {/* A line belongs to the words it was begun with. Their forms can still come. */}
    {there && way === 'built' && lines?.built.lines && <BuildLine key={`${message.id} ${lines.built.lines.words.map(word => word.text).join(' ')}`} words={lines.built.lines} forms={wanted.forms} script={script} meanings={meanings} pay={pay} disabled={!voice.available || busy} onAgain={wanted.again} onSend={answering.build} />}
    {/* The line lies there already, and the words come under it. */}
    {!there && way === 'built' && wanted.state !== 'nothing' ? <div className="build">
      <div className="answer-row"><div className="build-line"><span className="build-hint">{tr('Press words, in the order you would say them')}</span></div><SendPad label={tr('Send this line')} pay={pay} disabled /></div>
      <div className="answer-wait">{busy ? null : status}</div>
    </div> : !there && <div className="answer-wait" data-idle={wanted.state === 'nothing' || undefined}>
      {busy ? null : wanted.state === 'nothing' ? <>
        {greeting && <PickLines lines={[{ ...greeting, meaning: '', answers: true, instead: null }]} script={script} meanings={false} disabled={!voice.available} onPick={answering.pick} onMiss={answering.puzzle} />}
        <p>{tr('As soon as they have said something, there will be something to answer here.')}</p>
      </> : status}
    </div>}
  </AnswerPanel>
}
