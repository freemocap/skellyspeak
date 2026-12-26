// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bundledLanguages } from '../../../tests/fixtures/languages'
import { answerNative, type NativeStandIn } from '../../../tests/fixtures/native'
import { pass, until } from '../../../tests/fixtures/pace'
import { createWorldStandIn, worldCatalog, type StandInOptions, type WorldStandIn } from '../../../tests/fixtures/world'
import { I18nProvider } from '../../components/localization/i18n'
import type { EffortProgress } from '../../generated/contracts'
import { loadLanguages } from '../../platform/ipc/tauri'
import { EffortProgressContext } from '../../state/learning/EffortProgressContext'
import { useNavigationStore } from '../../state/navigation/navigation'
import { useSettingsStore } from '../../state/settings/settings'
import { useWorldStore } from '../../state/world/world'
import type { Settings } from '../../types'
import WorldPage from './WorldPage'

vi.hoisted(() => { Object.assign(window, { __TAURI_INTERNALS__: {} }) })
// Whole villages are drawn and walked through, which takes a slow machine a while.
vi.setConfig({ testTimeout: 30_000 })
// Painting the planet takes a while, and nothing here looks at the paint.
vi.mock('./globe/studio', async () => {
  const { buildAtlas } = await import('../../domain/world/atlas')
  const atlas = buildAtlas(180, 90)
  return { drawPlanet: async () => ({ atlas, planet: { paint() {}, overgrow: () => () => false, overrun: () => () => () => false } }) }
})

const NOON = new Date('2026-06-21T18:00:00Z')
const { economy_rewards: pay } = worldCatalog.behavioralShaping
const regionOf = (id: string) => worldCatalog.regions.regions.find(region => region.id === id)!
/** The people of a place, by the names an English reader can say. */
const residentsOf = (id: string) => regionOf(id).residents.map(person => person.romanized_name ?? person.name)
const greetingOf = (language: string) => bundledLanguages.find(entry => entry.id === language)!.greeting.text

let stand: WorldStandIn
let native: NativeStandIn
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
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
const placeOnMap = (id: string) => within(map()).getByRole('navigation', { name: 'Places' }).querySelector<HTMLElement>(`[data-region="${id}"]`)!
const village = (name: string) => screen.getByRole('region', { name })
/** Everybody who can be walked up to. */
const people = (scene: HTMLElement) => within(scene).getAllByRole('button', { name: /^Talk to / }).map(button => button.getAttribute('aria-label')!.replace('Talk to ', '')).sort()

describe('the first village', () => {
  it('starts on the map, where every place can be chosen', async () => {
    await open()
    await until(() => screen.getByRole('heading', { name: 'Choose a place for your first village' }))
    for (const { id, label } of worldCatalog.regions.regions) expect(placeOnMap(id)).toHaveTextContent(label)
    expect(within(map()).queryByText('Dewdrops')).not.toBeInTheDocument()
  })

  it('is settled with one press, and its people speak its language', async () => {
    await open()
    await until(map)
    fireEvent.click(placeOnMap('levant-hills'))
    const plan = screen.getByRole('dialog', { name: 'Levant Hills' })
    expect(plan).toHaveTextContent(greetingOf('arabic'))
    press('Settle here', plan)
    const scene = await until(() => { const scene = village('Levant Hills'); expect(people(scene).length).toBeGreaterThan(0); return scene })
    expect(native.asked('create_village')).toEqual([{ sessionId: 'fixture-session', input: { regionId: 'levant-hills', templateId: regionOf('levant-hills').default_template, name: 'Levant Hills', languageId: 'arabic', varietyId: regionOf('levant-hills').default_variety, flavor: null } }])
    expect(residentsOf('levant-hills')).toEqual(expect.arrayContaining(people(scene)))
    expect(screen.queryByRole('region', { name: 'World map' })).not.toBeInTheDocument()
  })

  it('cannot be settled where the villages are still being made, though the language there can be learned', async () => {
    await open()
    await until(map)
    expect(placeOnMap('kyoto-lanes')).toHaveTextContent('Coming soon')
    fireEvent.click(placeOnMap('kyoto-lanes'))
    const soon = screen.getByRole('dialog', { name: 'Cedar Lanes' })
    expect(soon).toHaveTextContent('The village here is still being made.')
    expect(soon).toHaveTextContent(greetingOf('japanese'))
    expect(within(soon).queryByRole('button', { name: 'Settle here' })).not.toBeInTheDocument()
    useNavigationStore.getState().openWorld()
    press('Learn Japanese', soon)
    await until(() => expect(useNavigationStore.getState().page).toBe('guided'))
    expect(native.asked('create_village')).toEqual([])
    fireEvent.click(placeOnMap('oaxaca-valley'))
    // Nor can one of those languages be moved to a place that is open.
    const offered = within(within(screen.getByRole('dialog', { name: 'Oaxaca Valley' })).getByRole('combobox', { name: 'Language' })).getAllByRole('option').map(option => (option as HTMLOptionElement).value)
    expect(offered.sort()).toEqual([...worldCatalog.regions.open_languages].sort())
  })

  it('can have another name, layout and language first', async () => {
    await open()
    await until(map)
    fireEvent.click(placeOnMap('oaxaca-valley'))
    const plan = screen.getByRole('dialog', { name: 'Oaxaca Valley' })
    fireEvent.click(within(plan).getByRole('radio', { name: worldCatalog.templates.templates[1].label }))
    fireEvent.change(within(plan).getByRole('textbox', { name: 'Village name' }), { target: { value: '  Qarya  ' } })
    fireEvent.change(within(plan).getByRole('combobox', { name: 'Language' }), { target: { value: 'arabic' } })
    expect(plan).toHaveTextContent(greetingOf('arabic'))
    press('Settle here', plan)
    const scene = await until(() => { const scene = village('Qarya'); people(scene); return scene })
    expect(native.asked('create_village')).toMatchObject([{ input: { regionId: 'oaxaca-valley', templateId: worldCatalog.templates.templates[1].id, name: 'Qarya', languageId: 'arabic' } }])
    // Nobody in Oaxaca speaks Arabic, so people from where it is spoken move in.
    const { varietyId } = stand.snapshot.villages[0]
    const home = worldCatalog.regions.regions.find(region => region.default_language === 'arabic' && region.default_variety === varietyId)!
    expect(residentsOf(home.id)).toEqual(expect.arrayContaining(people(scene)))
  })

  it('needs a name', async () => {
    await open()
    await until(map)
    fireEvent.click(placeOnMap('oaxaca-valley'))
    fireEvent.change(screen.getByRole('textbox', { name: 'Village name' }), { target: { value: '   ' } })
    expect(screen.getByRole('button', { name: 'Settle here' })).toBeDisabled()
  })

  it('leaves the plan open and says why when it cannot be settled', async () => {
    await open()
    await until(map)
    fireEvent.click(placeOnMap('oaxaca-valley'))
    native.refuse('create_village', 'The village could not be saved.')
    press('Settle here')
    expect(await until(() => screen.getByRole('alert'))).toHaveTextContent('The village could not be saved.')
    expect(screen.getByRole('dialog', { name: 'Oaxaca Valley' })).toBeInTheDocument()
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

  it('goes over the map to another village and settles in there', async () => {
    await open(two)
    press('World map', await until(() => village('Cedar Lanes')))
    await until(map)
    expect(screen.getByRole('button', { name: 'Back to Cedar Lanes' })).toBeInTheDocument()
    fireEvent.click(placeOnMap('oaxaca-valley'))
    await until(() => people(village('Oaxaca Valley')))
    expect(native.asked('set_active_village')).toEqual([{ sessionId: 'fixture-session', villageId: stand.snapshot.villages[0].id }])
  })

  it('lands back on the map when the other village cannot be opened', async () => {
    await open(two)
    press('World map', await until(() => village('Cedar Lanes')))
    await until(map)
    native.refuse('set_active_village', 'That village could not be found.')
    fireEvent.click(placeOnMap('oaxaca-valley'))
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
    await until(map)
    fireEvent.click(placeOnMap('oaxaca-valley'))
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

  it('takes them to a place to settle where they have none', async () => {
    await open(two, () => practise('japanese'))
    await until(() => people(village('Cedar Lanes')))
    choose('arabic', regionOf('maghreb-oasis').default_variety)
    expect(await until(() => within(map()).getByRole('dialog', { name: regionOf('maghreb-oasis').label }))).toHaveTextContent(greetingOf('arabic'))
    // The village they came from is still one press away.
    expect(screen.getByRole('button', { name: 'Back to Cedar Lanes' })).toBeInTheDocument()
  })

  it('moves nobody to a language that has no place yet', async () => {
    await open(two, () => practise('japanese'))
    await until(() => people(village('Cedar Lanes')))
    choose('french', regionOf('provence-village').default_variety)
    await pass(3)
    expect(village('Cedar Lanes')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'World map' })).not.toBeInTheDocument()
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
