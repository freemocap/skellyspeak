import { useI18n } from '../../../components/localization/i18n'
import type { MessagePlay } from '../../../components/reading/MessageTools'
import type { Shown } from '../../../domain/conversation/answer-ways'
import type { GardenPlantView } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { Coins } from '../Counters'
import { ThrowOut } from '../gym/LineCard'
import { LineBlock } from '../lines/Line'
import type { About } from '../lines/useAbout'
import { Glyph } from '../PixelArt'
import { Portrait } from '../Portrait'

export const FLOWER = 4

/** How far a word has grown, from a seed to a flower. */
export function Steps({ step, grew = false }: { step: number; grew?: boolean }) {
  const tr = useI18n()
  const says = tr('Grown {step} of {all}', { step, all: FLOWER })
  return <span className="garden-steps" role="img" aria-label={says} title={says} data-grew={grew ? '' : undefined}>{Array.from({ length: FLOWER }, (_, nth) => <i key={nth} data-on={nth < step ? '' : undefined} />)}</span>
}

/** One plant that somebody looks at: its word with everything that can be done with one, who has said it, and how it grows. */
export function PlantCard({ plant, about, shown, language, voice, coins, busy, onPick, onThrowOut, onAskAgain, onClose }: {
  plant: GardenPlantView
  about: About
  shown: Shown
  language: LanguageInfo
  voice: MessagePlay
  /** What a flower brings. */
  coins: number
  busy: boolean
  onPick: () => void
  onThrowOut: () => void
  onAskAgain: () => void
  onClose: () => void
}) {
  const tr = useI18n(), { who, step, dueInDays: days } = plant
  return <article className="garden-plant" aria-label={plant.text}>
    {who && <Portrait look={who.look} id={who.npcId} close scale={1} />}
    <LineBlock line={plant} about={about} shown={shown} language={language} voice={voice} onAskAgain={onAskAgain}><ThrowOut onPress={onThrowOut} /></LineBlock>
    <footer><Steps step={step} /><small>{step === FLOWER ? tr('In flower') : days === 0 ? tr('Can grow now') : days === 1 ? tr('Grows again tomorrow') : tr('Grows again in {count} days', { count: days })}</small>
      {step === FLOWER && <button type="button" className="world-button" disabled={busy} onClick={onPick}>{tr('Pick the flower')}<Coins amount={coins} signed small /></button>}
      <button type="button" className="world-button icon" aria-label={tr('Close')} title={tr('Close')} onClick={onClose}><Glyph name="cross" /></button></footer>
  </article>
}
