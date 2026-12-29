import { expect, it } from 'vitest'
import { worldCatalog, createWorldStandIn } from './fixtures/world'
import { createNetStandIn, type NetTown } from './fixtures/skellynet'
import type { BoardSnapshot, SkellyNetSnapshot } from '../src/generated/contracts'

/// The previews and tests of the interface get their network from a stand-in. It has to say what the core says, so these
/// are the towns and the numbers of native/src/world/tests/reaching.rs.

function town(placeId: string, more: Partial<NetTown> = {}): NetTown {
  const { name, lat, lon, people } = worldCatalog.places.find(({ id }) => id === placeId)!
  return { villageId: `village-${placeId}`, placeId, name, lat, lon, languageId: 'spanish', varietyId: 'spanish-mexico', peopleK: people || null, sight: false, online: true, ...more }
}
function networkOf(...towns: NetTown[]) {
  const net = createNetStandIn({ towns: () => towns, places: () => worldCatalog.places, bridged: () => new Set() })
  const raise = (placeId: string) => net.raise(`village-${placeId}`, () => {})
  return { net, raise, now: () => net.snapshot(null), node: (placeId: string) => net.snapshot(null).nodes.find(node => node.placeId === placeId)! }
}

it('holds more land with every rank, and has nothing to offer after the fourth', () => {
  const { net, raise, node } = networkOf(town('copan'))
  for (const [rank, reachKm] of [[1, 180], [2, 243], [3, 315], [4, 396]]) {
    expect(node('copan')).toMatchObject({ rank, reachKm })
    if (rank === 4) break
    const promised = node('copan').next!
    expect(promised.uncovers).toBeGreaterThan(0)
    raise('copan')
    expect(node('copan')).toMatchObject({ rank: promised.rank, reachKm: promised.reachKm, maxLinkKm: promised.maxLinkKm })
  }
  expect(node('copan').next).toBeNull()
  expect(() => net.raise('village-copan', () => {})).toThrow()
})

it('names the town just out of reach with what is missing', () => {
  const placencia = town('placencia', { online: false, languageId: 'english', varietyId: 'english-us' }), { raise, now } = networkOf(town('copan'), town('flores'), placencia, town('city-paris'))
  const miss = (placeId: string) => now().nearestMiss.filter(({ villageId }) => villageId === `village-${placeId}`)
  // Its square is not cleared, so it goes by its place on the map. English is spoken there, so it would feed nobody here.
  expect(miss('copan')).toEqual([{ villageId: 'village-copan', otherId: 'placencia', otherName: 'Placencia', shortKm: 55, rankThatReaches: 2 }])
  raise('copan')
  expect(miss('copan')).toEqual([{ villageId: 'village-copan', otherId: 'village-flores', otherName: 'Flores', shortKm: 14, rankThatReaches: 3 }])

  placencia.online = true
  const linked = () => now().edges.filter(({ villageA, villageB }) => [villageA, villageB].includes('village-copan')).flatMap(({ villageA, villageB }) => [villageA, villageB]).filter(id => id !== 'village-copan')
  expect(linked()).toEqual(['village-placencia'])
  expect(now().nodes.find(({ placeId }) => placeId === 'copan')!.next!.links).toEqual(['Flores'])
  raise('copan')
  expect(linked().sort()).toEqual(['village-flores', 'village-placencia'])

  // No rank reaches over the ocean.
  const [over] = miss('city-paris')
  expect(over.shortKm).toBeGreaterThan(7000)
  expect(over.rankThatReaches).toBeNull()
})

it('has the price paid first, and does nothing where there are too few coins', () => {
  const world = createWorldStandIn({ villages: ['oaxaca-valley', 'city-merida'], coins: 70 }), [{ id: villageId }] = world.snapshot.villages
  const upgrade = () => world.answer('upgrade_skellynet_node', { input: { villageId } }) as BoardSnapshot
  const board = upgrade()
  expect([world.snapshot.coinBalance, board.coins]).toEqual([10, 10])
  expect(board.network.nodes[0]).toMatchObject({ villageId, rank: 2, upgradeCost: 140 })
  // The brambles are held back farther on the map as well.
  expect(world.snapshot.overland.places.find(place => place.villageId === villageId)!.reachKm).toBe(243)
  expect(upgrade).toThrow()
  expect(world.snapshot.coinBalance).toBe(10)
  expect((world.answer('get_skellynet_snapshot', {}) as SkellyNetSnapshot).nodes[0].rank).toBe(2)
})
