import { parse } from 'yaml'
import regionsSource from '../../../content/world/world-regions.yaml?raw'
import templatesSource from '../../../content/world/village-templates.yaml?raw'
import phrasebookSource from '../../../content/world/phrasebook.yaml?raw'
import policySource from '../../../content/policies/behavioral-shaping.yaml?raw'
import type {
  BehavioralShapingPolicy, CreateVillageInput, CurrencyLedgerEntry, GiveItemInput, GiveItemResult, OpenNpcConversationResult, PersonLook,
  Difficulty, Phrasebook, PhrasebookLanguage, PhrasebookLine, PhrasebookOpener, PhrasebookVariety, PurchaseShopItemInput, PurchaseShopItemResult, Resident, UpgradeBuildingInput, UpgradeBuildingResult, VillageTemplates, VillageView,
  WorldCatalog, WorldRegion, WorldRegions, WorldSnapshot,
} from '../../src/generated/contracts'
import { DIFFICULTY_LEVELS } from '../../src/generated/contracts'

/// Test and preview fixtures only. The catalog is the bundled content itself. The
/// stand-in under it keeps one learner's villages in memory and follows the prices
/// and unlocks of native/src/world, so screens can be walked through without the app.

const PLAIN: Omit<PersonLook, 'skin' | 'hair' | 'cut' | 'top' | 'bottom'> = { headwear: 'none', skirt: false, apron: null, beard: false, glasses: false }

function readRegions(): WorldRegions {
  const raw = parse(regionsSource) as WorldRegions
  return { ...raw, regions: raw.regions.map(region => ({ ...region, residents: region.residents.map(person => ({ ...person, romanized_name: person.romanized_name ?? null, voice: person.voice ?? null, look: { ...PLAIN, ...person.look } })) })) }
}

/** The phrasebook as Rust hands it over, with everything that was left out filled in. */
function readPhrasebook(): Phrasebook {
  type Lines = Record<string, Pick<PhrasebookLine, 'text'> & Partial<PhrasebookLine>>
  type Said = { notes?: string[]; lines?: Lines; goods?: Lines; openers?: Lines }
  const raw = parse(phrasebookSource) as Omit<Phrasebook, 'languages' | 'openers'> & { openers: (Pick<PhrasebookOpener, 'id' | 'meaning' | 'answers'> & Partial<PhrasebookOpener>)[]; languages: Record<string, Said & Pick<PhrasebookLanguage, 'review'> & { varieties?: Record<string, Said> }> }
  const each = <T, U>(record: Record<string, T> = {}, turn: (value: T) => U) => Object.fromEntries(Object.entries(record).map(([id, value]) => [id, turn(value)]))
  const line = (said: Lines[string]): PhrasebookLine => ({ romanized: null, ...said })
  const whole = ({ notes = [], lines, goods, openers }: Said): PhrasebookVariety => ({ notes, lines: each(lines, line), goods: each(goods, line), openers: each(openers, line) })
  return { ...raw, openers: raw.openers.map(opener => ({ role: null, again: false, ...opener })), languages: each(raw.languages, ({ review, varieties, ...said }) => ({ review, ...whole(said), varieties: each(varieties, whole) })) }
}

export const worldCatalog: WorldCatalog = {
  regions: readRegions(),
  templates: parse(templatesSource) as VillageTemplates,
  phrasebook: readPhrasebook(),
  behavioralShaping: parse(policySource) as BehavioralShapingPolicy,
  policyHash: 'fixture',
}

const NOW = '2026-12-23T18:00:00.000Z'
const { behavioralShaping: policy, templates: content } = worldCatalog
const refuse = (message: string): never => { throw { code: 'validation', message, retryable: false } }

export interface WorldStandIn {
  readonly snapshot: WorldSnapshot
  /** What the native side would answer, or undefined for commands that are not its own. */
  answer: (command: string, args: unknown) => unknown
  /** One understood reply to a villager: coins, village growth and a language credit.
   * As many as a visit has finish it. */
  understand: (npcId: string) => void
}

export interface StandInOptions { regionId?: string; coins?: number; tiers?: Record<string, number>; villages?: string[]; upgradeDiscount?: number }

export function createWorldStandIn(options: StandInOptions = {}): WorldStandIn {
  let state: WorldSnapshot = {
    sessionId: 'fixture-session', coinBalance: options.coins ?? policy.onboarding.starting_coins,
    upgradeDiscount: options.upgradeDiscount ?? policy.onboarding.first_upgrade_discount_coins,
    activeVillageId: null, villages: [], inventory: [], recentLedger: [],
    behavioralState: {
      policyId: policy.policy_id, activeVillageId: null, quietModeEnabled: false, onboardingStep: policy.onboarding.arrival_steps[0], onboardingCompleted: false,
      consecutiveStruggleTurns: 0, consecutiveIndependentTurns: 0, recentFrictionSessions: 0, lastActiveAt: null, lastRepairedConstructId: null,
      repairPayoffTurnsRemaining: 0, updatedAt: NOW,
    },
  }
  let count = 0
  const fresh = (kind: string) => `${kind}-${++count}`

  const record = (villageId: string, delta: number, reason: string, sourceKind: string, sourceId: string, metadata: Record<string, unknown> = {}) => {
    const entry: CurrencyLedgerEntry = { sequence: ++count, id: `entry-${count}`, villageId, currencyKind: 'coins', delta, reason, sourceKind, sourceId, policyId: policy.policy_id, metadata, createdAt: NOW }
    state = { ...state, coinBalance: state.coinBalance + delta, recentLedger: [entry, ...state.recentLedger] }
  }
  const change = (villageId: string, edit: (village: VillageView) => VillageView) => { state = { ...state, villages: state.villages.map(village => village.id === villageId ? edit(village) : village) } }
  const grow = (villageId: string, xp: number) => change(villageId, village => {
    const townXp = village.townXp + xp
    return { ...village, townXp, townLevel: 1 + Math.floor(townXp / policy.growth.town_xp_per_level) }
  })
  const befriend = (villageId: string, npcId: string, xp: number): boolean => {
    let newHeart = false
    change(villageId, village => ({ ...village, npcs: village.npcs.map(npc => {
      if (npc.id !== npcId) return npc
      const friendshipXp = npc.friendshipXp + xp
      const hearts = Math.floor(friendshipXp / policy.growth.friendship_xp_per_heart)
      newHeart = hearts > npc.hearts
      return { ...npc, friendshipXp, hearts }
    }) }))
    return newHeart
  }
  const spendTurn = (villageId: string, npcId: string) => change(villageId, village => ({ ...village, npcs: village.npcs.map(npc => npc.id === npcId ? { ...npc, languageCredits: npc.languageCredits - 1 } : npc) }))
  /** Finished visits at the level the learner is at, for each language. */
  const finished = new Map<string, number>()
  const practise = (languageId: string, difficulty: Difficulty, visits: number) => {
    finished.set(languageId, visits)
    const nextDifficulty = visits < policy.visits.next_level_after ? null : DIFFICULTY_LEVELS[DIFFICULTY_LEVELS.indexOf(difficulty) + 1] ?? null
    state = { ...state, villages: state.villages.map(village => village.languageId === languageId ? { ...village, difficulty, nextDifficulty } : village) }
  }
  const villageOf = (id: string) => state.villages.find(village => village.id === id) ?? refuse('That village could not be found.')
  /** How many replies the visit going on with each villager has had. */
  const replies = new Map<string, number>()
  /** A first step taken moves the learner on to the next one, but never back. */
  const arrive = (step: string, next: string) => {
    const steps = [...policy.onboarding.arrival_steps, 'completed']
    const at = steps.indexOf(state.behavioralState.onboardingStep)
    if (at <= steps.indexOf(step)) state = { ...state, behavioralState: { ...state.behavioralState, onboardingStep: next, onboardingCompleted: next === 'completed' } }
  }

  const residentOf = (region: WorldRegion, languageId: string, varietyId: string, villager: string): Resident => {
    const speaking = worldCatalog.regions.regions.filter(entry => entry.default_language === languageId)
    const home = speaking.find(entry => entry.id === region.id) ?? speaking.find(entry => entry.default_variety === varietyId) ?? speaking[0]
    return home?.residents.find(person => person.villager === villager) ?? refuse(`Nobody fills the role ${villager}.`)
  }
  const moveIn = (villageId: string, slotIds: readonly string[]): string[] => {
    const village = villageOf(villageId)
    const region = worldCatalog.regions.regions.find(entry => entry.id === village.regionId)!
    const template = content.templates.find(entry => entry.id === village.templateId)!
    const npcs = template.starter_npcs.filter(entry => slotIds.includes(entry.slot_id)).map(entry => {
      const person = residentOf(region, village.languageId, village.varietyId, entry.id)
      const { role } = content.villagers.find(villager => villager.id === entry.id)!
      return {
        id: `${villageId}:${entry.id}`, slotId: entry.slot_id, templateNpcId: entry.id, role,
        displayName: person.name, romanizedName: person.romanized_name, look: person.look, personalitySeed: entry.personality_seed,
        contactId: null, friendshipXp: 0, hearts: 0, storyHooks: [], lastVisitedAt: null, languageCredits: 0,
        visits: 0, visitOpen: false, visitReplies: role === 'guide' ? policy.visits.guide_replies : policy.visits.replies,
      }
    })
    change(villageId, current => ({ ...current, npcs: [...current.npcs, ...npcs] }))
    return npcs.map(npc => npc.id)
  }

  function settle(input: CreateVillageInput): WorldSnapshot {
    const region = worldCatalog.regions.regions.find(entry => entry.id === input.regionId) ?? refuse('Unknown region.')
    const { open_languages: open } = worldCatalog.regions
    if (!open.includes(region.default_language) || !open.includes(input.languageId ?? region.default_language)) refuse('That place is not open yet.')
    return found(input)
  }

  function found(input: CreateVillageInput): WorldSnapshot {
    const region = worldCatalog.regions.regions.find(entry => entry.id === input.regionId) ?? refuse('Unknown region.')
    const template = content.templates.find(entry => entry.id === (input.templateId ?? region.default_template)) ?? refuse('Unknown layout.')
    const id = fresh('village')
    const first = state.villages.length === 0
    const village: VillageView = {
      id, regionId: region.id, templateId: template.id, name: input.name || region.label,
      languageId: input.languageId ?? region.default_language, varietyId: input.varietyId ?? region.default_variety,
      globeLat: region.coordinates.lat, globeLon: region.coordinates.lon, townLevel: 1, townXp: 0, difficulty: DIFFICULTY_LEVELS[0], nextDifficulty: null, localMomentum: 0, flavor: {},
      createdAt: NOW, lastVisitedAt: NOW, revision: 1, npcs: [],
      buildings: template.layout_slots.map(slot => ({ slotId: slot.slot_id, archetypeId: slot.archetype_id, tier: options.tiers?.[slot.archetype_id] ?? slot.initial_tier, customName: null, updatedAt: NOW })),
    }
    state = { ...state, villages: [...state.villages, village], activeVillageId: id }
    moveIn(id, village.buildings.filter(building => building.tier > 0).map(building => building.slotId))
    if (first) state = { ...state, recentLedger: [{ sequence: ++count, id: 'stipend', villageId: id, currencyKind: 'coins', delta: policy.onboarding.starting_coins, reason: 'onboarding_stipend', sourceKind: 'village_arrival', sourceId: 'initial_arrival', policyId: policy.policy_id, metadata: {}, createdAt: NOW }] }
    return state
  }

  function buy(input: PurchaseShopItemInput): PurchaseShopItemResult {
    const village = villageOf(input.villageId)
    const item = content.shop_items.find(entry => entry.id === input.itemId) ?? refuse('Unknown shop item.')
    const keeper = village.npcs.find(npc => npc.role === 'shopkeeper') ?? refuse('This village has no shopkeeper.')
    const asked = input.purchaseMode === 'target_language'
    if (asked && keeper.languageCredits < 1) refuse('Ask the shopkeeper for it first.')
    const cost = asked ? Math.max(1, Math.ceil(item.base_cost * (100 - policy.shop_pricing.target_language_discount_percent) / 100)) : item.base_cost
    if (state.coinBalance < cost) refuse(`Not enough coins: need ${cost}, currently have ${state.coinBalance}.`)
    record(village.id, -cost, 'shop_purchase', asked ? 'turn' : 'transaction', input.actionId)
    state = { ...state, inventory: [...state.inventory, { id: fresh('item'), villageId: village.id, itemId: item.id, quantity: 1, purchaseMode: input.purchaseMode, ledgerEntryId: null, acquiredAt: NOW }] }
    if (asked) spendTurn(village.id, keeper.id)
    const friendshipGained = asked ? policy.shop_pricing.target_language_friendship_bonus : policy.shop_pricing.gesture_friendship_bonus
    befriend(village.id, keeper.id, friendshipGained)
    grow(village.id, policy.growth.town_xp_per_purchase)
    arrive('visit_shop_and_buy', state.upgradeDiscount > 0 ? 'complete_first_upgrade' : 'completed')
    return { snapshot: state, itemId: item.id, coinsSpent: cost, discountSaved: item.base_cost - cost, friendshipGained, purchaseMode: input.purchaseMode }
  }

  function give(input: GiveItemInput): GiveItemResult {
    const held = state.inventory.find(entry => entry.id === input.inventoryId) ?? refuse('That item is no longer in your bag.')
    const item = content.shop_items.find(entry => entry.id === held.itemId)!
    state = { ...state, inventory: state.inventory.filter(entry => entry.id !== held.id) }
    const newHeart = befriend(input.villageId, input.npcId, item.npc_gift_bonus)
    return { snapshot: state, npcId: input.npcId, itemId: item.id, friendshipGained: item.npc_gift_bonus, newHeart }
  }

  function build(input: UpgradeBuildingInput): UpgradeBuildingResult {
    const village = villageOf(input.villageId)
    const building = village.buildings.find(entry => entry.slotId === input.slotId) ?? refuse('That building could not be found.')
    const archetype = content.location_archetypes.find(entry => entry.id === building.archetypeId)!
    if (building.tier === 0 && village.townLevel < archetype.unlock_town_level) refuse(`Reach town level ${archetype.unlock_town_level} to unlock ${archetype.label}.`)
    const next = archetype.tiers.find(entry => entry.tier === building.tier + 1) ?? refuse(`${archetype.label} is already at its highest tier.`)
    const saved = Math.min(state.upgradeDiscount, next.upgrade_cost)
    const cost = next.upgrade_cost - saved
    if (state.coinBalance < cost) refuse(`Not enough coins: need ${cost}, currently have ${state.coinBalance}.`)
    record(village.id, -cost, 'building_upgrade', 'upgrade', input.actionId)
    state = { ...state, upgradeDiscount: 0 }
    change(village.id, current => ({ ...current, buildings: current.buildings.map(entry => entry.slotId === input.slotId ? { ...entry, tier: next.tier } : entry) }))
    const arrived = building.tier === 0 ? moveIn(village.id, [input.slotId]) : []
    grow(village.id, policy.growth.town_xp_per_upgrade)
    if (state.behavioralState.onboardingStep === 'complete_first_upgrade') arrive('complete_first_upgrade', 'completed')
    return { snapshot: state, slotId: input.slotId, newTier: next.tier, coinsSpent: cost, firstUpgradeDiscount: saved, arrived }
  }

  function talk(villageId: string, npcId: string, difficulty: Difficulty | null): OpenNpcConversationResult {
    const village = villageOf(villageId)
    if (difficulty && difficulty !== village.difficulty) practise(village.languageId, difficulty, 0)
    const npc = village.npcs.find(entry => entry.id === npcId) ?? refuse('That villager could not be found.')
    const said = replies.get(npcId) ?? 0
    const over = said >= npc.visitReplies
    if (over) replies.set(npcId, 0)
    // One that nobody has said anything in yet is not going on, only ready.
    const started = said > 0 && !over
    change(villageId, current => ({ ...current, npcs: current.npcs.map(entry => entry.id === npcId ? { ...entry, contactId: `contact-${npcId}`, visitOpen: started } : entry) }))
    const visit = started ? npc.visits : npc.visits + 1
    return { snapshot: state, conversationId: `conversation-${npcId}${visit > 1 ? `-${visit}` : ''}`, contactId: `contact-${npcId}`, npcId, languageId: village.languageId, varietyId: village.varietyId, started }
  }

  // Villages a learner already has stay theirs, in whatever language.
  for (const regionId of options.villages ?? (options.regionId ? [options.regionId] : [])) found({ regionId, templateId: null, name: null, languageId: null, varietyId: null, flavor: null })

  return {
    get snapshot() { return state },
    understand(npcId) {
      const village = state.villages.find(entry => entry.npcs.some(npc => npc.id === npcId)) ?? refuse('That villager could not be found.')
      const npc = village.npcs.find(entry => entry.id === npcId)!
      const said = (replies.get(npcId) ?? 0) + 1
      replies.set(npcId, said)
      record(village.id, policy.economy_rewards.coins_per_understood_turn, 'turn_understood', 'turn', fresh('turn'))
      if (npc.friendshipXp === 0) {
        record(village.id, policy.economy_rewards.coins_per_first_meeting, 'favor_completed', 'village_arrival', `met:${npcId}`, { kind: 'firstMeeting', npcId })
        if (npc.role === 'guide') arrive('visit_welcome_center', 'greet_neighbor')
        else arrive('greet_neighbor', 'visit_shop_and_buy')
      }
      befriend(village.id, npcId, policy.growth.friendship_xp_per_understood_turn)
      if (said === npc.visitReplies) {
        const { coins_per_finished_visit: pay, coins_per_level_step: step } = policy.economy_rewards
        record(village.id, pay + step * DIFFICULTY_LEVELS.indexOf(village.difficulty), 'favor_completed', 'bonus_drop', `visit:${fresh(npcId)}`, { kind: 'visitFinished', npcId, difficulty: village.difficulty })
        practise(village.languageId, village.difficulty, (finished.get(village.languageId) ?? 0) + 1)
        befriend(village.id, npcId, policy.growth.friendship_xp_per_finished_visit)
      }
      change(village.id, current => ({ ...current, npcs: current.npcs.map(entry => entry.id === npcId
        ? { ...entry, languageCredits: entry.languageCredits + 1, visits: entry.visits + Number(said === 1), visitOpen: said < npc.visitReplies } : entry) }))
      grow(village.id, policy.growth.town_xp_per_understood_turn)
    },
    answer(command, args) {
      const { input, villageId, npcId, difficulty = null } = (args ?? {}) as { input: never; villageId: string; npcId: string; difficulty?: Difficulty | null }
      switch (command) {
        case 'get_world_catalog': return worldCatalog
        case 'get_world_snapshot': return state
        case 'create_village': return settle(input)
        case 'set_active_village': state = { ...state, activeVillageId: villageId }; return state
        case 'purchase_shop_item': return buy(input)
        case 'give_item': return give(input)
        case 'upgrade_building': return build(input)
        case 'open_npc_conversation': return talk(villageId, npcId, difficulty)
        default: return undefined
      }
    },
  }
}
