// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { asking, phrasesFor } from '../../../domain/world/phrasebook'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { answerNative, type NativeStandIn } from '../../../../tests/fixtures/native'
import { pass, until } from '../../../../tests/fixtures/pace'
import { createWorldStandIn, worldCatalog, type StandInOptions, type WorldStandIn } from '../../../../tests/fixtures/world'
import { I18nProvider } from '../../../components/localization/i18n'
import { askingPrice } from '../../../domain/world/economy'
import type { Difficulty } from '../../../generated/contracts'
import { loadLanguages } from '../../../platform/ipc/tauri'
import { useWorldStore } from '../../../state/world/world'
import { TownScene, type HeldTalk } from './TownScene'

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
const GUIDE = 'village-1:guide'

let stand: WorldStandIn
let native: NativeStandIn
/** Holds a conversation in a window over the village. */
let hold: (talk: HeldTalk | null) => void
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear() })

async function open(options: StandInOptions = {}, before: () => void = () => {}) {
  stand = createWorldStandIn({ villages: ['oaxaca-valley'], ...options })
  native = answerNative((command, args) => command === 'get_snapshot' ? { languages: bundledLanguages } : stand.answer(command, args))
  before()
  await loadLanguages()
  await useWorldStore.getState().load()
  const seen = { onReady: vi.fn(), onFailed: vi.fn(), onLeave: vi.fn(), onRules: vi.fn(), onWater: vi.fn(), onTalk: vi.fn<(npcId: string, errand: string | null, difficulty: Difficulty | null) => Promise<boolean>>(async () => true) }
  function Host() {
    const { catalog, snapshot } = useWorldStore()
    const [talk, setTalk] = useState<HeldTalk | null>(null)
    hold = next => act(() => setTalk(next))
    return <I18nProvider locale="english"><TownScene catalog={catalog!} snapshot={snapshot!} village={snapshot!.villages[0]} active now={NOON} talk={talk} {...seen} /></I18nProvider>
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

describe('arriving in a village for the first time', () => {
  it('is received at the welcome center, with the first words before the first conversation', async () => {
    const { onTalk } = await open()
    // Nothing has been pressed.
    const guide = await until(() => screen.getByRole('dialog', { name: named('guide') }))
    expect(guide).toHaveTextContent(phrasesFor(worldCatalog.phrasebook, 'spanish', 'spanish-mexico')!.welcome.text)
    expect(guide.querySelector('.world-button.primary')).toHaveTextContent('First words')
    expect(onTalk).not.toHaveBeenCalled()
  })

  it('happens once, and never to somebody who has met the guide', async () => {
    await open()
    await until(() => screen.getByRole('dialog', { name: named('guide') }))
    cleanup()
    await open()
    await pass(12)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    cleanup(); localStorage.clear()
    await open({}, () => { stand.understand(GUIDE) })
    await pass(12)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('the first steps', () => {
  const chip = () => document.querySelector<HTMLElement>('.town-goal')
  const refresh = () => act(async () => { await useWorldStore.getState().refresh() })

  it('lead from the welcome center to a neighbor, the shop and the first improvement', async () => {
    await open({ coins: 200 })
    press(`Say hello to ${named('guide')} at the welcome center`)
    const guide = await until(() => screen.getByRole('dialog', { name: named('guide') }))
    expect(chip()).not.toBeInTheDocument()
    press(`Close ${named('guide')}`, guide)
    stand.understand(GUIDE)
    await refresh()

    press(`Say hello to ${named('greeter-neighbor')}`)
    press(`Close ${named('greeter-neighbor')}`, await until(() => screen.getByRole('dialog', { name: named('greeter-neighbor') })))
    stand.understand(FRIEND)
    await refresh()

    press('Ask for something at the shop')
    press(`Buy it: ${LOAF.label}, ${LOAF.base_cost} coins`, await until(() => screen.getByRole('dialog', { name: tiersOf('shop')[0].name })))
    await say(`In your bag: ${LOAF.label}`)
    press(`Close ${tiersOf('shop')[0].name}`)
    await until(() => button(/^You can build: /))
  })

  it('go on to the neighbors once the guide has been met', async () => {
    await open({ coins: 0 }, () => { stand.understand(GUIDE) })
    expect(chip()).toHaveTextContent(`Say hello to ${named('greeter-neighbor')}`)
  })

  it('leave somebody to talk to when everybody has been met and everything is built', async () => {
    await open({ upgradeDiscount: 0, tiers: Object.fromEntries(templates.location_archetypes.map(({ id }) => [id, 3])) }, () => {
      for (const { id } of stand.snapshot.villages[0].npcs) stand.understand(id)
      stand.answer('purchase_shop_item', { input: { villageId: 'village-1', itemId: LOAF.id, purchaseMode: 'gesture_assisted', actionId: 'a' } })
    })
    expect(chip()).toHaveTextContent(/^Talk to /)
    expect(chip()).not.toHaveAttribute('data-ready')
    fireEvent.click(chip()!)
    await until(() => screen.getByRole('dialog'))
  })
})

describe('the welcome center', () => {
  const CENTER = tiersOf('welcome')[0].name
  const { notes, groups } = phrasesFor(worldCatalog.phrasebook, 'spanish', 'spanish-mexico')!

  it('has the first words, what the language is like, and who lives there', async () => {
    const { onTalk } = await open()
    press('First words', await meet('guide'))
    const center = await until(() => screen.getByRole('dialog', { name: CENTER }))
    const words = within(center).getByRole('region', { name: 'First words' })
    for (const { label, phrases } of groups) {
      expect(words).toHaveTextContent(label)
      for (const { text, meaning } of phrases) expect(words).toHaveTextContent(`${text}${meaning}`)
    }
    for (const note of notes) expect(within(center).getByRole('region', { name: 'About Spanish' })).toHaveTextContent(note)
    // The one thing to do before the first conversation is to have it.
    expect(within(center).queryByRole('region', { name: 'Next improvement' })).not.toBeInTheDocument()
    press(`Talk to ${named('guide')}`, center)
    await until(() => expect(onTalk).toHaveBeenCalledExactlyOnceWith(GUIDE, null, null))
  })

  it('leads to a neighbor, and can be improved once the guide has been met', async () => {
    await open({ coins: 0 }, () => { stand.understand(GUIDE) })
    const center = await goTo(button(`Look at: ${CENTER}`, inTown()), CENTER)
    expect(within(center).getByRole('region', { name: 'Next improvement' })).toHaveTextContent(tiersOf('welcome')[1].name)
    press(`Keep talking with ${named('guide')}`, center)
    await until(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const again = await goTo(button(`Look at: ${CENTER}`, inTown()), CENTER)
    press(new RegExp(`^${named('home-neighbor')}`), within(again).getByRole('region', { name: 'Who lives here' }))
    await until(() => screen.getByRole('dialog', { name: named('home-neighbor') }))
  })

  it('says every name so that somebody who cannot read the script can', async () => {
    await open({ villages: ['levant-hills'] })
    const { residents: people } = worldCatalog.regions.regions.find(region => region.id === 'levant-hills')!
    const guide = people.find(person => person.villager === 'guide')!
    press(`Say hello to ${guide.romanized_name} at the welcome center`)
    const card = await until(() => screen.getByRole('dialog', { name: guide.romanized_name! }))
    expect(card).toHaveTextContent(`${guide.name}${guide.romanized_name}`)
    press('First words', card)
    const words = within(await until(() => screen.getByRole('dialog', { name: CENTER }))).getByRole('region', { name: 'First words' })
    const [first] = phrasesFor(worldCatalog.phrasebook, 'arabic', 'arabic-levantine')!.groups[0].phrases
    expect(words).toHaveTextContent(`${first.text}${first.romanized}${first.meaning}`)
    expect(within(words).getByText(first.text)).toHaveAttribute('dir', 'rtl')
  })
})

describe('coming back from somebody', () => {
  const { farewell } = phrasesFor(worldCatalog.phrasebook, 'spanish', 'spanish-mexico')!
  const { replies: whole } = policy.visits

  it('hears them say goodbye, and is told when that finished a visit', async () => {
    await open()
    await act(async () => { await useWorldStore.getState().talkTo('village-1', KEEPER) })
    for (let said = 0; said < whole; said += 1) stand.understand(KEEPER)
    useWorldStore.getState().heard(whole)
    await act(async () => { useWorldStore.getState().endVisit(); await useWorldStore.getState().refresh() })
    expect(within(inTown()).getByText(farewell.text)).toBeInTheDocument()
    await say(`You finished a visit with ${named('shopkeeper')}.`)
    await pass(5)
    expect(within(inTown()).queryByText(farewell.text)).not.toBeInTheDocument()
  })

  it('hears nothing from somebody who never got a word in', async () => {
    await open()
    await act(async () => { await useWorldStore.getState().talkTo('village-1', KEEPER) })
    act(() => useWorldStore.getState().endVisit())
    expect(within(inTown()).queryByText(farewell.text)).not.toBeInTheDocument()
  })
})

describe('the next level', () => {
  /** A whole visit in which everything was understood. */
  const visit = async (npcId: string) => {
    await act(async () => { await useWorldStore.getState().talkTo('village-1', npcId) })
    const { visitReplies } = stand.snapshot.villages[0].npcs.find(npc => npc.id === npcId)!
    for (let said = 0; said < visitReplies; said += 1) stand.understand(npcId)
    await act(async () => { useWorldStore.getState().endVisit(); await useWorldStore.getState().refresh() })
  }

  it('is news once enough visits went well, and is offered by whoever is met next', async () => {
    const { onTalk } = await open()
    for (const npcId of [GUIDE, FRIEND]) await visit(npcId)
    const card = await meet('shopkeeper')
    expect(within(card).queryByRole('button', { name: /^Next level/ })).not.toBeInTheDocument()
    press(`Close ${named('shopkeeper')}`, card)
    await visit(KEEPER)
    await say('You can now talk at the next level: Beginner')

    const again = await meet('home-neighbor')
    press('Talk', again)
    await until(() => expect(onTalk).toHaveBeenLastCalledWith('village-1:home-neighbor', null, null))
    press('Next level: Beginner', await meet('home-neighbor'))
    await until(() => expect(onTalk).toHaveBeenLastCalledWith('village-1:home-neighbor', null, 'beginner'))
  })

  it('waits until a visit that is under way is over', async () => {
    await open()
    for (const npcId of [GUIDE, FRIEND, KEEPER]) await visit(npcId)
    await act(async () => { await useWorldStore.getState().talkTo('village-1', KEEPER) })
    stand.understand(KEEPER)
    await act(async () => { await useWorldStore.getState().refresh() })
    const card = await meet('shopkeeper')
    expect(button('Keep talking', card)).toBeEnabled()
    expect(within(card).queryByRole('button', { name: /^Next level/ })).not.toBeInTheDocument()
  })
})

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
  it('calls its goods what people here call them', async () => {
    await open()
    press('See the shelves', await meet('shopkeeper'))
    const { goods } = phrasesFor(worldCatalog.phrasebook, 'spanish', 'spanish-mexico')!
    const loaf = button(`Buy it: ${LOAF.label}, ${LOAF.base_cost} coins`).closest('li')!
    expect(loaf).toHaveTextContent(`${goods[LOAF.id].text}${LOAF.label}`)
    // It is the same name the sentence that asks for it uses.
    expect(asking(worldCatalog.phrasebook, 'spanish', 'spanish-mexico', LOAF.id)!.text).toContain(goods[LOAF.id].text)
  })

  it('sells to a pointed finger at the full price', async () => {
    await open({ coins: 40 })
    const keeper = await meet('shopkeeper')
    press('See the shelves', keeper)
    press(`Buy it: ${LOAF.label}, ${LOAF.base_cost} coins`)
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
    await until(() => expect(onTalk).toHaveBeenCalledExactlyOnceWith(KEEPER, LOAF.id, null))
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
    expect(button(`Buy it: ${LOAF.label}, ${LOAF.base_cost} coins`)).toBeDisabled()
    expect(button(new RegExp(`^Ask for it: ${LOAF.label}`))).toBeEnabled()
    expect(screen.queryByText(templates.shop_items.find(item => item.required_shop_tier > 1)!.label)).not.toBeInTheDocument()
  })
})

describe('making friends', () => {
  it('gives away what is in the bag, and says when a heart is won', async () => {
    const gift = templates.shop_items.reduce((best, item) => item.required_shop_tier === 1 && item.npc_gift_bonus > best.npc_gift_bonus ? item : best, LOAF)
    const enough = Math.ceil(policy.growth.friendship_xp_per_heart / gift.npc_gift_bonus)
    await open({ coins: 500 }, () => { for (let count = 0; count < enough; count += 1) stand.answer('purchase_shop_item', { input: { villageId: 'village-1', itemId: gift.id, purchaseMode: 'gesture_assisted', actionId: `a-${count}` } }) })
    const { thanks } = phrasesFor(worldCatalog.phrasebook, 'spanish', 'spanish-mexico')!
    const friend = await meet('greeter-neighbor')
    expect(friend).not.toHaveTextContent(thanks.text)
    for (let given = 0; given < enough; given += 1) {
      press('Give something', friend)
      press(new RegExp(gift.label), friend)
      await until(() => expect(native.asked('give_item')).toHaveLength(given + 1))
      // Their answer takes the place of the bag, and says what it means.
      await until(() => expect(within(friend).getByText(thanks.text, { selector: '.sr-only' })).toBeInTheDocument())
      expect(within(friend).getByText(thanks.meaning)).toBeInTheDocument()
      expect(friend).toContainElement(document.activeElement as HTMLElement)
    }
    expect(native.asked('give_item')[0]).toMatchObject({ input: { villageId: 'village-1', npcId: FRIEND } })
    expect(within(friend).getByRole('button', { name: 'Friendship: 1 heart' })).toBeInTheDocument()
    press('Give something', friend)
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
    expect(within(plans).getByRole('button', { name: new RegExp(locked.tiers[0].name) })).toHaveTextContent(`Village level ${locked.unlock_town_level}`)
    press(new RegExp(locked.tiers[0].name), plans)
    const plot = await until(() => screen.getByRole('dialog', { name: 'Empty plot' }))
    expect(plot).toHaveTextContent(`Opens at village level ${locked.unlock_town_level}`)
    // How far off that is, and what brings it closer.
    expect(plot).toHaveTextContent(`with 0 of the ${(locked.unlock_town_level - 1) * policy.growth.town_xp_per_level} points it takes`)
    expect(plot).toHaveTextContent('Talking, buying and building all raise the village level.')
    expect(within(plot).queryByRole('button', { name: /^Build/ })).not.toBeInTheDocument()
  })

  it('explains the village level to whoever points at it', async () => {
    await open()
    const sign = screen.getByRole('button', { name: 'Village level 1' })
    fireEvent.mouseEnter(sign.parentElement!)
    const said = document.getElementById(sign.getAttribute('aria-describedby')!)!
    expect(said).toHaveTextContent(`of ${policy.growth.town_xp_per_level} points to level 2`)
    for (const { unlock_town_level: level, tiers } of templates.location_archetypes.filter(entry => entry.unlock_town_level > 1)) expect(said).toHaveTextContent(`Level ${level} opens${tiers[0].name}`)
  })

  it('says when talking has raised the village a level, and what that opened', async () => {
    await open()
    const workshop = templates.location_archetypes.find(entry => entry.unlock_town_level === 2)!
    const turns = Math.ceil(policy.growth.town_xp_per_level / policy.growth.town_xp_per_understood_turn)
    const plate = () => document.querySelector('.town-level')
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

  it('points at what is within reach once the first steps are done, and leads there', async () => {
    await open({ coins: 200, upgradeDiscount: 0 }, () => {
      stand.understand(GUIDE)
      stand.answer('purchase_shop_item', { input: { villageId: 'village-1', itemId: LOAF.id, purchaseMode: 'gesture_assisted', actionId: 'a' } })
    })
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
    expect(rows).toEqual([`Shopping-${LOAF.base_cost}`, `New friend+${policy.economy_rewards.coins_per_first_meeting}`, `Understood+${policy.economy_rewards.coins_per_understood_turn}`, `Welcome gift+${policy.onboarding.starting_coins}`])
    press('How the village works', bag)
    expect(onRules).toHaveBeenCalledOnce()
  })
})

describe('a conversation held in a window over the village', () => {
  const moment = { theirs: { turn: 1, text: '¿Cómo te llamas?' }, mine: null, doing: 'speaking' } as const
  const bubbles = () => [...inTown().querySelectorAll('.speech')].map(bubble => bubble.textContent)

  it('has what is said over their head, where there is room for it', async () => {
    await open()
    hold({ npcId: GUIDE, moment, covered: { left: 0, right: 400, bottom: 0 } })
    expect(bubbles()).toEqual(['¿Cómo te llamas?'])
  })

  it('only shows whose turn it is in a strip, where words would not fit', async () => {
    await open()
    const covered = { left: 0, right: 320, bottom: 0, strip: true }
    hold({ npcId: GUIDE, moment, covered })
    expect(bubbles()).toEqual([''])
    hold({ npcId: GUIDE, moment: { ...moment, doing: null }, covered })
    expect(bubbles()).toEqual([])
    hold({ npcId: GUIDE, moment: { ...moment, mine: { turn: 2, text: 'Me llamo Ana.' }, doing: 'thinking' }, covered })
    expect(bubbles()).toHaveLength(1)
  })
})
