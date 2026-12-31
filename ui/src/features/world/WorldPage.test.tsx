// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../tests/fixtures/languages'
import { answerNative, type NativeStandIn } from '../../../tests/fixtures/native'
import { pass, until } from '../../../tests/fixtures/pace'
import { hubAt } from '../../../tests/fixtures/skellynet-sample'
import { createCafeStandIn } from '../../../tests/fixtures/cafe'
import { createGymStandIn } from '../../../tests/fixtures/gym'
import { createSquareStandIn } from '../../../tests/fixtures/square'
import { createWorldStandIn, worldCatalog, type StandInOptions, type WorldStandIn } from '../../../tests/fixtures/world'
import { I18nProvider } from '../../components/localization/i18n'
import { GH, GW } from '../../domain/world/globe-grid'
import type { EffortProgress, SkellyNetSnapshot } from '../../generated/contracts'
import { loadLanguages } from '../../platform/ipc/tauri'
import { EffortProgressContext } from '../../state/learning/EffortProgressContext'
import { useSettingsStore } from '../../state/settings/settings'
import { useBoardStore } from '../../state/world/board'
import { useWorldStore } from '../../state/world/world'
import type { Settings } from '../../types'
import type { OverlandEngine } from './overland/engine'
import WorldPage from './WorldPage'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
vi.mock('./town/land-worker', () => import('../../../tests/mocks/bare-land'))
// Whole villages are drawn and walked through, which takes a slow machine a while.
vi.setConfig({ testTimeout: 30_000 })

// Provide a lightweight in-memory globe grid in jsdom instead of loading land.png via Image.
vi.mock('./overland/project', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./overland/project')>()
  const ground = new Uint8Array(GW * GH).fill(4)
  const height = new Uint8Array(GW * GH).fill(20)
  const river = new Uint8Array(GW * GH)
  const packed = new Uint8Array(GW * GH * 3)
  return {
    ...actual,
    loadOverlandGlobe: async () => ({ globe: { ground, height, river }, outlines: packed }),
  }
})

let capturedEngine: OverlandEngine | null = null
let capturedWorld: import('./overland/state').OverlandWorld | null = null
vi.mock('./overland/OverlandScene', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./overland/OverlandScene')>()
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

const NOON = new Date('2026-06-21T18:00:00Z')
const { economy_rewards: pay } = worldCatalog.behavioralShaping
const regionOf = (id: string) => worldCatalog.regions.regions.find(region => region.id === id)!

let stand: WorldStandIn
let native: NativeStandIn
beforeEach(() => {
  capturedEngine = null
  capturedWorld = null
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear() })

async function open(options: StandInOptions = {}, before: () => void = () => {}) {
  stand = createWorldStandIn(options)
  native = answerNative((command, args) => command === 'get_snapshot' ? { languages: bundledLanguages } : stand.answer(command, args))
  await loadLanguages()
  before()
  const onTalk = vi.fn<(conversationId: string) => Promise<void>>(async () => {})
  let [shown, understood] = [true, 0]
  const page = () => <I18nProvider locale="english">
    <EffortProgressContext value={{ target: 'spanish', value: { partnerUnderstood: understood, revisionsSent: 0 } as EffortProgress, error: null, arrived: [], effects: true }}><WorldPage active={shown} onTalk={onTalk} clock={() => NOON} /></EffortProgressContext>
  </I18nProvider>
  const { rerender } = render(page())
  return {
    onTalk,
    goAway: () => { shown = false; rerender(page()) },
    comeBack: () => { shown = true; rerender(page()) },
    /** The app has worked out that somebody understood the learner. */
    understand: (npcId: string) => { stand.understand(npcId); understood += 1; rerender(page()) },
  }
}
const press = (name: string | RegExp, within_: HTMLElement = document.body) => fireEvent.click(within(within_).getByRole('button', { name }))
const map = () => screen.getByRole('region', { name: 'World map' })
const village = (name: string) => screen.getByRole('region', { name })
/** Everybody who can be walked up to. */
const people = (scene: HTMLElement) => within(scene).getAllByRole('button', { name: /^Talk to / }).map(button => button.getAttribute('aria-label')!.replace('Talk to ', '')).sort()

/** Selects a place on the mounted overland engine so its PlaceCard opens. */
async function selectOnOverland(placeId: string) {
  await until(() => {
    expect(map()).toBeInTheDocument()
    expect(capturedEngine).not.toBeNull()
    expect(capturedWorld?.get(placeId)).toBeDefined()
  })
  act(() => {
    capturedEngine!.select(capturedWorld!.get(placeId)!)
  })
}

describe('the first village', () => {
  it('begins over the whole globe, and says who would be good to meet first', async () => {
    await open()
    const start = await until(() => screen.getByRole('region', { name: 'Where do you want to start?' }))
    expect(within(start).getByRole('heading', { name: 'Where do you want to start?' })).toBeInTheDocument()
    expect(within(map()).queryByText('Coins')).not.toBeInTheDocument()
    const offered = within(start).getAllByRole('button', { name: / in / })
    expect(offered.length).toBeGreaterThan(1)
    // One press goes there, and says who that is before anybody goes in.
    const oaxaca = regionOf('oaxaca-valley')
    press(new RegExp(`in ${oaxaca.label}`), start)
    const card = await until(() => within(map()).getByRole('region', { name: oaxaca.label }))
    expect(card).toHaveTextContent(`Here: ${oaxaca.residents.find(person => person.villager === 'guide')!.name}`)
    expect(screen.queryByRole('region', { name: 'Where do you want to start?' })).not.toBeInTheDocument()
  })

  it('enters a landing place via enter_place and opens its village', async () => {
    await open()
    await selectOnOverland('barichara')
    const card = await until(() => screen.getByRole('region', { name: 'Barichara' }))
    press('Enter Barichara', card)
    await until(() => { const scene = village('Barichara'); expect(people(scene).length).toBeGreaterThan(0); return scene })
    expect(native.asked('enter_place')).toEqual([
      expect.objectContaining({
        sessionId: 'fixture-session',
        input: expect.objectContaining({ placeId: 'barichara' }),
      }),
    ])
    expect(screen.queryByRole('region', { name: 'World map' })).not.toBeInTheDocument()
  })

  it('stays on the map and shows an alert when entering fails', async () => {
    await open()
    await selectOnOverland('barichara')
    const card = await until(() => screen.getByRole('region', { name: 'Barichara' }))
    native.refuse('enter_place', 'The village could not be saved.')
    press('Enter Barichara', card)
    expect(await until(() => screen.getByRole('alert'))).toHaveTextContent('The village could not be saved.')
    await pass(1)
    expect(map()).toBeInTheDocument()
    press('Dismiss')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('travelling', () => {
  const two: StandInOptions = { villages: ['oaxaca-valley', 'kyoto-lanes'] }

  it('opens in the village the learner was in last', async () => {
    await open(two)
    await until(() => people(village('Cedar Lanes')))
    expect(screen.queryByRole('region', { name: 'Oaxaca Valley' })).not.toBeInTheDocument()
  })

  it('goes over the overland map to another village and settles in there', async () => {
    await open(two)
    press('World map', await until(() => village('Cedar Lanes')))
    await selectOnOverland('oaxaca-valley')
    expect(screen.getByRole('button', { name: 'Back to Cedar Lanes' })).toBeInTheDocument()
    const card = await until(() => screen.getByRole('region', { name: 'Oaxaca Valley' }))
    press('Enter Oaxaca Valley', card)
    await until(() => people(village('Oaxaca Valley')))
    expect(native.asked('set_active_village')).toEqual([{ sessionId: 'fixture-session', villageId: stand.snapshot.villages[0].id }])
  })

  it('lets the core decide where people would talk something else today', async () => {
    await open(two, () => { Object.assign(stand.snapshot.villages[0], { languageId: 'russian', varietyId: bundledLanguages.find(({ id }) => id === 'russian')!.defaultVariety }) })
    press('World map', await until(() => village('Cedar Lanes')))
    await selectOnOverland('oaxaca-valley')
    press('Enter Oaxaca Valley', await until(() => screen.getByRole('region', { name: 'Oaxaca Valley' })))
    await until(() => people(village('Oaxaca Valley')))
    expect(native.asked('enter_place')).toEqual([expect.objectContaining({ input: expect.objectContaining({ placeId: 'oaxaca-valley', languageId: 'spanish' }) })])
    expect(native.asked('set_active_village')).toEqual([])
  })

  it('lays the whole world flat over the globe, which waits under it, and goes back to it', async () => {
    await open(two)
    press('World map', await until(() => village('Cedar Lanes')))
    fireEvent.click(await until(() => screen.getByRole('button', { name: 'Flat map' })))
    const page = screen.getByRole('dialog', { name: 'Flat map' }), globe = document.querySelector('.overland-root')!
    expect(globe).toHaveAttribute('inert')
    fireEvent.click(within(page).getByRole('button', { name: 'Supported' }))
    await pass(50)
    // Both villages lie in land that has been cleared, and nobody has been where Russian is spoken.
    const none = (name: string) => within(page).getByRole('button', { name }).closest('.flat-row')!.hasAttribute('data-none')
    expect(['World', 'Japanese', 'Spanish', 'Russian'].map(none)).toEqual([false, false, false, true])
    fireEvent.click(within(page).getByRole('button', { name: 'Globe' }))
    expect(screen.queryByRole('dialog', { name: 'Flat map' })).toBeNull()
    expect(globe).not.toHaveAttribute('inert')
  })

  it('puts Skelly beside the village that was left, where the map draws it', async () => {
    await open({ villages: ['levant-hills'] })
    press('World map', await until(() => village(regionOf('levant-hills').label)))
    await until(() => expect(capturedEngine).not.toBeNull())
    const { place } = capturedWorld!.get('levant-hills')!
    // The map moves a place a little where there is a large city next to it, and he stands where it is drawn.
    expect(capturedEngine!.hero).toMatchObject({ lat: place.lat, lon: place.lon })
  })

  it('lands back on the map when the other village cannot be opened', async () => {
    await open(two)
    press('World map', await until(() => village('Cedar Lanes')))
    await selectOnOverland('oaxaca-valley')
    native.refuse('set_active_village', 'That village could not be found.')
    const card = await until(() => screen.getByRole('region', { name: 'Oaxaca Valley' }))
    press('Enter Oaxaca Valley', card)
    expect(await until(() => screen.getByRole('alert'))).toHaveTextContent('That village could not be found.')
    await pass(1)
    expect(map()).toBeInTheDocument()
    // The way home still works.
    press('Back to Cedar Lanes')
    await until(() => people(village('Cedar Lanes')))
  })

  it('takes one journey at a time', async () => {
    await open(two)
    const scene = await until(() => { const scene = village('Cedar Lanes'); people(scene); return scene })
    press('World map', scene)
    press('World map', scene)
    await until(map)
    await pass(2)
    expect(map()).toBeInTheDocument()
  })

  it('walks home to the village another screen asks for', async () => {
    const { goAway, comeBack } = await open(two)
    await until(() => people(village('Cedar Lanes')))
    goAway()
    useWorldStore.getState().headTo(stand.snapshot.villages[0].id)
    await pass(1)
    expect(village('Cedar Lanes')).toBeInTheDocument()
    comeBack()
    await until(() => people(village('Oaxaca Valley')))
    expect(useWorldStore.getState().bound).toBeNull()
  })
})

describe('the language being practised', () => {
  const two: StandInOptions = { villages: ['oaxaca-valley', 'kyoto-lanes'] }
  /** Choosing one at the top of the window; the rest of the app is not here to do it. */
  const choose = (language: string, variety = regionOf('oaxaca-valley').default_variety) =>
    useSettingsStore.setState(({ settings }) => ({ settings: { ...settings!, target_language: language, target_variety: variety } }))
  const practise = (language: string) => {
    useSettingsStore.setState({ settings: { target_language: language, target_variety: '', target_varieties: {}, my_languages: [language] } as unknown as Settings, saveMyLanguage: vi.fn(async () => {}), setLanguage: vi.fn(async (_, value) => choose(value)) })
  }
  const switches = () => vi.mocked(useSettingsStore.getState().setLanguage).mock.calls.map(([, language]) => language)
  const { settings, saveMyLanguage, setLanguage } = useSettingsStore.getState()
  afterEach(() => useSettingsStore.setState({ settings, saveMyLanguage, setLanguage }))

  it('is the one spoken in the village the learner walks into', async () => {
    await open(two, () => practise('japanese'))
    press('World map', await until(() => village('Cedar Lanes')))
    await selectOnOverland('oaxaca-valley')
    const card = await until(() => screen.getByRole('region', { name: 'Oaxaca Valley' }))
    press('Enter Oaxaca Valley', card)
    await until(() => people(village('Oaxaca Valley')))
    expect(switches()).toEqual(['spanish'])
    expect(useSettingsStore.getState().saveMyLanguage).toHaveBeenCalledExactlyOnceWith('spanish', regionOf('oaxaca-valley').default_variety)
    await pass(2)
    expect(village('Oaxaca Valley')).toBeInTheDocument()
  })

  it('takes the learner to their village when they choose another', async () => {
    await open(two, () => practise('japanese'))
    await until(() => people(village('Cedar Lanes')))
    choose('spanish')
    await until(() => people(village('Oaxaca Valley')))
    expect(switches()).toEqual([])
  })

  it('takes them to an overland place speaking that language where they have no village yet', async () => {
    await open(two, () => practise('japanese'))
    await until(() => people(village('Cedar Lanes')))
    choose('arabic', regionOf('maghreb-oasis').default_variety)
    const { label } = worldCatalog.regions.regions.find(region => region.default_language === 'arabic')!
    expect(await until(() => within(map()).getByRole('region', { name: label }))).toBeInTheDocument()
    // The village they came from is still one press away.
    expect(screen.getByRole('button', { name: 'Back to Cedar Lanes' })).toBeInTheDocument()
  })

  it('moves nobody to a language that has no place yet', async () => {
    await open(two, () => practise('japanese'))
    await until(() => people(village('Cedar Lanes')))
    choose('irish', regionOf('galway-bay').default_variety)
    await pass(3)
    expect(village('Cedar Lanes')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'World map' })).not.toBeInTheDocument()
  })

  it('changes no color on the globe', async () => {
    // Several of these would like to have the same one.
    const own = ['german', 'korean', 'russian', 'mandarin', 'japanese']
    const colors = async (practiced: string) => {
      await open(two, () => { practise(practiced); useSettingsStore.setState(({ settings }) => ({ settings: { ...settings!, my_languages: own } })) })
      press('World map', await until(() => village('Cedar Lanes')))
      fireEvent.click(await until(() => screen.getByRole('button', { name: 'Language list' })))
      const rows = await until(() => { const found = within(screen.getByRole('complementary', { name: 'Languages' })).getAllByRole('listitem'); expect(found).toHaveLength(own.length); return found })
      const seen = rows.map(row => `${row.querySelector('strong')!.textContent}: ${row.style.getPropertyValue('--tongue')}`)
      cleanup()
      return seen
    }
    const before = await colors('japanese')
    expect(new Set(before.map(row => row.split(': ')[1])).size).toBe(own.length)
    expect(await colors('mandarin')).toEqual(before)
  })

  it('moves nobody when it changes on another page', async () => {
    const { goAway, comeBack } = await open(two, () => practise('japanese'))
    await until(() => people(village('Cedar Lanes')))
    goAway()
    choose('spanish')
    await pass(1)
    comeBack()
    await pass(3)
    expect(village('Cedar Lanes')).toBeInTheDocument()
    expect(switches()).toEqual([])
  })

  it('moves nobody who leaves for another page as it changes', async () => {
    const { goAway, comeBack } = await open(two, () => practise('japanese'))
    await until(() => people(village('Cedar Lanes')))
    act(() => choose('spanish'))
    goAway()
    await pass(1)
    comeBack()
    await pass(3)
    expect(village('Cedar Lanes')).toBeInTheDocument()
  })
})

describe('when the world cannot be read', () => {
  it('says so, and reads it again when asked', async () => {
    await open({ villages: ['oaxaca-valley'] }, () => native.refuse('get_world_snapshot', 'The workspace is locked.'))
    expect(await until(() => screen.getByRole('alert'))).toHaveTextContent('The workspace is locked.')
    press('Try again')
    await until(() => people(village('Oaxaca Valley')))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('talking to somebody', () => {
  const KEEPER = 'village-1:shopkeeper'
  const name = regionOf('oaxaca-valley').residents.find(person => person.villager === 'shopkeeper')!.name
  const walkUp = async () => {
    await until(() => people(village('Oaxaca Valley')))
    press(`Talk to ${name}`)
    return await until(() => screen.getByRole('dialog', { name }))
  }

  it('opens the conversation, and goes on with it after a look at another page', async () => {
    const { onTalk, goAway, comeBack } = await open({ villages: ['oaxaca-valley'] })
    press('Talk', await walkUp())
    await until(() => expect(onTalk).toHaveBeenCalledExactlyOnceWith(`conversation-${KEEPER}`))
    expect(useWorldStore.getState().visit).toMatchObject({ npcId: KEEPER, errand: null })
    goAway()
    stand.understand(KEEPER)
    comeBack()
    expect(useWorldStore.getState().visit).toMatchObject({ npcId: KEEPER })
    const total = stand.snapshot.coinBalance
    expect(total).toBe(worldCatalog.behavioralShaping.onboarding.starting_coins + pay.coins_per_message.typed)
    await until(() => screen.getByRole('button', { name: `Bag and coins: ${total} coins` }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('is paid for what was only understood after the learner had left', async () => {
    const { onTalk, goAway, comeBack, understand } = await open({ villages: ['oaxaca-valley'] })
    press('Talk', await walkUp())
    await until(() => expect(onTalk).toHaveBeenCalled())
    goAway()
    act(() => useWorldStore.getState().heard(1))
    comeBack()
    await pass(1)
    expect(useWorldStore.getState().snapshot?.coinBalance).toBe(worldCatalog.behavioralShaping.onboarding.starting_coins)
    understand(KEEPER)
    const total = stand.snapshot.coinBalance
    await until(() => screen.getByRole('button', { name: `Bag and coins: ${total} coins` }))
  })

  it('does not end when the app turns to the language of the village', async () => {
    const { onTalk, understand } = await open({ villages: ['oaxaca-valley'] })
    onTalk.mockImplementationOnce(async () => { understand('village-1:guide') })
    press('Talk', await walkUp())
    await until(() => expect(onTalk).toHaveBeenCalled())
    await pass(0.4)
    expect(useWorldStore.getState().visit).toMatchObject({ npcId: KEEPER })
  })

  it('stays in front of them when the conversation cannot be shown', async () => {
    const { onTalk } = await open({ villages: ['oaxaca-valley'] })
    onTalk.mockRejectedValueOnce(new Error('The conversation is not ready.'))
    press('Talk', await walkUp())
    expect(await until(() => screen.getByRole('alert'))).toHaveTextContent('The conversation is not ready.')
    expect(useWorldStore.getState().visit).toBeNull()
    press('Talk', screen.getByRole('dialog', { name }))
    await until(() => expect(onTalk).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('a town that is looked up in the list of SkellyNet', () => {
  /** Opens the list, and has it show a town on the map. */
  const lookUp = async (name: RegExp) => {
    act(() => useBoardStore.getState().show('network'))
    const list = await until(() => screen.getByRole('dialog', { name: 'SkellyNet' }))
    fireEvent.click(await until(() => within(list).getByRole('tab', { name })))
    press('Show on map', list)
    expect(screen.queryByRole('dialog', { name: 'SkellyNet' })).not.toBeInTheDocument()
  }

  it('is shown on the map that is open already, and only once', async () => {
    await open({ villages: ['city-merida', 'oaxaca-valley'], coins: 500 })
    press('World map', await until(() => { const scene = village('Oaxaca Valley'); people(scene); return scene }))
    await until(() => expect(capturedEngine).not.toBeNull())
    const theirs = capturedEngine!
    await lookUp(/^Mérida/)
    expect(await until(() => screen.getByRole('region', { name: 'Mérida' }))).toBeInTheDocument()
    expect(capturedEngine).toBe(theirs)
    // They look at another place, and something about the world changes. Nobody takes them back.
    await selectOnOverland('oaxaca-valley')
    const visit = vi.spyOn(theirs, 'visit')
    await act(async () => { await useBoardStore.getState().upgradeNode(useWorldStore.getState().snapshot!.villages[0].id) })
    await pass(1)
    expect(visit).not.toHaveBeenCalled()
    expect(screen.getByRole('region', { name: 'Oaxaca Valley' })).toBeInTheDocument()
  })

  it('is where the way up out of a village leads', async () => {
    await open({ villages: ['city-merida', 'oaxaca-valley'] })
    await until(() => people(village('Oaxaca Valley')))
    await lookUp(/^Mérida/)
    expect(await until(() => screen.getByRole('region', { name: 'Mérida' }))).toBeInTheDocument()
    expect(map()).toBeInTheDocument()
  })
})

describe('SkellyNet', () => {
  it('has one switch on the map, with the list of its towns beside it', async () => {
    await open({ villages: ['oaxaca-valley'] })
    press('World map', await until(() => { const scene = village('Oaxaca Valley'); people(scene); return scene }))
    const keys = await until(() => { const found = within(map()).getAllByRole('button', { name: /SkellyNet/ }); expect(found.length).toBeGreaterThan(1); return found })
    expect(screen.getAllByRole('button', { name: /SkellyNet/ })).toEqual(keys)
    expect(keys.map(key => [key.getAttribute('aria-label') ?? key.textContent, key.getAttribute('aria-pressed')])).toEqual([['SkellyNet', 'true'], ['SkellyNet hubs', null]])
    fireEvent.click(keys[0])
    expect(keys[0]).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(keys[1])
    await until(() => expect(screen.getByRole('dialog', { name: 'SkellyNet' })).toHaveTextContent('Oaxaca Valley'))
    // To look at the list of them is not to switch them on.
    expect(keys[0]).toHaveAttribute('aria-pressed', 'false')
  })

  it('says once when a town has joined, as soon as somebody is back on the map', async () => {
    await open({ villages: ['oaxaca-valley'] })
    const scene = await until(() => { const scene = village('Oaxaca Valley'); people(scene); return scene })
    await until(() => expect(native.asked('get_skellynet_snapshot')).toHaveLength(1))
    // Meanwhile the square of another town is cleared.
    const { answer } = stand
    stand.answer = (command, args) => {
      const given = answer(command, args) as SkellyNetSnapshot
      return command === 'get_skellynet_snapshot' ? { ...given, nodes: [...given.nodes, hubAt('fresh', -98, { lat: 19, placeId: 'city-puebla', name: 'Puebla' })] } : given
    }
    press('World map', scene)
    const news = await until(() => within(map()).getByRole('button', { name: /^Puebla is on SkellyNet/ }))
    // What was there from the start is no news.
    expect(screen.queryByText('Oaxaca Valley is on SkellyNet')).not.toBeInTheDocument()
    fireEvent.click(news)
    expect(screen.queryByText('Puebla is on SkellyNet')).not.toBeInTheDocument()

    press('Back to Oaxaca Valley')
    press('World map', await until(() => { const scene = village('Oaxaca Valley'); people(scene); return scene }))
    await until(map)
    await pass(1)
    expect(screen.queryByText('Puebla is on SkellyNet')).not.toBeInTheDocument()
  })
})

describe('the gym', () => {
  it('is a room of its own, and leads back out to the village', async () => {
    const gym: { answer: (command: string, args: unknown) => unknown } = { answer: () => undefined }
    await open({ villages: ['oaxaca-valley'], instead: 'gym' })
    Object.assign(gym, createGymStandIn(stand))
    native = answerNative((command, args) => command === 'get_snapshot' ? { languages: bundledLanguages } : gym.answer(command, args) ?? stand.answer(command, args))
    await until(() => press('Enter Gym', village('Oaxaca Valley')))
    const room = await until(() => screen.getByRole('dialog', { name: 'Gym' }))
    await until(() => expect(within(room).getByRole('button', { name: 'Begin' })).toBeEnabled())
    expect(native.asked('get_gym')).toEqual([{ villageId: 'village-1' }])
    // Nothing of the village behind it can be reached with the keyboard meanwhile.
    expect(village('Oaxaca Valley')).toHaveAttribute('inert')
    press('Leave the gym')
    expect(screen.queryByRole('dialog', { name: 'Gym' })).not.toBeInTheDocument()
    expect(village('Oaxaca Valley')).not.toHaveAttribute('inert')
    expect(village('Oaxaca Valley')).toBeInTheDocument()
  })
})

describe('the café', () => {
  it('has guests to serve, from inside of it', async () => {
    await open({ villages: ['oaxaca-valley'], tiers: { cafe: 1 } })
    const cafe = createCafeStandIn(stand)
    native = answerNative((command, args) => command === 'get_snapshot' ? { languages: bundledLanguages } : cafe.answer(command, args) ?? stand.answer(command, args))
    await until(() => press(/^Enter Small café/, village('Oaxaca Valley')))
    await until(() => press('Serve guests', village('Oaxaca Valley')))
    const counter = await until(() => screen.getByRole('dialog', { name: 'Café' }))
    await until(() => expect(within(counter).getByRole('button', { name: 'Begin' })).toBeEnabled())
    expect(native.asked('get_cafe')).toEqual([{ villageId: 'village-1' }])
    expect(village('Oaxaca Valley')).toHaveAttribute('inert')
    // They are still inside when they are done.
    press('Leave the counter')
    expect(screen.queryByRole('dialog', { name: 'Café' })).not.toBeInTheDocument()
    expect(within(village('Oaxaca Valley')).getByRole('button', { name: 'Serve guests' })).toBeInTheDocument()
  })
})

describe('the square', () => {
  it('has people to find on it, from the panel that says what it is, and leads back out to the village', async () => {
    await open({ villages: ['oaxaca-valley'] })
    const square = createSquareStandIn(stand)
    native = answerNative(async (command, args) => { if (command === 'get_snapshot') return { languages: bundledLanguages }; const answer = await square.answer(command, args); return answer === undefined ? stand.answer(command, args) : answer })
    await until(() => press('Look at: Town square', village('Oaxaca Valley')))
    await until(() => press('Who are they looking for?', screen.getByRole('dialog', { name: 'Town square' })))
    const screenOf = () => screen.queryByRole('dialog', { name: 'Square' })
    await until(() => expect(within(screenOf()!).getByRole('button', { name: 'Begin' })).toBeEnabled())
    expect(native.asked('get_square')).toEqual([{ villageId: 'village-1' }])
    expect(screen.queryByRole('dialog', { name: 'Town square' })).not.toBeInTheDocument()
    expect(village('Oaxaca Valley')).toHaveAttribute('inert')
    press('Leave the square')
    expect(screenOf()).not.toBeInTheDocument()
    expect(village('Oaxaca Valley')).not.toHaveAttribute('inert')
  })
})
