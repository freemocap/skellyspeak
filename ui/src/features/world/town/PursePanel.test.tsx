// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { createWorldStandIn, worldCatalog } from '../../../../tests/fixtures/world'
import { I18nProvider } from '../../../components/localization/i18n'
import { PursePanel } from './PursePanel'

const { economy_rewards: pay } = worldCatalog.behavioralShaping
beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })

it('says what the last coins were for, and leads to the rules for what else pays', () => {
  const onRules = vi.fn()
  const world = createWorldStandIn({ villages: ['oaxaca-valley'] })
  const keeper = world.snapshot.villages[0].npcs.find(npc => npc.role === 'shopkeeper')!
  world.understand(keeper.id)
  world.decide(keeper.id, 'red')
  render(<I18nProvider locale="english"><PursePanel snapshot={world.snapshot} catalog={worldCatalog} onRules={onRules} onClose={() => {}} /></I18nProvider>)
  const rows = (title: string) => within(screen.getByRole('region', { name: title })).getAllByRole('row').map(row => row.textContent)
  expect(rows('Latest')).toEqual([`Decided something+${pay.coins_per_wish}`, `Message+${pay.coins_per_message.typed}`])
  // The same table does not stand in two places.
  expect(screen.getAllByRole('table')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'How the village works' }))
  expect(onRules).toHaveBeenCalledOnce()
})
