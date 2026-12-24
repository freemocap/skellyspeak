// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../components/localization/i18n'
import { SoundButton } from './SoundButton'

afterEach(() => localStorage.clear())

it('turns everything off and on again, and remembers it', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  render(<I18nProvider locale="english"><SoundButton /></I18nProvider>)
  const button = () => screen.getByRole('button', { name: 'Music and sounds' })
  expect(button()).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(button())
  expect(button()).toHaveAttribute('aria-pressed', 'false')
  vi.resetModules()
  expect((await import('../../state/settings/world-sound')).useWorldSoundStore.getState().muted).toBe(true)
  fireEvent.click(button())
  expect(button()).toHaveAttribute('aria-pressed', 'true')
  vi.resetModules()
  expect((await import('../../state/settings/world-sound')).useWorldSoundStore.getState().muted).toBe(false)
})
