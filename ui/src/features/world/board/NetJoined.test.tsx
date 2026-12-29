// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { hubAt, linkOf, netOf } from '../../../../tests/fixtures/skellynet-sample'
import { I18nProvider } from '../../../components/localization/i18n'
import type { UiLang } from '../../../domain/localization'
import type { Net } from './net'
import NetJoined, { newHubs } from './NetJoined'

const TUXTLA = hubAt('t', 0, { name: 'Tuxtla Gutiérrez' })
const net = (links: Parameters<typeof netOf>[1] = [], misses: Parameters<typeof netOf>[2] = []): Net =>
  netOf([...Object.entries({ o: 'Oaxaca Valley', p: 'Puebla', m: 'Mérida', v: 'Veracruz', b: 'Belize City' }).map(([id, name], nth) => hubAt(id, nth + 1, { name })), TUXTLA], links, misses)
const MISS = { villageId: 't', otherId: 'b', otherName: 'Belize City', shortKm: 74, rankThatReaches: 2 }

function show(snapshot: Net, locale: UiLang = 'english') {
  cleanup()
  const onDone = vi.fn()
  render(<I18nProvider locale={locale}><NetJoined node={TUXTLA} snapshot={snapshot} onDone={onDone} /></I18nProvider>)
  return { onDone, says: screen.getByRole('status').textContent }
}

it('says which towns it is linked to, the nearest first', () => {
  expect(show(net([linkOf('t', 'm', 700), linkOf('o', 't', 381), linkOf('o', 'p', 200)])).says).toBe('Tuxtla Gutiérrez is on SkellyNetLinked to Oaxaca Valley and Mérida')
})

it('names three of many, and says how many more there are', () => {
  expect(show(net(['o', 'p', 'm', 'v', 'b'].map((id, nth) => linkOf('t', id, nth + 1)))).says).toBe('Tuxtla Gutiérrez is on SkellyNetLinked to Oaxaca Valley, Puebla, Mérida, +2')
})

it('says how far it is to the closest town where it has no link yet', () => {
  // A border that nobody has bridged is none.
  const alone = net([linkOf('t', 'b', 500, 'border')], [{ ...MISS, villageId: 'o', shortKm: 9 }, MISS])
  expect(show(alone).says).toBe('Tuxtla Gutiérrez is on SkellyNet74 km short of Belize City')
  expect(show(alone, 'german').says).toContain('Noch 74 km bis Belize City')
})

it('says how far links reach for the first town of all, which has nobody to link to', () => {
  expect(show(net()).says).toBe(`Tuxtla Gutiérrez is on SkellyNetLinks reach ${TUXTLA.maxLinkKm} km`)
})

it('is over with a press on it or on the map, and with Escape', () => {
  const { onDone } = show(net()), card = screen.getByRole('button')
  // Pressing it is one press, and not one on it and one beside it.
  fireEvent.pointerDown(card)
  fireEvent.click(card)
  expect(onDone).toHaveBeenCalledTimes(1)
  fireEvent.pointerDown(document.body)
  expect(onDone).toHaveBeenCalledTimes(2)
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(onDone).toHaveBeenCalledTimes(3)
})

it('notices the hubs that were not there before', () => {
  const now = net(), before = new Set(now.nodes.map(({ villageId }) => villageId))
  expect(newHubs(before, now)).toEqual([])
  before.delete('t')
  expect(newHubs(before, now)).toEqual([TUXTLA])
  expect(newHubs(before, null)).toEqual([])
})
