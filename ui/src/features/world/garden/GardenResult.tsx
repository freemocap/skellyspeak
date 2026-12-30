import { useI18n } from '../../../components/localization/i18n'
import { HelpSwitches } from '../../../components/reading/HelpSwitches'
import type { MessagePlay } from '../../../components/reading/MessageTools'
import type { GardenPlantView, GardenResultView, GardenRoundView } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { Coins } from '../Counters'
import { focused } from '../focused'
import type { Room } from '../gym/room'
import { Score } from '../gym/Score'
import { LineList } from '../lines/LineList'
import type { AboutOf } from '../lines/useAbout'
import { useFew } from '../lines/useFew'
import { Steps } from './PlantCard'

/** So many words there are at once where they stand beside the garden. */
const BESIDE = 7

/** What a round in the garden came to: who was freed, and what has become of every word. Those that were not known come first, because
 * they are worth another look. */
export function GardenResult({ result: { score, freed, chain, coins, record, plants }, eaten, round, about, language, help, voice, onAgain, onHall }: {
  result: GardenResultView
  /** What beetles have eaten from: nobody knew those in time. */
  eaten: readonly number[]
  round: GardenRoundView
  about: AboutOf
  language: LanguageInfo
  help: Room['help']
  voice: (plant: GardenPlantView) => MessagePlay
  onAgain: () => void
  onHall: () => void
}) {
  const tr = useI18n(), waters = round.game === 'watering'
  const words = round.plants.flatMap(plant => { const came = plants.find(({ id }) => id === plant.id), lost = eaten.includes(plant.id); return came && (came.right + came.wrong > 0 || lost) ? [{ ...plant, meaning: plant.gloss, came, missed: came.wrong + (lost ? 2 : 0) }] : [] }).sort((one, other) => other.missed - one.missed || one.came.right - other.came.right)
  const few = useFew(words, BESIDE)
  /** How many were right of all that were called, said or eaten. */
  const right = plants.reduce((sum, one) => sum + one.right, 0), all = plants.reduce((sum, one) => sum + one.right + one.wrong, eaten.length)
  return <div className="gym-board"><section className="world-frame gym-result" aria-label={tr('Round')}>
    <div className="gym-came-to">
      <div>
        <h2 className="world-heading">{waters ? tr('All watered') : tr('{count} freed', { count: freed })}</h2>
        {record ? <p className="world-note">{tr('New record')}</p> : !waters && chain > 1 && <p className="world-note">{tr('{count} in a row', { count: chain })}</p>}
      </div>
      <Score score={score} best={null} of={all > 0 ? [right, all] : undefined} />
      <Coins amount={coins} signed />
    </div>
    <div className="gym-ahead one-row"><strong>{tr('Your words')}</strong><HelpSwitches {...help} /></div>
    <LineList label={tr('Your words')} {...few} about={about} shown={help.shown} language={language} voice={voice}>
      {({ came }) => <><Steps step={came.step} grew={came.grew} /></>}
    </LineList>
    <footer>
      <button type="button" className="world-button primary" onClick={onAgain} ref={focused}>{tr(waters ? 'Another round' : 'Another night')}</button>
      <button type="button" className="world-button" onClick={onHall}>{tr('Something else')}</button>
    </footer>
  </section></div>
}
