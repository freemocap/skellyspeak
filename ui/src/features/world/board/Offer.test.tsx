// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { I18nProvider, useI18n } from '../../../components/localization/i18n'
import { beatGains, type NearMiss, type NetNode } from './net'
import { Offer, RankOffer } from './Offer'

const HUB: NetNode = {
  villageId: 'one', placeId: 'one', name: 'Mérida', lat: 21, lon: -89.6, languageId: 'spanish', varietyId: '', peopleK: 921, rank: 1, upgradeCost: 60, feederCount: 0, synergyPct: 0,
  radiusKm: 180, maxLinkKm: 520, clusterId: '', hops: 0, reachKm: 180, range: null, next: { rank: 2, maxLinkKm: 806, reachKm: 243, links: [], uncovers: 0 },
}
const next = (gain: Partial<NonNullable<NetNode['next']>>, more: Partial<NetNode> = {}): NetNode => ({ ...HUB, ...more, next: { ...HUB.next!, ...gain } })

/** What stands there, line by line. */
function gains(hub: NetNode, locale = 'english', miss: NearMiss | null = null): (string | null)[] {
  cleanup()
  render(<I18nProvider locale={locale}><RankOffer hub={hub} miss={miss} coins={500} busy={false} onUpgrade={vi.fn()} /></I18nProvider>)
  return [...document.querySelectorAll('.net-goal, .net-gains li')].map(line => line.textContent)
}

it('names what a rank brings, and leaves out what it does not bring', () => {
  expect(gains(HUB)).toEqual(['Links reach 806 km', 'Frees 63 km more land'])
  expect(gains(next({ links: ['Belize City'], uncovers: 1 }))).toEqual(['Links reach 806 km: Belize City', 'Frees 63 km more land, 1 new place'])
  expect(gains(next({ links: ['Puebla', 'Oaxaca Valley', 'Veracruz', 'Tuxtla Gutiérrez', 'Belize City'], uncovers: 12 })))
    .toEqual(['Links reach 806 km: Puebla, Oaxaca Valley, Veracruz, +2', 'Frees 63 km more land, 12 new places'])
  // Its links are as long as they can get.
  expect(gains(next({}, { maxLinkKm: 806 }))).toEqual(['Frees 63 km more land'])
  // The brambles have this one back, and hold all of its land until somebody there is understood again.
  expect(gains(next({ reachKm: 0 }, { reachKm: 0 }))).toEqual(['Links reach 806 km'])
})

it('says of the town that is a little too far which rank gets there, unless its button stands beside it', () => {
  const [goal, ...rest] = [2, 4, null].map(rankThatReaches => gains(HUB, 'english', { villageId: 'one', otherId: 'two', otherName: 'Puebla', shortKm: 40, rankThatReaches }))
  expect(goal).toEqual(['40 km short of Puebla', 'Links reach 806 km', 'Frees 63 km more land'])
  expect(rest.map(([first]) => first)).toEqual(['40 km short of PueblaRank 4 reaches it', '40 km short of Puebla'])
})

it('counts and calls towns the way the reader does', () => {
  expect(gains(next({ links: ['Oaxaca Valley', 'Belize City'], uncovers: 1 }), 'german')).toEqual(['Links reichen 806 km: Tal von Oaxaca und Belize City', 'Befreit 63 km mehr Land, 1 neuer Ort'])
  expect(gains(next({ uncovers: 2 }), 'arabic')[1]).toBe('تحرير 63 كم إضافية و2 مكانين جديدين')
})

it('says what the heartbeat adds to a day', () => {
  const Beat = ({ level, translators }: { level: number; translators: boolean }) => <Offer gains={beatGains(useI18n(), level, translators)} name={`Heartbeat ${level + 1}`} price={90} coins={90} busy={false} onBuy={vi.fn()} />
  const says = (level: number, translators = false) => { cleanup(); render(<I18nProvider locale="english"><Beat level={level} translators={translators} /></I18nProvider>); return [...document.querySelectorAll('.net-gains li')].map(line => line.textContent) }
  // See `tier_caps_with_heartbeat` in native/src/world/board/cadence.rs: only the third level is one more post as well, and
  // more work for translators, if there are any.
  expect([1, 2, 3].map(level => says(level))).toEqual([['Neighbors write one more reply a day'], ['Neighbors write one more post and reply a day'], ['Neighbors write one more reply a day']])
  expect([1, 2, 3].map(level => says(level, true)[1])).toEqual([undefined, 'Each translator translates one more post a day', undefined])
})

it('can only be bought with enough coins, once nothing has to come first, and not twice at once', () => {
  const ready = (more: Partial<Parameters<typeof Offer>[0]>) => {
    cleanup()
    render(<I18nProvider locale="english"><Offer gains={[]} name="Lay cable" price={120} coins={120} busy={false} onBuy={vi.fn()} {...more} /></I18nProvider>)
    return [document.querySelector('button')!.disabled, document.querySelector('.net-short')?.textContent ?? null]
  }
  expect(ready({})).toEqual([false, null])
  expect(ready({ coins: 100 })).toEqual([true, '20 more coins'])
  expect(ready({ before: 'Needs Rank 3' })).toEqual([true, 'Needs Rank 3'])
  expect(ready({ busy: true })).toEqual([true, null])
})
