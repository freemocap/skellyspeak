// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { answerNative } from '../../../../tests/fixtures/native'
import { loadLanguages, type LanguageInfo } from '../../../platform/ipc/tauri'
import { LineList } from './LineList'
import { useFew } from './useFew'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
beforeAll(async () => { answerNative(async () => ({ languages: bundledLanguages })); await loadLanguages() })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const language = { code: 'spanish', languageTag: 'es-MX', direction: 'ltr' } as LanguageInfo
const ABOUT = { meaning: null, romanized: null, segments: [], failed: null }, SHOWN = { meanings: true, sounds: false }
function Few({ many, beside }: { many: number; beside?: number }) {
  const lines = Array.from({ length: many }, (_, nth) => ({ text: `línea ${nth + 1}`, varietyId: 'spanish-mexico' }))
  return <LineList label="Lines" {...useFew(lines, beside)} about={() => ABOUT} shown={SHOWN} language={language} voice={() => null} />
}
const texts = () => screen.getAllByRole('listitem').map(line => line.textContent)

it.each([[412, 7, 3], [1280, 7, 7], [1280, undefined, 3]])('shows the first few of many lines, and the rest of them for a press, %i wide', (width, beside, few) => {
  vi.stubGlobal('innerWidth', width)
  render(<Few many={9} beside={beside} />)
  expect(texts()).toEqual(Array.from({ length: few }, (_, nth) => `línea ${nth + 1}`))
  fireEvent.click(screen.getByRole('button', { name: 'More' }))
  expect(texts()).toHaveLength(9)
  expect(screen.queryByRole('button', { name: 'More' })).toBeNull()
})

it('has nobody press for one line more', () => {
  vi.stubGlobal('innerWidth', 412)
  render(<Few many={4} />)
  expect(texts()).toHaveLength(4)
  expect(screen.queryByRole('button', { name: 'More' })).toBeNull()
})
