// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../components/localization/i18n'
import { mapLanguages, type MapLanguage } from '../../../domain/world/languages'
import { openExternalLink } from '../../../platform/ipc/external-link'
import { Atlas, type Standing } from './Atlas'
import { meanings, sayings } from './Differences'
import { inksFor } from './inks'

vi.mock('../../../platform/ipc/external-link', () => ({ openExternalLink: vi.fn(async () => {}) }))

let languages: ReadonlyMap<string, MapLanguage>
beforeAll(async () => { languages = await mapLanguages() })
afterEach(() => { cleanup(); vi.clearAllMocks() })

const standing = (code: string): Standing => ['es', 'ar', 'en', 'fr'].includes(code) ? 'villages' : ['de', 'ja', 'pt'].includes(code) ? 'chat' : 'map'
function show(looked: string | null, favorites: readonly string[] = ['es']) {
  const events = { onLook: vi.fn(), onFavorite: vi.fn(), onCity: vi.fn(), onChat: vi.fn(), onClose: vi.fn() }
  const inks = inksFor(favorites)
  render(<I18nProvider locale="english"><Atlas languages={languages} readIn="en" favorites={favorites} standing={standing} instead={() => 'Spanish'} looked={looked} ink={code => inks.get(code)?.css}
    cities={code => code === 'ar' ? [{ id: 'cairo', name: 'Cairo' }] : []} {...events} /></I18nProvider>)
  return events
}
const group = (title: string) => within(screen.getByRole('heading', { name: title }).closest('section')!)
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

it('lists the learner\'s own languages first, then those with villages, and then all others', () => {
  const { onLook, onFavorite } = show(null)
  expect(screen.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent)).toEqual(['Your languages', 'Supported', 'Not supported yet'])
  expect(group('Your languages').getAllByRole('listitem')).toHaveLength(1)
  expect(group('Supported').getByText('العربية')).toBeInTheDocument()
  // The heart says which ones are theirs, and changes that.
  expect(screen.getByRole('button', { name: 'One of your languages: Spanish' })).toHaveAttribute('aria-pressed', 'true')
  press('One of your languages: Arabic')
  expect(onFavorite).toHaveBeenCalledExactlyOnceWith('ar', true)
  // One that the app does not teach cannot be learned here, but can be read about.
  expect(screen.queryByRole('button', { name: /^One of your languages: Basque/ })).not.toBeInTheDocument()
  fireEvent.click(group('Not supported yet').getByRole('button', { name: /^basque.*euskara/i }))
  expect(onLook).toHaveBeenCalledExactlyOnceWith('eu')
})

it('finds a language by its name, and says when there is none', () => {
  show(null)
  const wanted = screen.getByRole('searchbox', { name: 'Find a language' })
  fireEvent.change(wanted, { target: { value: 'quech' } })
  expect(screen.getAllByRole('listitem').length).toBeLessThan(12)
  expect(screen.getAllByRole('listitem')[0]).toHaveTextContent(/quechua/i)
  fireEvent.change(wanted, { target: { value: 'xyzxyz' } })
  expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
  expect(screen.getByText('No language found.')).toBeInTheDocument()
})

it('tells about a language what is different for somebody who comes from another one, and where to go', () => {
  const { onCity, onLook, onChat } = show('ar')
  expect(screen.getByRole('heading', { name: /العربية/ })).toHaveTextContent('Arabic')
  const different = group('What is different from English').getAllByRole('listitem')
  expect(different.length).toBeGreaterThan(1)
  expect(different.length).toBeLessThanOrEqual(6)
  press('Cairo')
  expect(onCity).toHaveBeenCalledExactlyOnceWith('cairo')
  expect(screen.queryByRole('button', { name: 'Chat in this language' })).not.toBeInTheDocument()
  press('Wikipedia')
  expect(openExternalLink).toHaveBeenCalledExactlyOnceWith('https://en.wikipedia.org/wiki/Arabic')
  press('All languages')
  expect(onLook).toHaveBeenLastCalledWith(null)
  expect(onChat).not.toHaveBeenCalled()
})

it('offers a chat where there are no villages yet, and nothing where there is neither', () => {
  const { onChat } = show('de')
  press('Chat in this language')
  expect(onChat).toHaveBeenCalledExactlyOnceWith('de')
  cleanup()
  show('eu')
  expect(screen.getByText('For now its towns speak Spanish with you.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Chat in this language' })).not.toBeInTheDocument()
})

it('does not call remarkable what is the same in the language somebody reads in', () => {
  show('en')
  expect(screen.queryByRole('heading', { name: /^What is (different|special)/ })).not.toBeInTheDocument()
})

it('says first of all whether the app supports a language, and what the makers of the AI publish about it', () => {
  show('es')
  const [support, ability] = document.querySelectorAll('.atlas-page > section')
  expect(support).toHaveTextContent('Supported')
  expect(within(support as HTMLElement).getAllByText('Yes')).toHaveLength(3)
  expect(ability).toHaveTextContent('97%')
  // Whoever published a figure stands right beside it, with their own page.
  const figure = within(ability as HTMLElement).getByText('97%').parentElement!
  fireEvent.click(within(figure).getByRole('button', { name: 'Source: Understands speech' }))
  fireEvent.click(within(figure).getByRole('button', { name: 'OpenAI Whisper large v3' }))
  expect(openExternalLink).toHaveBeenCalledExactlyOnceWith('https://github.com/openai/whisper#available-models-and-languages')
  cleanup()
  show('qu')
  expect(document.querySelector('.atlas-support')).toHaveTextContent('Not supported yet')
  expect(within(document.querySelector('.atlas-support') as HTMLElement).getAllByText('Not yet')).toHaveLength(3)
})

it('has no figure of its own where nobody has published one', () => {
  for (const { code, hears, speaks, writes } of languages.values()) {
    if (hears || speaks || writes) continue
    show(code)
    const ability = document.querySelector('.atlas-ability')!
    expect(within(ability as HTMLElement).getAllByText('Not listed')).toHaveLength(3)
    expect(ability.querySelector('.atlas-meter')).toBeNull()
    expect([...ability.querySelectorAll('.atlas-figure > b')].map(figure => figure.textContent).join('')).not.toMatch(/\d/)
    return
  }
  throw new Error('Every language has figures.')
})

it('tells of a difference only where the language itself can show it, and asks nobody to add examples', () => {
  let shown = 0, silent = 0
  for (const [nth, { code, remarkable, examples }] of [...languages.values()].entries()) {
    if (nth % 6 !== 0) continue
    show(code)
    const lines = [...document.querySelectorAll('.atlas-sayings > li')]
    if (lines.length) shown += 1; else if (remarkable.some(name => !examples[name])) silent += 1
    for (const line of lines) expect(line.querySelector('strong')?.textContent, code).toBeTruthy()
    expect(document.querySelector('.atlas-page')).not.toHaveTextContent('Add examples')
    cleanup()
  }
  expect(shown).toBeGreaterThan(20)
  expect(silent).toBeGreaterThan(0)
})

it('shows what is different in the language itself, and has words for whatever that means', () => {
  show('ur')
  const [first] = group('What is different from English').getAllByRole('listitem')
  expect(first.querySelector('strong')).toHaveAttribute('lang', 'ur')
  expect(first).toHaveTextContent('nānbāʼī roṭī pakātā hai.')
  expect(first).toHaveTextContent('The baker bakes the bread.')
  const means = meanings(((text: string) => text) as Parameters<typeof meanings>[0])
  const says = sayings(((text: string) => text) as Parameters<typeof sayings>[0])
  for (const { code, remarkable, examples } of languages.values()) {
    for (const name of remarkable) expect(says[name], `${code} ${name}`).toBeDefined()
    for (const [, , meaning] of Object.values(examples).flatMap(lines => lines ?? [])) if (meaning !== null) expect(means[meaning], `${code} ${meaning}`).toBeDefined()
  }
  // Every language that villagers speak, and every other one that the app teaches, is shown and not only described.
  for (const code of ['en', 'zh', 'hi', 'es', 'ar', 'fr', 'bn', 'pt', 'ru', 'id', 'ur', 'de', 'ja', 'ko', 'yue', 'vi', 'it', 'tr', 'th', 'el', 'uk', 'ga', 'ml']) {
    const one = languages.get(code)!
    expect(one.remarkable.filter(name => !one.examples[name]), code).toEqual([])
  }
})
