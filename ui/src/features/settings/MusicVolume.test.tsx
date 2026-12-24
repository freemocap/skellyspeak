// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../components/localization/i18n'
import { MusicVolume } from './MusicVolume'

afterEach(() => localStorage.clear())

it('sets how loud the village plays, on this device', async () => {
  render(<I18nProvider locale="english"><MusicVolume /></I18nProvider>)
  const slider = screen.getByRole('slider', { name: 'Village music volume' })
  expect(slider).toHaveValue('60')
  fireEvent.change(slider, { target: { value: '0' } })
  expect(screen.getByText('0%')).toBeInTheDocument()
  vi.resetModules()
  expect((await import('../../state/settings/world-sound')).useWorldSoundStore.getState().music).toBe(0)
})
