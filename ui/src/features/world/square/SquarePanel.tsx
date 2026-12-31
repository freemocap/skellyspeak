import { useMemo, useState } from 'react'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { Resizable } from '../../../components/layout/Resizable'
import { useI18n } from '../../../components/localization/i18n'
import { HelpSwitches } from '../../../components/reading/HelpSwitches'
import { readingWords } from '../../../domain/reading/word-boundaries'
import type { GymWord, SquareCallView } from '../../../generated/contracts'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { SpeedChoice } from '../gym/GymChoices'
import type { Room } from '../gym/room'
import { LineRow } from '../lines/Line'
import type { AboutOf } from '../lines/useAbout'
import { Glyph } from '../PixelArt'

/** Under the picture: what was said last, with its words covered as long as they are only to be heard, and everything that helps. */
export function SquarePanel({ call, reads, calls, about, language, varietyId, help, speaking, words, fault, onWords, onPeek, onAgain }: {
  /** What was said last. */
  call: SquareCallView | null
  /** It is there to read. */
  reads: boolean
  /** Everything that is said in the round. */
  calls: readonly SquareCallView[]
  about: AboutOf
  language: LanguageInfo
  varietyId: string
  help: Room['help']
  speaking: boolean
  /** Somebody wants to read everything that is said. */
  words: boolean
  /** Why somebody could not be heard. */
  fault: unknown
  onWords: () => void
  /** Somebody looks at a word that is covered. */
  onPeek: () => void
  onAgain: () => void
}) {
  const tr = useI18n(), { shown, letters } = help
  /** What can stand under a line is about as long as the line itself, once for what it means and once for how it is read. */
  const under = letters ? 2 : 1
  return <Resizable id="square" label={tr('Resize panel')} min={104} className="gym-panel square-panel world-frame">
    {fault != null && <ErrorNotice as="p" error={fault}>{errorMessage(fault)}</ErrorNotice>}
    <div className="square-said" role={reads ? 'status' : undefined}>
      {/* The longest line has its room from the beginning on, with all that stands under it, so that nothing moves when one can be read. */}
      {calls.map(({ nth, text }) => <span key={nth} className="square-room line-words" aria-hidden="true"><span className="answer-text" lang={language.languageTag} dir={language.direction}>{text}</span><small>{Array.from({ length: under }, () => text).join(' ')}</small></span>)}
      {call && <Said key={call.nth} text={call.text} reads={reads} about={about} language={language} varietyId={varietyId} shown={shown} onPeek={onPeek} />}
    </div>
    <div className="square-keys one-row">
      <button type="button" className="world-button square-again" data-speaking={speaking ? '' : undefined} disabled={!call} title={tr('Hear it again')} aria-label={tr('Hear it again')} onClick={onAgain}><Glyph name="voice" /><span>{tr('Hear it again')}</span></button>
      <button type="button" className="world-button" aria-pressed={words} onClick={onWords}><Glyph name="book" /><span>{tr('Words')}</span></button>
      {/* It has its place also while there is nothing to read, so that nothing moves aside for it. */}
      <span className="square-help" aria-hidden={!(call && reads)} inert={!(call && reads)}><HelpSwitches {...help} /></span>
      <span className="gym-gap" />
      <SpeedChoice languageId={language.code} />
    </div>
  </Resizable>
}

/** One line. Each of its words can be uncovered by itself, for whoever has missed only that one. */
function Said({ text, reads, about, language, varietyId, shown, onPeek }: { text: string; reads: boolean; shown: Room['help']['shown'] } & Pick<Parameters<typeof SquarePanel>[0], 'about' | 'language' | 'varietyId' | 'onPeek'>) {
  const tr = useI18n(), [opened, setOpened] = useState<ReadonlySet<number>>(() => new Set())
  const words = useMemo(() => readingWords(text, language.languageTag).filter(({ word }) => word).map(({ start, end }): GymWord => ({ start, end })), [text, language.languageTag]), line = { text, varietyId, words }
  return <LineRow line={line} about={reads ? about(line) : undefined} shown={shown} language={language} voice={null}
    covered={reads ? undefined : word => !opened.has(word)} onUncover={word => { setOpened(known => new Set([...known, word])); onPeek() }} uncovers={tr('Show it')} />
}
