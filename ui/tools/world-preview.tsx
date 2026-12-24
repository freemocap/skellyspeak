/** Review surface for the REAL world screens, not a redrawing of them.
 *
 * Regions, prices and people are the bundled content; villages, coins and talks
 * live in memory. Nothing persists and nothing calls AI.
 *
 * Query: region (none starts on the map), villages=a,b, tiers=cafe:1,shop:2, coins,
 * dark, still, at=2026-06-21T18:00Z, locale, slow=ms
 */
import { mockIPC } from '@tauri-apps/api/mocks'
import { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nProvider } from '../src/components/localization/i18n'
import { requireUiLocale, UI_LOCALE_METADATA } from '../src/domain/localization'
import WorldPage from '../src/features/world/WorldPage'
import { useAppearance } from '../src/platform/appearance/useAppearance'
import { loadLanguages } from '../src/platform/ipc/tauri'
import { useNavigationStore } from '../src/state/navigation/navigation'
import { useSettingsStore } from '../src/state/settings/settings'
import { useWorldStore } from '../src/state/world/world'
import { bundledLanguages } from '../tests/fixtures/languages'
import { createWorldStandIn } from '../tests/fixtures/world'
import { PREVIEW_SETTINGS } from './preview-settings'
import '../src/styles/index.css'

const query = new URLSearchParams(location.search)
const tiers = Object.fromEntries((query.get('tiers') ?? '').split(',').filter(Boolean).map(pair => pair.split(':')).map(([key, tier]) => [key, Number(tier)]))
const villages = (query.get('villages') ?? query.get('region') ?? '').split(',').filter(Boolean)
const world = createWorldStandIn({ villages, tiers, ...(query.has('coins') ? { coins: Number(query.get('coins')) } : {}) })
const clock = () => new Date(query.get('at') ?? '2026-06-21T18:00:00Z')
const wait = Number(query.get('slow') ?? 0)
const locale = requireUiLocale(query.get('locale') ?? 'english')
document.documentElement.dir = UI_LOCALE_METADATA[locale].direction

mockIPC(async (command, args) => {
  if (wait) await new Promise(done => setTimeout(done, wait))
  if (command === 'get_snapshot') return { languages: bundledLanguages } as unknown
  if (command === 'record_frontend_diagnostic') return null
  const answer = world.answer(command, args)
  if (answer === undefined) throw new Error(`This preview does not answer ${command}.`)
  return structuredClone(answer)
})
await loadLanguages()
useSettingsStore.setState({ selectLanguageVariety: async () => {} })

function Preview() {
  useAppearance({ ...PREVIEW_SETTINGS, theme: query.has('dark') ? 'dark' : 'light', appearance: { palette: 'cool', motion: query.has('still') ? 'reduced' : 'full' } })
  const active = useNavigationStore(state => state.page === 'world')
  // Stands in for a short conversation: two replies the villager understood.
  useEffect(() => {
    if (active) return
    const { visit } = useWorldStore.getState()
    if (visit) { world.understand(visit.npcId); world.understand(visit.npcId); useWorldStore.getState().heard(2) }
    const timer = setTimeout(() => useNavigationStore.getState().openWorld(), 700)
    return () => clearTimeout(timer)
  }, [active])
  return <I18nProvider locale={locale}><div className="app"><div className="content"><div className={`page-holder ${active ? '' : 'hidden'}`}>
    <WorldPage active={active} onTalk={async () => useNavigationStore.getState().openConversation('chat')} clock={clock} />
  </div></div></div></I18nProvider>
}

Object.assign(window, { world, store: useWorldStore })
createRoot(document.getElementById('root')!).render(<Preview />)
