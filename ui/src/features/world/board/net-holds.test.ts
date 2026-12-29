import { expect, it } from 'vitest'
import { hubAt, linkOf, netOf } from '../../../../tests/fixtures/skellynet-sample'
import { v3 } from '../../../domain/world/land'
import { inksFor } from '../overland/inks'
import { Holds } from './net-holds'

const holderAt = (holds: Holds, lat: number, lon: number) => holds.nodes[holds.at(...v3(lat, lon))]?.villageId ?? null

it('gives the ground to the hub that reaches it best, and none where nobody does', () => {
  // On the equator one degree is 111 km. The large hub holds more than half of the way to the small one.
  const net = netOf([hubAt('large', 0, { radiusKm: 300 }), hubAt('small', 3, { radiusKm: 100 })]), holds = new Holds(net.nodes, net)
  expect(holderAt(holds, 0, 0)).toBe('large')
  expect(holds.share).toBeCloseTo(0, 3)
  expect(holderAt(holds, 0, 2.2)).toBe('large')
  expect(holderAt(holds, 0, 2.4)).toBe('small')
  expect(holderAt(holds, 0, -2.65)).toBe('large')
  expect(holds.share).toBeCloseTo(2.65 * 111.2 / 300, 1)
  expect(holderAt(holds, 0, -2.75)).toBeNull()
  // Also on the other side of the date line, and at the end of the world.
  const far = netOf([hubAt('east', 179.5, { radiusKm: 200 })])
  expect(holderAt(new Holds(far.nodes, far), 0, -179.5)).toBe('east')
  expect(holderAt(new Holds(far.nodes, far), 0, -0.5)).toBeNull()
})

it('parts two languages until somebody translates between them, anywhere', () => {
  const nodes = [hubAt('a', 0), hubAt('b', 2, { languageId: 'english' }), hubAt('c', 4), hubAt('d', 0, { lat: 30, languageId: 'english' })]
  const parted = (...link: Parameters<typeof linkOf>) => { const holds = new Holds(nodes, netOf(nodes, [linkOf(...link)])); return [holds.parted(0, 1), holds.parted(1, 2), holds.parted(0, 2)] }
  expect(parted('a', 'b', 222, 'border')).toEqual([true, true, false])
  // One bridge between the languages is enough for all of their hubs.
  expect(parted('a', 'b', 222, 'bridge')).toEqual([false, false, false])
  expect(parted('c', 'd', 3300, 'cable')).toEqual([false, false, false])
  // The bridge can be out of sight, and only those in sight are asked about.
  const net = netOf(nodes, [linkOf('c', 'd', 3300, 'bridge')])
  expect(new Holds(nodes.slice(0, 2), net).parted(0, 1)).toBe(false)
})

it('paints the ground of a hub in the color that its language glows in', () => {
  const nodes = ['spanish', 'english', 'arabic', 'french', 'german', 'hindi'].map((languageId, nth) => hubAt(languageId, nth * 20, { languageId })), net = netOf(nodes), { tints } = new Holds(nodes, net)
  expect(new Set(tints).size).toBe(nodes.length)
  expect(tints[0]).toBe(inksFor(['es']).get('es')!.tone)
  // The same one when only two of them are in sight.
  expect(new Holds(nodes.slice(4), net).tints).toEqual(tints.slice(4))
})
