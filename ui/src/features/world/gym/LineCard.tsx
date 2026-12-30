import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ToolbarIcon } from '../../../components/controls/ToolbarIcon'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { useI18n } from '../../../components/localization/i18n'
import { ReadingScopeContext, type ReadingScope } from '../../../components/reading/ReadingContext'
import { SavedGlossText } from '../../../components/reading/SavedGlossText'
import { UnannotatedText } from '../../../components/reading/UnannotatedText'
import type { GlossSegment, GymLineView, GymOutcome } from '../../../generated/contracts'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { Glyph } from '../PixelArt'
import { Portrait } from '../Portrait'
import type { Scene } from './round'
import type { About } from './useBar'

/** A line as it stands on the card: its words, and what is between them. */
function piecesOf({ text, words }: GymLineView): { text: string; start: number; word: number | null }[] {
  const pieces: { text: string; start: number; word: number | null }[] = []
  let at = 0
  words.forEach(({ start, end }, word) => {
    if (start > at) pieces.push({ text: text.slice(at, start), start: at, word: null })
    pieces.push({ text: text.slice(start, end), start, word })
    at = end
  })
  if (at < text.length) pieces.push({ text: text.slice(at), start: at, word: null })
  return pieces
}

/** The notes on the words within one piece, counted from its beginning. */
const within = (segments: readonly GlossSegment[], start: number, end: number): GlossSegment[] =>
  segments.filter(segment => segment.start >= start && segment.end <= end).map(segment => ({ ...segment, start: segment.start - start, end: segment.end - start }))

/** The line that is being lifted, with the face of whoever has said it and what it means. Its words are the app's own words,
 * so each of them opens. One that is covered comes to light when it is pressed, and that costs nothing. */
export function LineCard({ scene, about, scope, language, letters, speaking, onOpen, onThrowOut, onAskAgain, children }: {
  scene: Scene
  about: About | undefined
  scope: ReadingScope
  language: LanguageInfo
  /** How it is read is written under it, for whoever does not know its letters. */
  letters: boolean
  speaking: boolean
  /** Which of the covered words have been opened. */
  onOpen: (open: ReadonlySet<number>) => void
  onThrowOut: () => void
  onAskAgain: () => void
  /** What came of it, at the end of the card. */
  children?: ReactNode
}) {
  const tr = useI18n()
  const { line, set, nth, turn, covered, outcomes, unheard } = scene
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set())
  // A line that comes up again is covered again.
  useEffect(() => { setOpen(new Set()) }, [line.itemId, set])
  useEffect(() => onOpen(open), [open, onOpen])
  const pieces = useMemo(() => piecesOf(line), [line])
  const own = useMemo(() => ({ ...scope, variety: line.varietyId }), [scope, line.varietyId])
  // Once it is one's own turn no longer, all of it can be read.
  const hidden = (word: number) => turn === 'learner' && covered.has(word) && !open.has(word)
  const reads = letters ? (about?.segments ?? []).map(({ romanization, pronunciation }) => romanization ?? pronunciation).filter(Boolean).join(' ') : ''
  const whole = !line.words.some((_, word) => hidden(word))
  const name = line.who && (line.who.romanizedName ?? line.who.name)
  return <article className="gym-card" aria-label={name ? tr('{name} from {place}', { name, place: line.who!.town }) : tr('Line {number}', { number: nth + 1 })}>
    {line.who ? <Portrait look={line.who.look} id={line.who.npcId} speaking={speaking} close scale={2} /> : <span className="gym-nobody"><Glyph name="book" scale={4} /></span>}
    <div className="gym-words">
      <small className="gym-who">{line.who ? <><span dir="auto">{name}</span>, <span dir="auto">{line.who.town}</span></> : tr('A line for the beginning')}</small>
      <ReadingScopeContext value={own}>
        <p className="gym-line" lang={language.languageTag} dir={language.direction}>{pieces.map(({ text, start, word }) => word === null ? <span key={start}>{text}</span>
          : hidden(word) ? <button key={start} type="button" className="gym-word" data-covered="" aria-label={tr('Show word {number}', { number: word + 1 })} onClick={() => setOpen(known => new Set([...known, word]))}><span aria-hidden="true">{text}</span></button>
          : <Word key={start} text={text} start={start} whole={line.text} outcome={outcomes[word]} segments={within(about?.segments ?? [], start, start + text.length)} />)}</p>
      </ReadingScopeContext>
      {reads && whole && <small className="gym-reads" dir="ltr">{reads}</small>}
      {about?.meaning ? <p className="gym-meaning" dir="auto">{about.meaning}</p>
        : about?.failed ? <ErrorNotice as="p" error={about.failed} dismissible={false} onRetry={async () => onAskAgain()}>{errorMessage(about.failed)}</ErrorNotice>
        : <p className="gym-meaning" data-waiting="" aria-hidden="true">…</p>}
      {unheard !== null && <p className="gym-unheard" role="status">{unheard.trim() ? <>{tr('Heard:')} <q lang={language.languageTag} dir={language.direction}>{unheard}</q></> : tr('Not heard. Say it again.')}</p>}
    </div>
    <div className="gym-card-end">{children}<ThrowOut onPress={onThrowOut} /></div>
  </article>
}

/** For a line that somebody does not want to see again, here or in what a round came to. */
export function ThrowOut({ onPress }: { onPress: () => void }) {
  const tr = useI18n()
  return <button type="button" className="world-button icon gym-throw-out" aria-label={tr('Never this line again')} title={tr('Never this line again')} onClick={onPress}><ToolbarIcon name="trash" size={16} /></button>
}

function Word({ text, start, whole, outcome, segments }: { text: string; start: number; whole: string; outcome: GymOutcome | undefined; segments: GlossSegment[] }) {
  return <span className="gym-word" data-outcome={outcome}>
    {segments.length > 0 ? <SavedGlossText text={text} segments={segments} showAids={false} glance /> : <UnannotatedText inline source={{ text: whole, start }} text={text} />}
  </span>
}
