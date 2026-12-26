/** The REAL app, started the way it starts natively, on an in-memory workspace.
 *
 * Meant for walking a whole path across screens: from the map into a village, up to
 * somebody, through a short conversation and home again. Partners say fixed lines and
 * understand everything. Nothing persists and nothing calls AI.
 *
 * Query: beginning, signedout, villages=a,b, tiers=cafe:1,shop:2, cleared=cafe:3, wishes=cat:black, asleep, coins, language, locale, palette=cool, dark, still, pace=ms,
 * way=picked (or typed, built), level=absolute_zero, nolines
 */
import { mockIPC, mockWindows } from '@tauri-apps/api/mocks'
import { DEFAULT_APPEARANCE, type AppearancePreferences, type Difficulty } from '../src/generated/contracts'
import { useNavigationStore } from '../src/state/navigation/navigation'
import { useWorldStore } from '../src/state/world/world'
import { createWorkspaceStandIn } from '../tests/fixtures/workspace'
import { createWorldStandIn } from '../tests/fixtures/world'

const query = new URLSearchParams(location.search)
const list = (name: string) => (query.get(name) ?? '').split(',').filter(Boolean)
const numbers = (name: string) => Object.fromEntries(list(name).map(pair => pair.split(':')).map(([key, count]) => [key, Number(count)]))
const world = createWorldStandIn({
  villages: list('villages'), tiers: numbers('tiers'), cleared: numbers('cleared'), wishes: Object.fromEntries(list('wishes').map(pair => pair.split(':'))), asleep: query.has('asleep'),
  ...(query.has('coins') ? { coins: Number(query.get('coins')) } : {}),
})
const workspace = createWorkspaceStandIn({
  world, signedOut: query.has('signedout'), withoutLines: query.has('nolines'), level: (query.get('level') ?? 'beginner') as Difficulty, pace: Number(query.get('pace') ?? 900), language: query.get('language') ?? 'spanish',
  preferences: {
    theme: query.has('dark') ? 'dark' : 'light', interfaceLocale: query.get('locale') ?? 'english', explanationLanguage: query.get('locale') ?? 'english',
    ...(query.has('beginning') ? { onboarding: 'not_started' as const, onboardingRequired: true, myLanguages: [] } : {}),
    appearance: { palette: (query.get('palette') ?? DEFAULT_APPEARANCE.palette) as AppearancePreferences['palette'], motion: query.has('still') ? 'reduced' : 'full' },
  },
})

if (query.has('way')) localStorage.setItem('skellyspeak:answer-ways', JSON.stringify({ used: [query.get('way')], hidden: [] })); else localStorage.removeItem('skellyspeak:answer-ways')
const unanswered = new Set<string>()
mockWindows('main')
mockIPC(async (command, args) => {
  if (command === 'plugin:app|version') return '0.0.0'
  const answer = await workspace.answer(command, args)
  if (answer === undefined) {
    unanswered.add(command)
    throw { code: 'internal', message: `This preview does not answer ${command}.`, retryable: false }
  }
  return structuredClone(answer)
}, { shouldMockEvents: true })

Object.assign(window, { workspace, unanswered, store: useWorldStore, navigation: useNavigationStore })
await import('../src/app/main')
