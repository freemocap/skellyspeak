import { useI18n } from '../../../components/localization/i18n'
import type { VillageView } from '../../../generated/contracts'
import { Meter } from '../Counters'
import { Glyph } from '../PixelArt'

/** A place the village is still too small for: how far off that is, and what brings it closer. */
export function Locked({ village, needs, perLevel }: { village: VillageView; needs: number; perLevel: number }) {
  const tr = useI18n()
  const total = (needs - 1) * perLevel
  return <div className="build-short">
    <p className="build-locked"><Glyph name="lock" />{tr('Opens at village level {level}', { level: needs })}</p>
    <Meter share={village.townXp / total} />
    <span className="world-note">{tr('{village} is at level {now}, with {done} of the {total} points it takes.', { village: village.name, now: village.townLevel, done: village.townXp, total })}</span>
    <span className="world-note">{tr('Talking, buying and building all raise the village level.')}</span>
  </div>
}
