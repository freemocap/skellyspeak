// @vitest-environment jsdom
import { mockWindows } from '@tauri-apps/api/mocks'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { answerNative, type NativeStandIn } from '../../tests/fixtures/native'
import { until } from '../../tests/fixtures/pace'
import { bundledLanguages } from '../../tests/fixtures/languages'
import { createWorkspaceStandIn, type WorkspaceOptions, type WorkspaceStandIn } from '../../tests/fixtures/workspace'
import { createWorldStandIn, worldCatalog } from '../../tests/fixtures/world'
import { GH, GW } from '../domain/world/globe-grid'
import { phrasesFor } from '../domain/world/phrasebook'
import type { OverlandEngine } from '../features/world/overland/engine'
import type { OverlandWorld } from '../features/world/overland/state'
import type { Command, EffortAward, Preferences } from '../generated/contracts'
import { bindRewardOrigin, publishEffortAwards } from '../platform/ipc/reward-origin'
import { loadLanguages } from '../platform/ipc/tauri'
import { initStores } from '../state/init'
import { useNavigationStore } from '../state/navigation/navigation'
import { useLineHelpStore } from '../state/settings/line-help'
import { useOnboardingStore } from '../state/settings/onboarding'
import { useSettingsStore } from '../state/settings/settings'
import { useWorldStore } from '../state/world/world'
import App from './App'

/// The whole app on a workspace held in memory: the shell, the village and the chat are
/// the real ones, and so is everything they say to each other.

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
vi.setConfig({ testTimeout: 60_000 })
vi.mock('../features/world/town/land-worker', () => import('../../tests/mocks/bare-land'))
vi.mock('../features/world/overland/project', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/world/overland/project')>()
  const ground = new Uint8Array(GW * GH).fill(4)
  const height = new Uint8Array(GW * GH).fill(20)
  const river = new Uint8Array(GW * GH)
  const packed = { land: new Uint8Array(GW * GH * 3), outlines: new Uint8Array([0]) }
  return {
    ...actual,
    loadOverlandGlobe: async () => ({ globe: { ground, height, river }, packed }),
  }
})
let capturedEngine: OverlandEngine | null = null
let capturedWorld: OverlandWorld | null = null
vi.mock('../features/world/overland/OverlandScene', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/world/overland/OverlandScene')>()
  return {
    default: (props: Parameters<typeof actual.default>[0]) => {
      capturedWorld = props.world
      return actual.default({
        ...props,
        onEngineReady: engine => {
          capturedEngine = engine
          props.onEngineReady?.(engine)
        },
      })
    },
  }
})

const KEEPER = 'village-1:shopkeeper'
const { economy_rewards: pay, onboarding, visits } = worldCatalog.behavioralShaping
const { residents } = worldCatalog.regions.regions.find(region => region.id === 'oaxaca-valley')!
const named = (villager: string) => residents.find(person => person.villager === villager)!.name
const name = named('shopkeeper')

let workspace: WorkspaceStandIn
let native: NativeStandIn
let marks: Map<string, Iterable<Range>>
beforeEach(() => {
  capturedEngine = null
  capturedWorld = null
  vi.useFakeTimers()
  useLineHelpStore.setState(useLineHelpStore.getInitialState())
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  // Every native call leaves two lines in the development log.
  vi.spyOn(console, 'debug').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation(() => {})
  mockWindows('main')
  // The browser here has no marks to lay over text, so these stand in for them.
  marks = new Map()
  vi.stubGlobal('CSS', { escape: (text: string) => text, highlights: marks })
  vi.stubGlobal('Highlight', class extends Set<Range> { constructor(...ranges: Range[]) { super(ranges) } })
})
afterEach(async () => {
  cleanup(); vi.useRealTimers()
  workspace.close(); await new Promise<void>(done => { setImmediate(done) })
  vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear()
})

async function start(options: WorkspaceOptions) {
  workspace = createWorkspaceStandIn({ pace: 400, ...options })
  native = answerNative(workspace.answer)
  await loadLanguages()
  await initStores()
  render(<App />)
}
const town = () => screen.getByRole('region', { name: 'Oaxaca Valley' })
const chat = () => document.querySelector<HTMLElement>('.conversation-holder')!
/** The conversation is a window over the village rather than a page of its own. */
const heldInTown = () => { expect(chat()).toHaveClass('visiting'); expect(town()).toHaveAttribute('data-talking') }
/** What stands over somebody's head in the village. */
const overhead = () => town().querySelector('.speech')?.textContent ?? null
const said = (conversation = `conversation-${KEEPER}`) => workspace.chat(conversation).messages.map(message => message.text)
const starts = () => (native.asked('execute_command') as { command: Command }[]).filter(({ command }) => command.action.kind === 'startConversation')
async function talkTo(somebody: string, how = 'Talk') {
  fireEvent.click(await until(() => within(town().querySelector<HTMLElement>('.town-layer')!).getByRole('button', { name: `Talk to ${somebody}` })))
  fireEvent.click(within(await until(() => screen.getByRole('dialog', { name: somebody }))).getByRole('button', { name: how }))
  await until(() => expect(chat()).not.toHaveAttribute('aria-hidden', 'true'))
}
/** The line that takes leave, once there is nothing more that has to be said. */
const goodbye = () => within(chat()).queryByRole('button', { name: 'Say: Adiós' })
const toReadOut = () => chat().querySelector<HTMLElement>('.voice-offered')
const draft = () => chat().querySelector<HTMLTextAreaElement>('.composer-input')
/** Write something in the open chat and send it. */
function say(text: string) {
  if (!draft()) fireEvent.click(within(chat()).getByRole('radio', { name: 'Type it' }))
  fireEvent.change(draft()!, { target: { value: text } })
  fireEvent.click(within(chat()).getByRole('button', { name: 'Send' }))
}

it('starts on the globe that somebody has made what it is, and goes back down to where they were', async () => {
  useNavigationStore.getState().arrive()
  await start({ language: 'spanish', world: createWorldStandIn({ villages: ['oaxaca-valley'], tiers: { welcome: 1 } }) })
  const back = await until(() => screen.getByRole('button', { name: 'Back to Oaxaca Valley' }))
  expect(back).toHaveFocus()
  expect(screen.getByRole('heading', { name: 'SkellySpeak' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Oaxaca Valley' })).not.toBeInTheDocument()
  fireEvent.click(back)
  await until(() => expect(town()).toBeInTheDocument())
  expect(useNavigationStore.getState().arriving).toBe(false)
})

it('takes the name off the globe as soon as somebody does anything with it, and keeps the way back', async () => {
  useNavigationStore.getState().arrive()
  await start({ language: 'spanish', world: createWorldStandIn({ villages: ['oaxaca-valley'], tiers: { welcome: 1 } }) })
  await until(() => screen.getByRole('heading', { name: 'SkellySpeak' }))
  act(() => capturedEngine!.select(capturedWorld!.spots.find(({ place }) => place.name === 'Paris')!))
  await until(() => expect(screen.queryByRole('heading', { name: 'SkellySpeak' })).not.toBeInTheDocument())
  expect(screen.getByRole('region', { name: 'Paris' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Back to Oaxaca Valley' })).toBeInTheDocument()
})

it('replays the intro from the view it starts on, and is back on that view afterwards', async () => {
  useNavigationStore.getState().arrive()
  await start({ language: 'spanish', world: createWorldStandIn({ villages: ['oaxaca-valley'], tiers: { welcome: 1 } }) })
  const before = structuredClone(useOnboardingStore.getState().preferences)
  await press('Replay intro')
  await until(() => expect(document.querySelector('.opening-story')).toHaveTextContent('Hello! We are Skelly.'))
  await press('Skip')
  await until(() => screen.getByRole('button', { name: 'Back to Oaxaca Valley' }))
  expect(screen.getByRole('heading', { name: 'SkellySpeak' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Replay intro' })).toBeEnabled()
  expect(useOnboardingStore.getState().preferences).toEqual(before)
  expect(useNavigationStore.getState().arriving).toBe(true)
})

it('goes from the village into a conversation, and home with what it earned', async () => {
  // The learner was practising something else before they came here.
  await start({ world: createWorldStandIn({ villages: ['oaxaca-valley'] }), language: 'japanese' })
  expect(useSettingsStore.getState().settings?.target_language).toBe('japanese')
  await talkTo(name)

  // It opens in the village's language, and the shopkeeper speaks first.
  expect(useSettingsStore.getState().settings?.target_language).toBe('spanish')
  heldInTown()
  expect(chat()).toHaveTextContent(name)
  await until(() => expect(said()).toHaveLength(1))
  await until(() => expect(chat()).toHaveTextContent(said()[0]))
  await until(() => expect(overhead()).toBe(said()[0]))

  // One reply that was understood pays once the learner steps back to the village.
  say('Hola, busco pan.')
  await until(() => expect(said()).toHaveLength(3))
  await until(() => expect(overhead()).toBe(said()[2]))

  fireEvent.click(within(chat()).getByRole('button', { name: 'Back to Oaxaca Valley' }))
  await until(() => expect(town()).not.toHaveAttribute('data-talking'))
  // The coins fly into the purse as soon as the chat closes.
  await until(() => within(town()).getByRole('button', { name: `Bag and coins: ${onboarding.starting_coins + pay.coins_per_message.typed} coins` }))
  expect(chat()).toHaveAttribute('aria-hidden', 'true')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

  // The visit is not over yet, so next time the conversation simply goes on.
  await talkTo(name, 'Keep talking')
  expect(chat()).toHaveTextContent('Hola, busco pan.')
  expect(starts()).toHaveLength(1)
  expect(said()).toHaveLength(3)
})

it('holds a talk without a word aloud, by picking and by building', async () => {
  await start({ world: createWorldStandIn({ villages: ['oaxaca-valley'] }) })
  const [guide, talk] = [named('guide'), 'conversation-village-1:guide']
  await until(() => within(town()).getByRole('button', { name: `${guide} has never met a skeleton.` }))
  await talkTo(guide)
  await until(() => expect(said(talk)).toHaveLength(1))
  const answer = (way: string) => fireEvent.click(within(chat()).getByRole('radio', { name: way }))
  // Whoever picks has answers in front of them, written for this very moment.
  answer('Pick it')
  const lines = await until(() => within(chat()).getByRole('list', { name: 'Lines to pick from' }))
  expect(within(chat()).queryByRole('button', { name: /^Un poco/ })).not.toBeInTheDocument()
  // One of them answers something else. They look puzzled, and nothing is sent.
  fireEvent.click(within(lines).getByRole('button', { name: /^Say: Es café/ }))
  expect(chat().querySelector('.talk-puzzled')).toBeInTheDocument()
  await until(() => expect(chat().querySelector('.talk-puzzled')).not.toBeInTheDocument())
  expect(said(talk)).toHaveLength(1)
  fireEvent.click(within(lines).getByRole('button', { name: /^Say: Un café/ }))
  await until(() => expect(said(talk)).toHaveLength(3))
  expect(said(talk)[1]).toBe('Un café americano, por favor.')
  // Nobody judges a line that was written for them, and nothing is shown for it.
  expect(within(chat()).queryByRole('button', { name: /^Coach feedback/ })).toBeNull()

  // The next message is made in the same way, until another one is chosen.
  await until(() => expect(within(chat()).getByRole('list', { name: 'Lines to pick from' })).toBeInTheDocument())
  answer('Build it')
  const tray = await until(() => within(chat()).getByRole('group', { name: 'Words to build with' }))
  // A word opens like any other. Its forms are in there, and come a moment after the words.
  fireEvent.click(within(tray).getByRole('button', { name: 'querer' }))
  const turns = await until(() => screen.getByRole('group', { name: 'Its other forms' }))
  fireEvent.click(within(turns).getByRole('button', { name: /^quiero/ }))
  fireEvent.click(within(tray).getByRole('button', { name: 'Add chocolate' }))
  fireEvent.click(within(chat()).getByRole('button', { name: 'Send this line' }))
  await until(() => expect(said(talk)).toHaveLength(5))
  expect(said(talk)[3]).toBe('Quiero chocolate.')
  // Each of them brings what it brings once the chat closes and coins fly into the purse.
  fireEvent.click(within(chat()).getByRole('button', { name: 'Back to Oaxaca Valley' }))
  await until(() => expect(town()).not.toHaveAttribute('data-talking'))
  const coins = onboarding.starting_coins + pay.coins_per_message.picked + pay.coins_per_message.built
  await until(() => within(town()).getByRole('button', { name: `Bag and coins: ${coins} coins` }))
})

it('gets harder after three good answers, says so and why, and lets the learner decide otherwise', async () => {
  const world = createWorldStandIn({ villages: ['oaxaca-valley'], stands: [1, 0] })
  await start({ world })
  await talkTo(named('home-neighbor'))
  const talk = 'conversation-village-1:home-neighbor'
  await until(() => expect(said(talk)).toHaveLength(1))
  const sign = () => within(chat()).getByRole('button', { name: /^Difficulty: / })
  // It stays where it began, and nothing is said about it between the messages.
  expect(sign()).toHaveAccessibleName('Difficulty: Beginner')
  for (let answer = 1; answer <= 3; answer += 1) {
    say('Sí.')
    await until(() => expect(said(talk)).toHaveLength(1 + 2 * answer))
    expect(sign()).toHaveAccessibleName('Difficulty: Beginner')
  }
  expect(within(chat()).queryByText(/^(Harder|Easier) now/)).not.toBeInTheDocument()
  fireEvent.click(sign())
  fireEvent.click(screen.getByRole('button', { name: 'Details' }))
  const levels = () => screen.getByRole('radio', { name: 'Absolute zero' })
  const page = await until(() => levels().closest('dialog')!)
  expect(page).toHaveTextContent('Good talks: 1 of 2')
  // Whoever puts themselves somewhere is there at once.
  fireEvent.click(levels())
  await until(() => expect(sign()).toHaveAccessibleName('Difficulty: Absolute zero'))
})

it('holds a whole visit, from the first hello to the goodbye', async () => {
  await start({ world: createWorldStandIn({ villages: ['oaxaca-valley'] }) })
  const guide = named('guide')
  const first = 'conversation-village-1:guide'
  await until(() => within(town()).getByRole('button', { name: `${guide} has never met a skeleton.` }))
  await talkTo(guide)
  await until(() => expect(said(first)).toHaveLength(1))

  // Whoever does not know what to say asks for it. Until then nothing is in the way of the recorder.
  expect(within(chat()).queryByRole('button', { name: /^Say: / })).not.toBeInTheDocument()
  fireEvent.click(within(chat()).getByRole('button', { name: 'Ideas' }))
  // Whole answers to what was just said are written for them, over everything that is always there.
  const answers = await until(() => within(within(chat()).getByRole('list', { name: 'Suggested replies' })).getAllByRole('button', { name: /^Say: / }))
  expect(answers.map(answer => answer.getAttribute('aria-label'))).toEqual(['Say: Un café americano, por favor.', 'Say: Prefiero un chocolate bien caliente.'])
  // Whoever answers aloud gets a line from the first words to read out, and finishes it themselves.
  fireEvent.click(within(chat()).getByRole('button', { name: 'First words' }))
  fireEvent.click(within(screen.getByRole('dialog', { name: 'First words' })).getByRole('button', { name: /^Say: Me llamo/ }))
  expect(toReadOut()).toHaveTextContent('Me llamo')
  // So they do an answer to what was just asked, once this one is put away. That one can be sent as it is as well.
  expect(within(chat()).queryByRole('button', { name: 'Send it without saying it' })).not.toBeInTheDocument()
  fireEvent.click(within(chat()).getByRole('button', { name: 'Say something else' }))
  expect(toReadOut()).toBeNull()
  fireEvent.click(within(chat()).getByRole('button', { name: 'Say: Un poco' }))
  expect(toReadOut()).toHaveTextContent('Un poco')
  expect(within(chat()).getByRole('button', { name: 'Send it without saying it' })).toBeEnabled()

  for (let reply = 1; reply <= visits.guide_replies; reply += 1) {
    expect(goodbye()).not.toBeInTheDocument()
    say(`Me llamo Ana ${reply}.`)
    await until(() => expect(said(first)).toHaveLength(1 + 2 * reply))
  }
  // What is left is a goodbye, which is something to say like anything else.
  // Whoever writes writes on with it.
  fireEvent.click(goodbye()!)
  expect(draft()).toHaveValue('Adiós')
  say('Gracias. ¡Adiós!')

  // It is noticed, and ends the talk by itself. Nobody says it twice, and the village sends the
  // learner to whoever needs them.
  await until(() => within(chat()).getByRole('button', { name: 'Keep talking' }))
  // Those very words are marked in their message.
  expect([...marks.get('said-and-done') ?? []].map(String)).toEqual(['Adiós'])
  await until(() => expect(town()).not.toHaveAttribute('data-talking'))
  const { farewell } = phrasesFor(worldCatalog.phrasebook, 'spanish', 'spanish-mexico')!
  expect(within(town()).queryByText(farewell.text)).not.toBeInTheDocument()
  await until(() => within(town()).getByText(`You finished a visit with ${guide}.`))
  await until(() => within(town()).getByRole('button', { name: `${named('shopkeeper')} needs a new awning.` }))
  const earned = (visits.guide_replies + 1) * pay.coins_per_message.typed + pay.coins_per_finished_visit + pay.coins_per_goodbye
  await until(() => within(town()).getByRole('button', { name: `Bag and coins: ${onboarding.starting_coins + earned} coins` }))

  // Another visit is another conversation, and it begins with a hello.
  await talkTo(guide)
  await until(() => expect(said(`${first}-2`)).toHaveLength(1))
  expect(said(first)).toHaveLength(1 + 2 * (visits.guide_replies + 1))
  expect(goodbye()).not.toBeInTheDocument()
})

it('leaves the icons of the skill counters to the pages that show those counters', async () => {
  await start({ world: createWorldStandIn({ villages: ['oaxaca-valley'] }) })
  const earn = (id: string) => {
    fireEvent.click(document.body, { detail: 1, clientX: 10, clientY: 10 })
    bindRewardOrigin(id)
    act(() => publishEffortAwards([{ id, sourceId: id, dimension: 'bot', createdAt: new Date().toISOString() } as EffortAward]))
    return document.querySelector('.action-reward-burst')
  }
  expect(earn('in-the-village')).toBeNull()
  act(() => useNavigationStore.getState().openConversation())
  expect(earn('in-the-chat')).not.toBeNull()
})

it('leaves a conversation by turning to another chat, and not by looking at another page', async () => {
  await start({ world: createWorldStandIn({ villages: ['oaxaca-valley'] }) })
  await talkTo(name)
  await until(() => expect(said()).toHaveLength(1))
  act(() => useNavigationStore.getState().openConversation('chat'))
  act(() => useNavigationStore.getState().openWorld())
  heldInTown()
  act(() => useNavigationStore.getState().openConversation('chat'))
  fireEvent.click(within(chat()).getByRole('button', { name: 'New conversation' }))
  await until(() => expect(useWorldStore.getState().visit).toBeNull())
  act(() => useNavigationStore.getState().openWorld())
  await until(() => expect(chat()).toHaveAttribute('aria-hidden', 'true'))
  expect(town()).not.toHaveAttribute('data-talking')
})

it('practises the language of the village it is in, and goes where a chosen one is spoken', async () => {
  await start({ world: createWorldStandIn({ villages: ['oaxaca-valley'] }) })
  const arrived = () => until(() => expect(document.querySelector('.passage')).toHaveAttribute('data-state', 'open'))
  const practised = () => useSettingsStore.getState().settings!
  const choose = async (language: string, variety: string) => {
    const picker = screen.getByRole('button', { name: 'Target language' })
    fireEvent.click(picker)
    fireEvent.click(await until(() => within(picker.parentElement!).getByRole('button', { name: new RegExp(`^${language}`) })))
    fireEvent.click(await until(() => within(picker.parentElement!).getByRole('button', { name: variety })))
  }
  await until(town)
  await arrived()
  fireEvent.click(within(town()).getByRole('button', { name: 'World map' }))
  await until(() => {
    expect(screen.getByRole('region', { name: 'World map' })).toBeInTheDocument()
    expect(capturedEngine).not.toBeNull()
    expect(capturedWorld?.get('madaba')).toBeDefined()
  })
  await arrived()
  act(() => { capturedEngine!.select(capturedWorld!.get('madaba')!) })
  const card = await until(() => screen.getByRole('region', { name: 'Madaba' }))
  fireEvent.click(within(card).getByRole('button', { name: 'Enter Madaba' }))
  await until(() => screen.getByRole('region', { name: 'Madaba' }))
  await arrived()
  expect(practised()).toMatchObject({ target_language: 'arabic', target_variety: 'arabic-levantine', my_languages: expect.arrayContaining(['spanish', 'arabic']) })
  expect(screen.getByRole('button', { name: 'Target language' })).toHaveTextContent(bundledLanguages.find(language => language.id === 'arabic')!.nativeName)

  await choose('Español', 'Mexico')
  await until(town)
  await arrived()
  expect(practised()).toMatchObject({ target_language: 'spanish', target_variety: 'spanish-mexico' })
  expect(chat()).toHaveAttribute('aria-hidden', 'true')
})

const NEW: Partial<Preferences> = { onboarding: 'not_started', onboardingRequired: true, myLanguages: [] }
/** Press a button once it can be pressed. */
const press = async (name: string | RegExp) => { fireEvent.click(await until(() => { const button = screen.getByRole('button', { name }); expect(button).toBeEnabled(); return button })) }

it('takes a new learner through the beginning to the map, and asks for a sign-in when somebody waits for an answer', async () => {
  await start({ preferences: NEW, signedOut: true })
  await press('Begin')
  const story = () => document.querySelector('.opening-story')
  expect(story()).toHaveTextContent('Hello! We are Skelly.')
  await press('Continue')
  expect(story()).toHaveTextContent('Oh no. Babel brambles!')
  await press('Continue')
  await press('Continue')
  expect(story()).toHaveTextContent('SkellyNet')
  await press('Continue')
  await press('Continue')
  await press(/^Español/)
  await press('Jump down')

  const map = await until(() => screen.getByRole('region', { name: 'World map' }))
  await until(() => expect(map).toBeVisible())
  expect(chat()).toHaveAttribute('aria-hidden', 'true')
  await until(() => expect(document.querySelector('.passage')).toHaveAttribute('data-state', 'open'))

  // An empty chat was there already. Nothing in it speaks for Spain.
  const picker = screen.getByRole('button', { name: 'Target language' })
  await until(() => {
    expect(capturedEngine).not.toBeNull()
    expect(capturedWorld?.get('oaxaca-valley')).toBeDefined()
  })
  act(() => { capturedEngine!.select(capturedWorld!.get('oaxaca-valley')!) })
  const card = await until(() => within(map).getByRole('region', { name: 'Oaxaca Valley' }))
  fireEvent.click(within(card).getByRole('button', { name: 'Enter Oaxaca Valley' }))
  await until(() => screen.getByRole('region', { name: 'Oaxaca Valley' }))
  await until(() => expect(picker).toHaveTextContent('Mexico'))
  expect(useSettingsStore.getState().settings).toMatchObject({ target_language: 'spanish', target_variety: 'spanish-mexico' })

  // The guide comes to meet them, and what they say first can be read before there is any AI.
  const guide = named('guide')
  fireEvent.click(within(await until(() => screen.getByRole('dialog', { name: guide }))).getByRole('button', { name: 'Talk' }))
  const offer = await until(() => screen.getByRole('region', { name: `Sign in to answer ${guide}` }))
  expect(chat()).toHaveClass('visiting')
  expect(screen.getByRole('region', { name: 'Oaxaca Valley' })).toHaveAttribute('data-talking')
  const hello = phrasesFor(worldCatalog.phrasebook, 'spanish', 'spanish-mexico')!.openers.find(opener => opener.id === 'guide-arrival')!.text
  expect(chat()).toHaveTextContent(hello)
  await until(() => expect(screen.getByRole('region', { name: 'Oaxaca Valley' }).querySelector('.speech')?.textContent).toBe(hello))
  expect(chat().querySelector('.composer')).toBeNull()
  expect(starts()).toHaveLength(0)
  // Signing in is all it takes: then they really say it, and can be answered.
  fireEvent.click(within(offer).getByRole('button', { name: 'Sign in with Google' }))
  await until(() => expect(said('conversation-village-1:guide')).toEqual([hello]))
  expect(chat().querySelector('.composer')).not.toBeNull()
  expect(starts()).toHaveLength(1)
})

it('skips the beginning on request, and has nobody start out practising their own language', async () => {
  await start({ preferences: { ...NEW, interfaceLocale: 'spanish', explanationLanguage: 'spanish' } })
  await press('Empezar')
  await press('Saltar')
  const map = await until(() => screen.getByRole('region', { name: 'Mapa del mundo' }))
  expect(map).toBeVisible()
  expect(useSettingsStore.getState().settings).toMatchObject({ target_language: 'english', native_language: 'spanish', interface_locale: 'spanish' })
  // There are places on the map to talk it in.
  expect(useWorldStore.getState().snapshot?.overland.places.some(p => p.languages.some(t => t.code === 'en'))).toBe(true)
})

it('tells the beginning again without touching anything, in whatever language the app is by then', async () => {
  await start({ world: createWorldStandIn({ villages: ['oaxaca-valley'] }) })
  await until(town)
  await act(async () => {
    await useOnboardingStore.getState().speak('german')
    await useOnboardingStore.getState().tellAgain()
  })
  await press('Überspringen')
  await until(() => expect(town()).toBeVisible())
  expect(useSettingsStore.getState().settings).toMatchObject({ target_language: 'spanish', native_language: 'german', interface_locale: 'german' })
  expect(useWorldStore.getState().snapshot?.villages).toHaveLength(1)
})
