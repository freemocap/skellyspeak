import { expect, it } from 'vitest'
import { worldCatalog, createWorldStandIn } from './fixtures/world'
import { createNetStandIn, type NetTown } from './fixtures/skellynet'
import type { BoardSnapshot, SkellyNetSnapshot } from '../src/generated/contracts'

/// The previews and tests of the interface get their network from a stand-in. It has to say what the core says, so these
/// are the towns and the numbers of native/src/world/tests/reaching.rs.

function town(placeId: string, more: Partial<NetTown> = {}): NetTown {
  const { name, lat, lon, people } = worldCatalog.places.find(({ id }) => id === placeId)!
  return { villageId: `village-${placeId}`, placeId, name, lat, lon, languageId: 'spanish', varietyId: 'spanish-mexico', peopleK: people || null, sight: false, online: true, range: null, ...more }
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

it('reaches farther with what is built in a town, and takes nothing from the large one beside it', () => {
  const built = { percent: 50, cleared: { done: 1, all: 1, percent: 20, most: 20 }, places: [], improvements: { done: 0, all: 0, percent: 0, most: 0 } }
  const of = (range: NetTown['range']) => { const { node } = networkOf(town('copan', { range }), town('city-guatemala-city')); return [node('copan'), node('city-guatemala-city')] }
  const [[plain, large], [grown, beside]] = [of(null), of(built)]
  expect([grown.reachKm, grown.radiusKm]).toEqual([270, Math.round(plain.radiusKm * 1.5)])
  expect(grown.maxLinkKm).toBeGreaterThan(plain.maxLinkKm)
  // Who feeds whom goes by people and rank.
  expect([beside.feederCount, beside.maxLinkKm, beside.reachKm]).toEqual([large.feederCount, large.maxLinkKm, large.reachKm])
  // The largest of all have the longest links there are, whatever is built in them.
  const { raise, node } = networkOf(town('city-tokyo', { range: { ...built, percent: 81 } }))
  for (let nth = 0; nth < 3; nth += 1) raise('city-tokyo')
  expect(node('city-tokyo').maxLinkKm).toBe(3240)
})

it('has the price paid first, and does nothing where there are too few coins', () => {
  const world = createWorldStandIn({ villages: ['oaxaca-valley', 'city-merida'], coins: 70 }), [{ id: villageId }] = world.snapshot.villages
  const upgrade = () => world.answer('upgrade_skellynet_node', { input: { villageId } }) as BoardSnapshot
  const board = upgrade()
  expect([world.snapshot.coinBalance, board.coins]).toEqual([10, 10])
  expect(board.network.nodes[0]).toMatchObject({ villageId, rank: 2, upgradeCost: 140 })
  // The brambles are held back farther on the map as well: what the rank brings, times what is cleared and built there.
  const { reachKm, range } = world.snapshot.overland.places.find(place => place.villageId === villageId)!
  expect(range!.percent).toBeGreaterThan(0)
  expect(reachKm).toBe(Math.round(243 * (1 + range!.percent / 100)))
  expect(upgrade).toThrow()
  expect(world.snapshot.coinBalance).toBe(10)
  expect((world.answer('get_skellynet_snapshot', {}) as SkellyNetSnapshot).nodes[0].rank).toBe(2)
})
