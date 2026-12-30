import type { SkellyNetEdgeView, SkellyNetNodeView, SkellyNetNearMissView } from '../../src/generated/contracts'
import type { Net } from '../../src/features/world/board/net'

/// Test fixture only: hubs along the equator, where one degree is 111 km, and what links them.

/** A hub by its name, which is also the id of its village. Its place on the map is called `at-` and that. */
export const hubAt = (name: string, lon: number, more: Partial<SkellyNetNodeView> = {}): SkellyNetNodeView => ({
  villageId: name, placeId: `at-${name}`, name, lat: 0, lon, languageId: 'spanish', varietyId: '', peopleK: null, rank: 1, upgradeCost: 60, feederCount: 0, synergyPct: 0,
  radiusKm: 150, maxLinkKm: 400, clusterId: '', hops: 0, reachKm: 180, next: null, range: null, ...more,
})
export const linkOf = (villageA: string, villageB: string, distanceKm: number, kind = 'road'): SkellyNetEdgeView => ({ id: `${kind}:${villageA}:${villageB}`, villageA, villageB, kind, distanceKm, feeder: false, cableKind: null })
export const netOf = (nodes: SkellyNetNodeView[], edges: SkellyNetEdgeView[] = [], nearestMiss: SkellyNetNearMissView[] = []): Net =>
  ({ heartbeatLevel: 1, heartbeatUpgradeCost: 90, activeVillageId: null, componentCount: 1, nodes, edges: edges as Net['edges'], clusters: [], cableOffers: [], nearestMiss })
