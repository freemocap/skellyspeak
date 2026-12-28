import type { VillageNpcView, VillageView, WorldCatalog } from '../../../generated/contracts'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { homeOf, homeOfGuest } from '../residents'

/** About how high each of the app's speech voices lies, in Hz, so that the murmur over
 * somebody's head sounds like the person who speaks once you talk. */
const PITCH: Record<string, number> = { coral: 215, sage: 196, shimmer: 232, ash: 128, echo: 116, verse: 140, ballad: 104, alloy: 168 }

export function pitchOf(catalog: WorldCatalog, village: VillageView, npc: VillageNpcView): number {
  const resident = npc.guest ? homeOfGuest(catalog, npc)?.residents.find(person => person.name === npc.displayName)
    : homeOf(catalog, village.regionId, village.languageId, village.varietyId)?.residents.find(person => person.villager === npc.templateNpcId)
  return PITCH[resident?.voice ?? 'alloy']
}

/** A few syllables under their breath, as long as what they say. */
export function murmur(voice: number, text: string): void {
  const syllables = Math.max(2, Math.min(7, Math.round([...text].length / 4)))
  for (let index = 0; index < syllables; index += 1) setTimeout(() => playEffect({ kind: 'syllable', voice }), index * 105 + Math.random() * 30)
}
