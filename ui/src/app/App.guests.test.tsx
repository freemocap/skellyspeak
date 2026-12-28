// @vitest-environment jsdom
import { mockWindows } from '@tauri-apps/api/mocks'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { answerNative } from '../../tests/fixtures/native'
import { until } from '../../tests/fixtures/pace'
import { createWorkspaceStandIn, type WorkspaceStandIn } from '../../tests/fixtures/workspace'
import { createWorldStandIn, worldCatalog } from '../../tests/fixtures/world'
import { loadLanguages } from '../platform/ipc/tauri'
import { initStores } from '../state/init'
import { useLineHelpStore } from '../state/settings/line-help'
import App from './App'

/// A talk with somebody at a table of the café, from walking in to walking out again, in the whole app.

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
vi.setConfig({ testTimeout: 60_000 })
vi.mock('../features/world/overland/project', async importOriginal => ({
  ...await importOriginal<typeof import('../features/world/overland/project')>(),
  loadOverlandGlobe: () => new Promise(() => {}),
}))
vi.mock('../features/world/WorldPage', async importOriginal => await importOriginal())

const { economy_rewards: pay } = worldCatalog.behavioralShaping
let workspace: WorkspaceStandIn
beforeEach(() => {
  vi.useFakeTimers()
  useLineHelpStore.setState(useLineHelpStore.getInitialState())
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(console, 'debug').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation(() => {})
  mockWindows('main')
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear() })

const town = () => screen.getByRole('region', { name: 'Oaxaca Valley' })
const inTown = (name: string | RegExp) => within(town().querySelector<HTMLElement>('.town-layer')!).getByRole('button', { name })
const chat = () => document.querySelector<HTMLElement>('.conversation-holder')!
const village = () => workspace.world.snapshot.villages[0]
function say(text: string) {
  if (!chat().querySelector('.composer-input')) fireEvent.click(within(chat()).getByRole('radio', { name: 'Type it' }))
  fireEvent.change(chat().querySelector('.composer-input')!, { target: { value: text } })
  fireEvent.click(within(chat()).getByRole('button', { name: 'Send' }))
}

it('talks with a guest at their table until they say goodbye, and is paid for it like for any talk', async () => {
  workspace = createWorkspaceStandIn({ pace: 200, language: 'spanish', world: createWorldStandIn({ villages: ['oaxaca-valley'], tiers: { cafe: 1 } }) })
  answerNative(workspace.answer)
  await loadLanguages()
  await initStores()
  render(<App />)
  fireEvent.click(await until(() => inTown('Enter Small café')))
  const guest = village().npcs.filter(npc => npc.guest)[2]
  const name = guest.romanizedName ?? guest.displayName
  const { label } = worldCatalog.regions.regions.find(({ id }) => id === guest.guest!.regionId)!
  fireEvent.click(await until(() => inTown(`${name}, a guest from ${label}`)))
  fireEvent.click(within(await until(() => screen.getByRole('dialog', { name }))).getByRole('button', { name: 'Talk' }))
  await until(() => expect(chat()).toHaveClass('visiting'))
  // The same window as with anybody: who it is, in both writings, and what is going on.
  const top = await until(() => chat().querySelector<HTMLElement>('.talk-top')!)
  expect(top).toHaveTextContent(guest.displayName)
  expect(top).toHaveTextContent(name)
  await until(() => expect(chat()).toHaveTextContent(`¡Hola! Soy ${name}. ¿Cómo te llamas?`))
  await until(() => expect(town().querySelector('.guest .speech')).toHaveTextContent('¿Cómo te llamas?'))
  // Nothing on top speaks of brambles.
  expect(top.querySelector('.visit-hedge')).toBeNull()
  const before = village().buildings.map(({ tier, cleared }) => [tier, cleared])
  const coins = workspace.world.snapshot.coinBalance
  const replies = guest.room!.replies!
  for (let nth = 0; nth < replies; nth += 1) {
    say('Me llamo Skelly')
    await until(() => expect(workspace.chat(`conversation-${guest.id}`).messages).toHaveLength(2 * nth + 3))
    await until(() => expect(village().npcs.find(npc => npc.id === guest.id)!.room!.understood).toBe(nth + 1))
  }
  expect(workspace.world.snapshot.coinBalance).toBe(coins + replies * pay.coins_per_message.typed + pay.coins_per_finished_visit)
  expect(village().buildings.map(({ tier, cleared }) => [tier, cleared])).toEqual(before)
  // Whoever goes back to them is somebody they know.
  const again = village().npcs.find(npc => npc.id === guest.id)!
  expect(again.visits).toBe(1)
  expect(again.room!.open).toBe(false)
  expect(again.room!.scene).not.toBe(guest.room!.scene)
})
