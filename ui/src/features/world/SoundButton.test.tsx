// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../components/localization/i18n'
import { START } from '../../state/settings/world-sound'
import { SoundButton } from './SoundButton'

beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
afterEach(() => localStorage.clear())
const saved = async () => { vi.resetModules(); return (await import('../../state/settings/world-sound')).useWorldSoundStore.getState() }

it('has both volumes and the switch one press away, and remembers them', async () => {
  render(<I18nProvider locale="english"><SoundButton /></I18nProvider>)
  const button = screen.getByRole('button', { name: 'Music and sounds' })
  fireEvent.click(button)
  const panel = screen.getByRole('dialog', { name: 'Music and sounds' })
  expect(within(panel).getByRole('slider', { name: /^Music/ })).toHaveValue(String(START.music))
  fireEvent.change(within(panel).getByRole('slider', { name: /^Music/ }), { target: { value: '12' } })
  fireEvent.change(within(panel).getByRole('slider', { name: /^Footsteps/ }), { target: { value: '5' } })
  fireEvent.click(within(panel).getByRole('button', { name: 'Turn sound off' }))
  expect(await saved()).toMatchObject({ music: 12, sounds: 5, muted: true })
  fireEvent.click(within(panel).getByRole('button', { name: 'Turn sound on' }))
  expect(await saved()).toMatchObject({ muted: false })
  // Pressing beside it, or the button again, puts it away.
  fireEvent.pointerDown(document.body)
  expect(panel).not.toBeInTheDocument()
  fireEvent.click(button)
  fireEvent.click(button)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})
