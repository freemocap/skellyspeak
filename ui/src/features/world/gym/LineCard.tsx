import { useCallback, useMemo, type ReactNode } from 'react'
import { ToolbarIcon } from '../../../components/controls/ToolbarIcon'
import { useI18n } from '../../../components/localization/i18n'
import type { LookingUp } from '../../../components/reading/looking-up'
import type { MessagePlay } from '../../../components/reading/MessageTools'
import type { Shown } from '../../../domain/conversation/answer-ways'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { HeardInstead } from '../lines/HeardInstead'
import { LineBlock } from '../lines/Line'
import type { About } from '../lines/useAbout'
import { Glyph } from '../PixelArt'
import { Portrait } from '../Portrait'
import type { Scene } from './round'

const nothing = () => {}

/** The line that is being lifted, as the message of whoever has said it, with everything that can be done with one. Words that are
 * covered open for a coin out of the purse of the round. */
export function LineCard({ scene, opened, about, language, shown, voice, speaking, purse, onUncover, onReads, onThrowOut, onAskAgain, children }: {
  scene: Scene
  /** Covered words that somebody has opened. */
  opened: ReadonlySet<number>
  about: About
  language: LanguageInfo
  shown: Shown
  voice: MessagePlay
  speaking: boolean
  /** So many coins are left for looking at something covered. */
  purse: number
  onUncover: (word: number) => void
  /** The card of a word is open, or closed again. */
  onReads: (open: boolean) => void
  onThrowOut: () => void
  onAskAgain: () => void
  /** What came of it, at the end of the card. */
  children?: ReactNode
}) {
  const tr = useI18n()
  const { line, nth, turn, covered, outcomes, unheard } = scene
  // Once it is one's own turn no longer, all of it can be read.
  const hidden = useMemo(() => new Set(turn === 'learner' ? [...covered].filter(word => !opened.has(word)) : []), [turn, covered, opened])
  const hides = useCallback((word: number) => hidden.has(word), [hidden])
  const lookingUp = useMemo((): LookingUp => ({ word: nothing, translation: nothing, allWords: nothing, units: nothing, reads: onReads }), [onReads])
  const name = line.who && (line.who.romanizedName ?? line.who.name)
  return <article className="gym-card" aria-label={name ? tr('{name} from {place}', { name, place: line.who!.town }) : tr('Line {number}', { number: nth + 1 })}>
    {line.who ? <Portrait look={line.who.look} id={line.who.npcId} speaking={speaking} close scale={2} /> : <span className="gym-nobody"><Glyph name="book" scale={4} /></span>}
    <div className="gym-words" data-hides={hidden.size === line.words.length ? 'all' : undefined}>
      <small className="gym-who">{line.who ? <><span dir="auto">{name}</span>, <span dir="auto">{line.who.town}</span></> : tr('A line for the beginning')}</small>
      <LineBlock line={line} about={about} shown={shown} language={language} voice={voice} lookingUp={lookingUp} onAskAgain={onAskAgain}
        covered={hides} onUncover={onUncover} uncovers={purse > 0 ? tr('Show it for 1 coin') : tr('Show it')} outcomes={outcomes}
        status={unheard !== null && <p className="gym-unheard" role="status"><HeardInstead text={unheard} language={language} varietyId={line.varietyId} /></p>}>
        {/* It stays until the line has been said, so that everybody sees what the last look has cost. */}
        {turn === 'learner' && covered.size > 0 && <span className="line-purse" title={tr('A look costs 1 coin. The rest is yours.')}><span className="sr-only">{tr('Purse')}</span><Glyph name="purse" /><b key={purse}>{tr.number(purse)}</b></span>}
        <ThrowOut onPress={onThrowOut} />
      </LineBlock>
    </div>
    {children && <div className="gym-card-end">{children}</div>}
  </article>
}

/** For a line that somebody does not want to see again, here or in what a round came to. */
export function ThrowOut({ onPress }: { onPress: () => void }) {
  const tr = useI18n()
  return <button type="button" className="message-tools-icon gym-throw-out" aria-label={tr('Never this line again')} title={tr('Never this line again')} onClick={onPress}><ToolbarIcon name="trash" size={16} /></button>
}
