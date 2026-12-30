import { kmTo, type At } from '../../src/domain/world/land'
import type { SkellyNetCableOfferView, SkellyNetEdgeView, SkellyNetNearMissView, SkellyNetNodeView, SkellyNetSnapshot, TownRange } from '../../src/generated/contracts'
import { timesOf } from './town-range'

/// Test and preview fixtures only. SkellyNet the way native/src/world/board/network.rs works it out, from the towns
/// that the stand-in has: what a rank brings here is what the same rank brings in the app.

/** A town on the map, whether its square is cleared or not. */
export interface NetTown extends At { villageId: string; placeId: string; name: string; languageId: string; varietyId: string; /** In thousands. */ peopleK: number | null; sight: boolean; online: boolean; range: TownRange | null }

const RADIUS = [1, 1.35, 1.75, 2.2], LINK = [1, 1.55, 2.2, 3]
const RANK_COST = [60, 140, 280, 0], BEAT_COST = [90, 200, 380, 0]
const TOP = 4, LEAST_CABLE_KM = 450
/** Nothing that is built makes the ground of a town or its links larger than this. */
const MOST_RADIUS_KM = 310 * 2.2 * 1.5, MOST_LINK_KM = 720 * 3 * 1.5
const between = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value))
const size = (peopleK: number | null) => Math.log(1 + (peopleK ?? 0) / 20)
const pair = (one: string, other: string) => [one, other].sort().join('|')
const refuse = (message: string): never => { throw { code: 'validation', message, retryable: false } }

/** How far the brambles are held back around a town, in kilometers. */
export const heldKm = (sight: boolean, rank: number, range: TownRange | null = null) => Math.round((sight ? 135 : 180) * RADIUS[rank - 1] * timesOf(range))

export interface NetStandIn {
  rankOf: (villageId: string) => number
  snapshot: (activeVillageId: string | null) => SkellyNetSnapshot
  /** Each of these has its price paid first, which may be refused, and then does it. */
  raise: (villageId: string, pay: Pay) => void
  lay: (one: string, other: string, pay: Pay) => void
  beat: (pay: Pay) => void
}
type Pay = (coins: number) => void

/** `bridged` are the pairs of languages that somebody translates between, as `english|spanish`. */
export function createNetStandIn({ towns, places, bridged }: { towns: () => readonly NetTown[]; places: () => readonly At[]; bridged: () => ReadonlySet<string> }): NetStandIn {
  const ranks = new Map<string, number>(), cables: SkellyNetEdgeView[] = []
  let heartbeat = 1
  const rankOf = (villageId: string) => ranks.get(villageId) ?? 1
  /** The towns as they are while one snapshot is worked out. */
  let known: readonly NetTown[] = []

  /** Everything that follows from where the towns are that are `online`, and what rank each has. */
  function work(online: readonly NetTown[], rankIn = rankOf) {
    const rank = online.map(({ villageId }) => rankIn(villageId))
    // Who feeds whom goes by people and rank alone, whatever is built in either of them.
    const own = online.map(({ peopleK }, i) => between(55 + 32 * size(peopleK), 55, 310) * RADIUS[rank[i] - 1])
    const reach = online.map(({ peopleK, range }, i) => between(150 + 95 * size(peopleK), 150, 720) * LINK[rank[i] - 1] * timesOf(range))
    const away = online.map(one => online.map(other => kmTo(one, other)))
    /** Nobody else is between two places. */
    const next = (one: At, other: At) => online.every(town => town === one || town === other || kmTo(one, town) ** 2 + kmTo(other, town) ** 2 >= kmTo(one, other) ** 2 * 0.96)
    const pairs = online.flatMap((_, i) => online.slice(i + 1).map((_, step) => [i, i + 1 + step] as const)).filter(([i, j]) => next(online[i], online[j]))
    const feeders = online.map(() => 0)
    for (const [i, j] of pairs) {
      if (online[i].languageId !== online[j].languageId || away[i][j] > Math.max(reach[i], reach[j])) continue
      if (own[i] > own[j] * 1.05) feeders[i] += 1; else if (own[j] > own[i] * 1.05) feeders[j] += 1
    }
    const radius = own.map((km, i) => Math.min(MOST_RADIUS_KM, km * timesOf(online[i].range) * (1 + Math.min(0.5, feeders[i] * 0.08)))), link = reach.map((km, i) => Math.min(MOST_LINK_KM, km * (1 + Math.min(0.5, feeders[i] * 0.1))))
    const edges = pairs.filter(([i, j]) => away[i][j] <= Math.max(link[i], link[j])).map(([i, j]): SkellyNetEdgeView => {
      const [one, other] = [online[i], online[j]], same = one.languageId === other.languageId
      const kind = same ? 'road' : bridged().has(pair(one.languageId, other.languageId)) ? 'bridge' : 'border'
      return { id: `${kind}:${pair(one.villageId, other.villageId)}`, villageA: one.villageId, villageB: other.villageId, kind, distanceKm: Math.round(away[i][j]), feeder: same && (own[i] > own[j] * 1.15 || own[j] > own[i] * 1.15), cableKind: null }
    })
    return { online, rank, reach, away, next, feeders, radius, link, edges: [...edges, ...cables] }
  }

  /** The names of those that a town links to, the nearest first. */
  const linked = ({ online, edges, away }: ReturnType<typeof work>, i: number) => online.flatMap((other, j) => edges.some(edge => pair(edge.villageA, edge.villageB) === pair(online[i].villageId, other.villageId)) ? [{ other, km: away[i][j] }] : []).sort((one, other) => one.km - other.km).map(({ other }) => other)

  /** The closest town that is too far, whether it is online or would be as soon as its square is cleared. */
  function nearestMiss(net: ReturnType<typeof work>, i: number): SkellyNetNearMissView[] {
    const { online } = net, hub = online[i], mine = linked(net, i), now = rankOf(hub.villageId)
    const others = known.filter(town => town !== hub && !mine.includes(town) && net.next(hub, town)).map(town => ({ town, km: kmTo(hub, town) }))
    for (const { town, km } of others.sort((one, other) => one.km - other.km)) {
      const all = town.online ? online : [...online, town]
      /** The longer of the links that the two have, if the hub had another rank. That changes who feeds whom as well. */
      const longest = (rank: number) => { const { link } = work(all, villageId => villageId === hub.villageId ? rank : rankOf(villageId)); return Math.max(link[i], link[all.indexOf(town)]) }
      const short = km - longest(now)
      if (short <= 0) continue
      const rankThatReaches = [2, 3, TOP].find(rank => rank > now && longest(rank) >= km) ?? null
      return [{ villageId: hub.villageId, otherId: town.online ? town.villageId : town.placeId, otherName: town.name, shortKm: Math.ceil(short), rankThatReaches }]
    }
    return []
  }

  function offers({ online, rank, away, edges }: ReturnType<typeof work>, part: readonly number[]): SkellyNetCableOfferView[] {
    const best = new Map<string, SkellyNetCableOfferView>()
    online.forEach((one, i) => online.slice(i + 1).forEach((other, step) => {
      const j = i + 1 + step, km = Math.round(away[i][j])
      if (part[i] === part[j] || km < LEAST_CABLE_KM || edges.some(edge => pair(edge.villageA, edge.villageB) === pair(one.villageId, other.villageId))) return
      const [cableKind, costCoins, requiredRank] = km <= 500 ? ['strait', 120, 2] as const : km <= 2200 ? ['sea', 260, 3] as const : ['ocean', 450, 3] as const
      const offer = { villageA: one.villageId, villageAName: one.name, villageB: other.villageId, villageBName: other.name, cableKind, distanceKm: km, costCoins, requiredRank, eligible: rank[i] >= requiredRank && rank[j] >= requiredRank }
      const key = [part[i], part[j]].sort().join('|'), had = best.get(key)
      if (!had || Number(offer.eligible) > Number(had.eligible) || (offer.eligible === had.eligible && km < had.distanceKm)) best.set(key, offer)
    }))
    return [...best.values()].sort((one, other) => Number(other.eligible) - Number(one.eligible) || one.distanceKm - other.distanceKm).slice(0, 6)
  }

  function snapshot(activeVillageId: string | null): SkellyNetSnapshot {
    known = towns()
    const online = known.filter(town => town.online), net = work(online), { rank, feeders, radius, link, edges } = net
    const at = (villageId: string) => online.findIndex(town => town.villageId === villageId)
    /** Everywhere that can be reached from one, in how many steps. */
    const steps = (from: number) => {
      const far = online.map((): number | null => null), queue = [from]
      far[from] = 0
      for (const i of queue) for (const { villageA, villageB, kind } of edges) {
        const other = kind === 'border' ? -1 : at(villageA) === i ? at(villageB) : at(villageB) === i ? at(villageA) : -1
        if (other >= 0 && far[other] === null) { far[other] = far[i]! + 1; queue.push(other) }
      }
      return far
    }
    const part = online.map(() => -1)
    let parts = 0
    online.forEach((_, i) => { if (part[i] < 0) { steps(i).forEach((far, j) => { if (far !== null) part[j] = parts }); parts += 1 } })
    const hops = online.length > 0 ? steps(Math.max(0, at(activeVillageId ?? ''))) : []
    const held = online.map((town, i) => heldKm(town.sight, rank[i], town.range))
    const dark = places().filter(place => !online.some((town, i) => kmTo(town, place) <= held[i]))
    const nodes = online.map((town, i): SkellyNetNodeView => {
      const { villageId, placeId, name, lat, lon, languageId, varietyId, peopleK, range } = town, now = linked(net, i)
      const more = rank[i] < TOP ? work(online, id => rankOf(id) + Number(id === villageId)) : null, further = more ? heldKm(town.sight, more.rank[i], range) : 0
      return {
        villageId, placeId, name, lat, lon, languageId, varietyId, peopleK, rank: rank[i], upgradeCost: RANK_COST[rank[i] - 1], feederCount: feeders[i], synergyPct: Math.min(50, feeders[i] * 8),
        radiusKm: Math.round(radius[i]), maxLinkKm: Math.round(link[i]), clusterId: `cluster-${part[i] + 1}`, hops: hops[i], reachKm: held[i], range,
        next: more && { rank: more.rank[i], maxLinkKm: Math.round(more.link[i]), reachKm: further, links: linked(more, i).filter(other => !now.includes(other)).map(other => other.name), uncovers: dark.filter(place => kmTo(town, place) <= further).length },
      }
    })
    const clusters = Array.from({ length: parts }, (_, id) => {
      const members = online.filter((_, i) => part[i] === id).sort((one, other) => radius[online.indexOf(other)] - radius[online.indexOf(one)])
      return { id: `cluster-${id + 1}`, label: members.slice(0, 2).map(town => town.name).join(' · '), villageIds: members.map(town => town.villageId), languages: [...new Set(members.map(town => town.languageId))].sort(), hasBorder: edges.some(edge => edge.kind === 'border' && members.some(town => [edge.villageA, edge.villageB].includes(town.villageId))) }
    })
    return { heartbeatLevel: heartbeat, heartbeatUpgradeCost: BEAT_COST[heartbeat - 1], activeVillageId, componentCount: parts, nodes, edges, clusters, cableOffers: offers(net, part), nearestMiss: online.flatMap((_, i) => nearestMiss(net, i)) }
  }

  return {
    rankOf, snapshot,
    raise(villageId, pay) {
      pay(RANK_COST[rankOf(villageId) - 1] || refuse('This hub has the highest rank.'))
      ranks.set(villageId, rankOf(villageId) + 1)
    },
    lay(one, other, pay) {
      const { cableOffers } = snapshot(null)
      const offer = cableOffers.find(({ villageA, villageB }) => pair(villageA, villageB) === pair(one, other)) ?? refuse('There is no cable to lay between these two.')
      if (!offer.eligible) refuse(`Both need rank ${offer.requiredRank}.`)
      pay(offer.costCoins)
      cables.push({ id: `cable:${pair(one, other)}`, villageA: one, villageB: other, kind: 'cable', distanceKm: offer.distanceKm, feeder: false, cableKind: offer.cableKind })
    },
    beat(pay) {
      pay(BEAT_COST[heartbeat - 1] || refuse('The heartbeat is at its highest level.'))
      heartbeat += 1
    },
  }
}
