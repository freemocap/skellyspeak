import type { Globe } from '../../../domain/world/globe-grid'
import { countsFor } from '../../../platform/diagnostics/resources'
import { bytesOf, dropLeaves, type KeptLeaves } from './leaves'
import { pageBytes, type Page, type PageAt } from './page'
import type { PageClient } from './page-worker'
import type { RingScene } from './ring-painter'
import type { OverlandSpot } from './state'

/** What the map has painted of the land around a village, for as long as somebody is down there: when they come up again
 * it is there at once. */

/** A page of the map, ready to be drawn. */
export interface Sheet {
  at: PageAt
  page: Page
  scene: RingScene
  used: number
}

interface KeptLand {
  globe: Globe
  /** Which places there were, because land is painted around them. */
  places: number
  client: PageClient
  sheet: Sheet | null
  leaves: KeptLeaves
  /** Where the languages are spoken that glowed on the globe. */
  reaches: ReadonlyMap<string, Uint8Array>
}

/** So many leaves are enough for what is around one village. */
export const LEAVES_KEPT = 8

let kept: KeptLand | null = null
countsFor('map kept for the way up', () => kept ? (kept.sheet ? pageBytes(kept.sheet.page) + kept.sheet.scene.bytes : 0) + bytesOf(kept.leaves) + [...kept.reaches.values()].reduce((sum, { byteLength }) => sum + byteLength, 0) : 0)

/** One number for all places that there are, and where, in whatever order they come. */
export function placesIn(spots: readonly OverlandSpot[]): number {
  let all = spots.length
  for (const { place: { lat, lon } } of spots) {
    const one = Math.imul(Math.round(lat * 1000) + 90_001, 73_856_093) ^ Math.imul(Math.round(lon * 1000) + 180_001, 19_349_663)
    all = (all + Math.imul(one ^ (one >>> 15), 0x2c1b3c6d)) | 0
  }
  return all
}

export function keepLand(land: KeptLand): void {
  forgetLand()
  land.sheet?.scene.rest()
  kept = land
}
/** Hands over what there is of this globe. Whoever takes it looks after it from then on. */
export function takeLand(globe: Globe): KeptLand | null {
  if (kept && kept.globe !== globe) forgetLand()
  const land = kept
  kept = null
  return land
}
/** Nobody is going to come back to it. */
export function forgetLand(): void {
  if (!kept) return
  kept.sheet?.scene.rest()
  kept.client.dispose()
  dropLeaves(kept.leaves)
  kept = null
}
