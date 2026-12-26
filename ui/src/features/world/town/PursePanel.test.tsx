// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { createWorldStandIn, worldCatalog } from '../../../../tests/fixtures/world'
import { I18nProvider } from '../../../components/localization/i18n'
import { PursePanel } from './PursePanel'

const { economy_rewards: pay } = worldCatalog.behavioralShaping
const { coins_per_message: made } = pay
const byWay = [['You say your answer aloud', made.said], ['You type your answer', made.typed], ['You build your answer out of words', made.built], ['You pick your answer', made.picked], ['You pick it after a line that did not answer', made.picked_after_a_miss]]
beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })

it('says what every coin was for, and everything that pays', () => {
  const world = createWorldStandIn({ villages: ['oaxaca-valley'] })
  const keeper = world.snapshot.villages[0].npcs.find(npc => npc.role === 'shopkeeper')!
  world.understand(keeper.id)
  world.decide(keeper.id, 'red')
  render(<I18nProvider locale="english"><PursePanel snapshot={world.snapshot} catalog={worldCatalog} onRules={() => {}} onClose={() => {}} /></I18nProvider>)
  const rows = (title: string) => within(screen.getByRole('region', { name: title })).getAllByRole('row').map(row => row.textContent)
  expect(rows('Latest')).toEqual([`Decided something+${pay.coins_per_wish}`, `Message+${pay.coins_per_message.typed}`])
  expect(rows('Earning coins')).toEqual([
    ...byWay.map(([label, amount]) => `${label}${amount}`), `You correct your own message${pay.coins_per_self_repair}`, `You look something up${pay.coins_per_lookup}`, `You look into what the AI did${pay.coins_per_inspection}`,
    `You say something aloud in practice${pay.coins_per_practice}`, `You decide something for somebody${pay.coins_per_wish}`, `You say goodbye yourself${pay.coins_per_goodbye}`, `You give a present${pay.coins_per_gift}`, `You finish a visit${pay.coins_per_finished_visit}`, `A friendship gains a heart${pay.coins_per_new_heart}`,
  ])
})
