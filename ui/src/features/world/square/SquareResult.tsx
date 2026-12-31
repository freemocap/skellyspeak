import { useMemo } from 'react'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { useI18n } from '../../../components/localization/i18n'
import { HelpSwitches } from '../../../components/reading/HelpSwitches'
import type { MessagePlay } from '../../../components/reading/MessageTools'
import type { SquareCallView, SquarePersonView, SquareResultView, SquareRoundView } from '../../../generated/contracts'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { passerBy } from '../art/passers-by'
import { Coins } from '../Counters'
import { focused } from '../focused'
import type { Room } from '../gym/room'
import { Score } from '../gym/Score'
import { LineList } from '../lines/LineList'
import type { AboutOf } from '../lines/useAbout'
import { useFew } from '../lines/useFew'
import { Glyph, PixelArt } from '../PixelArt'

/** What a round came to: how many were found with the first press, what it paid, and what was said, with the one who was meant. That
 * somebody was found says nothing by itself, because everybody is in the end. Those for whom somebody else was pressed come first,
 * because they are worth another look. */
export function SquareResult({ result: { square, calls: all, atOnce, early, coins, record }, round: { people, varietyId }, calls, about, language, help, voice, fault, onAgain, onChoose }: {
  result: SquareResultView
  round: SquareRoundView
  /** Everything that was said in it, and how many others were pressed for each. */
  calls: readonly (SquareCallView & { misses: number })[]
  about: AboutOf
  language: LanguageInfo
  help: Room['help']
  voice: (call: SquareCallView) => MessagePlay
  /** Why one of them could not be heard again. */
  fault: unknown
  onAgain: () => void
  /** Back to where it is chosen how hard it is. */
  onChoose: () => void
}) {
  const tr = useI18n()
  const { best } = square
  const lines = calls.map(call => ({ ...call, varietyId })).sort((one, other) => other.misses - one.misses || one.nth - other.nth), few = useFew(lines)
  return <div className="gym-board"><section className="world-frame gym-result square-result" aria-label={tr('Round')}>
    <div className="gym-came-to">
      <div>
        <h2 className="world-heading">{tr('{count} found at once', { count: atOnce })}</h2>
        <p className="world-note square-best">
          {early > 0 && <span>{tr('{count} before the last word', { count: early })}</span>}
          {best !== null && <span>{record ? tr('New record {count}', { count: best }) : tr('Best {count}', { count: best })}<Glyph name="coin" scale={1} /></span>}
        </p>
      </div>
      <Score score={all > 0 ? Math.round(atOnce * 100 / all) : 0} best={null} of={[atOnce, all]} />
      <Coins amount={coins} signed />
    </div>
    <div className="gym-ahead one-row"><strong>{tr('What they said')}</strong><HelpSwitches {...help} /></div>
    <LineList label={tr('What they said')} {...few} about={about} shown={help.shown} language={language} voice={voice} lead={({ person, misses }) => <Meant person={people[person]} misses={misses} />} />
    {fault != null && <ErrorNotice as="p" error={fault}>{errorMessage(fault)}</ErrorNotice>}
    <footer>
      <button type="button" className="world-button primary" onClick={onAgain} ref={focused}>{tr('Another round')}</button>
      <button type="button" className="world-button" onClick={onChoose}>{tr('Difficulty')}</button>
    </footer>
  </section></div>
}

/** Whoever was meant, and in the color of the frame whether they were found at once. */
function Meant({ person, misses }: { person: SquarePersonView; misses: number }) {
  const tr = useI18n(), art = useMemo(() => passerBy(person), [person])
  return <span className="square-meant" data-misses={misses > 0 ? '' : undefined} role="img" aria-label={misses > 0 ? tr('Not that') : tr('Right at once')}><PixelArt art={art} scale={0.75} /></span>
}
