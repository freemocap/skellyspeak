import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { reportFault } from '../../platform/diagnostics/faults'
import type { Settings } from '../../types'
import { practise } from './practised-language'
import { useSettingsStore } from './settings'

vi.mock('../../platform/diagnostics/faults', () => ({ reportFault: vi.fn() }))

const { settings, saveMyLanguage, setLanguage } = useSettingsStore.getState()
const known = (edit: Partial<Settings> = {}) => ({ target_language: 'spanish', my_languages: ['spanish'], target_varieties: {}, ...edit }) as Settings
const calls: string[][] = []
beforeEach(() => {
  calls.length = 0
  useSettingsStore.setState({
    settings: known(),
    saveMyLanguage: async (language, variety) => { calls.push(['keep', language, variety ?? 'none']) },
    setLanguage: async (field, value) => { calls.push([field, value]) },
  })
})
afterEach(() => { useSettingsStore.setState({ settings, saveMyLanguage, setLanguage }); vi.mocked(reportFault).mockReset() })

it('keeps a new language, then switches to it', async () => {
  await practise('japanese', 'japanese-japan')
  expect(calls).toEqual([['keep', 'japanese', 'japanese-japan'], ['target_language', 'japanese']])
})

it('only switches to one the learner already has', async () => {
  useSettingsStore.setState({ settings: known({ my_languages: ['spanish', 'japanese'] }) })
  await practise('japanese', 'japanese-japan')
  expect(calls).toEqual([['target_language', 'japanese']])
})

it('goes on with the variety chosen before', async () => {
  useSettingsStore.setState({ settings: known({ target_varieties: { french: 'french-canada' } }) })
  await practise('french', 'french-france')
  expect(calls[0]).toEqual(['keep', 'french', 'french-canada'])
})

it('leaves things alone when it is the one being practised, or before settings are read', async () => {
  await practise('spanish', 'spanish-mexico')
  useSettingsStore.setState({ settings: null })
  await practise('japanese', 'japanese-japan')
  expect(calls).toEqual([])
})

it('reports a failure instead of stopping whoever asked', async () => {
  const refusal = new Error('A language change is already being saved.')
  useSettingsStore.setState({ saveMyLanguage: async () => { throw refusal } })
  await practise('japanese', 'japanese-japan')
  expect(calls).toEqual([])
  expect(reportFault).toHaveBeenCalledExactlyOnceWith('Switching language', refusal)
})
