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
/** Nobody has anything left that they want decided. */
const DECIDED = { square: 'lights', awning: 'red', cat: 'black', sign: 'coffee', vane: 'fish', bed: 'corn' }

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
/** Whoever can be talked with over the thorns shows how far those are gone. */
const stuck = () => [...inTown().querySelectorAll('.town-pin.person')].filter(pin => pin.querySelector('.world-patches')).map(pin => pin.querySelector('button')!)
const npcOf = (villager: string) => stand.snapshot.villages[0].npcs.find(npc => npc.templateNpcId === villager)!
/** What is going on with somebody, as the village says it. */
const goingOn = (villager: string) => npcOf(villager).scene.replace('{name}', named(villager))
const refresh = () => act(async () => { await useWorldStore.getState().refresh() })
/** A whole visit in which everything was understood. */
const visit = (villager: string) => { const { id, visitReplies } = npcOf(villager); for (let said = 0; said < visitReplies; said += 1) stand.understand(id) }
const chip = () => document.querySelector<HTMLElement>('.town-goal')
/** Walk up to somebody or something and wait for what opens there. */
const goTo = async (what: HTMLElement, title: string) => { fireEvent.click(what); return await until(() => screen.getByRole('dialog', { name: title })) }
const meet = (villager: string) => goTo(button(`Talk to ${named(villager)}`, inTown()), named(villager))
const counter = () => button(/^Bag and coins: /)
const say = (text: string) => until(() => { expect(screen.getAllByRole('status').some(status => status.textContent === text), text).toBe(true) })

describe('arriving in a village for the first time', () => {
  it('is received at the welcome center, by somebody in the middle of something', async () => {
    const { onTalk } = await open()
    // Nothing has been pressed.
    const guide = await until(() => screen.getByRole('dialog', { name: named('guide') }))
    expect(guide).toHaveTextContent(phrasesFor(worldCatalog.phrasebook, 'spanish', 'spanish-mexico')!.welcome.text)
    expect(guide).toHaveTextContent(`${named('guide')} has never met a skeleton.`)
    expect(guide.querySelector('.world-button.primary')).toHaveTextContent('Talk')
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
  it('lead from the guide to whoever wants something decided, the shop and an improvement', async () => {
    // The café and the workshop will be free along the way; nobody there wants anything.
    await open({ coins: 200, wishes: { sign: 'coffee', vane: 'fish', bed: 'corn' } })
    press(goingOn('guide'))
    const guide = await until(() => screen.getByRole('dialog', { name: named('guide') }))
    expect(chip()).not.toBeInTheDocument()
    press(`Close ${named('guide')}`, guide)
    // A visit that has begun comes before everything else.
    stand.understand(GUIDE); await refresh()
    expect(chip()).toHaveTextContent(goingOn('guide'))
    visit('guide'); await refresh()
    for (const [villager, choice] of [['shopkeeper', 'red'], ['greeter-neighbor', 'lights'], ['home-neighbor', 'black']]) {
      await until(() => expect(chip()).toHaveTextContent(goingOn(villager)))
      expect(chip()).toHaveAttribute('data-ready')
      visit(villager); stand.decide(npcOf(villager).id, choice); await refresh()
    }
    // There is a good deal to be told first: three visits, and that the next level is open.
    await pass(20)
    press('Ask for something at the shop')
    press(`Buy it: ${LOAF.label}, ${LOAF.base_cost} coins`, await until(() => screen.getByRole('dialog', { name: tiersOf('shop')[0].name })))
    await say(`In your bag: ${LOAF.label}`)
    press(`Close ${tiersOf('shop')[0].name}`)
    await until(() => button(/^You can build: /))
  })

  it('leave somebody to talk to when everybody is free, everything is decided and everything is built', async () => {
    await open({ coins: 900, tiers: Object.fromEntries(templates.location_archetypes.map(({ id }) => [id, 3])), wishes: DECIDED }, () => {
      for (const { templateNpcId } of stand.snapshot.villages[0].npcs) visit(templateNpcId)
      stand.answer('purchase_shop_item', { input: { villageId: 'village-1', itemId: LOAF.id, purchaseMode: 'gesture_assisted', actionId: 'a' } })
    })
    expect(chip()).not.toHaveAttribute('data-ready')
    fireEvent.click(chip()!)
    await until(() => screen.getByRole('dialog'))
  })
})

describe('the welcome center', () => {
  const CENTER = tiersOf('welcome')[0].name
  const { notes, groups } = phrasesFor(worldCatalog.phrasebook, 'spanish', 'spanish-mexico')!

  it('has the first words and what the language is like', async () => {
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
    press(new RegExp(`^${named('home-neighbor')}`), within(again).getByRole('region', { name: 'What is going on' }))
    await until(() => screen.getByRole('dialog', { name: named('home-neighbor') }))
  })

  it('says every name so that somebody who cannot read the script can', async () => {
    await open({ villages: ['levant-hills'] })
    const { residents: people } = worldCatalog.regions.regions.find(region => region.id === 'levant-hills')!
    const guide = people.find(person => person.villager === 'guide')!
    press(`${guide.romanized_name} has never met a skeleton.`)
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
  /** The same, by way of the talk itself. */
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
    await open({ coins: LOAF.base_cost - 1 })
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
    await open({ coins: 900 }, () => { for (let count = 0; count < enough; count += 1) stand.answer('purchase_shop_item', { input: { villageId: 'village-1', itemId: gift.id, purchaseMode: 'gesture_assisted', actionId: `a-${count}` } }) })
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

describe('a village that thorns have', () => {
  const people = () => within(inTown()).getAllByRole('button', { name: /^Talk to / }).map(person => person.getAttribute('aria-label'))
  const understood = async (npcId: string) => { stand.understand(npcId); await refresh() }

  it('has the guide, one voice from the square, and a jumble from everywhere behind it', async () => {
    await open({ asleep: true, coins: 50 })
    expect(within(inTown()).getAllByRole('button', { name: /^Look at: / }).map(place => place.getAttribute('aria-label'))).toEqual([`Look at: ${tiersOf('welcome')[0].name}`])
    expect(people()).toEqual([`Talk to ${named('guide')}`, `Talk to ${named('greeter-neighbor')}`])
    expect(inTown().querySelectorAll('.town-pin.stuck')).toHaveLength(5)
    expect(chip()).toHaveTextContent(goingOn('guide'))
  })

  it('lets whoever is stuck be talked with over them, and handed nothing', async () => {
    const { onTalk } = await open({ asleep: true, cleared: { plaza: 3 } })
    const card = await meet('greeter-neighbor')
    expect(card).toHaveTextContent(`${named('greeter-neighbor')} is calling from the square.`)
    expect(within(card).getByRole('button', { name: 'Thorns: 3 of 5 patches gone' })).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Give something' })).not.toBeInTheDocument()
    expect(card.querySelectorAll('.room-thorn')).toHaveLength(2)
    press('Talk', card)
    await until(() => expect(onTalk).toHaveBeenCalledExactlyOnceWith(FRIEND, null, null))
  })

  it('lets go one patch at a time, and of the whole square with the last', async () => {
    await open({ asleep: true, cleared: { plaza: 3 } })
    hold({ npcId: FRIEND, moment: { theirs: null, mine: null, doing: null }, covered: { left: 0, right: 400, bottom: 0 } })
    await understood(FRIEND)
    expect(stuck()).toHaveLength(1)
    expect(stuck()[0]).toHaveTextContent('4/5')
    await pass(3)
    expect(screen.queryByText('Oaxaca Valley is awake.')).not.toBeInTheDocument()
    await understood(FRIEND)
    await say('Oaxaca Valley is awake.')
    await say(`The thorns let go of ${named('greeter-neighbor')}.`)
    hold(null)
    // Everybody else is within earshot now, and whoever is free has a wish.
    await until(() => expect(people()).toHaveLength(7))
    expect(stuck()).toHaveLength(5)
    await until(() => expect(chip()).toHaveTextContent(goingOn('greeter-neighbor')))
  })

  it('shows thorns that let go behind the learner once the talk is over', async () => {
    await open({ asleep: true })
    const moment = { theirs: null, mine: null, doing: null }
    hold({ npcId: GUIDE, moment, covered: { left: 0, right: 400, bottom: 0 } })
    await understood(GUIDE)
    await pass(3)
    hold(null)
    await say(`${tiersOf('plaza')[0].name}: 4 patches of thorns left`)
  })
})

describe('building', () => {
  const [cottage, house] = tiersOf('home')

  it('makes a place better, for coins', async () => {
    await open({ coins: 200 })
    press(/^Build/, await goTo(button(`Look at: ${cottage.name}`, inTown()), cottage.name))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await until(() => button(`Look at: ${house.name}`, inTown()))
    expect(native.asked('upgrade_building')).toMatchObject([{ input: { villageId: 'village-1', slotId: 'neighbor-home' } }])
    expect(counter()).toHaveAccessibleName(`Bag and coins: ${200 - house.upgrade_cost} coins`)
  })

  it('gives up when it turns out not to be possible', async () => {
    await open({ coins: 200 })
    native.refuse('upgrade_building', 'Not enough coins.')
    press(/^Build/, await goTo(button(`Look at: ${cottage.name}`, inTown()), cottage.name))
    await until(() => expect(useWorldStore.getState().error).toBe('Not enough coins.'))
    await pass(4)
    button(`Look at: ${cottage.name}`, inTown())
  })

  it('is out of the question where thorns are: the board and the sign say who is stuck and how far they are gone', async () => {
    await open({ cleared: { cafe: 3 } })
    const square = tiersOf('plaza')[0].name
    const board = await goTo(button(`Look at: ${square}`, inTown()), square)
    const plans = within(board).getByRole('region', { name: 'Plans for the village' })
    const row = button(new RegExp(`^${tiersOf('cafe')[0].name}, with ${named('barista')} behind thorns`), plans)
    expect(row).toHaveTextContent('3/8')
    const sign = screen.getByRole('button', { name: '4 of 7 places open' })
    fireEvent.mouseEnter(sign.parentElement!)
    const said = document.getElementById(sign.getAttribute('aria-describedby')!)!
    for (const [kind, gone] of [['cafe', '3/8'], ['workshop', '0/10'], ['garden', '0/12']]) expect(said).toHaveTextContent(new RegExp(`${tiersOf(kind)[0].name}.*${gone}`))
    fireEvent.click(row)
    await until(() => screen.getByRole('dialog', { name: named('barista') }))
  })

  it('counts a place as soon as it is open', async () => {
    await open({ cleared: { cafe: 7 } })
    const plate = () => document.querySelector('.town-open')
    expect(plate()).not.toHaveAttribute('data-raised')
    stand.understand(npcOf('barista').id); await refresh()
    await until(() => expect(plate()).toHaveTextContent('5 of 7 places open'))
    expect(plate()).toHaveAttribute('data-raised')
  })

  it('says so when nothing is left under the thorns', async () => {
    await open({ tiers: Object.fromEntries(templates.location_archetypes.map(({ id }) => [id, 1])) })
    const sign = screen.getByRole('button', { name: '7 of 7 places open' })
    fireEvent.mouseEnter(sign.parentElement!)
    expect(document.getElementById(sign.getAttribute('aria-describedby')!)).toHaveTextContent('Everything here is open.')
  })

  it('is pointed at once there are coins for it, and leads there', async () => {
    await open({ coins: 200, wishes: DECIDED }, () => {
      visit('guide')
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
    expect(rows).toEqual([`Shopping-${LOAF.base_cost}`, `Message+${policy.economy_rewards.coins_per_message}`])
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

  it('stops drawing the village while nothing of it can be seen', async () => {
    await open()
    const asked = vi.spyOn(window, 'requestAnimationFrame')
    const frames = async () => { asked.mockClear(); await pass(200); return asked.mock.calls.length }
    expect(await frames()).toBeGreaterThan(0)
    hold({ npcId: GUIDE, moment, covered: { left: 0, right: 0, bottom: 0, whole: true } })
    await pass(50)
    expect(await frames()).toBe(0)
    hold(null)
    expect(await frames()).toBeGreaterThan(0)
  })
})
