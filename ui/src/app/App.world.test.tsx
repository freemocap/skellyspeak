// @vitest-environment jsdom
import { mockWindows } from '@tauri-apps/api/mocks'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { answerNative, type NativeStandIn } from '../../tests/fixtures/native'
import { until } from '../../tests/fixtures/pace'
import { bundledLanguages } from '../../tests/fixtures/languages'
import { createWorkspaceStandIn, type WorkspaceOptions, type WorkspaceStandIn } from '../../tests/fixtures/workspace'
import { createWorldStandIn, worldCatalog } from '../../tests/fixtures/world'
import { phrasesFor } from '../domain/world/phrasebook'
import type { Command, EffortAward } from '../generated/contracts'
import { bindRewardOrigin, publishEffortAwards } from '../platform/ipc/reward-origin'
import { loadLanguages } from '../platform/ipc/tauri'
import { initStores } from '../state/init'
import { useNavigationStore } from '../state/navigation/navigation'
import { useSettingsStore } from '../state/settings/settings'
import { useWorldStore } from '../state/world/world'
import App from './App'

/// The whole app on a workspace held in memory: the shell, the village and the chat are
/// the real ones, and so is everything they say to each other.

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
vi.setConfig({ testTimeout: 60_000 })
// Painting the planet takes a while, and nothing here looks at the paint.
vi.mock('../features/world/globe/studio', async () => {
  const { buildAtlas } = await import('../domain/world/atlas')
  const atlas = buildAtlas(180, 90)
  return { drawPlanet: async () => ({ atlas, planet: { paint() {} } }) }
})

const KEEPER = 'village-1:shopkeeper'
const { economy_rewards: pay, onboarding, visits } = worldCatalog.behavioralShaping
const { residents } = worldCatalog.regions.regions.find(region => region.id === 'oaxaca-valley')!
const named = (villager: string) => residents.find(person => person.villager === villager)!.name
const name = named('shopkeeper')

let workspace: WorkspaceStandIn
let native: NativeStandIn
beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  // Every native call leaves two lines in the development log.
  vi.spyOn(console, 'debug').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation(() => {})
  mockWindows('main')
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear() })

async function start(options: WorkspaceOptions) {
  workspace = createWorkspaceStandIn({ pace: 400, ...options })
  native = answerNative(workspace.answer)
  await loadLanguages()
  await initStores()
  render(<App />)
}
const town = () => screen.getByRole('region', { name: 'Oaxaca Valley' })
const chat = () => document.querySelector<HTMLElement>('.conversation-holder')!
/** The conversation is a window over the village rather than a page of its own. */
const heldInTown = () => { expect(chat()).toHaveClass('visiting'); expect(town()).toHaveAttribute('data-talking') }
/** What stands over somebody's head in the village. */
const overhead = () => town().querySelector('.speech')?.textContent ?? null
const said = (conversation = `conversation-${KEEPER}`) => workspace.chat(conversation).messages.map(message => message.text)
const starts = () => (native.asked('execute_command') as { command: Command }[]).filter(({ command }) => command.action.kind === 'startConversation')
async function talkTo(somebody: string, how = 'Talk') {
  fireEvent.click(await until(() => within(town().querySelector<HTMLElement>('.town-layer')!).getByRole('button', { name: `Talk to ${somebody}` })))
  fireEvent.click(within(await until(() => screen.getByRole('dialog', { name: somebody }))).getByRole('button', { name: how }))
  await until(() => expect(chat()).not.toHaveAttribute('aria-hidden', 'true'))
}
const draft = () => chat().querySelector<HTMLTextAreaElement>('.composer-input')
/** Write something in the open chat and send it. */
function say(text: string) {
  if (!draft()) fireEvent.click(within(chat()).getByRole('button', { name: 'Type' }))
  fireEvent.change(draft()!, { target: { value: text } })
  fireEvent.click(within(chat()).getByRole('button', { name: 'Send' }))
}

it('goes from the village into a conversation, and home with what it earned', async () => {
  // The learner was practising something else before they came here.
  await start({ world: createWorldStandIn({ villages: ['oaxaca-valley'] }), language: 'japanese' })
  expect(useSettingsStore.getState().settings?.target_language).toBe('japanese')
  await talkTo(name)

  // It opens in the village's language, and the shopkeeper speaks first.
  expect(useSettingsStore.getState().settings?.target_language).toBe('spanish')
  heldInTown()
  expect(chat()).toHaveTextContent(name)
  await until(() => expect(said()).toHaveLength(1))
  await until(() => expect(chat()).toHaveTextContent(said()[0]))
  expect(said()[0]).toContain(name)
  await until(() => expect(overhead()).toBe(said()[0]))

  // One reply that was understood pays, and says so where it was earned.
  say('Hola, busco pan.')
  await until(() => expect(said()).toHaveLength(3))
  await until(() => expect(overhead()).toBe(said()[2]))
  const earned = pay.coins_per_understood_turn + pay.coins_per_first_meeting
  await until(() => within(chat()).getByRole('button', { name: `Earned on this visit: ${earned} coins` }))
  // The coins are counted into the purse right there.
  await until(() => within(town()).getByRole('button', { name: `Bag and coins: ${onboarding.starting_coins + earned} coins` }))

  fireEvent.click(within(chat()).getByRole('button', { name: 'Back to Oaxaca Valley' }))
  await until(() => expect(town()).not.toHaveAttribute('data-talking'))
  expect(chat()).toHaveAttribute('aria-hidden', 'true')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

  // The visit is not over yet, so next time the conversation simply goes on.
  await talkTo(name, 'Keep talking')
  expect(chat()).toHaveTextContent('Hola, busco pan.')
  expect(starts()).toHaveLength(1)
  expect(said()).toHaveLength(3)
})

it('holds a whole visit, from the first hello to the goodbye', async () => {
  await start({ world: createWorldStandIn({ villages: ['oaxaca-valley'] }) })
  const guide = named('guide')
  const first = 'conversation-village-1:guide'
  await until(() => within(town()).getByRole('button', { name: `Say hello to ${guide} at the welcome center` }))
  await talkTo(guide)
  await until(() => expect(said(first)).toHaveLength(1))

  // A line from the first words goes into the message, for the learner to finish.
  fireEvent.click(within(chat()).getByRole('button', { name: 'First words' }))
  fireEvent.click(within(screen.getByRole('dialog', { name: 'First words' })).getByRole('button', { name: /^Me llamo/ }))
  expect(draft()).toHaveValue('Me llamo ')
  // So does an answer to what was just asked.
  fireEvent.change(draft()!, { target: { value: '' } })
  fireEvent.click(within(chat()).getByRole('button', { name: /^Me llamo …/ }))
  expect(draft()).toHaveValue('Me llamo ')

  for (let reply = 1; reply <= visits.guide_replies; reply += 1) {
    expect(within(chat()).queryByRole('button', { name: 'Say goodbye' })).not.toBeInTheDocument()
    say(`Me llamo Ana ${reply}.`)
    await until(() => within(chat()).getByRole('button', { name: `Replies on this visit: ${reply} of ${visits.guide_replies}` }))
  }
  fireEvent.click(within(chat()).getAllByRole('button', { name: 'Say goodbye' })[0])

  // They say goodbye as people here do, and the village sends the learner to a neighbor.
  const { farewell } = phrasesFor(worldCatalog.phrasebook, 'spanish', 'spanish-mexico')!
  await until(() => within(town()).getByText(farewell.text))
  await until(() => within(town()).getByText(`You finished a visit with ${guide}.`))
  await until(() => within(town()).getByRole('button', { name: `Say hello to ${named('greeter-neighbor')}` }))
  const earned = visits.guide_replies * pay.coins_per_understood_turn + pay.coins_per_first_meeting + pay.coins_per_finished_visit
  await until(() => within(town()).getByRole('button', { name: `Bag and coins: ${onboarding.starting_coins + earned} coins` }))

  // Another visit is another conversation, and it begins with a hello.
  await talkTo(guide)
  await until(() => expect(said(`${first}-2`)).toHaveLength(1))
  expect(said(first)).toHaveLength(1 + 2 * visits.guide_replies)
  expect(within(chat()).getByRole('button', { name: `Replies on this visit: 0 of ${visits.guide_replies}` })).toBeInTheDocument()
})

it('leaves the icons of the skill counters to the pages that show those counters', async () => {
  await start({ world: createWorldStandIn({ villages: ['oaxaca-valley'] }) })
  const earn = (id: string) => {
    fireEvent.click(document.body, { detail: 1, clientX: 10, clientY: 10 })
    bindRewardOrigin(id)
    act(() => publishEffortAwards([{ id, sourceId: id, dimension: 'bot', createdAt: new Date().toISOString() } as EffortAward]))
    return document.querySelector('.action-reward-burst')
  }
  expect(earn('in-the-village')).toBeNull()
  act(() => useNavigationStore.getState().openConversation())
  expect(earn('in-the-chat')).not.toBeNull()
})

it('leaves a conversation by turning to another chat, and not by looking at another page', async () => {
  await start({ world: createWorldStandIn({ villages: ['oaxaca-valley'] }) })
  await talkTo(name)
  await until(() => expect(said()).toHaveLength(1))
  act(() => useNavigationStore.getState().openConversation('chat'))
  act(() => useNavigationStore.getState().openWorld())
  heldInTown()
  act(() => useNavigationStore.getState().openConversation('chat'))
  fireEvent.click(within(chat()).getByRole('button', { name: 'New conversation' }))
  await until(() => expect(useWorldStore.getState().visit).toBeNull())
  act(() => useNavigationStore.getState().openWorld())
  await until(() => expect(chat()).toHaveAttribute('aria-hidden', 'true'))
  expect(town()).not.toHaveAttribute('data-talking')
})

it('practises the language of the village it is in, and goes where a chosen one is spoken', async () => {
  await start({ world: createWorldStandIn({ villages: ['oaxaca-valley'] }) })
  const arrived = () => until(() => expect(document.querySelector('.passage')).toHaveAttribute('data-state', 'open'))
  const practised = () => useSettingsStore.getState().settings!
  const choose = async (language: string, variety: string) => {
    const picker = screen.getByRole('button', { name: 'Target language' })
    fireEvent.click(picker)
    fireEvent.click(await until(() => within(picker.parentElement!).getByRole('button', { name: new RegExp(`^${language}`) })))
    fireEvent.click(await until(() => within(picker.parentElement!).getByRole('button', { name: variety })))
  }
  await until(town)
  await arrived()
  fireEvent.click(within(town()).getByRole('button', { name: 'World map' }))
  fireEvent.click(await until(() => within(screen.getByRole('region', { name: 'World map' })).getByRole('button', { name: /^Levant Hills/ })))
  await arrived()
  fireEvent.click(screen.getByRole('button', { name: 'Settle here' }))
  await until(() => screen.getByRole('region', { name: 'Levant Hills' }))
  await arrived()
  expect(practised()).toMatchObject({ target_language: 'arabic', target_variety: 'arabic-levantine', my_languages: expect.arrayContaining(['spanish', 'arabic']) })
  expect(screen.getByRole('button', { name: 'Target language' })).toHaveTextContent(bundledLanguages.find(language => language.id === 'arabic')!.nativeName)

  await choose('Español', 'Mexico')
  await until(town)
  await arrived()
  expect(practised()).toMatchObject({ target_language: 'spanish', target_variety: 'spanish-mexico' })
  expect(chat()).toHaveAttribute('aria-hidden', 'true')
})

it('takes a new learner from setup to the map, and on to the way their village speaks', async () => {
  await start({ preferences: { onboarding: 'not_started', onboardingRequired: true, myLanguages: [] } })
  fireEvent.click(await until(() => screen.getByRole('checkbox', { name: 'Learn Español (Spanish)' })))
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  fireEvent.click(await until(() => screen.getByRole('button', { name: 'Set up later' })))
  const map = await until(() => screen.getByRole('region', { name: 'World map' }))
  await until(() => expect(map).toBeVisible())
  expect(chat()).toHaveAttribute('aria-hidden', 'true')
  const picker = screen.getByRole('button', { name: 'Target language' })
  expect(useSettingsStore.getState().settings).toMatchObject({ target_language: 'spanish', target_variety: 'spanish-spain' })
  expect(picker).toHaveTextContent('Spain')

  // Setup left an empty chat behind. Nothing in it speaks for Spain.
  fireEvent.click(await until(() => within(map).getByRole('button', { name: /^Oaxaca Valley/ })))
  await until(() => expect(document.querySelector('.passage')).toHaveAttribute('data-state', 'open'))
  fireEvent.click(await until(() => screen.getByRole('button', { name: 'Settle here' })))
  await until(town)
  await until(() => expect(picker).toHaveTextContent('Mexico'))
  expect(useSettingsStore.getState().settings).toMatchObject({ target_language: 'spanish', target_variety: 'spanish-mexico' })
})
