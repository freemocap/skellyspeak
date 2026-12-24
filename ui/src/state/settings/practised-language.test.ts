import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { reportFault } from '../../platform/diagnostics/faults'
import type { Settings } from '../../types'
import { practise } from './practised-language'
import { useSettingsStore } from './settings'

vi.mock('../../platform/diagnostics/faults', () => ({ reportFault: vi.fn() }))
/** What has been said in each chat; the others are empty. */
const said = vi.hoisted(() => new Map<string, string[]>())
vi.mock('../../platform/ipc/workspace', () => ({ watchConversation: async (id: string) => ({ messages: said.get(id) ?? [] }) }))

const { settings, saveMyLanguage, setLanguage, selectLanguageVariety } = useSettingsStore.getState()
const known = (edit: Partial<Settings> = {}) => ({ target_language: 'spanish', target_variety: 'spanish-mexico', my_languages: ['spanish'], target_varieties: {}, scope: { conversationId: 'spanish-chat' }, ...edit }) as Settings
/** The last chat in each language, and the variety it is in. */
const varieties: Record<string, string> = { japanese: 'japanese-japan', french: 'french-canada' }
const calls: string[][] = []
beforeEach(() => {
  calls.length = 0
  said.clear()
  useSettingsStore.setState({
    settings: known(),
    saveMyLanguage: async (language, variety) => { calls.push(['keep', language, variety ?? 'none']) },
    setLanguage: async (field, value) => {
      calls.push([field, value])
      useSettingsStore.setState({ settings: known({ target_language: value, target_variety: varieties[value], scope: { conversationId: `${value}-chat` } as Settings['scope'] }) })
    },
    selectLanguageVariety: async (language, variety) => { calls.push(['variety', language, variety]) },
  })
})
afterEach(() => { useSettingsStore.setState({ settings, saveMyLanguage, setLanguage, selectLanguageVariety }); vi.mocked(reportFault).mockReset() })

it('keeps a new language, then switches to it', async () => {
  await practise('japanese', 'japanese-japan')
  expect(calls).toEqual([['keep', 'japanese', 'japanese-japan'], ['target_language', 'japanese']])
})

it('only switches to one the learner already has', async () => {
  useSettingsStore.setState({ settings: known({ my_languages: ['spanish', 'japanese'] }) })
  await practise('japanese', 'japanese-japan')
  expect(calls).toEqual([['target_language', 'japanese']])
})

it('goes on with the variety chosen before in a chat that is in use', async () => {
  said.set('french-chat', ['Salut'])
  useSettingsStore.setState({ settings: known({ target_varieties: { french: 'french-canada' } }) })
  await practise('french', 'french-france')
  expect(calls).toEqual([['keep', 'french', 'french-canada'], ['target_language', 'french']])
})

it('gives an empty chat the variety spoken where the learner is', async () => {
  await practise('french', 'french-france')
  expect(calls.at(-1)).toEqual(['variety', 'french', 'french-france'])
  calls.length = 0
  useSettingsStore.setState({ settings: known({ target_variety: 'spanish-spain' }) })
  await practise('spanish', 'spanish-mexico')
  expect(calls).toEqual([['variety', 'spanish', 'spanish-mexico']])
})

it('changes nothing about a chat in the same language that is in use', async () => {
  said.set('spanish-chat', ['Hola'])
  useSettingsStore.setState({ settings: known({ target_variety: 'spanish-spain' }) })
  await practise('spanish', 'spanish-mexico')
  expect(calls).toEqual([])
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
