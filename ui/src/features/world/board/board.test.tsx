// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { answerNative, type NativeStandIn } from '../../../../tests/fixtures/native'
import { I18nProvider } from '../../../components/localization/i18n'
import { ReadingLookupContext, ReadingScopeContext } from '../../../components/reading/ReadingContext'
import { ReadingPreferencesContext } from '../../../components/reading/ReadingPreferences'
import { LOCALES } from '../../../domain/localization'
import type { ReadingResult } from '../../../generated/contracts'
import { loadLanguages } from '../../../platform/ipc/tauri'
import { useBoardStore, type BoardSnapshot, type MediateBoardThreadResult } from '../../../state/world/board'
import { BoardScreen } from './BoardScreen'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })

const BOARD_KEYS = [
  'Active bridges',
  'Available to hire',
  'Board',
  'Bridge',
  'Bridge in {language}',
  'Bridge to {language}',
  'Bridged to {language}',
  'Bridges',
  'by {name}',
  'Café guest',
  'Call the postman',
  'Check a café for bilingual travelers.',
  'Clear the town square to open the board.',
  'Day {day}',
  'Delivering mail…',
  'Filter by language',
  'Heard near {city}',
  'Hide bridge',
  'Hide replies',
  'Hire',
  'Hired',
  'Mail',
  'Moderator',
  'New post',
  'No active bridges yet.',
  'No bilingual locals ready yet.',
  'No posts in this language.',
  'No posts left today.',
  'No posts yet.',
  'No translators hired yet.',
  'Post',
  'Posts left today: {count}',
  'Replies',
  'Send relay',
  'Show {count} more',
  'Show {count} replies',
  'Thread',
  'Tier {tier}',
  'Translator',
  'Translators',
  'Upgrade',
  'Upgrade to moderator',
  'via {language}',
  'Where to look',
  'Write a short note…',
  'Write the relay in {language}…',
] as const

beforeAll(() => {
  const dict = LOCALES.english
  if (dict) {
    for (const key of BOARD_KEYS) {
      if (!Object.hasOwn(dict, key)) dict[key] = key
    }
  }
})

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
        body: 'Hoy hay pan dulce en la plaza.',
        createdDay: 4,
        createdAt: '2026-12-28T10:00:00Z',
        mediations: [],
        replies: [
          {
            id: 'reply-1',
            threadId: 'thread-es-1',
            authorKind: 'npc',
            authorNpcId: 'mateo',
            authorName: 'Mateo',
            villageId: 'oaxaca-valley',
            villageName: 'Oaxaca',
            languageId: 'spanish',
            varietyId: 'spanish-mexico',
            body: 'Voy ahora mismo.',
            createdAt: '2026-12-28T10:05:00Z',
          },
          {
            id: 'reply-2',
            threadId: 'thread-es-1',
            authorKind: 'npc',
            authorNpcId: 'rosa',
            authorName: 'Rosa',
            villageId: 'oaxaca-valley',
            villageName: 'Oaxaca',
            languageId: 'spanish',
            varietyId: 'spanish-mexico',
            body: 'Guarda uno para mí.',
            createdAt: '2026-12-28T10:08:00Z',
          },
          {
            id: 'reply-3',
            threadId: 'thread-es-1',
            authorKind: 'npc',
            authorNpcId: 'diego',
            authorName: 'Diego',
            villageId: 'oaxaca-valley',
            villageName: 'Oaxaca',
            languageId: 'spanish',
            varietyId: 'spanish-mexico',
            body: 'Qué rico olor.',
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
        body: 'في قهوة جديدة بالسوق اليوم.',
        createdDay: 4,
        createdAt: '2026-12-28T09:00:00Z',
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
            body: 'Llegó correo nuevo del puerto.',
            createdDay: 5,
            createdAt: '2026-12-28T11:00:00Z',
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
            body: input.body,
            createdDay: 4,
            createdAt: '2026-12-28T12:00:00Z',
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
    const dialog = screen.getByRole('dialog', { name: 'Board' })
    expect(within(dialog).getByText('Carmen')).toBeInTheDocument()
    return dialog
  })
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.clearAllMocks()
  readLookup.mockReset()
  useBoardStore.setState({
    snapshot: null,
    open: false,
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

  // Compact Old Reddit metadata line with topic flair
  expect(threads[0]).toHaveTextContent('harvestCarmen·Oaxaca·Spanish·Day 4')
  expect(threads[1]).toHaveTextContent('marketNadia·Byblos·Arabic·Day 4')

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

it('folds nested replies beyond two behind Show more and lets the user hide replies', async () => {
  const dialog = await openBoard()
  const spanishThread = within(dialog).getAllByRole('article', { name: 'Thread' })[0]

  expect(within(spanishThread).getByText('Voy ahora mismo.')).toBeInTheDocument()
  expect(within(spanishThread).getByText('Guarda uno para mí.')).toBeInTheDocument()
  expect(within(spanishThread).queryByText('Qué rico olor.')).toBeNull()

  fireEvent.click(within(spanishThread).getByRole('button', { name: 'Show 1 more' }))
  expect(within(spanishThread).getByText('Qué rico olor.')).toBeInTheDocument()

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
    expect(header).not.toBeNull()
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
