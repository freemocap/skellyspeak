// @vitest-environment jsdom
import { mockWindows } from '@tauri-apps/api/mocks'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { answerNative, type NativeStandIn } from '../../tests/fixtures/native'
import { until } from '../../tests/fixtures/pace'
import { createWorkspaceStandIn, type WorkspaceOptions, type WorkspaceStandIn } from '../../tests/fixtures/workspace'
import { createWorldStandIn, worldCatalog } from '../../tests/fixtures/world'
import type { Command } from '../generated/contracts'
import { loadLanguages } from '../platform/ipc/tauri'
import { initStores } from '../state/init'
import { useSettingsStore } from '../state/settings/settings'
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
const { economy_rewards: pay, onboarding } = worldCatalog.behavioralShaping
const name = worldCatalog.regions.regions.find(region => region.id === 'oaxaca-valley')!.residents.find(person => person.villager === 'shopkeeper')!.name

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
const strip = () => screen.getByRole('complementary', { name: 'Oaxaca Valley' })
const chat = () => document.querySelector<HTMLElement>('.conversation-holder')!
const said = () => workspace.chat(`conversation-${KEEPER}`).messages.map(message => message.text)
const starts = () => (native.asked('execute_command') as { command: Command }[]).filter(({ command }) => command.action.kind === 'startConversation')
async function talkToKeeper() {
  fireEvent.click(await until(() => within(town().querySelector<HTMLElement>('.town-layer')!).getByRole('button', { name: `Talk to ${name}` })))
  fireEvent.click(within(await until(() => screen.getByRole('dialog', { name }))).getByRole('button', { name: 'Talk' }))
  await until(() => expect(chat()).not.toHaveAttribute('aria-hidden', 'true'))
}

it('goes from the village into a conversation, and home with what it earned', async () => {
  // The learner was practising something else before they came here.
  await start({ world: createWorldStandIn({ villages: ['oaxaca-valley'] }), language: 'japanese' })
  expect(useSettingsStore.getState().settings?.target_language).toBe('japanese')
  await talkToKeeper()

  // It opens in the village's language, and the shopkeeper speaks first.
  expect(useSettingsStore.getState().settings?.target_language).toBe('spanish')
  expect(screen.queryByRole('region', { name: 'Oaxaca Valley' })).not.toBeInTheDocument()
  expect(strip()).toHaveTextContent(name)
  await until(() => expect(said()).toHaveLength(1))
  await until(() => expect(chat()).toHaveTextContent(said()[0]))
  expect(strip()).toHaveTextContent(`Every reply ${name} understands earns coins.`)

  // One reply that was understood pays, and says so where it was earned.
  const type = within(chat()).queryByRole('button', { name: 'Type' })
  if (type) fireEvent.click(type)
  fireEvent.change(chat().querySelector('.composer-input')!, { target: { value: 'Hola, busco pan.' } })
  fireEvent.click(within(chat()).getByRole('button', { name: 'Send' }))
  await until(() => expect(said()).toHaveLength(3))
  const earned = pay.coins_per_understood_turn + pay.coins_per_first_meeting
  await until(() => within(strip()).getByRole('img', { name: `Earned on this visit: ${earned} coins` }))

  // Back in the village the coins are counted into the purse.
  fireEvent.click(within(strip()).getByRole('button', { name: 'Back to Oaxaca Valley' }))
  await until(() => within(town()).getByRole('button', { name: `Bag and coins: ${onboarding.starting_coins + earned} coins` }))
  expect(chat()).toHaveAttribute('aria-hidden', 'true')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

  // Next time the conversation simply goes on.
  await talkToKeeper()
  expect(chat()).toHaveTextContent('Hola, busco pan.')
  expect(starts()).toHaveLength(1)
  expect(said()).toHaveLength(3)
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
  fireEvent.click(await until(() => within(screen.getByRole('region', { name: 'World map' })).getByRole('button', { name: /^Cedar Lanes/ })))
  await arrived()
  fireEvent.click(screen.getByRole('button', { name: 'Settle here' }))
  await until(() => screen.getByRole('region', { name: 'Cedar Lanes' }))
  await arrived()
  expect(practised()).toMatchObject({ target_language: 'japanese', my_languages: expect.arrayContaining(['spanish', 'japanese']) })
  expect(screen.getByRole('button', { name: 'Target language' })).toHaveTextContent('日本語')

  await choose('Español', 'Mexico')
  await until(town)
  await arrived()
  expect(practised()).toMatchObject({ target_language: 'spanish', target_variety: 'spanish-mexico' })
  expect(chat()).toHaveAttribute('aria-hidden', 'true')
})

it('takes a new learner from setup to the map', async () => {
  await start({ preferences: { onboarding: 'not_started', onboardingRequired: true, myLanguages: [] } })
  fireEvent.click(await until(() => screen.getByRole('checkbox', { name: 'Learn Español (Spanish)' })))
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  fireEvent.click(await until(() => screen.getByRole('button', { name: 'Set up later' })))
  await until(() => expect(screen.getByRole('region', { name: 'World map' })).toBeVisible())
  expect(chat()).toHaveAttribute('aria-hidden', 'true')
  expect(useSettingsStore.getState().settings?.target_language).toBe('spanish')
})
