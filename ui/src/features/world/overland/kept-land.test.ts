// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import type { Globe } from '../../../domain/world/globe-grid'
import { forgetLand, keepLand, placesIn, takeLand } from './kept-land'
import type { PageClient } from './page-worker'
import { OverlandWorld, type OverlandPlace } from './state'

const globe = (): Globe => ({ width: 1, height: 1, ground: new Uint8Array(1), relief: new Uint8Array(1), offshore: new Uint8Array(1), river: new Uint8Array(1) })
const land = (of: Globe) => ({ globe: of, places: 7, client: { request: vi.fn(), coast: vi.fn(), leaf: vi.fn(), dispose: vi.fn() } satisfies PageClient, sheet: null, leaves: new Map(), reaches: new Map([['spa', new Uint8Array(12)]]) })
const place = (id: string, lat: number, lon: number): OverlandPlace => ({ id, name: id, village: true, lat, lon, icon: null, known: '', who: '', gives: '', landing: false })
afterEach(forgetLand)

it('is there once for whoever comes back up over the same globe', () => {
  const here = globe(), kept = land(here)
  keepLand(kept)
  expect(takeLand(here)).toBe(kept)
  expect(takeLand(here)).toBeNull()
  // Whoever took it looks after it.
  forgetLand()
  expect(kept.client.dispose).not.toHaveBeenCalled()
})

it('lets go of everything as soon as it is of no use', () => {
  const [here, first, second] = [globe(), land(globe()), land(globe())]
  keepLand(first)
  keepLand(second)
  expect(first.client.dispose).toHaveBeenCalledOnce()
  expect(takeLand(here)).toBeNull()
  expect(second.client.dispose).toHaveBeenCalledOnce()
})

it('knows whether there are the same places as before', () => {
  const spots = (...places: OverlandPlace[]) => placesIn(new OverlandWorld(places).spots), first = [place('a', 1, 2), place('b', 3, 4)]
  expect(spots(...first)).toBe(spots(...first.map(one => ({ ...one }))))
  // Whatever somebody hears of comes first in the list. That moves none of them.
  expect(spots(first[1], first[0])).toBe(spots(...first))
  expect(spots(place('a', 1, 4), place('b', 3, 2))).not.toBe(spots(...first))
  expect(spots(...first, place('c', 5, 6))).not.toBe(spots(...first))
  expect(spots(first[0], place('b', 3, 4.01))).not.toBe(spots(...first))
})
