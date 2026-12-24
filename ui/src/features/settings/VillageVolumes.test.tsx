// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../components/localization/i18n'
import { START } from '../../state/settings/world-sound'
import { VillageVolumes } from './VillageVolumes'

afterEach(() => localStorage.clear())

it('sets how loud the village plays and sounds, on this device', async () => {
  render(<I18nProvider locale="english"><VillageVolumes /></I18nProvider>)
  const slider = (name: string) => screen.getByRole('slider', { name })
  expect(slider('Village music volume')).toHaveValue(String(START.music))
  fireEvent.change(slider('Village music volume'), { target: { value: '0' } })
  fireEvent.change(slider('Village sounds volume'), { target: { value: '80' } })
  expect(screen.getByText('0%')).toBeInTheDocument()
  vi.resetModules()
  expect((await import('../../state/settings/world-sound')).useWorldSoundStore.getState()).toMatchObject({ music: 0, sounds: 80 })
})
