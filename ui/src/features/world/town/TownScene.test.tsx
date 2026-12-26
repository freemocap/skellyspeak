// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { asking, phrasesFor } from '../../../domain/world/phrasebook'
import { QUIET, talkIn } from '../../../domain/world/talk'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { answerNative, type NativeStandIn } from '../../../../tests/fixtures/native'
import { pass, until } from '../../../../tests/fixtures/pace'
import { createWorldStandIn, worldCatalog, type StandInOptions, type WorldStandIn } from '../../../../tests/fixtures/world'
import { I18nProvider } from '../../../components/localization/i18n'
import { askingPrice } from '../../../domain/world/economy'
import { loadLanguages } from '../../../platform/ipc/tauri'
import { useWorldStore, type Coming } from '../../../state/world/world'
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
  const seen = { onReady: vi.fn(), onFailed: vi.fn(), onLeave: vi.fn(), onRules: vi.fn(), onWater: vi.fn(), onTalk: vi.fn<(npcId: string, coming: Coming) => Promise<boolean>>(async () => true) }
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
const goingOn = (villager: string, indoors = false) => talkIn(npcOf(villager), indoors).scene.replace('{name}', named(villager))
/** How the learner comes to a talk: at their door or inside, and for nothing in particular. */
const [atTheDoor, inTheirPlace]: Coming[] = [false, true].map(inside => ({ inside, errand: null, difficulty: null }))
const refresh = () => act(async () => { await useWorldStore.getState().refresh() })
/** A whole visit in which everything was understood. */
const visit = (villager: string) => { const { id, talk } = npcOf(villager); for (let said = 0; said < (talk.replies ?? policy.visits.replies); said += 1) stand.understand(id) }
/** The bar that says which building this is, once the learner is inside. */
const inside = (place: string) => until(() => screen.getByRole('navigation', { name: place }))
/** How many patches of thorns a place has to begin with. */
const patches = (kind: string) => templates.location_archetypes.find(entry => entry.id === kind)!.thorns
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
    await until(() => expect(onTalk).toHaveBeenCalledExactlyOnceWith(GUIDE, atTheDoor))
  })

  it('leads to a neighbor, and can be improved once the guide has been met', async () => {
    // A talk goes on where it was held.
    await open({ coins: 0 }, () => { stand.answer('open_npc_conversation', { villageId: 'village-1', npcId: GUIDE, inside: true }); stand.understand(GUIDE) })
    fireEvent.click(button(`Go in: ${CENTER}`, inTown()))
    press('First words', await inside(CENTER))
    const center = await until(() => screen.getByRole('dialog', { name: CENTER }))
    expect(within(center).getByRole('region', { name: 'Next improvement' })).toHaveTextContent(tiersOf('welcome')[1].name)
    press(`Keep talking with ${named('guide')}`, center)
    await until(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    press('First words', await inside(CENTER))
    const again = await until(() => screen.getByRole('dialog', { name: CENTER }))
    // Whoever is somewhere else is walked to, out of the door and across the village.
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

  it('is told so only then, however long the talk still went on', async () => {
    await open()
    const news = `You finished a visit with ${named('shopkeeper')}.`
    hold({ npcId: KEEPER, moment: { theirs: null, mine: null, doing: null, way: 'said' }, covered: { left: 0, right: 400, bottom: 0 } })
    for (let said = 0; said < whole; said += 1) stand.understand(KEEPER)
    await refresh()
    await pass(6)
    expect(screen.queryByText(news)).not.toBeInTheDocument()
    hold(null)
    await say(news)
  })

  it('hears nothing more from somebody who has said it in the talk already', async () => {
    await open()
    await act(async () => { await useWorldStore.getState().talkTo('village-1', KEEPER) })
    for (const words of ['No sé', 'Adiós']) { stand.understand(KEEPER); if (words === 'Adiós') stand.does(KEEPER, 'goodbye', '', words) }
    useWorldStore.getState().heard(2)
    await act(async () => { await useWorldStore.getState().refresh(); useWorldStore.getState().endVisit() })
    expect(useWorldStore.getState().parting).toBeNull()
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
    const { replies } = stand.snapshot.villages[0].npcs.find(npc => npc.id === npcId)!.talk
    for (let said = 0; said < replies!; said += 1) stand.understand(npcId)
    await act(async () => { useWorldStore.getState().endVisit(); await useWorldStore.getState().refresh() })
  }

  it('lets the learner pick a difficulty before starting the talk, and announces when the next level is ready', async () => {
    const { onTalk } = await open()
    for (const npcId of [GUIDE, FRIEND]) await visit(npcId)
    const card = await meet('shopkeeper')
    expect(within(card).queryByRole('button', { name: /^Next level/ })).not.toBeInTheDocument()
    const picker = within(card).getByRole('combobox', { name: 'Difficulty' })
    expect(picker).toHaveValue('absolute_zero')
    fireEvent.change(picker, { target: { value: 'intermediate' } })
    expect(onTalk).not.toHaveBeenCalled()
    press(`Close ${named('shopkeeper')}`, card)
    await visit(KEEPER)
    await say('You can now talk at the next level: Beginner')

    const again = await meet('home-neighbor')
    press('Talk', again)
    await until(() => expect(onTalk).toHaveBeenLastCalledWith('village-1:home-neighbor', atTheDoor))
    const nextCard = await meet('home-neighbor')
    fireEvent.change(within(nextCard).getByRole('combobox', { name: 'Difficulty' }), { target: { value: 'beginner' } })
    expect(onTalk).toHaveBeenCalledTimes(1)
    press('Talk', nextCard)
    await until(() => expect(onTalk).toHaveBeenLastCalledWith('village-1:home-neighbor', { ...atTheDoor, difficulty: 'beginner' }))
  })

  it('keeps the difficulty selector available while a visit is under way', async () => {
    await open()
    for (const npcId of [GUIDE, FRIEND, KEEPER]) await visit(npcId)
    await act(async () => { await useWorldStore.getState().talkTo('village-1', KEEPER) })
    stand.understand(KEEPER)
    await act(async () => { await useWorldStore.getState().refresh() })
    const card = await meet('shopkeeper')
    expect(button('Keep talking', card)).toBeEnabled()
    expect(within(card).getByRole('combobox', { name: 'Difficulty' })).toBeInTheDocument()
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

  it.each([
    ['the window has lost the keyboard', () => { fireEvent.blur(window) }],
    ['it was let go together with another one', () => { fireEvent.keyUp(document.body, { key: 'ArrowLeft', ctrlKey: true }) }],
    ['it was let go somewhere else', () => {
      const field = document.body.appendChild(document.createElement('input'))
      fireEvent.keyUp(field, { key: 'ArrowLeft' })
      field.remove()
    }],
  ])('stops walking by a key once %s', async (_, letGo) => {
    await open({}, () => { stand.understand(GUIDE) })
    await pass(6)
    const place = () => inTown().style.transform
    const before = place()
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' })
    await pass(0.6)
    letGo()
    // The view glides after them and comes to rest with them, long before they have come to a wall.
    await pass(1)
    const there = place()
    expect(there).not.toBe(before)
    await pass(0.4)
    expect(place()).toBe(there)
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

  it('sends whoever wants to ask for something in to the counter, to say so', async () => {
    const asked = askingPrice(policy, LOAF.base_cost)
    const { onTalk } = await open({ coins: 0 })
    press('See the shelves', await meet('shopkeeper'))
    press(`Ask for it: ${LOAF.label}, ${asked} coins`)
    await until(() => expect(onTalk).toHaveBeenCalledExactlyOnceWith(KEEPER, { ...inTheirPlace, errand: { kind: 'ask', item: LOAF.id } }))
    await until(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await inside(tiersOf('shop')[0].name)
    expect(native.asked('purchase_shop_item')).toHaveLength(0)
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
  it('a present is offered in a talk, and not handed over with a button', async () => {
    const { onTalk } = await open({}, () => stand.carry(LOAF.id))
    const friend = await meet('greeter-neighbor')
    press('Give something', friend)
    press(new RegExp(LOAF.label), friend)
    await until(() => expect(onTalk).toHaveBeenCalledExactlyOnceWith(FRIEND, { ...atTheDoor, errand: { kind: 'give', item: LOAF.id } }))
    expect(stand.snapshot.inventory).toHaveLength(1)
    await until(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('says where presents come from when there is none', async () => {
    await open()
    const friend = await meet('greeter-neighbor')
    press('Give something', friend)
    expect(within(friend).getByText('Your bag is empty. The shop sells things to give.')).toBeInTheDocument()
  })

  it('says when a heart is won, however it was', async () => {
    await open({}, () => { stand.carry(LOAF.id); stand.carry(LOAF.id) })
    visit('greeter-neighbor')
    for (let given = 0; given < 2; given += 1) stand.does(FRIEND, 'gift', LOAF.id, 'pan')
    await refresh()
    expect(npcOf('greeter-neighbor').hearts).toBe(1)
    await say(`${named('greeter-neighbor')}: 1 heart`)
    expect(within(await meet('greeter-neighbor')).getByRole('button', { name: 'Friendship: 1 heart' })).toBeInTheDocument()
  })
})

describe('a village that thorns have', () => {
  const people = () => within(inTown()).getAllByRole('button', { name: /^Talk to / }).map(person => person.getAttribute('aria-label'))
  const understood = async (npcId: string) => { stand.understand(npcId); await refresh() }

  it('has the guide, one voice from the square, a bramble health bar, and a jumble from everywhere behind it', async () => {
    await open({ asleep: true, coins: 50 })
    expect(within(inTown()).getAllByRole('button', { name: /^(Look at|Go in): / }).map(place => place.getAttribute('aria-label'))).toEqual([`Go in: ${tiersOf('welcome')[0].name}`])
    expect(people()).toEqual([`Talk to ${named('guide')}`, `Talk to ${named('greeter-neighbor')}`])
    expect(inTown().querySelectorAll('.town-pin.stuck')).toHaveLength(5)
    expect(inTown().querySelectorAll('.town-bramble-bar')).toHaveLength(6)
    expect(inTown().querySelector('.town-bramble-bar:not([data-distant])')).toHaveTextContent(`${patches('plaza')}/${patches('plaza')}`)
    expect(chip()).toHaveTextContent(goingOn('guide'))
  })

  it('lets whoever is stuck be talked with over them, and handed nothing', async () => {
    const { onTalk } = await open({ asleep: true, cleared: { plaza: 1 } })
    const card = await meet('greeter-neighbor')
    expect(card).toHaveTextContent(`${named('greeter-neighbor')} is stuck on the square.`)
    expect(within(card).getByRole('button', { name: `Brambles: 1 of ${patches('plaza')} patches gone` })).toBeInTheDocument()
    expect(card).toHaveTextContent('Have a conversation to push back the Babel brambles.')
    expect(within(card).queryByRole('button', { name: 'Give something' })).not.toBeInTheDocument()
    expect(card.querySelectorAll('.room-thorn')).toHaveLength(patches('plaza') - 1)
    press('Talk', card)
    await until(() => expect(onTalk).toHaveBeenCalledExactlyOnceWith(FRIEND, atTheDoor))
  })

  it('accrues thorn progress while talking and releases it onto the village when the chat closes', async () => {
    // The visit with the guide loosened everything down to the last patches kept for the square's own talk.
    const guideCleared = Math.min(policy.visits.guide_replies, Math.max(0, patches('plaza') - policy.thorns.left_for_their_own_talk))
    await open({ asleep: true }, () => { visit('guide') })
    hold({ npcId: FRIEND, moment: { theirs: null, mine: null, doing: null, way: 'said' }, covered: { left: 0, right: 400, bottom: 0 } })
    for (let gone = guideCleared + 1; gone < patches('plaza'); gone += 1) {
      await understood(FRIEND)
      expect(stuck()).toHaveLength(1)
      expect(stuck()[0]).toHaveTextContent(`${gone}/${patches('plaza')}`)
    }
    await pass(3)
    expect(screen.queryByText('Oaxaca Valley is awake.')).not.toBeInTheDocument()
    await understood(FRIEND)
    // While the chat is still open, the village holds the visual release so sounds/blooms don't fire behind the chat.
    await pass(1)
    expect(screen.queryByText('Oaxaca Valley is awake.')).not.toBeInTheDocument()
    hold(null)
    await say('Oaxaca Valley is awake.')
    await say(`The brambles let go of ${named('greeter-neighbor')}.`)
    // Everybody else is within earshot now, and whoever is free has a wish.
    await until(() => expect(people()).toHaveLength(7))
    expect(stuck()).toHaveLength(5)
    await until(() => expect(chip()).toHaveTextContent(goingOn('greeter-neighbor')))
  })

  it('shows thorns that let go behind the learner once the talk is over', async () => {
    await open({ asleep: true })
    const moment = QUIET
    hold({ npcId: GUIDE, moment, covered: { left: 0, right: 400, bottom: 0 } })
    await understood(GUIDE)
    await pass(3)
    hold(null)
    await say(`${tiersOf('plaza')[0].name}: ${patches('plaza') - 1} patches of brambles left`)
  })
})

describe('building', () => {
  const [cottage, house] = tiersOf('home')
  /** Goes in, looks at what the building could become, and has it built. */
  const plans = async (place: string) => {
    fireEvent.click(button(`Go in: ${place}`, inTown()))
    press('Next improvement', await inside(place))
    press(/^Build/, await until(() => screen.getByRole('dialog', { name: place })))
  }

  it('makes a place better, for coins', async () => {
    await open({ coins: 200 })
    await plans(cottage.name)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // It is watched from outside.
    await until(() => button(`Go in: ${house.name}`, inTown()))
    expect(native.asked('upgrade_building')).toMatchObject([{ input: { villageId: 'village-1', slotId: 'neighbor-home' } }])
    expect(counter()).toHaveAccessibleName(`Bag and coins: ${200 - house.upgrade_cost} coins`)
  })

  it('gives up when it turns out not to be possible', async () => {
    await open({ coins: 200 })
    native.refuse('upgrade_building', 'Not enough coins.')
    await plans(cottage.name)
    await until(() => expect(useWorldStore.getState().error).toBe('Not enough coins.'))
    await pass(4)
    button(`Go in: ${cottage.name}`, inTown())
  })

  it('is out of the question where thorns are: the board and the sign say who is stuck and how far they are gone', async () => {
    await open({ cleared: { cafe: 3 } })
    const square = tiersOf('plaza')[0].name
    const board = await goTo(button(`Look at: ${square}`, inTown()), square)
    const plans = within(board).getByRole('region', { name: 'Plans for the village' })
    const row = button(new RegExp(`^${tiersOf('cafe')[0].name}, with ${named('barista')} behind brambles`), plans)
    expect(row).toHaveTextContent(`3/${patches('cafe')}`)
    const sign = screen.getByRole('button', { name: '4 of 7 places open' })
    fireEvent.mouseEnter(sign.parentElement!)
    const said = document.getElementById(sign.getAttribute('aria-describedby')!)!
    for (const [kind, gone] of [['cafe', 3], ['workshop', 0], ['garden', 0]] as const) expect(said).toHaveTextContent(new RegExp(`${tiersOf(kind)[0].name}.*${gone}/${patches(kind)}`))
    fireEvent.click(row)
    await until(() => screen.getByRole('dialog', { name: named('barista') }))
  })

  it('counts a place as soon as it is open', async () => {
    await open({ cleared: { cafe: patches('cafe') - 1 } })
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

describe('inside a building', () => {
  const [stall] = tiersOf('shop')
  const { things, goods } = phrasesFor(worldCatalog.phrasebook, 'spanish', 'spanish-mexico')!
  const enter = (kind: string) => { const [{ name }] = tiersOf(kind); fireEvent.click(button(`Go in: ${name}`, inTown())); return inside(name) }
  const names = () => [...inTown().querySelectorAll('.town-pin.thing button')].map(thing => thing.getAttribute('aria-label'))

  it('there is whoever works there, with what they sell on the wall, and nobody else', async () => {
    await open()
    await enter('shop')
    expect(within(inTown()).getAllByRole('button', { name: /^Talk to / })).toHaveLength(1)
    button(`Talk to ${named('shopkeeper')}`, inTown())
    expect(names()).toContain(`${goods[LOAF.id].text}: ${LOAF.label}`)
    expect(within(inTown()).queryByRole('button', { name: /^(Go in|Look at): / })).not.toBeInTheDocument()
    // What is on the shelf can be had there.
    press(`${goods[LOAF.id].text}: ${LOAF.label}`, inTown())
    await until(() => screen.getByRole('dialog', { name: stall.name }))
  })

  it('everything has a name, which is told to whoever walks up to it', async () => {
    await open()
    await enter('home')
    expect(names()).toHaveLength(8)
    press(`${things.stove.text}: ${things.stove.meaning}`, inTown())
    await until(() => expect(screen.getAllByRole('status').some(status => status.textContent?.includes(`${things.stove.text}${things.stove.meaning}`))).toBe(true))
  })

  it('the door leads back out, and so do Escape and whoever is somewhere else', async () => {
    await open()
    const outside = () => until(() => button(`Go in: ${stall.name}`, inTown()))
    press('Go out', await enter('shop'))
    await outside()
    await enter('shop')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await outside()
    await enter('shop')
    press(goingOn('guide'))
    await until(() => screen.getByRole('dialog', { name: named('guide') }))
    button(`Go in: ${stall.name}`, inTown())
  })

  it('is where a talk stays that begins there, about what goes on there', async () => {
    // The awning over the door has not been decided. That can wait.
    const { onTalk } = await open()
    await enter('shop')
    const card = await meet('shopkeeper')
    expect(card).toHaveTextContent(goingOn('shopkeeper', true))
    expect(goingOn('shopkeeper', true)).not.toBe(goingOn('shopkeeper'))
    press('Talk', card)
    await until(() => expect(onTalk).toHaveBeenCalledExactlyOnceWith(KEEPER, inTheirPlace))
    await inside(stall.name)
    cleanup(); localStorage.clear()

    const again = await open()
    press('Talk', await meet('shopkeeper'))
    await until(() => expect(again.onTalk).toHaveBeenCalledExactlyOnceWith(KEEPER, atTheDoor))
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })

  it('stays outside when talking to somebody outside instead of popping into their building', async () => {
    const { onTalk } = await open({ wishes: DECIDED }, () => {
      stand.answer('open_npc_conversation', { villageId: 'village-1', npcId: KEEPER, inside: true })
      visit('shopkeeper')
    })
    expect(npcOf('shopkeeper').talk).toMatchObject({ inside: true, shows: ['box'] })
    press('Talk', await meet('shopkeeper'))
    await until(() => expect(onTalk).toHaveBeenCalledExactlyOnceWith(KEEPER, atTheDoor))
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })

  it('what happens in the village meanwhile is seen on the way out', async () => {
    await open({ asleep: true, tiers: { shop: 1 } })
    await enter('shop')
    stand.understand(GUIDE); await refresh()
    await pass(4)
    expect(stuck()).toHaveLength(0)
    press('Go out', screen.getByRole('navigation', { name: stall.name }))
    await until(() => expect(stuck()[0]).toHaveTextContent(`1/${patches('plaza')}`))
  })
})

describe('the café', () => {
  const [{ name: cafe }] = tiersOf('cafe')
  const DIEGO = 'village-1:barista'
  const phrases = phrasesFor(worldCatalog.phrasebook, 'spanish', 'spanish-mexico')!
  const enter = () => { fireEvent.click(button(`Go in: ${cafe}`, inTown())); return inside(cafe) }
  const guests = () => within(inTown()).queryAllByRole('button', { name: /, a guest from / })
  const heard = () => [...inTown().querySelectorAll('.guest .speech')].map(bubble => bubble.firstChild!.textContent!)

  it('has people from other places at its tables, who can be listened to and greeted', async () => {
    await open({ tiers: { cafe: 1 } })
    expect(guests()).toHaveLength(0)
    await enter()
    expect(guests()).toHaveLength(4)
    const elsewhere = worldCatalog.regions.regions.filter(region => region.id !== 'oaxaca-valley')
    for (const guest of guests()) expect(elsewhere.map(region => region.label)).toContain(guest.getAttribute('aria-label')!.split(', a guest from ')[1])
    // They talk with each other, in words the learner can find in the book.
    const known = phrases.groups.flatMap(group => group.phrases).map(phrase => phrase.text)
    const lines = new Set<string>()
    for (let count = 0; count < 3; count += 1) { await until(() => expect(heard()).toHaveLength(1)); lines.add(heard()[0]); await until(() => expect(heard()).toHaveLength(0)) }
    expect(lines.size).toBeGreaterThan(1)
    for (const line of lines) expect(known).toContain(line)
    // Whoever is walked up to has a word for the learner.
    fireEvent.click(guests()[0])
    await until(() => expect(screen.getAllByRole('status').some(status => known.some(line => status.textContent?.startsWith(line)))).toBe(true))
    expect(heard()).toHaveLength(0)
  })

  it('is not walked into with a goodbye from outside still in the air', async () => {
    await open({ tiers: { cafe: 1 } })
    press('Go out', await enter())
    await until(() => button(`Go in: ${cafe}`, inTown()))
    await act(async () => { await useWorldStore.getState().talkTo('village-1', DIEGO) })
    stand.understand(DIEGO)
    await act(async () => { await useWorldStore.getState().refresh(); useWorldStore.getState().heard(1); useWorldStore.getState().endVisit() })
    const farewell = () => within(inTown()).queryByText(phrases.farewell.text)
    expect(farewell()).toBeInTheDocument()
    await enter()
    expect(farewell()).not.toBeInTheDocument()
    expect(document.querySelectorAll('.town-pin.person')).toHaveLength(1)
  })

  it('has a talk about ordering, held right there', async () => {
    const { onTalk } = await open({ tiers: { cafe: 1 } })
    await enter()
    const card = await meet('barista')
    expect(card).toHaveTextContent(`${named('barista')} is waiting for your order.`)
    press('Talk', card)
    await until(() => expect(onTalk).toHaveBeenCalledExactlyOnceWith(DIEGO, inTheirPlace))
    await inside(cafe)
    // Nobody at the tables talks into that.
    hold({ npcId: DIEGO, moment: { theirs: { turn: 0, text: '¿Café o té?' }, mine: null, doing: null, way: 'said' }, covered: { left: 0, right: 400, bottom: 0 } })
    await pass(12)
    expect(heard()).toHaveLength(0)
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
    expect(rows).toEqual([`Shopping-${LOAF.base_cost}`, `Message+${policy.economy_rewards.coins_per_message.typed}`])
    press('How the village works', bag)
    expect(onRules).toHaveBeenCalledOnce()
  })
})

describe('a conversation held in a window over the village', () => {
  const moment = { theirs: { turn: 1, text: '¿Cómo te llamas?' }, mine: null, doing: 'speaking', way: 'said' } as const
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

describe('a wilderness clearing', () => {
  it('renders travelers with dynamic wild scene titles, opens Dialogue, and starts a talk without crashing', async () => {
    const { onTalk } = await open({}, () => {
      const base = stand.snapshot.villages[0]
      const campSlots = [
        { slotId: 'camp-a', x: 0.30, y: 0.48, prop: 'hammock', npcId: 'flag-1:camp-a', templateNpcId: 'wild-hammock', name: 'Paco', scene: '{name} is swaying in a brightly striped hammock.' },
        { slotId: 'camp-b', x: 0.68, y: 0.42, prop: 'cart', npcId: 'flag-1:camp-b', templateNpcId: 'wild-cart', name: 'Mateo', scene: '{name} is fixing a loose cart wheel.' },
        { slotId: 'camp-c', x: 0.52, y: 0.72, prop: 'cauldron', npcId: 'flag-1:camp-c', templateNpcId: 'wild-soup', name: 'Rocío', scene: '{name} is stirring a pot over a campfire.' },
      ]
      stand.snapshot.villages[0] = {
        ...base,
        id: 'flag-1',
        name: 'Wilderness',
        templateId: 'wilderness-camp',
        kind: 'flag',
        awake: false,
        buildings: campSlots.map(slot => ({
          slotId: slot.slotId,
          archetypeId: 'camp',
          customName: null,
          tier: 0,
          x: slot.x,
          y: slot.y,
          thorns: 3,
          cleared: 0,
          updatedAt: '2026-06-21T18:00:00Z',
        })),
        npcs: campSlots.map((slot, index) => ({
          ...base.npcs[index],
          id: slot.npcId,
          templateNpcId: slot.templateNpcId,
          role: 'neighbor',
          slotId: slot.slotId,
          displayName: slot.name,
          romanizedName: null,
          free: false,
          withinReach: true,
          clears: slot.slotId,
          visits: 0,
          asks: false,
          talk: { scene: slot.scene, inside: false, open: false, firstLine: null, answers: [], replies: 3, understood: 0, shows: [], asksForWares: false, wares: [] },
          room: null,
        })),
      }
    })
    expect(chip()).toHaveTextContent('Paco is swaying in a brightly striped hammock.')
    expect(screen.getByRole('button', { name: '0 of 3 freed' })).toBeInTheDocument()
    expect(within(inTown()).queryByText('Leave village')).not.toBeInTheDocument()
    expect(within(inTown()).getByRole('button', { name: 'World map' })).toBeInTheDocument()
    const paco = await goTo(button('Talk to Paco', inTown()), 'Paco')
    expect(paco).toHaveTextContent('Paco is swaying in a brightly striped hammock.')
    expect(paco).not.toHaveTextContent('Looks after the notice board in the village square')
    press('Talk', paco)
    await until(() => expect(onTalk).toHaveBeenCalledExactlyOnceWith('flag-1:camp-a', atTheDoor))
  })
})
