// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { answerNative, type NativeStandIn } from '../../../../tests/fixtures/native'
import { I18nProvider } from '../../../components/localization/i18n'
import { ReadingLookupContext, ReadingScopeContext } from '../../../components/reading/ReadingContext'
import { ReadingPreferencesContext } from '../../../components/reading/ReadingPreferences'
import { LOCALES } from '../../../domain/localization'
import type { ReadingResult, TownRange } from '../../../generated/contracts'
import { loadLanguages } from '../../../platform/ipc/tauri'
import { useBoardStore, type BoardSnapshot, type MediateBoardThreadResult } from '../../../state/world/board'
import { BoardScreen } from './BoardScreen'
import type { Net } from './net'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })

const BOARD_KEYS = [
  'Active',
  'Active bridges',
  'Artisan',
  'Ask {name}',
  'Available to hire',
  'Babel border',
  'Barista',
  'SkellyNet Message Board',
  'Translate all',
  'Bridge',
  'Bridge in {language}',
  'Bridge to {language}',
  'Bridged to {language}',
  'Bridges',
  'by {name}',
  'Café guest',
  'Call the postman',
  'Check a café for bilingual travelers.',
  'Claim',
  'Claimed',
  'Clear a town square to bring a hub online.',
  'Clear the town square to open the board.',
  'Connect',
  'Collapse thread',
  'Delivering mail…',
  'Expand thread',
  'Gardener',
  'Go',
  'Go to {place}',
  'Guide',
  'Help {name}',
  'How often neighbors post each day.',
  'In brambles',
  'Link hubs across oceans.',
  'Map',
  'Mark read',
  'Meet a town in another language to bridge posts.',
  'Message board',
  'Neighbor',
  'New',
  'No posts on this line yet.',
  'Out of reach',
  'Pay {name} to translate this post',
  'Posts here',
  'Scope',
  'Shopkeeper',
  'Show all',
  'Sort',
  'Square keeper',
  'Talk to a café guest or a two-heart friend.',
  'This line',
  'This net',
  'Top',
  'Translate this post yourself',
  'Translators bridge posts between languages so distant towns can reply.',
  'Unlinked · {km} km',
  'Unread',
  'Upvote',
  'Visit {place}',
  'Yesterday',
  '{count} bridged',
  '{count} left today',
  '{count} new',
  '{count} notes',
  '{count} posts',
  '{count} posts out of reach',
  '{count} replies',
  '{count} towns on this line',
  '{count} towns unlinked',
  '{count}d ago',
  '{count}h ago',
  '{count}m ago',
  '{count} towns away · {km} km',
  'Exchange',
  'Feeder',
  'Filter by language',
  'Grand hub',
  'Heard near {city}',
  'Heartbeat',
  'Heartbeat {level}',
  'Here',
  'Hide',
  'Hide bridge',
  'Hide replies',
  'Hidden',
  'Hire',
  'Hired',
  'Lay cable',
  'Mail',
  'Moderator',
  'Needs Rank {rank}',
  'New post',
  'No active bridges yet.',
  'No bilingual locals ready yet.',
  'No distant hubs ready for a cable yet.',
  'No hidden posts.',
  'No posts in this language.',
  'No posts left today.',
  'No posts yet.',
  'No translators hired yet.',
  'Paused',
  'Pop. {count}',
  'Post',
  'Posts left today: {count}',
  'Rank {rank}',
  'Regions',
  'Relay',
  'Replies',
  'Reply',
  'Reply to {name}',
  'Resize map',
  'Resize map panel',
  'Resize message board',
  'Restore',
  'Restore all',
  'Road',
  'Sea cable',
  'Send relay',
  'Show {count} replies',
  'Show on map',
  'SkellyNet',
  'SkellyNet hubs',
  'Thread',
  'Tier {tier}',
  'Translator',
  'Translators',
  'Undersea cables',
  'Unlinked',
  'Upgrade',
  'Upgrade to moderator',
  'via {language}',
  'Where to look',
  'Write a short note…',
  'Write a short reply…',
  'Write the relay in {language}…',
  '{count} feeders',
  '{count} hubs',
  '{count} links',
  '{fee} coins/msg',
  '{count} towns away',
  '{km} km',
] as const

beforeAll(() => {
  const dict = LOCALES.english
  if (dict) {
    for (const key of BOARD_KEYS) {
      if (!Object.hasOwn(dict, key)) dict[key] = key
    }
  }
})

/** Two hubs far apart. The first is a little short of Puebla. */
const sampleNetwork: Net = {
  heartbeatLevel: 1,
  heartbeatUpgradeCost: 90,
  activeVillageId: 'oaxaca-valley',
  componentCount: 2,
  nodes: [
    {
      villageId: 'oaxaca-valley',
      placeId: 'oaxaca-valley',
      name: 'Oaxaca',
      lat: 17.07,
      lon: -96.72,
      languageId: 'spanish',
      varietyId: 'spanish-mexico',
      peopleK: 300,
      rank: 1,
      upgradeCost: 60,
      feederCount: 1,
      synergyPct: 8,
      radiusKm: 150,
      maxLinkKm: 420,
      clusterId: 'cluster-1',
      hops: 0,
      reachKm: 180,
      range: null,
      next: { rank: 2, maxLinkKm: 651, reachKm: 243, links: ['Puebla'], uncovers: 4 },
    },
    {
      villageId: 'cedar-hills',
      placeId: 'cedar-hills',
      name: 'Byblos',
      lat: 34.12,
      lon: 35.65,
      languageId: 'arabic',
      varietyId: 'arabic-levantine',
      peopleK: 40,
      rank: 1,
      upgradeCost: 60,
      feederCount: 0,
      synergyPct: 0,
      radiusKm: 90,
      maxLinkKm: 250,
      clusterId: 'cluster-2',
      hops: null,
      reachKm: 180,
      range: null,
      next: { rank: 2, maxLinkKm: 388, reachKm: 243, links: [], uncovers: 0 },
    },
  ],
  edges: [],
  clusters: [
    { id: 'cluster-1', label: 'Oaxaca', villageIds: ['oaxaca-valley'], languages: ['spanish'], hasBorder: false },
    { id: 'cluster-2', label: 'Byblos', villageIds: ['cedar-hills'], languages: ['arabic'], hasBorder: false },
  ],
  cableOffers: [
    {
      villageA: 'oaxaca-valley',
      villageAName: 'Oaxaca',
      villageB: 'cedar-hills',
      villageBName: 'Byblos',
      cableKind: 'ocean',
      distanceKm: 12000,
      costCoins: 450,
      requiredRank: 3,
      eligible: false,
    },
  ],
  nearestMiss: [{ villageId: 'oaxaca-valley', otherId: 'city-puebla', otherName: 'Puebla', shortKm: 40, rankThatReaches: 2 }],
}

function sampleSnapshot(overrides: Partial<BoardSnapshot> = {}): BoardSnapshot {
  return {
    sessionId: 'board-session-1',
    unlocked: true,
    tier: 1,
    coins: 160,
    paidRefreshesRemaining: 3,
    paidRefreshCost: 15,
    learnerPostsRemaining: 3,
    wavePending: false,
    lastSeenAt: '2026-12-28T09:30:00Z',
    unreadCount: 1,
    authorProfiles: [
      {
        npcId: 'carmen',
        name: 'Carmen',
        role: 'shopkeeper',
        occupation: 'baker',
        look: {
          skin: 'tan',
          hair: 'black',
          cut: 'bun',
          headwear: 'none',
          top: 'rose',
          bottom: 'indigo',
          skirt: false,
          apron: 'cream',
          beard: false,
          glasses: false,
        },
        villageId: 'oaxaca-valley',
        placeId: 'oaxaca-valley',
        villageName: 'Oaxaca',
        lat: 17.07,
        lon: -96.72,
        languageId: 'spanish',
        varietyId: 'spanish-mexico',
        hearts: 2,
        stuck: false,
        hops: 0,
        distanceKm: 0,
        postCount: 1,
        karma: 4,
        lastVisitedAt: '2026-12-28T09:00:00Z',
      },
      {
        npcId: 'nadia',
        name: 'Nadia',
        role: 'gardener',
        occupation: 'gardener',
        look: {
          skin: 'brown',
          hair: 'wood',
          cut: 'long',
          headwear: 'scarf',
          top: 'leaf',
          bottom: 'slate',
          skirt: true,
          apron: null,
          beard: false,
          glasses: false,
        },
        villageId: 'cedar-hills',
        placeId: 'cedar-hills',
        villageName: 'Byblos',
        lat: 34.12,
        lon: 35.65,
        languageId: 'arabic',
        varietyId: 'arabic-levantine',
        hearts: 1,
        stuck: true,
        hops: null,
        distanceKm: 12000,
        postCount: 1,
        karma: 2,
        lastVisitedAt: null,
      },
    ],
    languages: [
      { languageId: 'spanish', varietyId: 'spanish-mexico', recordingConversationId: 'conv-es-1' },
      { languageId: 'arabic', varietyId: 'arabic-levantine', recordingConversationId: 'conv-ar-1' },
    ],
    threads: [
      {
        id: 'thread-es-1',
        authorKind: 'npc',
        authorNpcId: 'carmen',
        authorName: 'Carmen',
        villageId: 'oaxaca-valley',
        villageName: 'Oaxaca',
        languageId: 'spanish',
        varietyId: 'spanish-mexico',
        topicTag: 'harvest',
        title: '¿Pan dulce o tamales en la plaza?',
        body: 'Hoy hay pan dulce en la plaza.',
        contextKind: 'rivalry',
        contextLabel: 'Oaxaca ↔ Puebla',
        score: 4,
        learnerUpvoted: false,
        leadKind: 'rescue',
        leadVillageId: 'cedar-hills',
        leadPlaceId: 'cedar-hills',
        leadNpcName: 'Nadia',
        leadRewardCoins: 20,
        leadResolved: false,
        createdDay: 4,
        createdAt: '2026-12-28T10:00:00Z',
        lastActivityAt: '2026-12-28T10:10:00Z',
        isNew: true,
        mediations: [],
        replies: [
          {
            id: 'reply-1',
            threadId: 'thread-es-1',
            parentReplyId: null,
            stance: 'local_comparison',
            authorKind: 'npc',
            authorNpcId: 'mateo',
            authorName: 'Mateo',
            villageId: 'oaxaca-valley',
            villageName: 'Oaxaca',
            languageId: 'spanish',
            varietyId: 'spanish-mexico',
            body: 'Voy ahora mismo.',
            score: 2,
            learnerUpvoted: false,
            isNew: true,
            createdAt: '2026-12-28T10:05:00Z',
          },
          {
            id: 'reply-2',
            threadId: 'thread-es-1',
            parentReplyId: 'reply-1',
            stance: 'friendly_disagreement',
            authorKind: 'npc',
            authorNpcId: 'rosa',
            authorName: 'Rosa',
            villageId: 'oaxaca-valley',
            villageName: 'Oaxaca',
            languageId: 'spanish',
            varietyId: 'spanish-mexico',
            body: 'Guarda uno para mí.',
            score: 1,
            learnerUpvoted: false,
            isNew: false,
            createdAt: '2026-12-28T10:08:00Z',
          },
          {
            id: 'reply-3',
            threadId: 'thread-es-1',
            parentReplyId: null,
            stance: 'curious_followup',
            authorKind: 'npc',
            authorNpcId: 'diego',
            authorName: 'Diego',
            villageId: 'oaxaca-valley',
            villageName: 'Oaxaca',
            languageId: 'spanish',
            varietyId: 'spanish-mexico',
            body: 'Qué rico olor.',
            score: 1,
            learnerUpvoted: false,
            isNew: false,
            createdAt: '2026-12-28T10:10:00Z',
          },
        ],
      },
      {
        id: 'thread-ar-1',
        authorKind: 'npc',
        authorNpcId: 'nadia',
        authorName: 'Nadia',
        villageId: 'cedar-hills',
        villageName: 'Byblos',
        languageId: 'arabic',
        varietyId: 'arabic-levantine',
        topicTag: 'market',
        title: 'قهوة جديدة بالسوق',
        body: 'في قهوة جديدة بالسوق اليوم.',
        contextKind: 'local',
        contextLabel: 'Byblos',
        score: 2,
        learnerUpvoted: false,
        leadKind: '',
        leadVillageId: null,
        leadPlaceId: null,
        leadNpcName: '',
        leadRewardCoins: 0,
        leadResolved: false,
        createdDay: 4,
        createdAt: '2026-12-28T09:00:00Z',
        lastActivityAt: '2026-12-28T09:00:00Z',
        isNew: false,
        mediations: [],
        replies: [],
      },
    ],
    translators: [
      {
        id: 'tr-1',
        npcId: 'sofia',
        npcName: 'Sofia',
        villageId: 'tangier-port',
        villageName: 'Tangier',
        langA: 'spanish',
        langB: 'arabic',
        tier: 1,
        upgradeCost: 140,
        feePerTranslation: 3,
        translationsDone: 2,
        pausedReason: null,
      },
    ],
    hireable: [
      {
        npcId: 'tariq',
        npcName: 'Tariq',
        villageId: 'oaxaca-valley',
        villageName: 'Oaxaca',
        langA: 'arabic',
        langB: 'english',
        hireCost: 90,
        isGuest: true,
      },
    ],
    bridges: [
      { langA: 'spanish', langB: 'arabic', hops: 1, viaLanguage: null },
      { langA: 'arabic', langB: 'english', hops: 2, viaLanguage: 'spanish' },
    ],
    clues: [
      { langA: 'spanish', langB: 'arabic', exampleCity: 'Tangier', lat: 35.76, lon: -5.8, cafeHint: false },
      { langA: 'arabic', langB: 'english', exampleCity: null, lat: null, lon: null, cafeHint: true },
    ],
    network: structuredClone(sampleNetwork),
    ...overrides,
  }
}

let native: NativeStandIn
const readLookup = vi.fn<(input: unknown, signal: AbortSignal) => Promise<ReadingResult>>()

async function openBoard(
  initial: BoardSnapshot = sampleSnapshot(),
  handler?: (command: string, args: unknown) => unknown,
) {
  let current = structuredClone(initial)
  let waveCount = 0
  native = answerNative((command, args) => {
    if (command === 'get_snapshot') return { languages: bundledLanguages }
    if (command === 'get_board_snapshot') return current
    if (handler) {
      const custom = handler(command, args)
      if (custom !== undefined) return custom
    }
    if (command === 'trigger_board_wave') {
      const paid = (args as { input: { paid: boolean } }).input.paid
      waveCount += 1
      current = {
        ...current,
        wavePending: false,
        coins: paid ? current.coins - current.paidRefreshCost : current.coins,
        paidRefreshesRemaining: paid ? current.paidRefreshesRemaining - 1 : current.paidRefreshesRemaining,
        threads: [
          {
            id: `thread-wave-${waveCount}`,
            authorKind: 'npc',
            authorNpcId: 'mateo',
            authorName: 'Mateo',
            villageId: 'oaxaca-valley',
            villageName: 'Oaxaca',
            languageId: 'spanish',
            varietyId: 'spanish-mexico',
            topicTag: 'mail',
            title: 'Correo nuevo del puerto',
            body: 'Llegó correo nuevo del puerto.',
            contextKind: 'local',
            contextLabel: 'Oaxaca',
            score: 2,
            learnerUpvoted: false,
            leadKind: '',
            leadVillageId: null,
            leadPlaceId: null,
            leadNpcName: '',
            leadRewardCoins: 0,
            leadResolved: false,
            createdDay: 5,
            createdAt: '2026-12-28T11:00:00Z',
            lastActivityAt: '2026-12-28T11:00:00Z',
            isNew: true,
            mediations: [],
            replies: [],
          },
          ...current.threads,
        ],
      }
      return current
    }
    if (command === 'create_board_post') {
      const input = (args as { input: { languageId: string; varietyId: string; body: string } }).input
      current = {
        ...current,
        learnerPostsRemaining: current.learnerPostsRemaining - 1,
        threads: [
          {
            id: 'thread-learner-1',
            authorKind: 'learner',
            authorNpcId: null,
            authorName: 'Skelly',
            villageId: null,
            villageName: '',
            languageId: input.languageId,
            varietyId: input.varietyId,
            topicTag: 'note',
            title: '',
            body: input.body,
            contextKind: 'learner',
            contextLabel: '',
            score: 1,
            learnerUpvoted: true,
            leadKind: '',
            leadVillageId: null,
            leadPlaceId: null,
            leadNpcName: '',
            leadRewardCoins: 0,
            leadResolved: false,
            createdDay: 4,
            createdAt: '2026-12-28T12:00:00Z',
            lastActivityAt: '2026-12-28T12:00:00Z',
            isNew: false,
            mediations: [],
            replies: [],
          },
          ...current.threads,
        ],
      }
      return current
    }
    if (command === 'hire_board_translator') {
      const npcId = (args as { input: { npcId: string } }).input.npcId
      const picked = current.hireable.find(item => item.npcId === npcId)!
      current = {
        ...current,
        tier: 2,
        coins: current.coins - picked.hireCost,
        hireable: current.hireable.filter(item => item.npcId !== npcId),
        translators: [
          ...current.translators,
          {
            id: `tr-${npcId}`,
            npcId: picked.npcId,
            npcName: picked.npcName,
            villageId: picked.villageId,
            villageName: picked.villageName,
            langA: picked.langA,
            langB: picked.langB,
            tier: 1,
            upgradeCost: 140,
            feePerTranslation: 3,
            translationsDone: 0,
            pausedReason: null,
          },
        ],
      }
      return current
    }
    if (command === 'upgrade_board_moderator') {
      const npcId = (args as { input: { npcId: string } }).input.npcId
      const picked = current.translators.find(item => item.npcId === npcId)!
      current = {
        ...current,
        tier: 3,
        coins: current.coins - picked.upgradeCost,
        translators: current.translators.map(item => item.npcId === npcId ? { ...item, tier: 2 as const } : item),
      }
      return current
    }
    return undefined
  })
  await loadLanguages()
  render(
    <I18nProvider locale="english">
      <ReadingPreferencesContext value={{ autoTranslate: false, alwaysRomanize: false, alwaysPronunciation: false }}>
        <ReadingScopeContext value={{ language: 'spanish', variety: 'spanish-mexico', explanation: 'english', explanationVariety: 'american' }}>
          <ReadingLookupContext value={readLookup}>
            <BoardScreen />
          </ReadingLookupContext>
        </ReadingScopeContext>
      </ReadingPreferencesContext>
    </I18nProvider>,
  )
  act(() => useBoardStore.getState().show())
  return await waitFor(() => {
    const dialog = screen.getByRole('dialog', { name: 'SkellyNet Message Board' })
    expect(within(dialog).getByText('Carmen')).toBeInTheDocument()
    return dialog
  })
}

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.clearAllMocks()
  readLookup.mockReset()
  useBoardStore.setState({
    snapshot: null,
    open: false,
    sortMode: 'hot',
    scopeMode: 'all',
    collapsedIds: new Set<string>(),
    hiddenThreadIds: new Set<string>(),
    loading: false,
    waving: false,
    busy: false,
    error: null,
  })
})

it('renders Old Reddit threads with shared TargetMessage reading scope, BiDi direction, and on-tap translation', async () => {
  readLookup.mockImplementation(async input => {
    const req = input as { language: string; aid: string }
    if (req.aid === 'translation' && req.language === 'spanish') {
      return { translation: 'There is sweet bread in the square today.', gloss: null, audioBase64: null, receipt: null } as unknown as ReadingResult
    }
    if (req.aid === 'translation' && req.language === 'arabic') {
      return { translation: 'There is new coffee at the market today.', gloss: null, audioBase64: null, receipt: null } as unknown as ReadingResult
    }
    return { translation: null, gloss: { coverage: 'complete', segments: [] }, audioBase64: null, receipt: null } as unknown as ReadingResult
  })

  const dialog = await openBoard()
  const threads = within(dialog).getAllByRole('article', { name: 'Thread' })
  expect(threads).toHaveLength(2)

  // Compact Old Reddit metadata line with New badge, provenance chip, headline, and SkellyNet hop badge
  expect(threads[0]).toHaveTextContent('Oaxaca ↔ Puebla')
  expect(threads[0]).toHaveTextContent('Carmen·Oaxaca·Spanish')
  expect(threads[0]).toHaveTextContent('Here')
  expect(threads[0]).toHaveTextContent('¿Pan dulce o tamales en la plaza?')
  expect(threads[1]).toHaveTextContent('Nadia·Byblos·Arabic')
  expect(threads[1]).toHaveTextContent('Unlinked')

  // Mixed LTR / RTL reading scopes and TargetMessage bubbles
  const spanishScope = threads[0].querySelector('.reading-language-scope')
  const arabicScope = threads[1].querySelector('.reading-language-scope')
  expect(spanishScope).toHaveAttribute('data-reading-language', 'spanish')
  expect(arabicScope).toHaveAttribute('data-reading-language', 'arabic')
  expect(threads[0].querySelector('.board-message')).toHaveAttribute('dir', 'ltr')
  expect(threads[1].querySelector('.board-message')).toHaveAttribute('dir', 'rtl')
  expect(threads[1].querySelector('.msg.chat-message.rtl')).not.toBeNull()

  // Shared TargetMessage Translate action requests lookup in that post's exact language & variety
  fireEvent.click(within(threads[1]).getByRole('button', { name: 'Translate' }))
  await waitFor(() => expect(within(threads[1]).getByText('There is new coffee at the market today.')).toBeVisible())
  expect(readLookup).toHaveBeenCalledWith(
    expect.objectContaining({ language: 'arabic', variety: 'arabic-levantine', aid: 'translation', text: 'في قهوة جديدة بالسوق اليوم.' }),
    expect.any(AbortSignal),
  )
})

it('renders explicit tree-arrow replies with subtree folding and lets the user hide replies', async () => {
  const dialog = await openBoard()
  const spanishThread = within(dialog).getAllByRole('article', { name: 'Thread' })[0]

  expect(within(spanishThread).getByText('Voy ahora mismo.')).toBeInTheDocument()
  expect(within(spanishThread).getByText('Guarda uno para mí.')).toBeInTheDocument()
  expect(within(spanishThread).getByText('Qué rico olor.')).toBeInTheDocument()
  expect(spanishThread.querySelectorAll('.board-tree-svg')).toHaveLength(3)
  expect(within(spanishThread).getByText('↳ Mateo')).toBeInTheDocument()

  // Folding Mateo's branch hides Rosa's child reply while leaving Diego's root-level reply visible
  fireEvent.click(within(spanishThread).getByRole('button', { name: '[−]' }))
  expect(within(spanishThread).queryByText('Guarda uno para mí.')).toBeNull()
  expect(within(spanishThread).getByText('Qué rico olor.')).toBeInTheDocument()
  expect(within(spanishThread).getByRole('button', { name: '[+1]' })).toBeInTheDocument()

  fireEvent.click(within(spanishThread).getByRole('button', { name: 'Hide replies' }))
  expect(within(spanishThread).queryByText('Voy ahora mismo.')).toBeNull()
  expect(within(spanishThread).getByRole('button', { name: 'Show 3 replies' })).toBeInTheDocument()
})

it('filters threads by language, opens voice-first composer, and submits a new learner post', async () => {
  const dialog = await openBoard()

  fireEvent.change(within(dialog).getByRole('combobox', { name: 'Filter by language' }), { target: { value: 'arabic' } })
  expect(within(dialog).getAllByRole('article', { name: 'Thread' })).toHaveLength(1)
  expect(within(dialog).getByText('Nadia')).toBeInTheDocument()

  fireEvent.change(within(dialog).getByRole('combobox', { name: 'Filter by language' }), { target: { value: 'all' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Post' }))
  // Voice-first by default when the language has a met-villager conversation
  expect(within(dialog).getByRole('button', { name: 'Record audio' })).toBeInTheDocument()
  // 1-tap switch to Type
  fireEvent.click(within(dialog).getByRole('radio', { name: 'Type' }))
  const form = within(dialog).getByRole('form', { name: 'New post' })
  fireEvent.change(within(form).getByPlaceholderText('Write a short note…'), { target: { value: '¿Dónde compro pan?' } })
  fireEvent.click(within(form).getByRole('button', { name: 'Send' }))

  await waitFor(() => expect(native.asked('create_board_post')).toEqual([{
    sessionId: 'board-session-1',
    input: { languageId: 'spanish', varietyId: 'spanish-mexico', body: '¿Dónde compro pan?' },
  }]))
  await waitFor(() => expect(within(dialog).getByText('¿Dónde compro pan?')).toBeInTheDocument())
})

it('collapses multiple bridgeable languages into one Bridge link with an inline selector', async () => {
  const multi = sampleSnapshot({
    languages: [
      { languageId: 'spanish', varietyId: 'spanish-mexico', recordingConversationId: 'conv-es-1' },
      { languageId: 'arabic', varietyId: 'arabic-levantine', recordingConversationId: 'conv-ar-1' },
      { languageId: 'french', varietyId: 'french-france', recordingConversationId: 'conv-fr-1' },
    ],
  })
  const dialog = await openBoard(multi)
  const spanishThread = within(dialog).getAllByRole('article', { name: 'Thread' })[0]
  // Never renders flat per-language bridge spam
  expect(within(spanishThread).queryByRole('button', { name: 'Bridge to Arabic' })).toBeNull()
  expect(within(spanishThread).queryByRole('button', { name: 'Bridge to French' })).toBeNull()
  fireEvent.click(within(spanishThread).getByRole('button', { name: 'Bridge' }))
  const langSelect = within(spanishThread).getByRole('combobox', { name: 'Language' })
  expect(langSelect).toBeInTheDocument()
  expect(within(spanishThread).getByRole('button', { name: 'Record audio' })).toBeInTheDocument()
})

it('supports inline cross-language mediation with non-punitive missed hint and immediate update on success', async () => {
  let attempt = 0
  const base = sampleSnapshot()
  const dialog = await openBoard(base, (command, args) => {
    if (command !== 'mediate_board_thread') return undefined
    attempt += 1
    if (attempt === 1) {
      const missed: MediateBoardThreadResult = {
        quality: 'missed',
        hint: 'Mention that the bread is in the square.',
      }
      return missed
    }
    const input = (args as { input: { threadId: string; targetLanguageId: string; targetVarietyId: string; body: string } }).input
    const updated: BoardSnapshot = {
      ...base,
      coins: base.coins + 12,
      threads: base.threads.map(thread => thread.id === input.threadId ? {
        ...thread,
        mediations: [{
          id: 'med-1',
          threadId: thread.id,
          targetLanguageId: input.targetLanguageId,
          targetVarietyId: input.targetVarietyId,
          mediatedBy: 'learner',
          translatorNpcId: null,
          mediatorName: 'Skelly',
          body: input.body,
          quality: 'full',
          createdAt: '2026-12-28T12:15:00Z',
        }],
      } : thread),
    }
    const accepted: MediateBoardThreadResult = {
      quality: 'full',
      hint: null,
      coinsAwarded: 12,
      snapshot: updated,
    }
    return accepted
  })

  const spanishThread = within(dialog).getAllByRole('article', { name: 'Thread' })[0]
  fireEvent.click(within(spanishThread).getByRole('button', { name: 'Bridge to Arabic' }))

  // Source post stays visible while voicing or typing the mediation right underneath it
  expect(within(spanishThread).getByText('Hoy hay pan dulce en la plaza.')).toBeVisible()
  expect(within(spanishThread).getByRole('button', { name: 'Record audio' })).toBeInTheDocument()
  fireEvent.click(within(spanishThread).getByRole('radio', { name: 'Type' }))
  const input = within(spanishThread).getByPlaceholderText('Write the relay in Arabic…')
  expect(input).toHaveAttribute('dir', 'rtl')

  fireEvent.change(input, { target: { value: 'في خبز حلو اليوم.' } })
  fireEvent.click(within(spanishThread).getByRole('button', { name: 'Send relay' }))

  await waitFor(() => expect(within(spanishThread).getByRole('status')).toHaveTextContent('Mention that the bread is in the square.'))
  // Draft stays editable after a miss
  expect(input).toHaveValue('في خبز حلو اليوم.')

  fireEvent.change(input, { target: { value: 'في خبز حلو بالساحة اليوم.' } })
  fireEvent.click(within(spanishThread).getByRole('button', { name: 'Send relay' }))

  await waitFor(() => expect(within(spanishThread).getByText('Bridged to Arabic')).toBeInTheDocument())
  expect(within(spanishThread).getByText('في خبز حلو بالساحة اليوم.')).toBeInTheDocument()
  // Already-bridged language no longer offers Bridge to Arabic
  expect(within(spanishThread).queryByRole('button', { name: 'Bridge to Arabic' })).toBeNull()
})

it('triggers an automatic free wave when wavePending is true and supports paid Call the Postman', async () => {
  const dialog = await openBoard(sampleSnapshot({ wavePending: true }))
  await waitFor(() => expect(native.asked('trigger_board_wave')).toEqual([{
    sessionId: 'board-session-1',
    input: { paid: false },
  }]))
  await waitFor(() => expect(within(dialog).getByText('Llegó correo nuevo del puerto.')).toBeInTheDocument())

  fireEvent.click(within(dialog).getByRole('button', { name: 'Call the postman' }))
  await waitFor(() => expect(native.asked('trigger_board_wave').at(-1)).toEqual({
    sessionId: 'board-session-1',
    input: { paid: true },
  }))
})

it('shows hired translators, hireable bilingual locals, bridges, and clues, and handles hire and upgrade', async () => {
  const dialog = await openBoard()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Translators' }))

  const hired = within(dialog).getByRole('region', { name: 'Hired' })
  expect(hired).toHaveTextContent('Sofia')
  expect(hired).toHaveTextContent('Translator')

  const available = within(dialog).getByRole('region', { name: 'Available to hire' })
  expect(available).toHaveTextContent('Tariq')
  expect(available).toHaveTextContent('Café guest')

  const bridges = within(dialog).getByRole('region', { name: 'Active bridges' })
  expect(bridges).toHaveTextContent('Spanish ↔ Arabic')
  expect(bridges).toHaveTextContent('via Spanish')

  const clues = within(dialog).getByRole('region', { name: 'Where to look' })
  expect(clues).toHaveTextContent('Heard near Tangier')
  expect(clues).toHaveTextContent('Check a café for bilingual travelers.')

  fireEvent.click(within(available).getByRole('button', { name: /Hire/ }))
  await waitFor(() => expect(native.asked('hire_board_translator')).toEqual([{
    sessionId: 'board-session-1',
    input: { npcId: 'tariq' },
  }]))
  await waitFor(() => expect(within(dialog).getByRole('region', { name: 'Hired' })).toHaveTextContent('Tariq'))

  // Upgrade Sofia (coins after hiring Tariq = 70, so both Upgrade buttons are disabled when short)
  for (const button of within(hired).getAllByRole('button', { name: /Upgrade/ })) {
    expect(button).toBeDisabled()
  }

  act(() => {
    useBoardStore.setState(state => state.snapshot ? { snapshot: { ...state.snapshot, coins: 200 } } : state)
  })
  const upgradeButtons = within(hired).getAllByRole('button', { name: /Upgrade/ })
  fireEvent.click(upgradeButtons[0])
  await waitFor(() => expect(native.asked('upgrade_board_moderator')).toEqual([{
    sessionId: 'board-session-1',
    input: { npcId: 'sofia' },
  }]))
  await waitFor(() => expect(within(dialog).getByRole('region', { name: 'Hired' })).toHaveTextContent('Moderator'))
})

it('collapses secondary header actions into the More menu on narrow phone widths', async () => {
  const originalMatchMedia = window.matchMedia
  window.matchMedia = ((query: string) => ({
    matches: query.includes('400px') || query.includes('860px'),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia
  try {
    const dialog = await openBoard()
    const header = dialog.querySelector('header.board-head.one-row')
    expect(within(header as HTMLElement).getByRole('heading')).toHaveTextContent(/^Message board$/)
    expect(within(dialog).queryByRole('button', { name: 'Translators' })).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'More' }))
    const menu = within(dialog).getByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: /Mail/ })).toBeInTheDocument()
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Translators' }))
    expect(within(dialog).getByRole('region', { name: 'Hired' })).toBeInTheDocument()
  } finally {
    window.matchMedia = originalMatchMedia
  }
})

it('supports Skelly direct replies inside a thread and SkellyNet hub/heartbeat upgrades', async () => {
  const base = sampleSnapshot({ coins: 300 })
  const dialog = await openBoard(base, (command, args) => {
    if (command === 'reply_to_board_thread') {
      const input = (args as { input: { threadId: string; parentReplyId: string | null; body: string } }).input
      return {
        replyId: 'reply-skelly-1',
        coinsAwarded: 6,
        snapshot: {
          ...base,
          coins: base.coins + 6,
          threads: base.threads.map(t => t.id === input.threadId ? {
            ...t,
            replies: [
              ...t.replies,
              {
                id: 'reply-skelly-1',
                threadId: t.id,
                parentReplyId: input.parentReplyId,
                stance: 'learner_reply',
                authorKind: 'learner' as const,
                authorNpcId: null,
                authorName: 'Skelly',
                villageId: 'oaxaca-valley',
                villageName: 'Oaxaca',
                languageId: t.languageId,
                varietyId: t.varietyId,
                body: input.body,
                score: 1,
                learnerUpvoted: false,
                isNew: false,
                createdAt: '2026-12-28T12:20:00Z',
              },
            ],
          } : t),
        },
      }
    }
    if (command === 'upgrade_skellynet_node') {
      return {
        ...base,
        coins: base.coins - 60,
        network: {
          ...base.network,
          nodes: base.network.nodes.map(n => n.villageId === 'oaxaca-valley' ? { ...n, rank: 2, upgradeCost: 140, maxLinkKm: 651, reachKm: 243, next: { rank: 3, maxLinkKm: 924, reachKm: 315, links: [], uncovers: 2 } } : n),
          nearestMiss: [],
        },
      }
    }
    if (command === 'upgrade_skellynet_heartbeat') {
      return {
        ...base,
        coins: base.coins - 90,
        network: { ...base.network, heartbeatLevel: 2, heartbeatUpgradeCost: 200 },
      }
    }
    return undefined
  })

  // Regional cluster tabs filter threads cleanly
  fireEvent.click(within(dialog).getByRole('tab', { name: 'Byblos' }))
  expect(within(dialog).getAllByRole('article', { name: 'Thread' })).toHaveLength(1)
  fireEvent.click(within(within(dialog).getByRole('tablist', { name: 'Regions' })).getByRole('tab', { name: 'All' }))

  // Direct reply inside thread 1
  const spanishThread = within(dialog).getAllByRole('article', { name: 'Thread' })[0]
  const replyButtons = within(spanishThread).getAllByRole('button', { name: 'Reply' })
  fireEvent.click(replyButtons[0])
  fireEvent.click(within(spanishThread).getByRole('radio', { name: 'Type' }))
  fireEvent.change(within(spanishThread).getByPlaceholderText('Write a short reply…'), { target: { value: '¡Llevo chocolate!' } })
  const form = within(spanishThread).getByRole('form', { name: 'Reply to Carmen' })
  fireEvent.click(within(form).getByRole('button', { name: 'Reply' }))

  await waitFor(() => expect(native.asked('reply_to_board_thread')).toEqual([{
    sessionId: 'board-session-1',
    input: { threadId: 'thread-es-1', parentReplyId: null, body: '¡Llevo chocolate!' },
  }]))
  await waitFor(() => expect(within(spanishThread).getByText('¡Llevo chocolate!')).toBeInTheDocument())

  // Open SkellyNet tab and upgrade hub + heartbeat
  fireEvent.click(within(dialog).getByRole('button', { name: 'SkellyNet' }))
  const hubs = within(dialog).getByRole('region', { name: 'SkellyNet hubs' })
  expect(hubs).toHaveTextContent('+8%')
  // What a rank brings stands there before its price.
  expect(hubs).toHaveTextContent('40 km short of PueblaLinks reach 651 km: PueblaFrees 63 km more land, 4 new placesRank 260')
  fireEvent.click(within(hubs).getByRole('button', { name: /^Rank 2/ }))
  await waitFor(() => expect(native.asked('upgrade_skellynet_node')).toEqual([{
    sessionId: 'board-session-1',
    input: { villageId: 'oaxaca-valley' },
  }]))
  // Then it is about the one after that.
  await waitFor(() => expect(hubs).toHaveTextContent('Links reach 924 kmFrees 72 km more land, 2 new placesRank 3140'))
  expect(hubs).not.toHaveTextContent('short of')
  const heartbeat = within(dialog).getByRole('region', { name: 'Heartbeat' })
  expect(heartbeat).toHaveTextContent('Neighbors write one more reply a day')
  fireEvent.click(within(heartbeat).getByRole('button', { name: /^Heartbeat 2/ }))
  await waitFor(() => expect(native.asked('upgrade_skellynet_heartbeat')).toEqual([{
    sessionId: 'board-session-1',
  }]))
})

it('supports upvotes, Hot/Latest/Top sorting, scope filtering, Mark read, board leads, and Neighbor Mini-Map dossier', async () => {
  const base = sampleSnapshot()
  const onSelectPlace = vi.fn()
  const dialog = await openBoard(base, (command, args) => {
    if (command === 'toggle_board_vote') {
      const input = (args as { input: { targetKind: 'thread' | 'reply'; targetId: string } }).input
      return {
        upvoted: true,
        score: 5,
        coinsAwarded: 2,
        snapshot: {
          ...base,
          coins: base.coins + 2,
          threads: base.threads.map(t => t.id === input.targetId ? { ...t, score: 5, learnerUpvoted: true } : t),
        },
      }
    }
    if (command === 'mark_board_seen') {
      return {
        ...base,
        unreadCount: 0,
        threads: base.threads.map(t => ({ ...t, isNew: false, replies: t.replies.map(r => ({ ...r, isNew: false })) })),
      }
    }
    return undefined
  })

  // Headline, provenance chip, NEW badge, and upvote rail render cleanly
  expect(within(dialog).getByText('¿Pan dulce o tamales en la plaza?')).toBeInTheDocument()
  expect(within(dialog).getByText('Oaxaca ↔ Puebla')).toBeInTheDocument()
  expect(within(dialog).getByText('Help Nadia')).toBeInTheDocument()

  // Upvote thread 1
  const firstThread = within(dialog).getAllByRole('article', { name: 'Thread' })[0]
  const upvoteBtn = within(firstThread).getAllByRole('button', { name: 'Upvote' })[0]
  expect(upvoteBtn).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(upvoteBtn)
  await waitFor(() => expect(native.asked('toggle_board_vote')).toEqual([{
    sessionId: 'board-session-1',
    input: { targetKind: 'thread', targetId: 'thread-es-1' },
  }]))
  await waitFor(() => expect(upvoteBtn).toHaveAttribute('aria-pressed', 'true'))

  // Scope filter "Here" isolates local Oaxaca thread and shows live counts
  const scopeTabs = within(dialog).getByRole('tablist', { name: 'Scope' })
  fireEvent.click(within(scopeTabs).getByRole('tab', { name: /^Here/ }))
  expect(within(dialog).getAllByRole('article', { name: 'Thread' })).toHaveLength(1)
  fireEvent.click(within(scopeTabs).getByRole('tab', { name: /^All/ }))
  expect(within(dialog).getAllByRole('article', { name: 'Thread' })).toHaveLength(2)

  // Sort tabs work cleanly
  const sortTabs = within(dialog).getByRole('tablist', { name: 'Sort' })
  fireEvent.click(within(sortTabs).getByRole('tab', { name: 'Latest' }))
  fireEvent.click(within(sortTabs).getByRole('tab', { name: 'Top' }))

  // Clicking Carmen's pixel-art face opens her Neighbor Dossier + Mini-Map
  fireEvent.click(within(dialog).getByRole('button', { name: 'About Carmen' }))
  const dossier = within(dialog).getByRole('dialog', { name: 'Carmen' })
  expect(dossier).toHaveTextContent('baker · Oaxaca')
  expect(dossier.querySelector('canvas.board-mini-map')).not.toBeNull()

  // Mark read clears unread count
  fireEvent.click(within(dialog).getByRole('button', { name: /Mark read/ }))
  await waitFor(() => expect(native.asked('mark_board_seen')).toHaveLength(1))
  expect(onSelectPlace).not.toHaveBeenCalled()
})

it('produces distinct orderings across Latest, Top, and Hot and excludes unlinked non-hub towns from Connected', async () => {
  const base = sampleSnapshot()
  const nowIso = new Date().toISOString()
  const olderIso = new Date(Date.now() - 3 * 3_600_000).toISOString()
  const newestIso = new Date(Date.now() - 5 * 60_000).toISOString()

  const snap: BoardSnapshot = {
    ...base,
    threads: [
      {
        ...base.threads[0],
        id: 'old-popular',
        authorName: 'Carmen',
        title: 'Old high-score thread',
        score: 8,
        createdAt: olderIso,
        lastActivityAt: nowIso, // same wave reply timestamp as newest post!
        isNew: false,
        leadKind: '',
      },
      {
        ...base.threads[0],
        id: 'brand-new',
        authorName: 'Aurelio',
        title: 'Fresh post with one vote',
        score: 1,
        createdAt: newestIso,
        lastActivityAt: nowIso,
        isNew: true,
        leadKind: '',
        replies: [],
      },
      {
        ...base.threads[1],
        id: 'unlinked-sight',
        authorName: 'Iara',
        villageId: 'distant-non-hub-sight',
        villageName: 'Far Sight',
        title: 'Distant non-hub post',
        score: 2,
        createdAt: olderIso,
        lastActivityAt: olderIso,
        isNew: false,
        leadKind: '',
      },
    ],
  }

  const dialog = await openBoard(snap)
  const sortTabs = within(dialog).getByRole('tablist', { name: 'Sort' })
  const scopeTabs = within(dialog).getByRole('tablist', { name: 'Scope' })
  const titles = () => within(dialog).getAllByRole('article', { name: 'Thread' }).map(el => el.querySelector('.board-headline-text')?.textContent)

  // Latest: newest created post MUST beat older high-score post even when lastActivityAt ties
  fireEvent.click(within(sortTabs).getByRole('tab', { name: 'Latest' }))
  expect(titles()[0]).toBe('Fresh post with one vote')

  // Top: highest score MUST beat newest post
  fireEvent.click(within(sortTabs).getByRole('tab', { name: 'Top' }))
  expect(titles()[0]).toBe('Old high-score thread')

  // Connected: must EXCLUDE unlinked non-hub towns (2 local/connected threads, not 3)
  fireEvent.click(within(scopeTabs).getByRole('tab', { name: /^Connected/ }))
  expect(titles()).toHaveLength(2)
  expect(titles()).not.toContain('Distant non-hub post')
})

it('toggles Translate all on and off across headlines, posts, and replies', async () => {
  readLookup.mockImplementation(async (input) => {
    const req = input as { text: string; aid: string }
    if (req.aid === 'translation') {
      return { translation: `EN:${req.text}`, gloss: null, audioBase64: null, receipt: null } as unknown as ReadingResult
    }
    return { translation: null, gloss: { coverage: 'complete', segments: [] }, audioBase64: null, receipt: null } as unknown as ReadingResult
  })

  const dialog = await openBoard()
  const btn = within(dialog).getByRole('button', { name: 'Translate all' })
  expect(btn).toHaveAttribute('aria-pressed', 'false')

  fireEvent.click(btn)
  expect(btn).toHaveAttribute('aria-pressed', 'true')
  await waitFor(() => expect(within(dialog).getByText('EN:¿Pan dulce o tamales en la plaza?')).toBeVisible())
  await waitFor(() => expect(within(dialog).getByText('EN:Hoy hay pan dulce en la plaza.')).toBeVisible())
  await waitFor(() => expect(within(dialog).getByText('EN:في قهوة جديدة بالسوق اليوم.')).toBeVisible())
  await waitFor(() => expect(within(dialog).getByText('EN:Voy ahora mismo.')).toBeVisible())

  fireEvent.click(btn)
  expect(btn).toHaveAttribute('aria-pressed', 'false')
  await waitFor(() => expect(within(dialog).queryByText('EN:¿Pan dulce o tamales en la plaza?')).not.toBeInTheDocument())
  await waitFor(() => expect(within(dialog).queryByText('EN:Hoy hay pan dulce en la plaza.')).not.toBeInTheDocument())
})

it('says how many coins are missing, and what has to come before a cable', async () => {
  const dialog = await openBoard(sampleSnapshot({ coins: 25 }))
  fireEvent.click(within(dialog).getByRole('button', { name: 'SkellyNet' }))
  const hubs = within(dialog).getByRole('region', { name: 'SkellyNet hubs' })
  expect(within(hubs).getByRole('button', { name: /^Rank 2/ })).toBeDisabled()
  expect(hubs).toHaveTextContent('35 more coins')
  // One rank is too few for a cable, however many coins there are.
  const cables = within(dialog).getByRole('region', { name: 'Undersea cables' })
  expect(cables).toHaveTextContent('Oaxaca12,000 kmByblosNews travels between themLay cable450Needs Rank 3')
  expect(within(cables).getByRole('button', { name: /^Lay cable/ })).toBeDisabled()

  // The other hub has no town in reach of its next rank, and nothing to free there.
  fireEvent.click(within(dialog).getByRole('tab', { name: /Byblos/ }))
  expect(hubs).toHaveTextContent('Links reach 388 kmFrees 63 km more land')
  expect(hubs).not.toHaveTextContent('new places')
})

it('shows with small signs where there is something to play, and what a post is about that tells of it', async () => {
  const sample = sampleSnapshot(), [hub, other] = sample.network.nodes
  const range: TownRange = { percent: 30, cleared: { done: 6, all: 6, percent: 20, most: 20 }, places: [{ role: 'cafe', state: 'open', percent: 10, price: null }, { role: 'gym', state: 'lot', percent: 10, price: 90 }], improvements: { done: 0, all: 4, percent: 0, most: 8 } }
  const [first, second] = sample.threads
  const dialog = await openBoard({ ...sample, threads: [{ ...first, contextKind: 'cafe', contextLabel: 'Oaxaca' }, second], network: { ...sample.network, nodes: [{ ...hub, range }, other] } })
  const [told, plain] = within(dialog).getAllByRole('article', { name: 'Thread' }).map(thread => thread.querySelector('.board-context-chip')!)
  expect([told.querySelector('canvas') !== null, plain.querySelector('canvas') !== null]).toEqual([true, false])
  expect(told).toHaveTextContent('Oaxaca')
  expect(told).toHaveAttribute('title', 'Café')

  fireEvent.click(within(dialog).getByRole('button', { name: 'SkellyNet' }))
  expect(within(dialog).getByRole('tab', { name: /^Oaxaca\s*Café$/ })).toBeInTheDocument()
  expect(within(dialog).getByRole('tab', { name: 'Byblos' })).toBeInTheDocument()
  const hubs = within(dialog).getByRole('region', { name: 'SkellyNet hubs' })
  expect(hubs).toHaveTextContent('Range ×1.3')
  expect(hubs).toHaveTextContent('Land 180 km, links 420 km')
})

it('sinks old already-answered learner posts below fresh unread threads in Hot and supports Unread, topic filter, collapse, gift claim, and on-demand translator bridging', async () => {
  const base = sampleSnapshot()
  const nowIso = new Date().toISOString()
  const oldIso = new Date(Date.now() - 8 * 3_600_000).toISOString()
  const freshIso = new Date(Date.now() - 5 * 60_000).toISOString()

  const snap: BoardSnapshot = {
    ...base,
    unreadCount: 1,
    threads: [
      {
        ...base.threads[0],
        id: 'old-tampa-learner',
        authorKind: 'learner',
        authorNpcId: null,
        authorName: 'Skelly',
        title: 'Old Tampa post I already replied to',
        body: 'Hola desde Tampa.',
        contextKind: 'learner',
        contextLabel: 'Tampa',
        score: 7,
        createdAt: oldIso,
        lastActivityAt: nowIso,
        isNew: false,
        leadKind: '',
      },
      {
        ...base.threads[0],
        id: 'fresh-skelly-watch',
        authorKind: 'npc',
        authorNpcId: 'carmen',
        authorName: 'Carmen',
        title: 'Skelly asked for bread at midnight',
        body: '¿Alguien más vio a Skelly en la plaza?',
        contextKind: 'skelly',
        contextLabel: 'Skelly watch',
        score: 2,
        createdAt: freshIso,
        lastActivityAt: freshIso,
        isNew: true,
        leadKind: 'gift',
        leadVillageId: 'oaxaca-valley',
        leadPlaceId: 'oaxaca-valley',
        leadNpcName: 'warm-loaf',
        leadItemId: 'warm-loaf',
        leadItemLabel: 'Loaf of bread',
        leadRewardCoins: 0,
        leadResolved: false,
        replies: [],
      },
    ],
  }

  let current = structuredClone(snap)
  const dialog = await openBoard(snap, (command, args) => {
    if (command === 'claim_board_gift') {
      const tid = (args as { input: { threadId: string } }).input.threadId
      current = {
        ...current,
        threads: current.threads.map(t => t.id === tid ? { ...t, leadResolved: true } : t),
      }
      return { snapshot: current, itemId: 'warm-loaf', itemLabel: 'Loaf of bread' }
    }
    if (command === 'translator_mediate_thread') {
      const { threadId, targetLanguageId, targetVarietyId } = (args as { input: { threadId: string; targetLanguageId: string; targetVarietyId: string } }).input
      current = {
        ...current,
        coins: current.coins - 3,
        threads: current.threads.map(t => t.id === threadId ? {
          ...t,
          mediations: [{
            id: 'med-tr-1',
            threadId,
            targetLanguageId,
            targetVarietyId,
            mediatedBy: 'translator',
            translatorNpcId: 'sofia',
            mediatorName: 'Sofia',
            body: 'هل رأى أحد سكيلي؟',
            quality: 'full',
            createdAt: nowIso,
          }],
        } : t),
      }
      return current
    }
    return undefined
  })

  const titles = () => within(dialog).getAllByRole('article', { name: 'Thread' }).map(el => el.querySelector('.board-headline-text')?.textContent)

  // Hot: fresh unread Skelly watch post MUST beat the old already-read learner post!
  expect(titles()[0]).toBe('Skelly asked for bread at midnight')

  // Unread scope tab filters cleanly to only unread threads
  const scopeTabs = within(dialog).getByRole('tablist', { name: 'Scope' })
  fireEvent.click(within(scopeTabs).getByRole('tab', { name: /^Unread/ }))
  expect(titles()).toEqual(['Skelly asked for bread at midnight'])
  fireEvent.click(within(scopeTabs).getByRole('tab', { name: /^All/ }))
  expect(titles()).toHaveLength(2)

  // Clicking the topic chip filters to that topic and Clear restores the full feed
  fireEvent.click(within(dialog).getByRole('button', { name: 'Skelly watch' }))
  expect(titles()).toEqual(['Skelly asked for bread at midnight'])
  fireEvent.click(within(dialog).getByRole('button', { name: 'Clear' }))
  expect(titles()).toHaveLength(2)

  // Claiming the limited gift lead calls claim_board_gift and updates to Claimed
  fireEvent.click(within(dialog).getByRole('button', { name: 'Claim' }))
  await waitFor(() => expect(within(dialog).getByText('Claimed')).toBeInTheDocument())

  // On-demand translator button Ask Sofia calls translator_mediate_thread and renders bridged text
  const freshCard = within(dialog).getAllByRole('article', { name: 'Thread' })[0]
  fireEvent.click(within(freshCard).getByRole('button', { name: /Ask Sofia/ }))
  await waitFor(() => expect(within(freshCard).getByText('هل رأى أحد سكيلي؟')).toBeInTheDocument())

  // Collapsing a thread hides its body while keeping the headline scannable
  fireEvent.click(within(freshCard).getByRole('button', { name: 'Collapse thread' }))
  expect(within(freshCard).queryByText('¿Alguien más vio a Skelly en la plaza?')).not.toBeInTheDocument()
  expect(within(freshCard).getByText('Skelly asked for bread at midnight')).toBeInTheDocument()
})

it('shows only the connected net by default, dims unlinked islands on the side-by-side origin map, and links out-of-reach posts to SkellyNet', async () => {
  useBoardStore.setState({ scopeMode: 'connected' })
  const base = sampleSnapshot()
  const dialog = await openBoard(base)

  // In Connected scope, Oaxaca (hops: 0) appears, while unlinked Byblos (hops: null) is held back!
  const threads = within(dialog).getAllByRole('article', { name: 'Thread' })
  expect(threads).toHaveLength(1)
  expect(threads[0]).toHaveTextContent('Carmen')
  expect(within(dialog).queryByText('Nadia')).not.toBeInTheDocument()

  // The out-of-reach bar names Byblos and offers Connect + Show all
  expect(within(dialog).getByText('1 post out of reach')).toBeInTheDocument()
  expect(within(dialog).getByText('1 town on this line')).toBeInTheDocument()
  expect(within(dialog).getByText('1 town unlinked')).toBeInTheDocument()

  // Side-by-side origin map renders both the connected hub (Oaxaca) and the unlinked hub (Byblos)
  const mapPane = within(dialog).getByRole('complementary', { name: 'Map' })
  const unlinkedNode = within(mapPane).getByRole('button', { name: 'Byblos, Unlinked' })
  fireEvent.click(unlinkedNode)
  expect(within(mapPane).getByText('1 post out of reach')).toBeInTheDocument()

  // Clicking Connect from the unlinked hub opens the SkellyNet view focused on Byblos
  fireEvent.click(within(mapPane).getByRole('button', { name: 'Connect' }))
  await waitFor(() => expect(within(dialog).getByRole('region', { name: 'SkellyNet hubs' })).toHaveTextContent('Byblos'))
})

it('supports drag-resizing the split divider, maps, and dialog, plus hiding, restoring, and deleting posts and replies', async () => {
  let current = sampleSnapshot()
  const dialog = await openBoard(current, (command, args) => {
    if (command === 'delete_board_reply') {
      const replyId = (args as { input: { replyId: string } }).input.replyId
      current = {
        ...current,
        threads: current.threads.map(t => ({ ...t, replies: t.replies.filter(r => r.id !== replyId) })),
      }
      return current
    }
    if (command === 'delete_board_thread') {
      const threadId = (args as { input: { threadId: string } }).input.threadId
      current = {
        ...current,
        threads: current.threads.filter(t => t.id !== threadId),
      }
      return current
    }
    return undefined
  })

  // Vertical split divider, Origin Map resize handle, and Message Board height handle all respond to keyboard/drag resizing.
  const splitHandle = within(dialog).getByRole('separator', { name: 'Resize map panel' })
  fireEvent.keyDown(splitHandle, { key: 'ArrowLeft' })
  expect(localStorage.getItem('skellyspeak_pane_board_map_width')).not.toBeNull()

  const mapHandle = within(dialog).getByRole('separator', { name: 'Resize map' })
  fireEvent.keyDown(mapHandle, { key: 'ArrowDown' })
  expect(localStorage.getItem('skellyspeak_pane_board_origin_map_height')).not.toBeNull()

  const dialogHandle = within(dialog).getByRole('separator', { name: 'Resize message board' })
  fireEvent.keyDown(dialogHandle, { key: 'ArrowDown' })
  expect(localStorage.getItem('skellyspeak_pane_board_dialog_height')).not.toBeNull()

  // Hiding a thread removes it from the feed and surfaces the Hidden scope tab where it can be restored.
  const firstCard = within(dialog).getAllByRole('article', { name: 'Thread' })[0]
  fireEvent.click(within(firstCard).getByRole('button', { name: 'Hide' }))
  expect(within(dialog).getAllByRole('article', { name: 'Thread' })).toHaveLength(1)

  const scopeTabs = within(dialog).getByRole('tablist', { name: 'Scope' })
  fireEvent.click(within(scopeTabs).getByRole('tab', { name: /^Hidden/ }))
  expect(within(dialog).getAllByRole('article', { name: 'Thread' })).toHaveLength(1)
  fireEvent.click(within(dialog).getByRole('button', { name: 'Restore' }))
  expect(within(dialog).getByText('No hidden posts.')).toBeInTheDocument()

  // Return to All scope, delete a reply, then delete a thread with inline confirmation.
  fireEvent.click(within(scopeTabs).getByRole('tab', { name: /^All/ }))
  const replyCountBefore = dialog.querySelectorAll('.board-tree-card').length
  expect(replyCountBefore).toBeGreaterThan(0)
  const replyCard = dialog.querySelector('.board-tree-card') as HTMLElement
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Delete' }))
  fireEvent.click(within(replyCard).getByRole('button', { name: 'Confirm delete' }))
  await waitFor(() => expect(dialog.querySelectorAll('.board-tree-card').length).toBe(replyCountBefore - 1))

  const remainingFirst = within(dialog).getAllByRole('article', { name: 'Thread' })[0]
  const threadActions = remainingFirst.querySelector(':scope > .board-thread-body > .board-actions') as HTMLElement
  fireEvent.click(within(threadActions).getByRole('button', { name: 'Delete' }))
  fireEvent.click(within(threadActions).getByRole('button', { name: 'Confirm delete' }))
  await waitFor(() => expect(within(dialog).getAllByRole('article', { name: 'Thread' })).toHaveLength(1))
})
