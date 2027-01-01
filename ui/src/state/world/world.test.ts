// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { answerNative, type NativeStandIn } from '../../../tests/fixtures/native'
import { createWorldStandIn, worldCatalog, type WorldStandIn } from '../../../tests/fixtures/world'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })

import { deedsIn, useWorldStore, villagerBehind } from './world'

const KEEPER = 'village-1:shopkeeper'
const { economy_rewards: pay } = worldCatalog.behavioralShaping
const world = () => useWorldStore.getState()
let stand: WorldStandIn
let native: NativeStandIn
const start = (options: Parameters<typeof createWorldStandIn>[0] = { villages: ['oaxaca-valley'], coins: 100 }) => {
  stand = createWorldStandIn(options)
  native = answerNative(stand.answer)
}
beforeEach(() => start())

describe('reading the world', () => {
  it('reads what is bundled together with what the learner has', async () => {
    await world().load()
    expect(world()).toMatchObject({ catalog: worldCatalog, snapshot: stand.snapshot, loading: false, error: null })
  })

  it('says why it could not, and can be asked again', async () => {
    native.refuse('get_world_snapshot', 'The workspace is locked.')
    await world().load()
    expect(world()).toMatchObject({ snapshot: null, loading: false, error: 'The workspace is locked.' })
    await world().load()
    expect(world()).toMatchObject({ snapshot: stand.snapshot, error: null })
  })

  it('reads again only once something has been read', async () => {
    await world().refresh()
    expect(native.asked('get_world_snapshot')).toHaveLength(0)
    await world().load()
    stand.understand(KEEPER)
    await world().refresh()
    expect(world().snapshot?.coinBalance).toBe(100 + pay.coins_per_message.typed)
  })

  it('leaves the village as it is when a read finds nothing new, and keeps the parts that are the same', async () => {
    native = answerNative(async (command, args) => structuredClone(await stand.answer(command, args)))
    await world().load()
    const before = world().snapshot!
    await world().refresh()
    expect(world().snapshot).toBe(before)
    stand.understand(KEEPER)
    await world().refresh()
    expect(world().snapshot).not.toBe(before)
    expect(world().snapshot?.coinBalance).toBe(100 + pay.coins_per_message.typed)
  })
})

describe('changing the world', () => {
  beforeEach(() => world().load())

  it('keeps the village as it was when a change is turned down', async () => {
    const before = world().snapshot
    native.refuse('upgrade_building', 'Not enough coins.')
    expect(await world().upgradeBuilding('village-1', 'corner-shop')).toBeNull()
    expect(world()).toMatchObject({ busy: false, error: 'Not enough coins.' })
    expect(world().snapshot).toBe(before)
    world().dismissError()
    expect(world().error).toBeNull()
  })

  it('makes one change at a time, however often a button is pressed', async () => {
    const release = native.hold('purchase_shop_item')
    const first = world().buyItem('village-1', 'warm-loaf', 'gesture_assisted')
    expect(world().busy).toBe(true)
    expect(await world().buyItem('village-1', 'warm-loaf', 'gesture_assisted')).toBeNull()
    release()
    expect(await first).toMatchObject({ itemId: 'warm-loaf', coinsSpent: 15 })
    expect(world()).toMatchObject({ busy: false, snapshot: { coinBalance: 85 } })
    expect(native.asked('purchase_shop_item')).toHaveLength(1)
  })

  it('gives every attempt an id of its own', async () => {
    await world().buyItem('village-1', 'warm-loaf', 'gesture_assisted')
    await world().buyItem('village-1', 'warm-loaf', 'gesture_assisted')
    await world().upgradeBuilding('village-1', 'corner-shop')
    const ids = [...native.asked('purchase_shop_item'), ...native.asked('upgrade_building')].map(args => (args as { input: { actionId: string } }).input.actionId)
    expect(new Set(ids).size).toBe(3)
  })

  it('never puts an older village over a purchase', async () => {
    const release = native.hold('get_world_snapshot')
    const reading = world().refresh()
    const writing = world().buyItem('village-1', 'warm-loaf', 'gesture_assisted')
    // While the purchase is being written, nothing else is read at all.
    await world().refresh()
    expect(native.asked('get_world_snapshot')).toHaveLength(2)
    await writing
    release()
    await reading
    expect(world().snapshot?.coinBalance).toBe(85)
  })

  it('shows the later of two reads, whichever arrives first', async () => {
    const release = native.hold('get_world_snapshot')
    const slow = world().refresh()
    await vi.waitFor(() => expect(native.asked('get_world_snapshot')).toHaveLength(2))
    stand.understand(KEEPER)
    await world().refresh()
    const paid = world().snapshot
    release()
    await slow
    expect(world().snapshot).toBe(paid)
  })

  it('settles into another village, and asks for nothing when already there', async () => {
    start({ villages: ['oaxaca-valley', 'kyoto-lanes'] })
    await world().load()
    const [first, second] = stand.snapshot.villages
    expect(await world().settleIn(second.id)).toBe(true)
    expect(native.asked('set_active_village')).toHaveLength(0)
    expect(await world().settleIn(first.id)).toBe(true)
    expect(world().snapshot?.activeVillageId).toBe(first.id)
    native.refuse('set_active_village', 'That village could not be found.')
    expect(await world().settleIn(second.id)).toBe(false)
  })
})

describe('visiting somebody', () => {
  beforeEach(() => world().load())

  it('remembers who, where and what for', async () => {
    const errand = { kind: 'ask', item: 'warm-loaf' } as const
    const opened = await world().talkTo('village-1', KEEPER, { inside: true, errand })
    expect(world().visit).toEqual({ villageId: 'village-1', npcId: KEEPER, conversationId: opened!.conversationId, languageId: 'spanish', varietyId: 'spanish-mexico', inside: true, errand, replies: 0 })
    expect(native.asked('open_npc_conversation')).toEqual([{ sessionId: 'fixture-session', villageId: 'village-1', npcId: KEEPER, inside: true, difficulty: null }])
  })

  it('is held where there is something to talk about, whatever was asked for', async () => {
    // Nobody can be inside a square.
    await world().talkTo('village-1', 'village-1:greeter-neighbor', { inside: true })
    expect(world().visit).toMatchObject({ inside: false, errand: null })
  })

  it('knows what has been done in it by saying it, the latest first', async () => {
    const { conversationId } = (await world().talkTo('village-1', KEEPER, { inside: true }))!
    stand.does(KEEPER, 'request', 'warm-loaf', 'un pan')
    stand.does(KEEPER, 'purchase', 'warm-loaf', 'Sí')
    await world().talkTo('village-1', 'village-1:guide')
    stand.does('village-1:guide', 'goodbye', '', 'Adiós')
    await world().refresh()
    expect(deedsIn(world().snapshot!, conversationId).map(({ kind, words }) => [kind, words])).toEqual([['purchase', 'Sí'], ['request', 'un pan']])
    expect(world().snapshot!.inventory).toMatchObject([{ itemId: 'warm-loaf', purchaseMode: 'target_language' }])
  })

  it('is something to say goodbye after once they have answered', async () => {
    await world().talkTo('village-1', KEEPER)
    world().endVisit()
    expect(world()).toMatchObject({ visit: null, parting: null })

    await world().talkTo('village-1', KEEPER)
    world().heard(2)
    expect(world().visit).toMatchObject({ npcId: KEEPER, replies: 2 })
    world().endVisit()
    expect(world()).toMatchObject({ visit: null, parting: { npcId: KEEPER, replies: 2 } })
    // Another screen may ask for the visit to end once more; the goodbye still stands.
    world().endVisit()
    expect(world().parting).toMatchObject({ npcId: KEEPER })
    world().parted()
    expect(world().parting).toBeNull()
  })

  it('counts replies only while somebody is being visited', () => {
    world().heard(3)
    expect(world().visit).toBeNull()
  })

  it('starts no visit when the conversation cannot be opened', async () => {
    native.refuse('open_npc_conversation', 'That villager could not be found.')
    expect(await world().talkTo('village-1', KEEPER)).toBeNull()
    expect(world()).toMatchObject({ visit: null, error: 'That villager could not be found.' })
  })

  it('knows a conversation partner as a villager once they have talked', async () => {
    expect(villagerBehind(null, world().snapshot)).toBeNull()
    expect(villagerBehind(`contact-${KEEPER}`, world().snapshot)).toBeNull()
    await world().talkTo('village-1', KEEPER)
    expect(villagerBehind(`contact-${KEEPER}`, world().snapshot)).toMatchObject({ village: { id: 'village-1' }, host: { id: KEEPER } })
    expect(villagerBehind('somebody-else', world().snapshot)).toBeNull()
  })
})
