// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../../tests/fixtures/languages'
import { answerNative } from '../../../../tests/fixtures/native'
import { createWordCards } from '../../../../tests/fixtures/word-cards'
import { I18nProvider } from '../../../components/localization/i18n'
import { mapLanguages, taughtBy, type MapLanguage } from '../../../domain/world/languages'
import { useSkyStore } from '../../../state/world/sky'
import { openExternalLink } from '../../../platform/ipc/external-link'
import { loadLanguages } from '../../../platform/ipc/tauri'
import { Atlas, type Standing } from './Atlas'
import { meanings, sayings } from './Differences'
import { inksFor } from './inks'

vi.mock('../../../platform/ipc/external-link', () => ({ openExternalLink: vi.fn(async () => {}) }))

let languages: ReadonlyMap<string, MapLanguage>, words = createWordCards()
beforeAll(async () => { answerNative(() => ({ languages: bundledLanguages })); [languages] = await Promise.all([mapLanguages(), loadLanguages()]) })
beforeEach(() => { useSkyStore.setState({ among: 'all' }); words = createWordCards() })
afterEach(() => { cleanup(); vi.clearAllMocks() })

const standing = (code: string): Standing => ['es', 'ar', 'en', 'fr'].includes(code) ? 'villages' : ['de', 'ja', 'pt'].includes(code) ? 'chat' : 'map'
function show(looked: string | null, favorites: readonly string[] = ['es']) {
  const events = { onLook: vi.fn(), onFavorite: vi.fn(), onCity: vi.fn(), onChat: vi.fn(), onClose: vi.fn() }
  const inks = inksFor(favorites)
  render(<I18nProvider locale="english"><words.Around><Atlas languages={languages} readIn="en" favorites={favorites} standing={standing} instead={() => 'Spanish'} looked={looked} ink={code => inks.get(code)?.css}
    cities={code => code === 'ar' ? [{ id: 'cairo', name: 'Cairo', range: null }] : []} {...events} /></words.Around></I18nProvider>)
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

it('has those that the globe shows, by the same three keys, and finds any other by its name', () => {
  useSkyStore.setState({ among: 'mine' })
  show(null)
  const listed = () => screen.getAllByRole('listitem').length, titles = () => screen.queryAllByRole('heading', { level: 3 }).map(heading => heading.textContent)
  const keys = within(screen.getByRole('group', { name: 'Languages shown' })), on = () => keys.getAllByRole('button').filter(key => key.getAttribute('aria-pressed') === 'true').map(key => key.textContent)
  // Only one kind of them needs no heading.
  expect([on(), listed(), titles()]).toEqual([['Mine'], 1, []])
  fireEvent.click(keys.getByRole('button', { name: 'Supported' }))
  expect([on(), listed(), titles()]).toEqual([['Supported'], 4, ['Your languages', 'Supported']])
  fireEvent.click(keys.getByRole('button', { name: 'All' }))
  expect(listed()).toBeGreaterThan(300)
  expect([useSkyStore.getState().among, localStorage.getItem('skellyspeak:among')]).toEqual(['all', 'all'])
  fireEvent.click(keys.getByRole('button', { name: 'Mine' }))
  fireEvent.change(screen.getByRole('searchbox', { name: 'Find a language' }), { target: { value: 'basque' } })
  expect(screen.getAllByRole('listitem')[0]).toHaveTextContent(/basque/i)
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

it('says first of all whether the app supports a language, and then who measured how well it is heard', () => {
  show('es')
  const [support] = document.querySelectorAll('.atlas-page > section')
  expect(support).toHaveTextContent('Supported')
  expect(within(support as HTMLElement).getAllByText('Yes')).toHaveLength(3)
  cleanup()
  show('ml')
  // What somebody else has measured counts. What the maker says about itself stands below it, and each has its page.
  const heard = document.querySelector<HTMLElement>('.atlas-ability li')!
  expect(heard).toHaveTextContent('Words understood77%Independent testVoice of IndiaMaker’s own figureElevenLabs95% or more')
  fireEvent.click(within(heard).getByRole('button', { name: 'Voice of India' }))
  expect(openExternalLink).toHaveBeenCalledExactlyOnceWith('https://arxiv.org/html/2604.19151v2')
  expect(heard.querySelectorAll('.atlas-meter > [data-on]')).toHaveLength(8)
  cleanup()
  // Where only the maker has published one, it says so.
  show('et')
  expect(document.querySelector('.atlas-ability li')).toHaveTextContent('Words understood95% or moreMaker’s own figureElevenLabs')
  cleanup()
  show('qu')
  expect(document.querySelector('.atlas-support')).toHaveTextContent('Not supported yet')
  expect(within(document.querySelector('.atlas-support') as HTMLElement).getAllByText('Not yet')).toHaveLength(3)
})

it('has no figure of its own where nobody has published one', () => {
  const shown = (of: (one: MapLanguage) => boolean) => {
    show([...languages.values()].find(of)!.code)
    const ability = document.querySelector('.atlas-ability') as HTMLElement
    expect(ability.querySelector('.atlas-meter')).toBeNull()
    const figures = [...ability.querySelectorAll('.atlas-figure')].map(figure => figure.textContent)
    expect(ability.querySelectorAll('.atlas-by button').length).toBeGreaterThan(2)
    cleanup()
    return figures
  }
  expect(shown(({ support }) => support.hears === 'no' && !support.speaksWith && support.writes === 'unknown')).toEqual(['Not listed', 'Not listed', 'Not listed'])
  expect(shown(({ support }) => support.hears === 'unrated')[0]).toBe('Not known')
})

it('tells of a difference only where the language itself can show it, and asks nobody to add examples', () => {
  let shown = 0, silent = 0
  for (const [nth, { code, remarkable, examples }] of [...languages.values()].entries()) {
    if (nth % 6 !== 0) continue
    show(code)
    const lines = [...document.querySelectorAll('.atlas-sayings > li')]
    if (lines.length) shown += 1; else if (remarkable.some(name => !examples[name])) silent += 1
    for (const line of lines) expect(line.querySelector('.answer-text')?.textContent, code).toBeTruthy()
    expect(document.querySelector('.atlas-page')).not.toHaveTextContent('Add examples')
    cleanup()
  }
  expect(shown).toBeGreaterThan(20)
  expect(silent).toBeGreaterThan(0)
})

it('has the words of its examples open and read aloud, as far as the app speaks that language', () => {
  show('ur')
  const [first] = group('What is different from English').getAllByRole('listitem'), text = first.querySelector('.answer-text')!.textContent!
  fireEvent.click(within(first).getAllByRole('button', { name: `Read aloud: ${text}` })[0])
  expect(words.speak).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text, scope: expect.objectContaining({ language: 'urdu' }) }))
  expect(first.querySelectorAll('.answer-text [role=button]').length).toBeGreaterThan(1)
  cleanup()
  show([...languages.values()].find(({ code, remarkable, examples }) => !taughtBy(code) && remarkable.some(name => examples[name]))!.code)
  const line = document.querySelector('.atlas-sayings .line-to-say')!
  expect(line).toHaveTextContent(/\p{L}/u)
  expect(line.querySelector('button, [role=button]')).toBeNull()
})

it('shows what is different in the language itself, and has words for whatever that means', () => {
  show('ur')
  const [first] = group('What is different from English').getAllByRole('listitem')
  expect(first.querySelector('.answer-text')).toHaveAttribute('lang', 'ur')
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
