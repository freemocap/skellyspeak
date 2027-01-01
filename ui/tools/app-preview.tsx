/** The REAL app, started the way it starts natively, on an in-memory workspace.
 *
 * Meant for walking a whole path across screens: from the map into a village, up to
 * somebody, through a short conversation and home again. Partners say fixed lines and
 * understand everything. Nothing persists and nothing calls AI.
 *
 * Query: title (as the app starts: on the whole globe), beginning, signedout, villages=a,b, tiers=cafe:1,shop:2, cleared=cafe:3, wishes=cat:black, asleep, coins, language, locale, palette=cool, dark, still, pace=ms,
 * way=picked (or typed, built), level=absolute_zero, stands=2,1 (how much they follow and how much they can say), nolines, words=many,
 * cards (phrases in Practice already), takes=5 (how often the first of them has been said), heard=text (what the microphone hears, whatever is said), asked=text (what it hears when the coach is spoken to), take=1.5 (for how many seconds somebody speaks),
 * told=city-damascus (the place that somebody in the first village has told about),
 * instead=gym (what stands where the garden is; lot for an empty one), equipment=bag,speed_bag and rounds=3 (what stands in the gym, and how many rounds there were),
 * step=3 and shifts=1 (how long orders in the café are, and how many shifts there were), grown=2.4 and many=40 (how far things in the
 * garden have grown, and how many of them there are), nights=3 (how often somebody was there at night),
 * hard=60, calls=3 and writes=4000 (how hard it is on the square, how many rounds there were, and for how many milliseconds one is written)
 */
import { mockIPC, mockWindows } from '@tauri-apps/api/mocks'
import { parse as parseYaml } from 'yaml'
import namedSource from '../../content/world/place-gazetteer.yaml?raw'
import chanceSource from '../../content/world/places-by-chance.yaml?raw'
import { DEFAULT_APPEARANCE, type AppearancePreferences, type AudioInspection, type Difficulty } from '../src/generated/contracts'
import { countedResources } from '../src/platform/diagnostics/resources'
import { useNavigationStore } from '../src/state/navigation/navigation'
import { useBoardStore } from '../src/state/world/board'
import { useSkyStore } from '../src/state/world/sky'
import { useWorldStore } from '../src/state/world/world'
import { createCafeStandIn } from '../tests/fixtures/cafe'
import { createGardenStandIn } from '../tests/fixtures/garden'
import { createGymStandIn } from '../tests/fixtures/gym'
import { createMicrophoneStandIn } from '../tests/fixtures/microphone'
import { createPracticeStandIn } from '../tests/fixtures/practice'
import { lightningPicture } from '../tests/fixtures/sky'
import { saidIn } from '../tests/fixtures/sounds'
import { createSquareStandIn } from '../tests/fixtures/square'
import { createWorkspaceStandIn } from '../tests/fixtures/workspace'
import { createWorldStandIn, worldCatalog } from '../tests/fixtures/world'
import recordings from './spectrogram-fixture.json'

const query = new URLSearchParams(location.search)
const list = (name: string) => (query.get(name) ?? '').split(',').filter(Boolean)
const numbers = (name: string) => Object.fromEntries(list(name).map(pair => pair.split(':')).map(([key, count]) => [key, Number(count)]))
// The thousands of small places as well, which the tests do without: the map is as full as in the app.
const named = new Map((parseYaml(namedSource) as { places: { id: string; name: string; people?: number; known_for?: string; who?: string }[] }).places.map(place => [place.id, place]))
const towns = worldCatalog.places.filter(place => place.kind === 'city' || worldCatalog.regions.regions.some(({ id }) => id === place.id))
for (const { id, lat, lon, icon } of (parseYaml(chanceSource) as { places: { id: string; lat: number; lon: number; icon: string | null }[] }).places) {
  if (towns.some(town => Math.abs(town.lat - lat) < 0.23 && Math.abs(town.lon - lon) < 0.23)) continue
  const { name = '', people = null, known_for: knownFor = '', who = '' } = named.get(id) ?? {}
  worldCatalog.places.push({ id, name, own: '', lat, lon, kind: icon === null ? 'village' : 'sight', icon, knownFor, who, landing: false, people, capital: false })
}
const world = createWorldStandIn({
  villages: list('villages'), tiers: numbers('tiers'), cleared: numbers('cleared'), wishes: Object.fromEntries(list('wishes').map(pair => pair.split(':'))), asleep: query.has('asleep'),
  ...(query.has('coins') ? { coins: Number(query.get('coins')) } : {}),
  ...(query.has('stands') ? { stands: list('stands').map(Number) as [number, number] } : {}),
  ...(query.has('instead') ? { instead: query.get('instead') as 'gym' | 'lot' } : {}),
  ...(query.has('told') ? { told: query.get('told')! } : {}),
})
const gym = createGymStandIn(world, { equipment: list('equipment') as ('bag' | 'speed_bag')[], rounds: Number(query.get('rounds') ?? 0) }), cafe = createCafeStandIn(world, { step: Number(query.get('step') ?? 1), shifts: Number(query.get('shifts') ?? 0) })
const garden = createGardenStandIn(world, { grown: Number(query.get('grown') ?? 1.6), many: Number(query.get('many') ?? 12), rounds: Number(query.get('nights') ?? 0) })
const square = createSquareStandIn(world, { follows: Number(query.get('hard') ?? 25), rounds: Number(query.get('calls') ?? 0), takes: Number(query.get('writes') ?? 0) })
// For whoever plays by itself: what the guest wants, who is meant on the square, and what is being said (tools/space).
Object.assign(window, { wanted: () => cafe.wanted(), meant: () => square.meant(), saidIn })
const workspace = createWorkspaceStandIn({
  world, signedOut: query.has('signedout'), withoutLines: query.has('nolines'), manyWords: query.get('words') === 'many', level: (query.get('level') ?? 'beginner') as Difficulty, pace: Number(query.get('pace') ?? 900), language: query.get('language') ?? 'spanish',
  preferences: {
    theme: query.has('dark') ? 'dark' : 'light', interfaceLocale: query.get('locale') ?? 'english', explanationLanguage: query.get('locale') ?? 'english',
    ...(query.has('beginning') ? { onboarding: 'not_started' as const, onboardingRequired: true, myLanguages: [] } : {}),
    appearance: { palette: (query.get('palette') ?? DEFAULT_APPEARANCE.palette) as AppearancePreferences['palette'], motion: query.has('still') ? 'reduced' : 'full' },
  },
})

const practice = createPracticeStandIn({ cards: query.has('cards'), takes: Number(query.get('takes') ?? 0) })
const recording = (recordings as unknown as AudioInspection[])[0], { spectrogram } = recording
const spoken = query.has('take') ? { ...recording, spectrogram: { ...spectrogram, bins: spectrogram.bins.slice(0, Math.round(Number(query.get('take')) / spectrogram.frameSeconds)) } } : recording
const microphone = createMicrophoneStandIn(spoken, query.get('heard') ?? 'Hola', (owner, recording, mode) => owner.kind === 'coach' ? { seen: spoken, text: query.get('asked') ?? 'Why do you say it like that?' } : owner.kind === 'drillItem' && !query.has('heard') ? garden.spoken(owner.id, recording, mode) ?? gym.spoken(owner.id, recording, mode) : null)

if (query.has('way')) localStorage.setItem('skellyspeak:answer-ways', JSON.stringify({ used: [query.get('way')], hidden: [] })); else localStorage.removeItem('skellyspeak:answer-ways')
const unanswered = new Set<string>()
mockWindows('main')
// Everything else in here begins after the globe that the app starts with.
if (!query.has('title')) useNavigationStore.setState({ arrive: () => {} })
const CLOUDS = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=VIIRS_NOAA20_CorrectedReflectance_TrueColor&STYLES=&FORMAT=image/jpeg&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=1024&HEIGHT=512&TIME='
/** The same picture that the core asks NASA for. */
async function cloudsOf(day: string): Promise<string> {
  const picture = new Uint8Array(await (await fetch(CLOUDS + day)).arrayBuffer())
  return btoa(Array.from(picture, byte => String.fromCharCode(byte)).join(''))
}
mockIPC(async (command, args) => {
  if (command === 'plugin:app|version') return '0.0.0'
  if (command === 'plugin:window|is_focused') return document.hasFocus()
  if (command === 'get_cloud_picture') return cloudsOf((args as { day: string }).day)
  if (command === 'get_lightning_picture') return lightningPicture()
  let answer: unknown
  for (const part of [cafe, garden, square, gym, practice, microphone, workspace]) if ((answer = await part.answer(command, args)) !== undefined) break
  if (answer === undefined) {
    unanswered.add(command)
    throw { code: 'internal', message: `This preview does not answer ${command}.`, retryable: false }
  }
  return structuredClone(answer)
}, { shouldMockEvents: true })

Object.assign(window, { workspace, unanswered, resources: countedResources, store: useWorldStore, sky: useSkyStore, board: useBoardStore, navigation: useNavigationStore })
await import('../src/app/main')
