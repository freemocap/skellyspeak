// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { createWorldStandIn, worldCatalog } from '../../../tests/fixtures/world'
import { I18nProvider } from '../../components/localization/i18n'
import { WorldRules } from './WorldRules'

const { behavioralShaping: policy, templates } = worldCatalog
const { economy_rewards: pay, shop_pricing: shop, growth, near_miss: nearMiss, variable_rewards: tips, onboarding, visits } = policy
beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })

const open = (upgradeDiscount?: number, onClose = vi.fn()) => {
  render(<I18nProvider locale="english"><WorldRules catalog={worldCatalog} snapshot={createWorldStandIn({ villages: ['oaxaca-valley'], upgradeDiscount }).snapshot} onClose={onClose} /></I18nProvider>)
  return onClose
}
/** One table as pairs of what happens and what it is worth. */
const table = (title: string) => Object.fromEntries(within(screen.getByRole('region', { name: title })).getAllByRole('row').map(row => [within(row).getByRole('rowheader').textContent, within(row).getByRole('cell').textContent]))

it('lists every amount the village pays and takes, straight from the policy in force', () => {
  open()
  expect(table('Earning coins')).toEqual({
    'A villager understands your reply': String(pay.coins_per_understood_turn),
    [`Extra on that for each day of your streak, up to ${pay.streak_multiplier_cap_percent}%`]: `+${pay.streak_multiplier_per_day_percent}%`,
    'You correct your own message': String(pay.coins_per_self_repair),
    'You finish a visit': String(pay.coins_per_finished_visit),
    'Extra on that for each level above Absolute zero': String(pay.coins_per_level_step),
    'You meet somebody new': String(pay.coins_per_first_meeting),
    'A friendship gains a heart': String(pay.coins_per_new_heart),
    ...Object.fromEntries(tips.drop_table.map(tip => [`${tip.label}: comes with ${Math.round(tip.probability * 100)}% of understood replies`, String(tip.coin_amount)])),
  })
  expect(table('Spending coins')).toEqual({ 'Asking for something in the language': `-${shop.target_language_discount_percent}%`, 'Off your first improvement': String(onboarding.first_upgrade_discount_coins) })
  expect(table('Visits')).toEqual({
    'Replies before a villager says goodbye': String(visits.replies), 'At the welcome center': String(visits.guide_replies), 'An unfinished visit waits for you': `${visits.resume_within_hours} hours`,
    'Visits with most replies understood before the next level is offered': String(visits.next_level_after),
  })
  const gifts = templates.shop_items.map(item => item.npc_gift_bonus)
  expect(table('Friendship')).toEqual({
    'A villager understands your reply': `+${growth.friendship_xp_per_understood_turn}`, 'You finish a visit': `+${growth.friendship_xp_per_finished_visit}`, 'You buy by asking': `+${shop.target_language_friendship_bonus}`, 'You buy by pointing': `+${shop.gesture_friendship_bonus}`,
    'You give a present': `+${Math.min(...gifts)} to +${Math.max(...gifts)}`, 'Points for one heart': String(growth.friendship_xp_per_heart),
  })
  expect(table('Village level')).toEqual({
    'A villager understands your reply': `+${growth.town_xp_per_understood_turn}`, 'You buy something': `+${growth.town_xp_per_purchase}`, 'You improve a place': `+${growth.town_xp_per_upgrade}`, 'Points for one level': String(growth.town_xp_per_level),
  })
  expect(screen.getByRole('dialog')).toHaveTextContent(`within ${nearMiss.surface_when_within_percent}% of its price`)
  expect(screen.getByRole('dialog')).toHaveTextContent(`Rules in force: ${policy.policy_id}`)
})

it('is right that some places wait for a level', () => {
  open()
  expect(screen.getByRole('region', { name: 'Village level' })).toHaveTextContent('Some places can only be built from a certain level.')
  expect(templates.location_archetypes.some(place => place.unlock_town_level > 1)).toBe(true)
})

it('says when the welcome discount is gone', () => {
  open(0)
  expect(table('Spending coins')).toHaveProperty('Off your first improvement (used)')
})

it('closes', () => {
  const onClose = open()
  fireEvent.click(screen.getByRole('button', { name: 'Close How the village works' }))
  expect(onClose).toHaveBeenCalledOnce()
})
