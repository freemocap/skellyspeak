// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { answerNative, type NativeStandIn } from '../../../../tests/fixtures/native'
import { pass, until } from '../../../../tests/fixtures/pace'
import { createWorldStandIn, worldCatalog, type StandInOptions, type WorldStandIn } from '../../../../tests/fixtures/world'
import { I18nProvider } from '../../../components/localization/i18n'
import { askingPrice } from '../../../domain/world/economy'
import { loadLanguages } from '../../../platform/ipc/tauri'
import { useWorldStore } from '../../../state/world/world'
import { TownScene } from './TownScene'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
// Whole villages are drawn and walked through, which takes a slow machine a while.
vi.setConfig({ testTimeout: 30_000 })

const NOON = new Date('2026-06-21T18:00:00Z')
const { behavioralShaping: policy, templates } = worldCatalog
const { residents } = worldCatalog.regions.regions.find(region => region.id === 'oaxaca-valley')!
const named = (villager: string) => residents.find(person => person.villager === villager)!.name
const tiersOf = (kind: string) => templates.location_archetypes.find(entry => entry.id === kind)!.tiers
const LOAF = templates.shop_items.find(item => item.id === 'warm-loaf')!
const KEEPER = 'village-1:shopkeeper'
const FRIEND = 'village-1:greeter-neighbor'

let stand: WorldStandIn
let native: NativeStandIn
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear() })

async function open(options: StandInOptions = {}, before: () => void = () => {}) {
  stand = createWorldStandIn({ villages: ['oaxaca-valley'], ...options })
  native = answerNative((command, args) => command === 'get_snapshot' ? { languages: bundledLanguages } : stand.answer(command, args))
  before()
  await loadLanguages()
  await useWorldStore.getState().load()
  const seen = { onReady: vi.fn(), onFailed: vi.fn(), onLeave: vi.fn(), onRules: vi.fn(), onTalk: vi.fn<(npcId: string, errand: string | null) => Promise<boolean>>(async () => true) }
  function Host() {
    const { catalog, snapshot } = useWorldStore()
    return <I18nProvider locale="english"><TownScene catalog={catalog!} snapshot={snapshot!} village={snapshot!.villages[0]} active now={NOON} {...seen} /></I18nProvider>
  }
  render(<Host />)
  await until(() => expect(seen.onReady).toHaveBeenCalledOnce())
  return seen
}
const button = (name: string | RegExp, among: HTMLElement = document.body) => within(among).getByRole('button', { name })
const press = (name: string | RegExp, among?: HTMLElement) => fireEvent.click(button(name, among))
/** The names that hang over the village itself, apart from anything around it. */
const inTown = () => document.querySelector<HTMLElement>('.town-layer')!
const emptyPlots = () => within(inTown()).queryAllByRole('button', { name: 'Look at: Empty plot' })
/** Walk up to somebody or something and wait for what opens there. */
const goTo = async (what: HTMLElement, title: string) => { fireEvent.click(what); return await until(() => screen.getByRole('dialog', { name: title })) }
const meet = (villager: string) => goTo(button(`Talk to ${named(villager)}`, inTown()), named(villager))
const counter = () => button(/^Bag and coins: /)
const say = (text: string) => until(() => { expect(screen.getAllByRole('status').some(status => status.textContent === text), text).toBe(true) })

describe('getting your bearings', () => {
  it('says how to walk until the learner has', async () => {
    await open()
    expect(screen.getByText('Press where you want to walk, or use the arrow keys.')).toBeInTheDocument()
    await meet('shopkeeper')
    press(`Close ${named('shopkeeper')}`)
    expect(screen.queryByText('Press where you want to walk, or use the arrow keys.')).not.toBeInTheDocument()
    cleanup()
    await open()
    expect(screen.queryByText('Press where you want to walk, or use the arrow keys.')).not.toBeInTheDocument()
  })

  it('opens what is within reach from the keyboard, but leaves typing and shortcuts alone', async () => {
    await open()
    await meet('shopkeeper')
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(button(`Talk to ${named('shopkeeper')}`, document.querySelector<HTMLElement>('.town-prompt')!)).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'e', ctrlKey: true })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'e' })
    await until(() => screen.getByRole('dialog', { name: named('shopkeeper') }))
  })

  it('shows the time people there have', async () => {
    // By the sun it is only about twenty to six in Málaga then.
    await open({ villages: ['andalusia-coast'] })
    expect(screen.getByText('8:00 PM')).toBeInTheDocument()
  })

  it('leaves for the map from its corner', async () => {
    const { onLeave } = await open()
    press('World map')
    expect(onLeave).toHaveBeenCalledOnce()
  })
})

describe('the shop', () => {
  it('sells to a pointed finger at the full price', async () => {
    await open({ coins: 40 })
    const keeper = await meet('shopkeeper')
    press('See the shelves', keeper)
    press(`Point at it: ${LOAF.label}, ${LOAF.base_cost} coins`)
    await say(`In your bag: ${LOAF.label}`)
    expect(native.asked('purchase_shop_item')).toMatchObject([{ input: { villageId: 'village-1', itemId: LOAF.id, purchaseMode: 'gesture_assisted' } }])
    expect(counter()).toHaveAccessibleName(`Bag and coins: ${40 - LOAF.base_cost} coins`)
    expect(counter()).toHaveTextContent('1')
  })

  it('sends the learner to ask first, and sells for less once they were understood', async () => {
    const asked = askingPrice(policy, LOAF.base_cost)
    const { onTalk } = await open({ coins: 40 })
    press('See the shelves', await meet('shopkeeper'))
    press(`Ask for it: ${LOAF.label}, ${asked} coins`)
    await until(() => expect(onTalk).toHaveBeenCalledExactlyOnceWith(KEEPER, LOAF.id))
    await until(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(native.asked('purchase_shop_item')).toHaveLength(0)

    stand.understand(KEEPER)
    await useWorldStore.getState().refresh()
    const balance = stand.snapshot.coinBalance
    press('See the shelves', await meet('shopkeeper'))
    press(`Ask for it: ${LOAF.label}, ${asked} coins`)
    await say(`In your bag: ${LOAF.label}`)
    expect(onTalk).toHaveBeenCalledOnce()
    expect(stand.snapshot.coinBalance).toBe(balance - asked)
  })

  it('keeps out of reach what costs more than there is, except for asking about it', async () => {
    await open({ coins: 5 })
    press('See the shelves', await meet('shopkeeper'))
    expect(button(`Point at it: ${LOAF.label}, ${LOAF.base_cost} coins`)).toBeDisabled()
    expect(button(new RegExp(`^Ask for it: ${LOAF.label}`))).toBeEnabled()
    expect(screen.queryByText(templates.shop_items.find(item => item.required_shop_tier > 1)!.label)).not.toBeInTheDocument()
  })
})

describe('making friends', () => {
  it('gives away what is in the bag, and says when a heart is won', async () => {
    const gift = templates.shop_items.reduce((best, item) => item.required_shop_tier === 1 && item.npc_gift_bonus > best.npc_gift_bonus ? item : best, LOAF)
    const enough = Math.ceil(policy.growth.friendship_xp_per_heart / gift.npc_gift_bonus)
    await open({ coins: 500 }, () => { for (let count = 0; count < enough; count += 1) stand.answer('purchase_shop_item', { input: { villageId: 'village-1', itemId: gift.id, purchaseMode: 'gesture_assisted', actionId: `a-${count}` } }) })
    const friend = await meet('greeter-neighbor')
    press('Give something', friend)
    for (let given = 0; given < enough; given += 1) {
      press(new RegExp(gift.label), friend)
      await until(() => expect(native.asked('give_item')).toHaveLength(given + 1))
      await pass(0.1)
    }
    expect(native.asked('give_item')[0]).toMatchObject({ input: { villageId: 'village-1', npcId: FRIEND } })
    expect(within(friend).getByRole('img', { name: 'Friendship: 1 heart' })).toBeInTheDocument()
    expect(within(friend).getByText('Your bag is empty. The shop sells things to give.')).toBeInTheDocument()
    await say(`${named('greeter-neighbor')}: 1 heart`)
  })
})

describe('building', () => {
  const cafe = tiersOf('cafe')[0]

  it('puts up a building, and somebody moves in', async () => {
    await open({ coins: 200 })
    const slotId = stand.snapshot.villages[0].buildings.find(entry => entry.archetypeId === 'cafe')!.slotId
    const plot = await goTo(emptyPlots()[0], 'Empty plot')
    expect(plot).toHaveTextContent(`${named('barista')} moves in when it is built.`)
    press(/^Build/, plot)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await say(`${named('barista')} has moved in.`)
    expect(native.asked('upgrade_building')).toMatchObject([{ input: { villageId: 'village-1', slotId } }])
    await until(() => { button(`Look at: ${cafe.name}`, inTown()); button(`Talk to ${named('barista')}`, inTown()) })
  })

  it('stops the hammering when it turns out not to be possible', async () => {
    await open({ coins: 200 })
    native.refuse('upgrade_building', 'Not enough coins.')
    const before = emptyPlots().length
    press(/^Build/, await goTo(emptyPlots()[0], 'Empty plot'))
    await until(() => expect(useWorldStore.getState().error).toBe('Not enough coins.'))
    await pass(4)
    expect(screen.queryByText(/has moved in/)).not.toBeInTheDocument()
    expect(emptyPlots()).toHaveLength(before)
  })

  it('names the level a plot is waiting for instead of a price', async () => {
    const locked = templates.location_archetypes.find(entry => entry.unlock_town_level > 1)!
    await open({ coins: 500 })
    // The notice board on the square lists every plan in the village.
    const square = tiersOf('plaza')[0].name
    const board = await goTo(button(`Look at: ${square}`, inTown()), square)
    const plans = within(board).getByRole('region', { name: 'Plans for the village' })
    expect(within(plans).getByRole('button', { name: new RegExp(locked.tiers[0].name) })).toHaveTextContent(`Level ${locked.unlock_town_level}`)
    press(new RegExp(locked.tiers[0].name), plans)
    const plot = await until(() => screen.getByRole('dialog', { name: 'Empty plot' }))
    expect(plot).toHaveTextContent(`Opens at village level ${locked.unlock_town_level}`)
    expect(within(plot).queryByRole('button', { name: /^Build/ })).not.toBeInTheDocument()
  })

  it('says when talking has raised the village a level, and what that opened', async () => {
    await open()
    const workshop = templates.location_archetypes.find(entry => entry.unlock_town_level === 2)!
    const turns = Math.ceil(policy.growth.town_xp_per_level / policy.growth.town_xp_per_understood_turn)
    const plate = () => screen.getByText(/^Level \d+$/)
    expect(plate()).not.toHaveAttribute('data-raised')
    for (let turn = 0; turn < turns; turn += 1) stand.understand(KEEPER)
    await act(async () => { await useWorldStore.getState().refresh() })
    await say(`Oaxaca Valley is now level 2. New in the plans: ${workshop.tiers[0].name}`)
    expect(plate()).toHaveTextContent('Level 2')
    expect(plate()).toHaveAttribute('data-raised')
  })

  it('tells one piece of news after the other', async () => {
    await open({ coins: 200 }, () => {
      // One building away from the next level.
      const missing = policy.growth.town_xp_per_level - policy.growth.town_xp_per_upgrade
      for (let xp = 0; xp < missing; xp += policy.growth.town_xp_per_understood_turn) stand.understand(KEEPER)
    })
    press(/^Build/, await goTo(emptyPlots()[0], 'Empty plot'))
    await say(`${named('barista')} has moved in.`)
    await say(`Oaxaca Valley is now level 2. New in the plans: ${templates.location_archetypes.find(entry => entry.unlock_town_level === 2)!.tiers[0].name}`)
    await pass(5)
    expect(screen.queryByText(/is now level/)).not.toBeInTheDocument()
  })

  it('points at what is within reach, and leads there', async () => {
    await open({ coins: 200 })
    press(/^You can build: /)
    await until(() => screen.getByRole('dialog'))
  })
})

describe('the bag', () => {
  it('opens and closes from the same button', async () => {
    await open()
    const pressFully = () => { fireEvent.pointerDown(counter()); fireEvent.pointerUp(counter()); fireEvent.click(counter()) }
    pressFully()
    expect(screen.getByRole('dialog', { name: 'Bag and coins' })).toHaveTextContent('Your bag is empty.')
    expect(counter()).toHaveAttribute('aria-expanded', 'true')
    pressFully()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(counter()).toHaveAttribute('aria-expanded', 'false')
  })

  it('lists what came and went, newest first, and leads to the rules', async () => {
    const { onRules } = await open({ coins: 40 }, () => {
      stand.understand(KEEPER)
      stand.answer('purchase_shop_item', { input: { villageId: 'village-1', itemId: LOAF.id, purchaseMode: 'gesture_assisted', actionId: 'a' } })
    })
    fireEvent.click(counter())
    const bag = screen.getByRole('dialog', { name: 'Bag and coins' })
    expect(within(bag).getByRole('list', { name: 'In your bag' })).toHaveTextContent(LOAF.label)
    const rows = within(within(bag).getByRole('region', { name: 'Latest' })).getAllByRole('row').map(row => row.textContent)
    expect(rows).toEqual([`Shopping-${LOAF.base_cost}`, `Friendship+${policy.economy_rewards.coins_per_first_meeting}`, `Understood+${policy.economy_rewards.coins_per_understood_turn}`, `Welcome gift+${policy.onboarding.starting_coins}`])
    press('How the village works', bag)
    expect(onRules).toHaveBeenCalledOnce()
  })
})
