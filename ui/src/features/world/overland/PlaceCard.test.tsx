// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../components/localization/i18n'
import type { UiLang } from '../../../domain/localization'
import PlaceCard from './PlaceCard'
import { OverlandWorld, type OverlandPlace, type OverlandSpot } from './state'

afterEach(() => { cleanup(); localStorage.clear() })

const events = { onClose: vi.fn(), onEnter: vi.fn(), onWhoTold: vi.fn(), onLanguage: vi.fn() }
function show(place: Partial<OverlandPlace>, locale: UiLang = 'english', more: Partial<OverlandSpot> = {}) {
  const [spot] = new OverlandWorld([{ id: 'one', name: '', village: true, lat: 17, lon: -96.7, icon: null, known: '', who: '', gives: '', landing: false, ...place }]).spots
  Object.assign(spot, more)
  render(<I18nProvider locale={locale}><PlaceCard spot={spot} visibility="caught" talked={null} lit={new Map()} called={(code, own) => ({ name: code === 'nah' ? 'Nahuatl' : own, own, supported: code === 'es' })} {...events} /></I18nProvider>)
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
