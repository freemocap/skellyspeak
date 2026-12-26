// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { worldCatalog } from '../../../tests/fixtures/world'
import { I18nProvider } from '../../components/localization/i18n'
import { WorldRules } from './WorldRules'

const { behavioralShaping: policy, phrasebook, templates } = worldCatalog
const { economy_rewards: pay, shop_pricing: shop, growth, near_miss: nearMiss, thorns, variable_rewards: tips, visits } = policy
beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })

const open = (onClose = vi.fn()) => {
  render(<I18nProvider locale="english"><WorldRules catalog={worldCatalog} onClose={onClose} /></I18nProvider>)
  return onClose
}
/** One table as pairs of what happens and what it is worth. */
const table = (title: string) => Object.fromEntries(within(screen.getByRole('region', { name: title })).getAllByRole('row').map(row => [within(row).getByRole('rowheader').textContent, within(row).getByRole('cell').textContent]))

it('says again what this world is about', () => {
  open()
  expect(screen.getByRole('region', { name: 'Babel Brambles' })).toHaveTextContent('Babel brambles grow wherever people stop understanding each other.')
})

it('lists every amount the village pays and takes, straight from the policy in force', () => {
  open()
  expect(table('Babel brambles')).toEqual({
    'A villager understands your reply': '1 patch', 'A whole visit, whatever was understood, at least': `${thorns.whole_visit_at_least} patches`,
    'Left for a talk with whoever is stuck there': `${thorns.left_for_their_own_talk} patches`,
    'Answers you pick that let go of one patch together': String(thorns.picked_lines_per_patch),
    ...Object.fromEntries(templates.location_archetypes.filter(place => place.thorns > 0).map(place => [place.tiers[0].name, `${place.thorns} patches`])),
  })
  expect(table('Earning coins')).toEqual({
    'You say your answer aloud': String(pay.coins_per_message.said),
    'You type your answer': String(pay.coins_per_message.typed),
    'You build your answer out of words': String(pay.coins_per_message.built),
    'You pick your answer': String(pay.coins_per_message.picked),
    'You pick it after a line that did not answer': String(pay.coins_per_message.picked_after_a_miss),
    'You correct your own message': String(pay.coins_per_self_repair),
    'You look something up': String(pay.coins_per_lookup),
    'You look into what the AI did': String(pay.coins_per_inspection),
    'You say something aloud in practice': String(pay.coins_per_practice),
    'You decide something for somebody': String(pay.coins_per_wish),
    'You say goodbye yourself': String(pay.coins_per_goodbye),
    'You give a present': String(pay.coins_per_gift),
    'You finish a visit': String(pay.coins_per_finished_visit),
    'Extra on that for each level above Absolute zero': String(pay.coins_per_level_step),
    'A friendship gains a heart': String(pay.coins_per_new_heart),
    ...Object.fromEntries(tips.drop_table.map(tip => [`${tip.label}: comes with ${Math.round(tip.probability * 100)}% of messages to villagers`, String(tip.coin_amount)])),
  })
  expect(table('Spending coins')).toEqual({
    'Asking for something in the language': `-${shop.target_language_discount_percent}%`,
    ...Object.fromEntries(templates.menu.map(({ phrase, price }) => [phrasebook.phrases.find(({ id }) => id === phrase)!.meaning, String(price)])),
  })
  expect(table('Visits')).toEqual({
    'Replies before a villager says goodbye': String(visits.replies), 'At the welcome center': String(visits.guide_replies), 'An unfinished visit waits for you': `${visits.resume_within_hours} hours`,
    'Visits with most replies understood before the next level is offered': String(visits.next_level_after),
  })
  expect(screen.getByRole('region', { name: 'Visits' })).toHaveTextContent('With somebody who is stuck, a visit goes on until they are free.')
  const gifts = templates.shop_items.map(item => item.npc_gift_bonus)
  expect(table('Friendship')).toEqual({
    'A villager understands your reply': `+${growth.friendship_xp_per_understood_turn}`, 'You finish a visit': `+${growth.friendship_xp_per_finished_visit}`, 'You buy by asking': `+${shop.target_language_friendship_bonus}`, 'You buy by pointing': `+${shop.gesture_friendship_bonus}`,
    'You give a present': `+${Math.min(...gifts)} to +${Math.max(...gifts)}`, 'Points for one heart': String(growth.friendship_xp_per_heart),
  })
  expect(screen.getByRole('dialog')).toHaveTextContent(`within ${nearMiss.surface_when_within_percent}% of its price`)
  expect(screen.getByRole('dialog')).toHaveTextContent(`Rules in force: ${policy.policy_id}`)
})

it('closes', () => {
  const onClose = open()
  fireEvent.click(screen.getByRole('button', { name: 'Close How the village works' }))
  expect(onClose).toHaveBeenCalledOnce()
})
