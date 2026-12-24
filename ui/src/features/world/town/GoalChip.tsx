import { useI18n } from '../../../components/localization/i18n'
import type { NextStep } from '../../../domain/world/next-step'
import type { VillageView } from '../../../generated/contracts'
import type { GlyphName } from '../art/glyphs'
import { Glyph } from '../PixelArt'
import { calledIn } from '../residents'
import type { Target } from './engine'

/** What to do next, under the row at the top. Pressing it walks there. */
export function GoalChip({ step, village, onGo }: { step: NextStep; village: VillageView; onGo: (target: Target) => void }) {
  const tr = useI18n()
  const chip = (glyph: GlyphName, text: string, target: Target, ready = false) =>
    <button type="button" className="world-button town-goal" data-ready={ready ? '' : undefined} onClick={() => onGo(target)}><Glyph name={glyph} /><span>{text}</span></button>
  switch (step.kind) {
    case 'arrive': case 'meet': case 'talk': {
      const somebody = village.npcs.find(npc => npc.id === step.npcId)
      if (!somebody) return null
      const name = calledIn(village.languageId, somebody, tr.locale)
      const words = step.kind === 'arrive' ? tr('Say hello to {name} at the welcome center', { name })
        : step.kind === 'meet' ? tr('Say hello to {name}', { name }) : tr('Talk to {name}', { name })
      return chip('call', words, { kind: 'villager', id: step.npcId }, step.kind !== 'talk')
    }
    case 'shop': return chip('bag', tr('Ask for something at the shop'), { kind: 'building', id: step.slotId }, true)
    case 'build': {
      const { slotId, tierName, short } = step.goal
      return chip('hammer', short === 0 ? tr('You can build: {place}', { place: tr(tierName) }) : tr('{count} more coins for: {place}', { count: short, place: tr(tierName) }), { kind: 'building', id: slotId }, short === 0)
    }
  }
}
