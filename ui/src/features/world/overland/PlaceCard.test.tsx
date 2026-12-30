// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../components/localization/i18n'
import type { UiLang } from '../../../domain/localization'
import type { TownRange } from '../../../generated/contracts'
import type { NearMiss, NetNode } from '../board/net'
import PlaceCard from './PlaceCard'
import { OverlandWorld, type OverlandPlace, type OverlandSpot } from './state'

afterEach(() => { cleanup(); localStorage.clear(); vi.clearAllMocks() })

const events = { onClose: vi.fn(), onEnter: vi.fn(), onWhoTold: vi.fn(), onLanguage: vi.fn(), onUpgradeHub: vi.fn(), onOpenNetwork: vi.fn() }
function show(place: Partial<OverlandPlace>, locale: UiLang = 'english', more: Partial<OverlandSpot> = {}, net: { hub?: NetNode; miss?: NearMiss; coins?: number } = {}) {
  const [spot] = new OverlandWorld([{ id: 'one', name: '', village: true, lat: 17, lon: -96.7, icon: null, known: '', who: '', gives: '', landing: false, ...place }]).spots
  Object.assign(spot, more)
  render(<I18nProvider locale={locale}><PlaceCard spot={spot} visibility="caught" talked={null} lit={new Map()} called={(code, own) => ({ name: code === 'nah' ? 'Nahuatl' : own, own, supported: code === 'es' })} {...net} {...events} /></I18nProvider>)
  return { spot, card: within(screen.getByRole('region')) }
}
const wayIn = () => document.querySelector('.overland-row > button')!

it('names the place on the way in, and offers no other way to get there', () => {
  const { spot, card } = show({ name: 'Oaxaca Valley' })
  fireEvent.click(card.getByRole('button', { name: 'Enter Oaxaca Valley' }))
  expect(events.onEnter).toHaveBeenCalledExactlyOnceWith(spot)
  // Skelly is on his way already: that is what a press on the place does.
  expect(card.queryByRole('button', { name: /walk|fly/i })).not.toBeInTheDocument()
})

it.each([['spanish', 'Entrar: Valle de Oaxaca'], ['german', 'Tal von Oaxaca betreten'], ['french', 'Entrer : Vallée d’Oaxaca'], ['arabic', 'الدخول إلى وادي واهاكا'], ['mandarin', '进入瓦哈卡谷']] as const)('says so in %s in a way that fits any name', (locale, text) => {
  show({ name: 'Oaxaca Valley' }, locale)
  expect(wayIn()).toHaveTextContent(text)
})

it('writes a description small in the middle of a sentence, and leaves names alone', () => {
  show({ name: 'The glowing cave' })
  expect(wayIn()).toHaveTextContent('Enter the glowing cave')
  cleanup()
  show({ name: 'The Pas' })
  expect(wayIn()).toHaveTextContent('Enter The Pas')
})

it('needs no name where nobody has given one', () => {
  show({})
  expect(screen.getByRole('region', { name: 'A village' })).toBeInTheDocument()
  expect(wayIn()).toHaveTextContent(/^Enter$/)
  cleanup()
  show({}, 'english', { camp: 1 })
  expect(screen.getByRole('region', { name: 'Wilderness camp' })).toBeInTheDocument()
  expect(wayIn()).toHaveTextContent(/^Enter$/)
})

it('says what people speak there in the words of whoever reads it, and marks what can be learned', () => {
  const { card } = show({ name: 'Oaxaca Valley' })
  const chips = within(card.getByRole('group', { name: 'Spoken here:' })).getAllByRole('button')
  const spanish = chips.find(chip => chip.textContent!.toLowerCase().startsWith('español'))!
  expect(spanish).toHaveAttribute('data-supported')
  const others = chips.filter(chip => chip !== spanish)
  for (const chip of others) expect(chip).not.toHaveAttribute('data-supported')
})

const HUB: NetNode = {
  villageId: 'village-1', placeId: 'one', name: 'Mérida', lat: 20.97, lon: -89.62, languageId: 'spanish', varietyId: 'spanish-mexico', peopleK: 921,
  rank: 1, upgradeCost: 60, feederCount: 0, synergyPct: 0, radiusKm: 180, maxLinkKm: 520, clusterId: 'cluster-1', hops: 0, reachKm: 180, range: null,
  next: { rank: 2, maxLinkKm: 806, reachKm: 243, links: ['Belize City'], uncovers: 4 },
}
const RANGE: TownRange = {
  percent: 33, cleared: { done: 6, all: 6, percent: 20, most: 20 }, improvements: { done: 0, all: 6, percent: 0, most: 12 },
  places: [{ role: 'gym', state: 'open', percent: 10, price: null }, { role: 'home', state: 'open', percent: 3, price: null }],
}

it('says how much farther a town reaches, and with a hub how far that is', () => {
  const { card } = show({ name: 'Mérida' }, 'english', { range: RANGE }), line = () => screen.getByRole('region').querySelector('.town-range')!
  expect(line().querySelector('summary')).toHaveTextContent('Range ×1.33')
  expect(card.getByRole('img', { name: 'Gym' })).toBeInTheDocument()
  expect(line()).not.toHaveTextContent('km')
  cleanup()
  show({ name: 'Mérida' }, 'german', { range: RANGE }, { hub: { ...HUB, range: RANGE } })
  expect(line()).toHaveTextContent('Land 180 km, Links 520 km')
  // Nobody has been there yet, or nobody lives there.
  cleanup()
  show({ name: 'Mérida' })
  expect(document.querySelector('.town-range')).toBeNull()
})

const MISS: NearMiss = { villageId: 'village-1', otherId: 'city-puebla', otherName: 'Puebla', shortKm: 40, rankThatReaches: 2 }

it('says what the next rank of a hub brings, and then what it costs', () => {
  const { card } = show({ name: 'Mérida' }, 'english', {}, { hub: HUB, coins: 60 }), offer = card.getByRole('group', { name: 'SkellyNet' })
  expect(offer).toHaveTextContent(/^Links reach 806 km: Belize CityFrees 63 km more land, 4 new placesRank 260$/)
  fireEvent.click(within(offer).getByRole('button', { name: /^Rank 2/ }))
  expect(events.onUpgradeHub).toHaveBeenCalledExactlyOnceWith('village-1')
  fireEvent.click(card.getByRole('button', { name: 'SkellyNet' }))
  expect(events.onOpenNetwork).toHaveBeenCalledExactlyOnceWith('village-1')
})

it('says how many coins are missing for it', () => {
  const { card } = show({ name: 'Mérida' }, 'english', {}, { hub: HUB, coins: 59 })
  expect(card.getByRole('button', { name: /^Rank 2/ })).toBeDisabled()
  expect(card.getByText('1 more coin')).toBeInTheDocument()
})

it('makes a goal of the town that the next rank reaches', () => {
  const says = (miss: NearMiss, locale?: UiLang) => { cleanup(); return show({ name: 'Mérida' }, locale, {}, { hub: HUB, miss, coins: 100 }).card.getByRole('group', { name: 'SkellyNet' }).textContent }
  // The button that gets there is right beside it, so nothing else has to be said about links.
  expect(says(MISS)).toBe('40 km short of PueblaFrees 63 km more land, 4 new placesRank 260')
  expect(says(MISS, 'german')).toBe('Noch 40 km bis PueblaBefreit 63 km mehr Land, 4 neue OrteRang 260')
  // A town that needs more than the next rank waits on the board.
  for (const rankThatReaches of [4, null]) expect(says({ ...MISS, rankThatReaches })).toBe('Links reach 806 km: Belize CityFrees 63 km more land, 4 new placesRank 260')
})

it('has nothing more to offer to a hub of the highest rank', () => {
  const { card } = show({ name: 'Mérida' }, 'english', {}, { hub: { ...HUB, rank: 4, upgradeCost: 0, next: null }, miss: { ...MISS, rankThatReaches: null }, coins: 900 }), offer = card.getByRole('group', { name: 'SkellyNet' })
  expect(offer).toHaveTextContent(/^40 km short of Puebla$/)
  expect(within(offer).queryByRole('button')).not.toBeInTheDocument()
  // Nothing else says in words what the four steps are.
  expect(card.getByText('Rank 4')).not.toHaveClass('sr-only')
})
