import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { ToolbarIcon } from '../../../../components/controls/ToolbarIcon'
import { useI18n } from '../../../../components/localization/i18n'
import type { AnswerLinesView } from '../../../../domain/conversation/answer-lines'
import type { AnswerWay, StarterGreeting } from '../../../../generated/contracts'
import { HelpStatus } from '../HelpRequest'
import { ComposerInput } from '../ComposerInput'
import { AnswerKey, type WaysPay } from './AnswerKey'
import { AnswerPanel, SendPad } from './AnswerPanel'
import { BuildLine } from './BuildLine'
import { PickLines, type Script } from './PickLines'
import type { Answering } from './useAnswering'
import { useAnswerLines } from './useAnswerLines'

type Voice = Omit<ComponentProps<typeof ComposerInput>, 'beside' | 'after' | 'offered' | 'onSendUnsaid'>

/** The next message, made in whichever way is in use: said, written, put together or picked. */
export function AnswerComposer({ answering, message, greeting, script, easy, pays, busy, active, voice, beside }: {
  answering: Pick<Answering, 'way' | 'here' | 'saying' | 'offered' | 'choose' | 'sendUnsaid' | 'pick' | 'puzzle' | 'build'>
  /** The partner's message that is answered, once there is one, and the lines that came with it. */
  message: { id: string; lines: AnswerLinesView | undefined } | null
  /** What can be said to begin with, while nobody has said anything. */
  greeting: StarterGreeting | null
  script: Script
  /** The very first level: everything says what it means, and every word is in its right form. */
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
  const { way, here, saying } = answering
  const [explained, setExplained] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const chose = useRef(false)
  const wanted = useAnswerLines(way, busy ? null : message?.id ?? null, message?.lines, active)
  const waiting = voice.recording || voice.transcribing || voice.starting === true
  const choose = (next: AnswerWay) => { chose.current = next === 'typed'; answering.choose(next) }
  // Whoever goes over to writing wants to write. Whoever comes back to it has not asked for the keyboard.
  useEffect(() => { if (way === 'typed' && chose.current) field.current?.focus({ preventScroll: true }); chose.current = false }, [way])
  const key = <AnswerKey here={{ ...here, way }} saying={saying} pays={pays} disabled={waiting} onChoose={choose} />

  if (way === 'said') return <ComposerInput {...voice} beside={beside} after={key} offered={answering.offered} onSendUnsaid={answering.sendUnsaid} />
  const label = tr('Message')
  if (way === 'typed') {
    const { input, onInput, onSend, available, sending, targetLanguageName, targetLanguageTag } = voice
    const canSend = available && !sending && !waiting && input.trim().length > 0
    return <AnswerPanel way="typed" label={label} controls={<>{beside}{key}</>}>
      <form className="answer-row" onSubmit={event => { event.preventDefault(); if (canSend) onSend(input) }}>
        <textarea ref={field} rows={2} aria-label={label} title={tr('Shift+Enter: new line')} className="field composer-input voice-text" value={input} disabled={!available}
          placeholder={targetLanguageName ? tr('Write in {value0}…', { value0: targetLanguageName }) : tr('Write…')} lang={targetLanguageTag} dir="auto" enterKeyHint="send" autoCorrect="off" spellCheck={false}
          onChange={event => onInput(event.target.value)} onKeyDown={event => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
            event.preventDefault(); event.currentTarget.form?.requestSubmit()
          }} />
        <SendPad submit label={tr('Send')} disabled={!canSend} />
      </form>
    </AnswerPanel>
  }
  const lines = message?.lines, meanings = easy || explained, there = wanted.state === 'there' && message !== null
  const lane = way === 'picked' ? lines?.picked : lines?.built
  return <AnswerPanel way={way} label={label} controls={<>
    {beside}
    {there && !easy && <button type="button" className="voice-mini voice-mini-icon" aria-pressed={explained} aria-label={tr('What they mean')} title={tr('What they mean')} onClick={() => setExplained(!explained)}><ToolbarIcon name="translate" size={15} /></button>}
    {key}
  </>}>
    {there && way === 'picked' && lines?.picked.lines && <PickLines key={message.id} lines={lines.picked.lines.lines} script={script} meanings={meanings} disabled={!voice.available || busy} onPick={answering.pick} onMiss={answering.puzzle} />}
    {there && way === 'built' && lines?.built.lines && <BuildLine key={message.id} lines={lines.built.lines} seed={message.id} script={script} easy={easy} meanings={meanings} disabled={!voice.available || busy} onSend={answering.build} />}
    {!there && <div className="answer-wait" data-idle={wanted.state === 'nothing' || undefined}>
      {busy ? null : wanted.state === 'nothing' ? <>
        {greeting && <PickLines lines={[{ ...greeting, meaning: '', answers: true, instead: null }]} script={script} meanings={false} disabled={!voice.available} onPick={answering.pick} onMiss={answering.puzzle} />}
        <p>{tr('As soon as they have said something, there will be something to answer here.')}</p>
      </>
        : <HelpStatus lane={{ state: wanted.state === 'failed' ? 'failed' : lane?.state ?? null, error: wanted.error }} pending={wanted.state === 'coming' && lane?.state !== 'held'}
          label={tr('Writing your lines…')} subject={tr('No lines came')} onRetry={wanted.again} />}
    </div>}
  </AnswerPanel>
}
