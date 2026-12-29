import { DEG, KM, RAD, kmTo, turned, type At } from '../../../domain/world/land'
import { linkedTo, missOf, type NearMiss, type Net, type NetNode } from '../board/net'
import type { Viewport } from './camera'
import { clamp, soft } from './motion'

/** A town joins SkellyNet: what there is to see of it, and when. All of it in seconds from the first picture on, so that
 * whoever draws it only has to look up the moment. */

/** By then the wave is where the links of the town end. */
const WAVE = 1.15
/** The first line sets off before the wave is there. */
const SETS_OFF = 0.7
/** How long all lines take together, and how long one takes at least and at most. */
const RUNS = { all: 1.6, least: 0.2, most: 0.55 }
/** How long a town flashes once its line is there. */
const FLASHES = 0.7
/** The way to a town that is too far goes to the end of the reach first, and then through the gap. */
const GAP = { from: 0.9, to: 2.1 }
/** At the end one can look at all of it for so long, and the whole takes no less than this. */
const STAYS = 0.9, LEAST = 3
/** From how far off one looks on at most, in kilometers. What a long cable goes to is behind the globe anyway. */
const FARTHEST = 2400
/** So much room there is between the outermost town and the side of the screen, in CSS pixels: half of its name. */
const BESIDE = 64

export interface JoinPlan {
  hub: NetNode
  /** Where its lines go, one after the other, and when each sets off and gets there. */
  links: readonly { villageId: string; placeId: string; from: number; to: number }[]
  /** Nobody is near enough, and this town is the closest. `placeId` is where it is on the map. */
  miss: NearMiss & { placeId: string } | null
  lasts: number
}

export function planJoin(net: Net, villageId: string): JoinPlan | null {
  const hub = net.nodes.find(node => node.villageId === villageId)
  if (!hub) return null
  const towns = linkedTo(net, villageId), each = clamp(RUNS.all / Math.max(1, towns.length), RUNS.least, RUNS.most)
  const links = towns.map(({ node }, nth) => ({ villageId: node.villageId, placeId: node.placeId, from: SETS_OFF + nth * each, to: SETS_OFF + (nth + 1) * each }))
  const miss = links.length > 0 ? null : missOf(net, villageId)
  const placeId = miss && (net.nodes.find(node => node.villageId === miss.otherId)?.placeId ?? miss.otherId)
  return { hub, links, miss: miss && { ...miss, placeId: placeId! }, lasts: Math.max(LEAST, SETS_OFF + links.length * each + STAYS) }
}

export interface JoinMoment {
  /** Before that everything is as it was without the town. */
  begun: boolean
  /** How far out the wave is, as a part of the way to the edge, and how much of its light is left. */
  wave: number
  light: number
  /** How much of the line to a town there is. */
  ran: (villageId: string) => number
  /** How bright a town is that a line has just reached, or the new one itself: 1 at once, and then less and less. */
  flash: (villageId: string) => number
  /** How far the way to the town goes that is too far away. */
  gap: number
  /** The places whose names can be read by now. */
  names: readonly string[]
  over: boolean
}

const faded = (since: number) => since < 0 ? 0 : clamp(1 - since / FLASHES, 0, 1)

export function joinAt({ hub, links, miss, lasts }: JoinPlan, seconds: number): JoinMoment {
  const out = clamp(seconds / WAVE, 0, 1), arrived = new Map(links.map(link => [link.villageId, link]))
  const gap = miss ? soft(clamp((seconds - GAP.from) / (GAP.to - GAP.from), 0, 1)) : 0
  return {
    begun: seconds >= 0,
    // It sets off fast and comes to rest at the edge.
    wave: 1 - (1 - out) ** 2,
    light: 1 - soft(clamp((seconds - WAVE * 0.6) / (WAVE * 0.65), 0, 1)),
    ran: villageId => { const link = arrived.get(villageId); return link ? soft(clamp((seconds - link.from) / (link.to - link.from), 0, 1)) : 0 },
    flash: villageId => villageId === hub.villageId ? faded(seconds) : villageId === miss?.otherId ? faded(seconds - GAP.to) : faded(seconds - (arrived.get(villageId)?.to ?? Infinity)),
    gap,
    names: seconds < 0 ? [] : [hub.placeId, ...links.filter(({ to }) => seconds >= to).map(({ placeId }) => placeId), ...miss && seconds >= GAP.to ? [miss.placeId] : []],
    over: seconds >= lasts,
  }
}

/** Where to look from while a town joins: over the town itself, and from so far off that the ends of its lines are in
 * sight with their names. `s` is the scale of the camera. */
export function joinSight(net: Net | null, villageId: string, { width, height, ratio }: Pick<Viewport, 'width' | 'height' | 'ratio'>): { at: At; s: number } | null {
  const plan = net && planJoin(net, villageId)
  if (!plan) return null
  const { hub, links, miss } = plan, ends = net.nodes.filter(node => links.some(link => link.villageId === node.villageId) || node.villageId === miss?.otherId)
  const far = Math.max(0, ...ends.map(node => kmTo(hub, node))) || hub.maxLinkKm + (miss?.shortKm ?? 0)
  const around = Math.min(width, height) * 0.47 / (Math.min(FARTHEST, Math.max(far, hub.reachKm ?? 0) * 1.15) / KM)
  const beside = ends.map(node => (width / 2 - BESIDE * ratio) / Math.max(1, Math.min(FARTHEST, Math.abs(turned(node.lon - hub.lon)) * Math.cos(hub.lat * RAD) * DEG) / KM))
  return { at: { lat: hub.lat, lon: hub.lon }, s: Math.min(around, ...beside) }
}
