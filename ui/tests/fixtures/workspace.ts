import { DEFAULT_APPEARANCE, DEFAULT_EXECUTION } from '../../src/generated/contracts'
import type {
  Action, AnswerWay, ChatMessage, Command, ConnectionConfig, Conversation, ConversationSnapshot, DeedKind, Difficulty, EffortAward, EffortProgress, InputEvidence, LanguageTotals, OpenNpcConversationResult, Opening,
  PersonaDetails, Preferences, Receipt, SaveList, SaveSlot, Snapshot, TurnView, VillageNpcView,
} from '../../src/generated/contracts'
import { UI_LOCALE_METADATA } from '../../src/domain/localization'
import { asking, offering, phrasesFor } from '../../src/domain/world/phrasebook'
import { talkIn } from '../../src/domain/world/talk'
import { skillDemo } from '../../src/domain/learning/catalog/skillDemo'
import { ANSWER_LINES, everyWord, FIRST_LINES, knownWords } from './answer-lines'
import { STORAGE, TIMINGS } from './usage'
import { wordsAt } from './words-to-build'
import { bundledLanguages } from './languages'
import type { Showed } from './pacing'
import { pipelineSnapshot } from './graph-artifacts'
import { createWorldStandIn, stories, worldCatalog, type WorldStandIn } from './world'

/// Test and preview fixtures only: one learner's conversations in memory, answering
/// the calls the shell, the chat and the village make, so the whole app can be walked
/// through. Partners say a few fixed lines and every reply is understood. Nothing
/// persists and nothing calls AI.

const NOW = '2026-12-23T18:00:00.000Z'
const LINES: Record<string, string[]> = {
  spanish: ['¿Dónde? ¿Aquí?', 'Toco algo… ¡Un zapato! ¿Es tuyo?', '¡Las espinas se mueven! ¿Lo ves?', 'Un poco más. ¡Huele a pan!', '¡Lo tengo! ¡Está caliente!', '¡Qué hambre! Voy a comer. ¡Hasta luego!'],
  arabic: ['وَيْن؟ هُون؟', 'فِي شِي هُون… صُبَّاط! إِلَك؟', 'الشَّوْك عَمْ يِتْحَرَّك! شَايِف؟', 'شْوَي كَمَان! رِيحِة خُبْز!', 'لَقَيْتُه! سُخْن!', 'جُعْت! رَح آكُل. مَعَ السَّلَامَة!'],
}
/** What a guest at the café says, one line after the other. */
const GUEST_LINES: Record<string, (name: string, home: string) => string[]> = {
  spanish: (name, home) => [`¡Hola! Soy ${name}. ¿Cómo te llamas?`, `Vengo de ${home}. ¿Lo conoces?`, 'Es mi primer día aquí. ¿Vives aquí?', 'Me gusta este café. ¿Te gusta?', '¡Mucho gusto! Voy a ver el pueblo. ¡Adiós!'],
  arabic: (name, home) => [`مَرْحَبَا! أَنَا ${name}. شُو اسْمَك؟`, `أَنَا مِن ${home}. بِتَعْرِفْهَا؟`, 'هَيْدَا أَوَّل يُوم إِلِي هُون. إِنْتَ سَاكِن هُون؟', 'بْحِبّ هَالمَقْهَى. بِتْحِبُّه؟', 'تْشَرَّفْت! مَعَ السَّلَامَة!'],
}
const CONNECTION: ConnectionConfig = {
  assessmentAdapter: 'jev_choice', route: 'hosted', signedIn: true, email: '', revision: 1, configured: true, standardModel: 'fixture/standard', fastModel: 'fixture/fast',
  audio: { transcription: { model: 'fixture/transcription' }, speech: { model: 'fixture/speech' } }, paused: false,
}
/** What comes of looking at a message: one small mistake, and everybody has understood it. */
const FOUND: Record<'assessment' | 'coaching', Partial<ChatMessage>> = {
  assessment: { assessmentState: 'succeeded', conversationFeedback: { grammar: null, conversation: null, answers: {
    grammar: { choice: 'local_errors', confidence: 0.65, probabilities: { acceptable: 0.1, local_errors: 0.7, major_errors: 0.15, insufficient_evidence: 0.05 } },
    understandability: { choice: 'understandable', confidence: 0.8, probabilities: { understandable: 0.8, needs_clarification: 0.1, unrecoverable: 0.05, insufficient_evidence: 0.05 } },
  } } },
  coaching: { feedbackState: 'succeeded', feedback: { issues: [], corrections: [], notes: ['A word is missing.'], meaningRecovered: 'full', items: [], candidatesSent: 1, itemsReturned: 1 } },
}
const refuse = (message: string): never => { throw { code: 'validation', message, retryable: false } }

export interface WorkspaceStandIn {
  readonly world: WorldStandIn
  readonly snapshot: Snapshot
  chat: (conversationId: string) => ConversationSnapshot
  /** A step that native takes for this conversation, or elsewhere in the workspace. The conversation has changed,
   * and looks the same. */
  work: (id: string, where?: 'elsewhere') => void
  /** What native would answer, or undefined for a command nobody here owns. */
  answer: (command: string, args: unknown) => unknown
  /** Answers whoever still waits for news of a conversation. The page shares such a wait by its conversation and revision, so
   * one that is left behind would be taken up by the next test that gets as far with the same villager, and never end. */
  close: () => void
}

export interface WorkspaceOptions {
  world?: WorldStandIn
  /** The language of the conversation the learner had before meeting any villager. */
  language?: string
  preferences?: Partial<Preferences>
  /** How long a partner takes to answer. */
  pace?: number
  /** Nobody has signed in yet, so nobody can answer. */
  signedOut?: boolean
  /** The level every conversation is held at. */
  level?: Difficulty
  /** Lines to pick and to build with never come about. */
  withoutLines?: boolean
  /** There are as many words to build with as there can be, and some that were looked up before. */
  manyWords?: boolean
}

export function createWorkspaceStandIn({ world = createWorldStandIn(), language: firstLanguage = 'spanish', preferences, pace = 0, signedOut = false, level = 'beginner', withoutLines = false, manyWords = false }: WorkspaceOptions = {}): WorkspaceStandIn {
  let count = 0
  const fresh = (kind: string) => `${kind}-${++count}`
  let connection: ConnectionConfig = signedOut ? { ...CONNECTION, signedIn: false, configured: false } : CONNECTION
  let giveUp: (() => void) | null = null
  const languageOf = (id: string) => bundledLanguages.find(language => language.id === id) ?? refuse(`Unknown language ${id}.`)

  let snapshot: Snapshot = {
    sessionId: world.snapshot.sessionId, revision: 1, languages: bundledLanguages, languageProfiles: [], personas: [], contacts: [], conversations: [], savedTopics: [],
    learner: { id: 'learner', name: '', revision: 1, preferences: {
      execution: { ...DEFAULT_EXECUTION }, appearance: { ...DEFAULT_APPEARANCE }, practiceView: 'chat', theme: 'light', explanationLanguage: 'english', explanationVarietyId: 'english-united-states',
      interfaceLocale: 'english', targetVarieties: {}, myLanguages: [firstLanguage], textSize: 100, textSpacing: 2, highContrast: false, onboarding: 'completed', onboardingRequired: false,
      onboardingLanguage: null, onboardingHelp: false, ...preferences,
    } },
  }
  const chats = new Map<string, ConversationSnapshot>()
  const waiting = new Map<string, (() => void)[]>()
  const awards: EffortAward[] = []

  const chat = (id: string) => chats.get(id) ?? refuse('Conversation is unavailable.')
  const change = (id: string, edit: Partial<Conversation>) => {
    snapshot = { ...snapshot, revision: snapshot.revision + 1, conversations: snapshot.conversations.map(entry => entry.id === id ? { ...entry, revision: entry.revision + 1, ...edit } : entry) }
  }
  /** A new revision of one chat, delivered to whoever is watching it. */
  const publish = (id: string, edit: Partial<ConversationSnapshot>) => {
    const current = chat(id)
    chats.set(id, { ...current, ...edit, revision: current.revision + 1, contentRevision: String(current.revision + 1) })
    change(id, {})
    for (const settle of waiting.get(id) ?? []) settle()
    waiting.delete(id)
  }
  const say = (id: string, turnId: string, role: 'user' | 'assistant', text: string, way: AnswerWay | null = null): ChatMessage[] => {
    const { messages } = chat(id)
    return [...messages, {
      id: fresh('message'), turnId, role, text, ...(way ? { way } : {}), sequence: messages.length + 1, createdAt: NOW, replacesTurnId: null, replacedBy: null, coachDecision: null,
      wordGloss: null, glossState: null, glossError: null, glossOperationId: null, translation: null, translationState: null,
      ...(manyWords && role === 'assistant' ? { suggestedReplies: knownWords(snapshot.conversations.find(entry => entry.id === id)!.languageId) } : {}),
    }]
  }
  const turn = (id: string, state: string, channel?: string): TurnView => ({ id, state, paused: false, hold: null, route: 'hosted', replacesTurnId: null, replacedBy: null, ...(channel ? { channel } : {}) })
  const at = (id: string, turnId: string, state: string) => chat(id).turns.map(entry => entry.id === turnId ? { ...entry, state } : entry)
  const villagerOf = (contactId: string) => world.snapshot.villages.flatMap(village => village.npcs).find(npc => npc.contactId === contactId)
  /** What the partner says next. Villagers begin with the line that is written for them. */
  const line = (id: string) => {
    const { languageId, contactId, settings: { varietyId } } = snapshot.conversations.find(entry => entry.id === id)!
    const said = chat(id).messages.filter(message => message.role === 'assistant').length
    const villager = villagerOf(contactId)
    const opener = said === 0 && phrasesFor(worldCatalog.phrasebook, languageId, varietyId)?.openers.find(entry => entry.id === world.about(id)?.scene)
    if (opener) return opener.text
    const guest = villager?.guest && GUEST_LINES[languageId]?.(villager.romanizedName ?? villager.displayName, worldCatalog.regions.regions.find(({ id }) => id === villager.guest!.regionId)!.label)
    if (guest) return guest[Math.min(guest.length - 1, said)]
    const lines = villager ? LINES[languageId] : undefined
    return lines ? lines[Math.min(lines.length - 1, Math.max(0, said - 1))] : languageOf(languageId).greeting.text
  }

  function meet(contactId: string, languageId: string, varietyId: string, details: PersonaDetails, title: string, conversationId = fresh('conversation')): string {
    const personaId = fresh('persona')
    snapshot = {
      ...snapshot,
      personas: [...snapshot.personas, { id: personaId, learnerId: 'learner', languageId, revision: 1, details }],
      contacts: [...snapshot.contacts, { id: contactId, learnerId: 'learner', personaId, archived: false, revision: 1 }],
    }
    return begin(contactId, languageId, varietyId, title, conversationId)
  }

  function begin(contactId: string, languageId: string, varietyId: string, title: string, conversationId = fresh('conversation')): string {
    const { greeting } = languageOf(languageId)
    snapshot = { ...snapshot, revision: snapshot.revision + 1, conversations: [...snapshot.conversations, {
      id: conversationId, contactId, languageId, title, archived: false, revision: 1, settingsRevision: 1, createdAt: NOW, lastUsed: ++count,
      settings: {
        difficulty: level, direction: { topic: null, timeReference: 'any', usePersonaDetails: true }, explanationLanguage: 'english', explanationVarietyId: 'english-united-states', varietyId,
        composingHelp: 'balanced', coachProactivity: 'on_request', translation: false, pronunciation: false, romanization: false, autoSend: false, readAloud: false, speechVoice: 'alloy',
      },
    }] }
    chats.set(conversationId, {
      conversationId, sessionId: snapshot.sessionId, revision: 1, contentRevision: '1', topicChoices: [], starterGreeting: greeting, opening: null, revisionSuffixCounts: [],
      transcriptionAttempts: [], coachMessages: [], messages: [], turns: [], connection: CONNECTION, hasOlder: false,
    })
    return conversationId
  }

  const starter = (languageId: string) => {
    const { partner, defaultVariety } = languageOf(languageId)
    return meet(fresh('contact'), languageId, defaultVariety, person(partner.name, partner.romanizedName, '', partner.vibe), partner.name)
  }

  /** The partner speaks first. */
  function open(id: string, opening: Opening) {
    const turnId = fresh('turn')
    publish(id, { opening, turns: [turn(turnId, 'pending', 'persona_opening'), ...chat(id).turns] })
    setTimeout(() => publish(id, { messages: say(id, turnId, 'assistant', line(id)), turns: at(id, turnId, 'succeeded') }), pace)
    return turnId
  }

  /** The learner says something, the partner answers, and native settles what it earned. */
  function send(id: string, text: string, input: InputEvidence | null) {
    const turnId = fresh('turn'), way = input?.way
    shown.set(turnId, { lookedUp: input?.looked_up?.words, translated: input?.looked_up?.translation, given: input !== null && (input.suggestion || input.scaffold), whole: text.trim().split(/\s+/).length >= 5 })
    publish(id, { opening: chat(id).opening ?? { kind: 'learner' }, messages: say(id, turnId, 'user', text, way), turns: [turn(turnId, 'pending'), ...chat(id).turns] })
    setTimeout(() => {
      publish(id, { messages: say(id, turnId, 'assistant', line(id)), turns: at(id, turnId, 'assisting') })
      setTimeout(() => understood(id, turnId), pace / 2)
    }, pace)
    return turnId
  }

  /** What a message does, as far as it is one of the lines the learner is offered. In the app an AI finds that
   * out, whatever the words. */
  function done(villager: VillageNpcView, id: string, said: string): [kind: DeedKind, item: string, words: string] | null {
    const { languageId, settings: { varietyId } } = snapshot.conversations.find(entry => entry.id === id)!
    const { phrasebook: book, templates } = worldCatalog
    const phrases = phrasesFor(book, languageId, varietyId)
    /** These words, as they were put. */
    const quoted = (words: string) => { const at = said.toLowerCase().indexOf(words.toLowerCase()); return at < 0 ? said : said.slice(at, at + words.length) }
    const bye = phrases?.leaving.find(({ text }) => said.includes(text))
    if (bye) return ['goodbye', '', bye.text]
    const talk = talkIn(villager, world.about(id)?.inside ?? false)
    const [before] = world.snapshot.recentDeeds
    if (before?.conversationId === id && before.kind === 'request' && book.suggestions.buying.some(answer => answer !== 'no' && said.includes(phrases?.phrase(answer)?.text ?? said))) return ['purchase', before.itemId, said]
    for (const { id: item } of templates.shop_items) {
      if (said === offering(book, languageId, varietyId, item)?.text && world.snapshot.inventory.some(({ itemId }) => itemId === item)) return ['gift', item, quoted(phrases!.goods[item].text)]
      if (said === asking(book, languageId, varietyId, item)?.text && talk.wares.some(ware => ware.id === item)) return ['request', item, quoted(phrases!.goods[item].text)]
    }
    const ordered = talk.asksForWares ? talk.wares.find(ware => ware.served && said.includes(phrases?.phrase(ware.id)?.text ?? '\n')) : undefined
    return ordered ? ['order', ordered.id, quoted(phrases!.phrase(ordered.id)!.text)] : null
  }

  /** What a message showed besides its words. */
  const shown = new Map<string, Partial<Showed>>()

  function understood(id: string, turnId: string) {
    const { contactId, languageId, settings } = snapshot.conversations.find(entry => entry.id === id)!
    awards.unshift({ id: fresh('award'), dimension: 'partner_understood', sourceId: turnId, language: languageId, variety: settings.varietyId, conversationId: id, policy: 'fixture', createdAt: NOW, claimed: false })
    const villager = villagerOf(contactId)
    if (villager) {
      const wish = villager.asks && stories.wishes.find(entry => entry.villager === villager.templateNpcId)
      const { text: said = '', way } = chat(id).messages.find(message => message.turnId === turnId && message.role === 'user') ?? {}
      const spoken = said.toLowerCase().split(/[^\p{L}\p{M}]+/u)
      const phrases = phrasesFor(worldCatalog.phrasebook, languageId, settings.varietyId)?.groups.flatMap(group => group.phrases) ?? []
      const chosen = wish ? wish.options.filter(option => phrases.some(phrase => phrase.id === option && spoken.includes(phrase.text.toLowerCase()))) : []
      const deed = done(villager, id, said)
      world.understand(villager.id, way ?? undefined, { turnId, said, conversationId: id, ...shown.get(turnId) })
      if (chosen.length === 1) world.decide(villager.id, chosen[0])
      if (deed) world.does(villager.id, ...deed, turnId)
    }
    publish(id, { turns: at(id, turnId, 'succeeded') })
  }

  function effort(target: string, conversation: string | null): EffortProgress {
    const own = awards.filter(award => award.language === target && (!conversation || award.conversationId === conversation))
    return { target, partnerUnderstood: own.length, revisionsSent: 0, practiceAttempts: 0, explorations: 0, bot: 0, recent: own }
  }

  function execute(action: Action): string {
    switch (action.kind) {
      case 'openConversation': change(action.conversationId, { lastUsed: ++count }); return action.conversationId
      case 'startConversation': return action.message === null ? open(action.conversationId, { kind: 'partner' }) : send(action.conversationId, action.message, action.input)
      case 'sendMessage': return send(action.conversationId, action.text, action.input)
      case 'startChat': return starter(action.languageId)
      case 'createConversation': {
        const last = snapshot.conversations.filter(entry => entry.contactId === action.contactId).at(-1) ?? refuse('That contact could not be found.')
        return begin(action.contactId, last.languageId, last.settings.varietyId, action.title)
      }
      // Somebody who picks or builds asks for something to answer the last message with. The forms of words come after them.
      case 'requestAnswerLines': {
        const [id, { messages }] = [...chats].find(([, { messages }]) => messages.some(message => message.id === action.messageId)) ?? refuse('That message could not be found.')
        const { languageId, settings } = snapshot.conversations.find(entry => entry.id === id)!
        const state = action.lines === 'pick' ? 'linesToPickState' : 'wordsToBuildState'
        const edit = (more: Partial<ChatMessage>) => publish(id, { messages: chat(id).messages.map(message => message.id === action.messageId ? { ...message, ...more } : message) })
        if (messages.find(message => message.id === action.messageId)![state] && !action.again) return id
        edit({ [state]: 'running' })
        const written = withoutLines ? undefined : ANSWER_LINES[languageId]
        setTimeout(() => {
          if (!written) edit({ [state]: 'failed' })
          else if (action.lines === 'pick') edit({ linesToPickState: 'succeeded', linesToPick: (settings.difficulty === 'absolute_zero' && FIRST_LINES[languageId]) || written.pick })
          else {
            const { first, whole } = wordsAt(manyWords ? everyWord(languageId) : written.build, settings.difficulty)
            edit({ wordsToBuildState: 'succeeded', wordsToBuild: first, wordFormsState: 'running' })
            setTimeout(() => edit({ wordsToBuild: whole, wordFormsState: 'succeeded' }), pace)
          }
        }, pace)
        return id
      }
      case 'updateSettings': {
        const current = snapshot.conversations.find(entry => entry.id === action.conversationId) ?? refuse('Conversation is unavailable.')
        change(current.id, { settings: action.settings, settingsRevision: current.settingsRevision + 1 })
        return current.id
      }
      case 'updateLearner': {
        const { learner } = snapshot
        snapshot = { ...snapshot, revision: snapshot.revision + 1, learner: { ...learner, name: action.name, preferences: action.preferences, revision: learner.revision + 1 } }
        return learner.id
      }
      // The coach finds the same in every message, says the same to every question, and keeps what a message was meant to say.
      case 'requestMessageHelp': {
        const [id] = [...chats].find(([, { messages }]) => messages.some(message => message.id === action.messageId)) ?? refuse('That message could not be found.')
        const found = action.help === 'assessment' || action.help === 'coaching' ? FOUND[action.help] : refuse(`The stand-in has no ${action.help}.`)
        setTimeout(() => publish(id, { messages: chat(id).messages.map(message => message.id === action.messageId ? { ...message, ...found } : message) }), pace)
        return id
      }
      case 'askCoach': {
        const { conversationId: id, text } = action, turnId = fresh('turn')
        const told = (role: 'user' | 'assistant', words: string) => [...chat(id).coachMessages, say(id, turnId, role, words).at(-1)!]
        publish(id, { coachMessages: told('user', text), turns: [turn(turnId, 'pending', 'coach'), ...chat(id).turns] })
        setTimeout(() => publish(id, { coachMessages: told('assistant', 'That is how everybody says it.'), turns: at(id, turnId, 'succeeded') }), pace)
        return turnId
      }
      case 'reassessFeedback': {
        const [id, { messages }] = [...chats].find(([, { turns }]) => turns.some(entry => entry.id === action.turnId)) ?? refuse('That message could not be found.')
        publish(id, { messages: messages.map(message => message.turnId === action.turnId && message.role === 'user' ? { ...message, feedbackContext: action.note } : message) })
        return action.turnId
      }
      default: return refuse(`The stand-in does not carry out ${action.kind}.`)
    }
  }

  /** Walking up to a villager: the world says who it is, the workspace holds the chat. */
  function visit(args: unknown): OpenNpcConversationResult {
    const result = world.answer('open_npc_conversation', args) as OpenNpcConversationResult
    if (!chats.has(result.conversationId)) {
      const village = result.snapshot.villages.find(entry => entry.npcs.some(npc => npc.id === result.npcId))!
      const npc = village.npcs.find(entry => entry.id === result.npcId)!
      const { occupation, vibe } = worldCatalog.templates.villagers.find(entry => entry.id === npc.templateNpcId.split(':').at(-1))!
      meet(result.contactId, result.languageId, result.varietyId, person(npc.displayName, npc.romanizedName, village.name, vibe, occupation), `${npc.displayName} · ${village.name}`, result.conversationId)
    }
    return { ...result, started: chat(result.conversationId).opening !== null }
  }

  const watch = ({ conversationId, afterRevision }: { conversationId: string; afterRevision: number }) => chat(conversationId).revision > afterRevision
    ? chat(conversationId)
    : new Promise<ConversationSnapshot>(resolve => { waiting.set(conversationId, [...waiting.get(conversationId) ?? [], () => resolve(chat(conversationId))]) })

  starter(firstLanguage)

  const constant: Record<string, unknown> = {
    get_startup_state: { refusal: null, cleanup: null, credentialCleanup: null },
    get_access_settings: { customUrlIsUnsavedDefault: true, revision: 1, customKeyConfigured: false, custom: { baseUrl: '', bearerAuth: false } },
    get_reward_settings: { revision: 1, fastMode: true, effectsEnabled: true, rewardSounds: 'off', masterVolume: 100, voiceVolume: 100, effectsVolume: 100 },
    preferred_languages: [UI_LOCALE_METADATA[snapshot.learner.preferences.interfaceLocale].tag], get_playback_rate: 1, get_microphone: null, list_microphones: { source: 'native', devices: [{ id: 'built-in', label: 'Built-in microphone', isDefault: true, channels: 1, sampleRate: 48_000, unavailable: null }] },
    local_server_available: false, save_inference_cache_settings: { capacityBytes: 268_435_456, usedBytes: 0, resultCount: 0 }, delete_update_copies: null, get_storage_report: STORAGE, get_turn_timings: TIMINGS,
    get_update_channel: 'development', ai_window_state: { supported: false, open: false }, set_ai_view_selection: null, get_ai_view_selection: null,
    initialize_skill_level_events: [], claim_skill_level_events: [], claim_reward_events: [], set_practice_view: null, record_frontend_diagnostic: null,
    refresh_streaks: { sessionId: snapshot.sessionId, today: 20810, app: { count: 0, day: null, celebration: null } },
    hosted_account: { email: '', name: '', usedUsd: 0, limitUsd: 1, remainingUsd: 1, tokensToday: 0, requestsToday: 0, estimatedRequestsRemaining: 100, estimatedTokensRemaining: 100_000, customLimit: false, resets: NOW },
  }

  let saves: SaveSlot[] = [{
    id: 'save-1', name: 'Save 1', active: true, createdAt: NOW, lastPlayedAt: NOW,
    villages: world.snapshot.villages.length, coins: world.snapshot.coinBalance,
    languages: snapshot.learner.preferences.myLanguages, started: !snapshot.learner.preferences.onboardingRequired,
    currentVillage: world.snapshot.villages.find(v => v.id === world.snapshot.activeVillageId)?.name ?? null,
    unreadable: false,
  }]
  const saveList = (): SaveList => ({ activeId: saves.find(s => s.active)?.id ?? saves[0].id, saves: [...saves] })

  return {
    world, chat,
    close: () => { for (const settle of [...waiting.values()].flat()) settle(); waiting.clear() },
    work: (id, where) => publish(id, where ? {} : { turns: chat(id).turns.map(entry => ({ ...entry, nativeGraph: pipelineSnapshot({ revision: String(++count) }) })) }),
    get snapshot() { return snapshot },
    answer(command, args) {
      const input = (args ?? {}) as { command: Command; target: string; conversation?: string | null; ids: string[]; conversationId: string; afterRevision: number; saveId?: string; name?: string | null }
      switch (command) {
        case 'list_saves': return saveList()
        case 'create_save': {
          const next: SaveSlot = { id: fresh('save'), name: input.name?.trim() || `Save ${saves.length + 1}`, active: true, createdAt: NOW, lastPlayedAt: NOW, villages: 0, coins: 0, languages: [], started: false, currentVillage: null, unreadable: false }
          saves = [next, ...saves.map(s => ({ ...s, active: false }))]
          return next
        }
        case 'switch_save': {
          const target = saves.find(s => s.id === input.saveId) ?? refuse('Save not found.')
          saves = saves.map(s => ({ ...s, active: s.id === target.id }))
          return saves.find(s => s.id === target.id)!
        }
        case 'rename_save': {
          const name = input.name?.trim() || refuse('Save name is required.')
          saves = saves.map(s => s.id === input.saveId ? { ...s, name } : s)
          return saveList()
        }
        case 'delete_save': {
          if (saves.length <= 1) refuse('Create another save before deleting the last one.')
          const removingActive = saves.find(s => s.id === input.saveId)?.active
          saves = saves.filter(s => s.id !== input.saveId)
          if (removingActive && saves.length > 0) saves[0] = { ...saves[0], active: true }
          return saveList()
        }
        case 'get_snapshot': return snapshot
        case 'get_connection': return connection
        case 'hosted_sign_in': return new Promise((done, failed) => {
          giveUp = () => failed({ code: 'cancelled', message: 'Sign-in cancelled.', retryable: true })
          setTimeout(() => { connection = { ...connection, signedIn: true, configured: true, revision: connection.revision + 1 }; done(null) }, pace)
        })
        case 'cancel_sign_in': giveUp?.(); return null
        case 'watch_conversation': return watch(input)
        case 'execute_command': return { actionId: input.command.actionId, entityId: execute(input.command.action), revision: snapshot.revision } satisfies Receipt
        case 'open_npc_conversation': return visit(args)
        case 'get_practice_view': return snapshot.learner.preferences.practiceView ?? 'chat'
        case 'get_skill_evidence': return { ...skillDemo, target: input.target }
        case 'get_effort_progress': return effort(input.target, input.conversation ?? null)
        case 'get_language_totals': return bundledLanguages.map(({ id, name, nativeName, languageTag }): LanguageTotals => {
          const { recent: _recent, ...counts } = effort(id, null)
          return { ...counts, name, nativeName, languageTag, xp: 0, conversations: snapshot.conversations.filter(entry => entry.languageId === id).length }
        })
        case 'claim_effort_awards':
          for (const award of awards) if (input.ids.includes(award.id)) award.claimed = true
          return input.ids
        default: return command in constant ? constant[command] : world.answer(command, args)
      }
    },
  }
}

const person = (name: string, romanizedName: string | null, location: string, vibe: string[], occupation = ''): PersonaDetails => ({
  name, romanizedName, age: null, location, occupation, background: '', currentSituation: '', interests: [], opinions: [], interestingFacts: [], favoriteBooks: [], favoriteMovies: [], manner: '', quirks: [], vibe,
})
