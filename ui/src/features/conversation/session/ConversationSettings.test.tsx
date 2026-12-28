// @vitest-environment jsdom
import { useState, type ReactNode } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../components/localization/i18n'
import { LOCALES, t } from '../../../domain/localization'
import type { Settings } from '../../../types'
import { ConversationSettings } from './ConversationSettings'

function Fixture({ settings = null, onToggle = vi.fn(), saving = false, difficulty }: { settings?: Settings | null; onToggle?: (key: string) => Promise<void>; saving?: boolean; difficulty?: ReactNode }) {
  const [open, setOpen] = useState(false)
  return <ConversationSettings open={open} onOpenChange={setOpen} settings={settings} saving={saving}
    onToggle={onToggle} speed={<select aria-label="Voice speed in Spanish" />} nativePicker={null} ways={null} showRomanization difficulty={difficulty}
    exportDisabled onExport={vi.fn()} />
}

it('leads with the difficulty control a narrow header hands over, and has no Difficulty group otherwise', () => {
  const view = render(<Fixture />)
  fireEvent.click(screen.getByRole('button', { name: 'Conversation settings' }))
  expect(screen.queryByRole('region', { name: 'Difficulty' })).toBeNull()
  view.unmount()
  render(<Fixture difficulty={<select aria-label="Difficulty"><option>Beginner</option></select>} />)
  fireEvent.click(screen.getByRole('button', { name: 'Conversation settings' }))
  const group = screen.getByRole('region', { name: 'Difficulty' })
  expect(within(group).getByRole('combobox', { name: 'Difficulty' })).toBeVisible()
  // The conversation's level comes before its reading, speech and reward toggles.
  expect(group.parentElement!.firstElementChild).toBe(group)
})

it.each(Object.keys(LOCALES))('opens and closes conversation settings in %s without missing messages', locale => {
  render(<I18nProvider locale={locale}><Fixture /></I18nProvider>)
  fireEvent.click(screen.getByRole('button', { name: t(locale, 'Conversation settings') }))
  const panel = screen.getByRole('dialog', { name: t(locale, 'Conversation settings') })
  expect(within(panel).getAllByRole('switch')).toHaveLength(7)
  // A switch has its name on it, and what it does waits in its tip.
  expect(within(panel).getByRole('switch', { name: t(locale, 'Fast mode') }).closest('.lit-switch')).toHaveAttribute('title', t(locale, 'Automatically dismiss new XP badges'))
  expect(within(panel).queryByText(t(locale, 'Automatically dismiss new XP badges'))).toBeNull()
  expect(within(panel).getByRole('region', { name: t(locale, 'Speech') })).toHaveTextContent(t(locale, 'Voice speed'))
  fireEvent.click(within(panel).getByRole('button', { name: t(locale, 'Close') }))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('leaves out what a talk in a village has no use for, and leads to the settings of the microphone', () => {
  const microphone = vi.fn(), close = vi.fn()
  render(<ConversationSettings open onOpenChange={close} settings={null} saving={false} onToggle={vi.fn()} speed={null} nativePicker={null} ways={null} showRomanization={false} exportDisabled onExport={vi.fn()} visiting microphone={microphone} />)
  expect(screen.queryByRole('region', { name: 'Rewards' })).toBeNull()
  expect(screen.getAllByRole('switch').map(one => one.closest('label')!.textContent)).toEqual(['Translation', 'Pronunciation', 'Read aloud', 'Auto-send'])
  fireEvent.click(screen.getByRole('button', { name: 'Microphone' }))
  expect(microphone).toHaveBeenCalledOnce()
  expect(close).toHaveBeenCalledExactlyOnceWith(false)
})

it('exposes the shared XP effects preference under Rewards and reflects saved changes', () => {
  const toggle = vi.fn(async () => {})
  const settings = { xp_effects: true } as Settings
  const view = render(<Fixture settings={settings} onToggle={toggle} />)
  fireEvent.click(screen.getByRole('button', { name: 'Conversation settings' }))
  const rewards = screen.getByRole('region', { name: 'Rewards' })
  const effects = within(rewards).getByRole('switch', { name: /XP effects/ })
  expect(effects).toBeChecked()
  fireEvent.click(effects)
  expect(toggle).toHaveBeenCalledWith('xp_effects')
  view.rerender(<Fixture settings={{ ...settings, xp_effects: false }} onToggle={toggle} />)
  expect(effects).not.toBeChecked()
  view.rerender(<Fixture settings={settings} onToggle={toggle} saving />)
  expect(effects).toBeDisabled()
})
