// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { answerNative } from '../../../../tests/fixtures/native'
import { until } from '../../../../tests/fixtures/pace'
import { worldCatalog } from '../../../../tests/fixtures/world'
import { I18nProvider } from '../../../components/localization/i18n'
import { t } from '../../../domain/localization'
import { loadLanguages } from '../../../platform/ipc/tauri'
import { homeRegion, homeVillage, morningAt } from './home'
import { HomeScene } from './HomeScene'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
vi.setConfig({ testTimeout: 30_000 })
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

async function open(locale = 'english') {
  answerNative(command => command === 'get_snapshot' ? { languages: bundledLanguages } : undefined)
  await loadLanguages()
  const region = homeRegion(worldCatalog, locale)
  const seen = { onReady: vi.fn(), onFailed: vi.fn(), onLeave: vi.fn(), onSkip: vi.fn() }
  render(<I18nProvider locale={locale}><HomeScene catalog={worldCatalog} village={homeVillage(worldCatalog, region)} now={morningAt(region, new Date('2026-06-21T12:00:00Z'))} {...seen} /></I18nProvider>)
  await until(() => expect(seen.onReady).toHaveBeenCalledOnce())
  const tr = (key: string, vars?: Record<string, string>) => t(locale, key, vars)
  // Whoever reads the app in their language reads their names as they are written.
  return { ...seen, tr, neighbor: region.residents.find(person => person.villager === 'greeter-neighbor')!.name }
}
const press = (name: string, among: HTMLElement = document.body) => fireEvent.click(within(among).getByRole('button', { name }))
const meet = async (name: string, chip: string) => { press(chip); return await until(() => screen.getByRole('dialog', { name })) }

it('shows how to walk and to talk, that dew does nothing here, and why to go out', async () => {
  const { onLeave } = await open()
  expect(screen.getByText('Press where you want to walk, or use the arrow keys.')).toBeInTheDocument()
  expect(document.querySelector('.speech')).toHaveTextContent('Over here! Look at this!')
  const talk = await meet('June', 'See what June has found')
  expect(screen.queryByText('Press where you want to walk, or use the arrow keys.')).not.toBeInTheDocument()
  press('Continue', talk)
  press('Pour the dew', talk)
  expect(within(talk).getByRole('button', { name: 'Pour the dew' })).toBeDisabled()
  await until(() => expect(talk).toHaveTextContent('Nothing.'))
  press('Continue', talk)
  expect(talk).toHaveTextContent('You are all bones')
  press('Continue', talk)
  expect(talk).toHaveTextContent('Every time one of them understands you, the brambles will let go.')
  press('Walk into the brambles', talk)
  // From here on they only walk, and nothing is in the way of watching.
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(onLeave).not.toHaveBeenCalled()
  await until(() => expect(onLeave).toHaveBeenCalledOnce())
})

it('can be looked around in by hand, which is no press to walk', async () => {
  await open()
  const ground = document.querySelector('canvas')!
  fireEvent.pointerDown(ground, { pointerId: 1, button: 0, clientX: 200, clientY: 200 })
  for (const clientX of [180, 140, 100]) fireEvent.pointerMove(ground, { pointerId: 1, clientX, clientY: 200 })
  fireEvent.pointerUp(ground, { pointerId: 1, clientX: 100, clientY: 200 })
  await until(() => expect(screen.getByRole('button', { name: 'Back to where you are' })).toBeInTheDocument())
  press('Back to where you are')
  // Nobody has gone anywhere, so how to walk is still to be learned.
  await until(() => expect(screen.getByText('Press where you want to walk, or use the arrow keys.')).toBeInTheDocument())
  expect(screen.queryByRole('button', { name: 'Back to where you are' })).not.toBeInTheDocument()
})

it('can be interrupted, and goes on where it was', async () => {
  const { onSkip } = await open()
  const talk = await meet('June', 'See what June has found')
  press('Continue', talk)
  press('Close June', talk)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  const again = await meet('June', 'Talk to June')
  expect(again).toHaveTextContent('Here, try it!')
  press('Skip')
  expect(onSkip).toHaveBeenCalledOnce()
})

it('happens in a village that speaks the language of whoever reads it', async () => {
  const { tr, neighbor } = await open('arabic')
  expect(screen.getByRole('region', { name: tr('Levant Hills') })).toBeInTheDocument()
  const talk = await meet(neighbor, tr('See what {name} has found', { name: neighbor }))
  expect(talk).toHaveTextContent(tr('There you are! The road is gone. Brambles, all around us, since last night.'))
})
