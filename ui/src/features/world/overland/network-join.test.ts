import { expect, it } from 'vitest'
import { hubAt, linkOf, netOf } from '../../../../tests/fixtures/skellynet-sample'
import { DEG, KM } from '../../../domain/world/land'
import { joinAt, joinSight, planJoin } from './network-join'

const missed = { villageId: 'new', otherId: 'at-missed', otherName: 'missed', shortKm: 74, rankThatReaches: 2 }
const near = netOf([hubAt('new', 0), hubAt('far', 3), hubAt('close', -1), hubAt('parted', 2, { languageId: 'english' })], [linkOf('far', 'new', 334), linkOf('new', 'close', 111), linkOf('new', 'parted', 222, 'border')], [missed])
const alone = netOf([hubAt('new', 0)], [], [missed])
/** When something is first true, to the hundredth of a second. */
const first = (plan: NonNullable<ReturnType<typeof planJoin>>, is: (moment: ReturnType<typeof joinAt>) => boolean) => { for (let nth = 0; nth <= 600; nth += 1) if (is(joinAt(plan, nth / 100))) return nth / 100; return null }

it('runs to one linked town after the other, the nearest first, and over no border', () => {
  const plan = planJoin(near, 'new')!
  expect(plan.links.map(({ villageId }) => villageId)).toEqual(['close', 'far'])
  // The second line sets off when the first is there.
  expect(plan.links[1].from).toBe(plan.links[0].to)
  const there = plan.links.map(({ villageId }) => first(plan, now => now.ran(villageId) === 1)!), flashes = plan.links.map(({ villageId }) => first(plan, now => now.flash(villageId) > 0)!)
  expect(there[0]).toBeLessThan(there[1])
  // Each town flashes when its line is there, and only then can its name be read.
  expect(flashes).toEqual(there)
  expect([0, there[0], there[1]].map(seconds => joinAt(plan, seconds).names)).toEqual([['at-new'], ['at-new', 'at-close'], ['at-new', 'at-close', 'at-far']])
  // Whoever has links does not think of the town that is a little too far.
  expect(plan.miss).toBeNull()
  expect(joinAt(plan, 3).gap).toBe(0)
})

it('takes about three seconds, however many towns there are', () => {
  const crowd = (many: number) => { const others = Array.from({ length: many }, (_, nth) => hubAt(`town-${nth}`, 1 + nth * 0.1)); return planJoin(netOf([hubAt('new', 0), ...others], others.map(({ villageId }, nth) => linkOf('new', villageId, 111 + nth * 11))), 'new')! }
  for (const [many, least, most] of [[0, 3, 3], [1, 3, 3], [3, 3, 3.5], [8, 3, 3.5], [14, 4, 5]]) {
    const plan = crowd(many)
    expect(plan.lasts, `${many} towns`).toBeGreaterThanOrEqual(least)
    expect(plan.lasts, `${many} towns`).toBeLessThanOrEqual(most)
    // At the end there is time to look at all of it.
    expect(plan.lasts - Math.max(0, ...plan.links.map(({ to }) => to))).toBeGreaterThan(0.89)
    expect(joinAt(plan, plan.lasts - 0.01).over).toBe(false)
    expect(joinAt(plan, plan.lasts).over).toBe(true)
  }
})

it('goes to the edge of its reach and on to the closest town where it has no link yet', () => {
  const plan = planJoin(alone, 'new')!
  // That town is not online, so it goes by its place on the map.
  expect(plan.miss).toMatchObject({ placeId: 'at-missed', shortKm: 74 })
  const gone = first(plan, now => now.gap === 1)!, lit = first(plan, now => now.flash('at-missed') > 0)!
  expect(first(plan, now => now.wave === 1)).toBeLessThan(gone)
  expect(lit).toBeCloseTo(gone, 1)
  expect(joinAt(plan, gone - 0.1).names).toEqual(['at-new'])
  expect(joinAt(plan, plan.lasts - 0.01).names).toEqual(['at-new', 'at-missed'])
  // One that is online is found by its village.
  const online = netOf([hubAt('new', 0), hubAt('other', 5)], [], [{ villageId: 'new', otherId: 'other', otherName: 'other', shortKm: 9, rankThatReaches: null }])
  expect(planJoin(online, 'new')!.miss).toMatchObject({ otherId: 'other', placeId: 'at-other' })
})

it('sends the wave out from the town, and its light fades once it is there', () => {
  const plan = planJoin(near, 'new')!, moments = Array.from({ length: 40 }, (_, nth) => joinAt(plan, nth / 10))
  moments.slice(1).forEach((now, nth) => { expect(now.wave).toBeGreaterThanOrEqual(moments[nth].wave); expect(now.light).toBeLessThanOrEqual(moments[nth].light) })
  expect([moments[0].wave, moments[0].light, moments.at(-1)!.wave, moments.at(-1)!.light]).toEqual([0, 1, 1, 0])
  // Nothing of it is to be seen while the camera is still on its way.
  expect(joinAt(plan, -1)).toMatchObject({ begun: false, wave: 0, names: [] })
  expect(joinAt(plan, -1).flash('new')).toBe(0)
})

it('knows nothing of a town that is not on the network', () => {
  expect(planJoin(near, 'nowhere')).toBeNull()
  const screen = { width: 800, height: 600, ratio: 1 }
  expect([joinSight(near, 'nowhere', screen), joinSight(null, 'new', screen)]).toEqual([null, null])
})

it('looks on from where the ends of the lines are in sight, and never from farther than where one still sees the towns', () => {
  const window = { width: 1280, height: 800, ratio: 1 }, phone = { width: 780, height: 1688, ratio: 2 }
  /** So many kilometers are in sight around the town, up and down on a wide screen, and to both sides on a narrow one. */
  const km = (net: Parameters<typeof joinSight>[0], screen = window) => Math.min(screen.width, screen.height) / 2 / joinSight(net, 'new', screen)!.s * 15
  expect(joinSight(near, 'new', window)!.at).toEqual({ lat: 0, lon: 0 })
  expect(km(near)).toBeGreaterThan(334 * 1.2)
  expect(km(near)).toBeLessThan(334 * 1.3)
  // On a phone there is room for the name of the outermost town as well: 64 pixels of its 390.
  expect(3 * DEG / KM * joinSight(near, 'new', phone)!.s).toBeCloseTo(390 - 128, 6)
  expect(km(near, phone)).toBeLessThan(334 * 1.6)
  // Its own reach, and what is missing to the closest town.
  expect(km(alone)).toBeCloseTo(474 * 1.15 / 0.94, 0)
  const cable = netOf([hubAt('new', 0), hubAt('other', 90)], [linkOf('new', 'other', 10_000, 'cable')])
  expect(km(cable)).toBeCloseTo(2400 / 0.94, 0)
  // Over the date line it is not far.
  const across = netOf([hubAt('new', 179), hubAt('other', -179)], [linkOf('new', 'other', 222)])
  expect(km(across)).toBeLessThan(300)
})
