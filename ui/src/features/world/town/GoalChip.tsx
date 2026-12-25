import { useI18n } from '../../../components/localization/i18n'
import type { NextStep } from '../../../domain/world/next-step'
import type { VillageView } from '../../../generated/contracts'
import type { GlyphName } from '../art/glyphs'
import { Glyph } from '../PixelArt'
import { goingOn } from '../residents'
import type { Target } from './engine'

/** What to do next, under the row at the top: what is going on with somebody, or what there are
 * coins for. Pressing it walks there. */
export function GoalChip({ step, village, onGo }: { step: NextStep; village: VillageView; onGo: (target: Target) => void }) {
  const tr = useI18n()
  const chip = (glyph: GlyphName, text: string, target: Target, ready = false) =>
    <button type="button" className="world-button town-goal" data-ready={ready ? '' : undefined} onClick={() => onGo(target)}><Glyph name={glyph} /><span>{text}</span></button>
  switch (step.kind) {
    case 'talk': {
      const somebody = village.npcs.find(npc => npc.id === step.npcId)
      return somebody ? chip(somebody.free ? 'call' : 'thorn', goingOn(village, somebody, tr), { kind: 'villager', id: step.npcId }, somebody.visits === 0 || somebody.asks) : null
    }
    case 'shop': return chip('bag', tr('Ask for something at the shop'), { kind: 'building', id: step.slotId }, true)
    case 'build': {
      const { slotId, tierName, short } = step.goal
      const place = tr(tierName)
      return chip('hammer', short > 0 ? tr('{count} more coins for: {place}', { count: short, place }) : tr('You can build: {place}', { place }), { kind: 'building', id: slotId }, short === 0)
    }
  }
}
