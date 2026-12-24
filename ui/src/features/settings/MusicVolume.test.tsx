// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../components/localization/i18n'
import { START } from '../../state/settings/world-sound'
import { MusicVolume } from './MusicVolume'

afterEach(() => localStorage.clear())

it('sets how loud the music plays, on this device', async () => {
  render(<I18nProvider locale="english"><MusicVolume /></I18nProvider>)
  const slider = screen.getByRole('slider', { name: 'Music volume' })
  expect(slider).toHaveValue(String(START.music))
  fireEvent.change(slider, { target: { value: '0' } })
  expect(screen.getByText('0%')).toBeInTheDocument()
  vi.resetModules()
  expect((await import('../../state/settings/world-sound')).useWorldSoundStore.getState()).toMatchObject({ music: 0 })
})
