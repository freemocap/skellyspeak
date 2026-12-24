// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../components/localization/i18n'
import { useSettingsStore } from '../../state/settings/settings'
import { START } from '../../state/settings/world-sound'
import type { Settings } from '../../types'
import { SoundButton } from './SoundButton'

beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
const setVolume = vi.fn()
beforeEach(() => { useSettingsStore.setState({ settings: { master_volume: 100, voice_volume: 90, effects_volume: 20 } as Settings, setVolume }) })
afterEach(() => { localStorage.clear(); setVolume.mockReset() })
const saved = async () => { vi.resetModules(); return (await import('../../state/settings/world-sound')).useWorldSoundStore.getState() }

it('has every volume and the switch one press away, and remembers them', async () => {
  render(<I18nProvider locale="english"><SoundButton /></I18nProvider>)
  const button = screen.getByRole('button', { name: 'Volume' })
  fireEvent.click(button)
  const panel = screen.getByRole('dialog', { name: 'Volume' })
  expect(within(panel).getByRole('slider', { name: /^Music/ })).toHaveValue(String(START.music))
  fireEvent.change(within(panel).getByRole('slider', { name: /^Music/ }), { target: { value: '12' } })
  // Voices and effects are the app's own volumes, not the village's.
  expect(within(panel).getByRole('slider', { name: /^Voice/ })).toHaveValue('90')
  fireEvent.change(within(panel).getByRole('slider', { name: /^Voice/ }), { target: { value: '55' } })
  fireEvent.change(within(panel).getByRole('slider', { name: /^Sound effects/ }), { target: { value: '5' } })
  expect(setVolume.mock.calls).toEqual([['voice_volume', 55], ['effects_volume', 5]])
  fireEvent.click(within(panel).getByRole('button', { name: 'Turn off music and effects' }))
  expect(await saved()).toMatchObject({ music: 12, muted: true })
  fireEvent.click(within(panel).getByRole('button', { name: 'Turn on music and effects' }))
  expect(await saved()).toMatchObject({ muted: false })
  // Pressing beside it, or the button again, puts it away.
  fireEvent.pointerDown(document.body)
  expect(panel).not.toBeInTheDocument()
  fireEvent.click(button)
  fireEvent.click(button)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})
