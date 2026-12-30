import type { useI18n } from '../../../components/localization/i18n'
import { translatedName } from '../../../domain/localization'
import type { SkellyNetNearMissView, SkellyNetNodeView as Worked } from '../../../generated/contracts'
import type { SkellyNetNodeView, SkellyNetSnapshot } from '../../../state/world/board'
import type { GlyphName } from '../art/glyphs'

/// What the network says about itself: what the next step of a town brings, and which town is still out of reach.

/** A hub with what the core works out about its reach. Only a network that is read for a screen has it. */
export type NetNode = SkellyNetNodeView & Partial<Pick<Worked, 'reachKm' | 'next'>>
export type Net = Omit<SkellyNetSnapshot, 'nodes'> & { nodes: NetNode[]; nearestMiss?: readonly SkellyNetNearMissView[] }
export type NearMiss = SkellyNetNearMissView

type Say = ReturnType<typeof useI18n>

/** What a hub is called with each rank. */
export const RANKS = ['Post office', 'Relay', 'Exchange', 'Grand hub'] as const
/** How many towns are named in one line. More of them are only counted. */
const NAMED = 3

/** Towns by the names that readers know them by. */
export function townNames(tr: Say, names: readonly string[]): string {
  const known = names.map(name => translatedName(tr.locale, name)), more = known.length - NAMED
  return new Intl.ListFormat(tr.browserLocale, { type: more > 0 ? 'unit' : 'conjunction' }).format(more > 0 ? [...known.slice(0, NAMED), `+${tr.number(more)}`] : known)
}

/** The closest town that a hub does not reach. */
export const missOf = (network: Net | null, villageId: string): NearMiss | null => network?.nearestMiss?.find(miss => miss.villageId === villageId) ?? null

/** The towns that a hub is linked to, the nearest first. A border that nobody has bridged is no link. */
export function linkedTo(network: Net, villageId: string): { node: NetNode; km: number }[] {
  return network.edges.flatMap(({ villageA, villageB, kind, distanceKm: km }) => {
    const other = kind === 'border' ? null : villageA === villageId ? villageB : villageB === villageId ? villageA : null
    const node = network.nodes.find(node => node.villageId === other)
    return node ? [{ node, km }] : []
  }).sort((one, other) => one.km - other.km)
}

/** One thing that an upgrade brings, with its sign. */
export interface Gain { sign: GlyphName; text: string }

/** What a town gets with its next rank. The links of the largest ones cannot get any longer. */
export function rankGains(tr: Say, { next, reachKm = 0, maxLinkKm }: NetNode): Gain[] {
  if (!next) return []
  const { maxLinkKm: km, links, uncovers: count } = next, land = next.reachKm - reachKm
  const gains: Gain[] = []
  if (km > maxLinkKm) gains.push({ sign: 'strand', text: links.length > 0 ? tr('Links reach {km} km: {towns}', { km, towns: townNames(tr, links) }) : tr('Links reach {km} km', { km }) })
  if (land > 0) gains.push({ sign: 'bloom', text: count > 0 ? tr('Frees {km} km more land, {count} new places', { km: land, count }) : tr('Frees {km} km more land', { km: land }) })
  return gains
}

/** What the level after this one adds to a day; see `tier_caps_with_heartbeat` in native/src/world/board/cadence.rs. */
export const beatGains = (tr: Say, level: number, translators: boolean): Gain[] => level !== 2 ? [{ sign: 'said', text: tr('Neighbors write one more reply a day') }] : [
  { sign: 'said', text: tr('Neighbors write one more post and reply a day') },
  ...(translators ? [{ sign: 'tongues', text: tr('Each translator translates one more post a day') } as const] : []),
]
