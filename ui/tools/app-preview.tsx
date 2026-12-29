/** The REAL app, started the way it starts natively, on an in-memory workspace.
 *
 * Meant for walking a whole path across screens: from the map into a village, up to
 * somebody, through a short conversation and home again. Partners say fixed lines and
 * understand everything. Nothing persists and nothing calls AI.
 *
 * Query: title (as the app starts: on the whole globe), beginning, signedout, villages=a,b, tiers=cafe:1,shop:2, cleared=cafe:3, wishes=cat:black, asleep, coins, language, locale, palette=cool, dark, still, pace=ms,
 * way=picked (or typed, built), level=absolute_zero, stands=2,1 (how much they follow and how much they can say), nolines, words=many,
 * cards (phrases in Practice already), heard=text (what the microphone hears, whatever is said)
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
import { createMicrophoneStandIn } from '../tests/fixtures/microphone'
import { createPracticeStandIn } from '../tests/fixtures/practice'
import { lightningPicture } from '../tests/fixtures/sky'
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
})
const workspace = createWorkspaceStandIn({
  world, signedOut: query.has('signedout'), withoutLines: query.has('nolines'), manyWords: query.get('words') === 'many', level: (query.get('level') ?? 'beginner') as Difficulty, pace: Number(query.get('pace') ?? 900), language: query.get('language') ?? 'spanish',
  preferences: {
    theme: query.has('dark') ? 'dark' : 'light', interfaceLocale: query.get('locale') ?? 'english', explanationLanguage: query.get('locale') ?? 'english',
    ...(query.has('beginning') ? { onboarding: 'not_started' as const, onboardingRequired: true, myLanguages: [] } : {}),
    appearance: { palette: (query.get('palette') ?? DEFAULT_APPEARANCE.palette) as AppearancePreferences['palette'], motion: query.has('still') ? 'reduced' : 'full' },
  },
})

const practice = createPracticeStandIn({ cards: query.has('cards') })
const microphone = createMicrophoneStandIn((recordings as unknown as AudioInspection[])[0], query.get('heard') ?? 'Hola')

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
  for (const part of [practice, microphone, workspace]) if ((answer = await part.answer(command, args)) !== undefined) break
  if (answer === undefined) {
    unanswered.add(command)
    throw { code: 'internal', message: `This preview does not answer ${command}.`, retryable: false }
  }
  return structuredClone(answer)
}, { shouldMockEvents: true })

Object.assign(window, { workspace, unanswered, resources: countedResources, store: useWorldStore, sky: useSkyStore, board: useBoardStore, navigation: useNavigationStore })
await import('../src/app/main')
