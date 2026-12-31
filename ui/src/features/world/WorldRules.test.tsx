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
/** One subject, which is folded away until somebody opens it. */
const fold = (title: string) => { const found = screen.getByRole<HTMLDetailsElement>('group', { name: title }); found.open = true; return found }
/** One table as pairs of what happens and what it is worth. */
const table = (title: string) => Object.fromEntries(within(fold(title)).getAllByRole('row').map(row => [within(row).getByRole('rowheader').textContent, within(row).getByRole('cell').textContent]))

it('says again what this world is about', () => {
  open()
  expect(screen.getByRole('dialog')).toHaveTextContent('Babel brambles grow where people stop understanding each other.')
})

it('shows one subject at a time, and none until one is asked for', () => {
  open()
  const folds = [...document.querySelectorAll<HTMLDetailsElement>('.folds > details')]
  expect(folds.map(one => one.querySelector('summary')!.textContent)).toEqual(['Babel brambles', 'Range', 'Earning coins', 'Gym', 'Garden', 'Café', 'Square', 'Prices', 'Visits', 'Difficulty', 'Friendship', 'Sources'])
  expect(folds.some(one => one.open)).toBe(false)
  // The browser closes one when another of the same name opens.
  expect(new Set(folds.map(one => one.name)).size).toBe(1)
})

it('lists every amount the village pays and takes, straight from the policy in force', () => {
  open()
  expect(table('Babel brambles')).toEqual({
    'Each reply they understand': '1 patch', 'A whole visit, at least': `${thorns.whole_visit_at_least} patches`,
    'Kept for the person stuck there': `${thorns.left_for_their_own_talk} patches`,
    'Picked answers for one patch': String(thorns.picked_lines_per_patch),
    ...Object.fromEntries(templates.location_archetypes.filter(place => place.thorns > 0).map(place => [place.tiers[0].name, `${place.thorns} patches`])),
  })
  const { town_range: range } = policy, more = (percent: number) => `+${percent}%`
  const [cafe_, gym_, garden_, workshop, cottage] = range.places.map(({ percent }) => more(percent))
  expect(table('Range')).toEqual({ 'All brambles cleared': more(range.cleared), Café: cafe_, Gym: gym_, Garden: garden_, Workshop: workshop, Cottage: cottage, 'Each improvement, and each bag': more(range.improvement) })
  expect(table('Earning coins')).toEqual({
    'Say it': String(pay.coins_per_message.said),
    'Type it': String(pay.coins_per_message.typed),
    'Build it': String(pay.coins_per_message.built),
    'Pick it': String(pay.coins_per_message.picked),
    'Pick it on the second try': String(pay.coins_per_message.picked_after_a_miss),
    'Correct your own message': String(pay.coins_per_self_repair),
    'Look up a word': String(pay.coins_per_lookup),
    'Look into the AI': String(pay.coins_per_inspection),
    'Speak in Practice': String(pay.coins_per_practice), 'Paid takes of one line a day': String(pay.paid_takes_per_line_a_day),
    'Decide something for them': String(pay.coins_per_wish),
    'Say goodbye': String(pay.coins_per_goodbye),
    'Give a present': String(pay.coins_per_gift),
    'Finish a visit': String(pay.coins_per_finished_visit),
    'Extra for each level above Absolute zero': String(pay.coins_per_level_step),
    'Gain a heart': String(pay.coins_per_new_heart),
    ...Object.fromEntries(tips.drop_table.map(tip => [`${tip.label}: ${Math.round(tip.probability * 100)}% of messages`, String(tip.coin_amount)])),
  })
  const { gym } = policy
  expect(table('Gym')).toEqual({
    'Build it on an empty lot': String(gym.price), 'Punching bag': String(gym.equipment.bag), 'Speed bag': String(gym.equipment.speed_bag), 'Lift a line': String(gym.coins_per_lift), 'Lift a new or rested line': String(gym.coins_per_rested_lift),
    'Bronze, from 25%': String(gym.medals.bronze.coins), 'Silver, from 70%': String(gym.medals.silver.coins), 'Gold, from 90%': String(gym.medals.gold.coins),
    'Purse for each line': String(gym.purse_per_line), 'Score for each lamp': '25% · 60% · 90%', 'Days of rest, each time it goes well': '1 · 2 · 4 · 8 · 16',
    'A combination, from 60%': String(gym.bag.coins_per_combo), 'A combination, from 90%': String(gym.bag.coins_per_clean_combo), 'Right words for a coin': String(gym.speed_bag.right_per_coin), 'A new record at a bag': String(gym.bag.coins_for_a_record),
  })
  expect(fold('Gym')).toHaveTextContent('Looking at covered words empties the purse.')
  const { garden } = policy
  expect(table('Garden')).toEqual({
    'A word that has grown': String(garden.coins.grown), 'Pick the flower': String(garden.coins.flower), 'More beetles than ever before': String(garden.coins.record), 'A word said right while watering': String(garden.coins.per_watered),
    'Beetles freed for a coin, slingshot': String(garden.coins.freed_per_coin.slingshot), 'Beetles freed for a coin, megaphone': String(garden.coins.freed_per_coin.megaphone), 'Days of rest, each time it grows': '1 · 2 · 4 · 8 · 16',
  })
  const { cafe } = policy
  expect(table('Café')).toEqual({
    'A guest served right at once': String(cafe.coins_at_once), 'A guest served later': String(cafe.coins_later), 'Saying an order back': String(cafe.coins_for_a_tip),
    'Every guest right at once': String(cafe.coins_for_all_at_once), 'Right by ear, for longer orders': `${cafe.up_from} / ${cafe.guests_per_shift}`,
    'A guest in the rush': String(cafe.rush.coins_per_guest), 'A new record in the rush': String(cafe.rush.coins_for_a_record),
  })
  const { square } = policy
  expect(table('Square')).toEqual({
    'Found at once, more when harder': `${square.steps[0].at_once} to ${square.steps.at(-1)!.at_once}`, 'Found later': String(square.coins.later), 'Extra for sooner, without reading': String(square.coins.early), 'All of them at once': String(square.coins.all_at_once),
    'A better round than ever before': String(square.coins.record), 'Wrong ones until that person waves': String(square.waves_after),
  })
  expect(table('Prices')).toEqual({
    'Discount for asking': `-${shop.target_language_discount_percent}%`,
    ...Object.fromEntries(templates.menu.map(({ phrase, price }) => [phrasebook.phrases.find(({ id }) => id === phrase)!.meaning, String(price)])),
    'An improvement is pointed out at this share of its price': `${100 - nearMiss.surface_when_within_percent}%`,
  })
  expect(table('Visits')).toEqual({
    'Replies in a visit': String(visits.replies), 'At the welcome center': String(visits.guide_replies), 'An unfinished visit waits': `${visits.resume_within_hours} hours`,
  })
  expect(fold('Visits')).toHaveTextContent('Say goodbye to end a visit.')
  const gifts = templates.shop_items.map(item => item.npc_gift_bonus)
  expect(table('Friendship')).toEqual({
    'Each reply they understand': `+${growth.friendship_xp_per_understood_turn}`, 'Finish a visit': `+${growth.friendship_xp_per_finished_visit}`, 'Buy by asking': `+${shop.target_language_friendship_bonus}`, 'Buy by pointing': `+${shop.gesture_friendship_bonus}`,
    'Give a present': `+${Math.min(...gifts)} to +${Math.max(...gifts)}`, 'Points for one heart': String(growth.friendship_xp_per_heart),
  })
  expect(fold('Sources')).toHaveTextContent(`Rules: ${policy.policy_id}`)
  expect(fold('Sources')).toHaveTextContent('Natural Earth')
})

it('closes', () => {
  const onClose = open()
  fireEvent.click(screen.getByRole('button', { name: 'Close How the village works' }))
  expect(onClose).toHaveBeenCalledOnce()
})
