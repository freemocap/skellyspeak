import { useEffect, useState, type ComponentType } from 'react'
import { reportFault } from '../../platform/diagnostics/faults'

/** What is opened over the app comes in parts of its own, so that the first picture does not wait for them. They are
 * fetched as soon as that stands, and a press finds them there already. */
function part<Props extends object>(load: () => Promise<ComponentType<Props>>): [Part: ComponentType<Props>, fetch: () => Promise<void>] {
  let Loaded: ComponentType<Props> | null = null
  let loading: Promise<void> | null = null
  const fetch = () => loading ??= load().then(component => { Loaded = component }, (error: unknown) => { loading = null; throw error })
  function Part(props: Props) {
    const [ready, setReady] = useState(Loaded !== null)
    useEffect(() => {
      let current = true
      if (!ready) void fetch().then(() => { if (current) setReady(true) }, (error: unknown) => reportFault('Opening', error))
      return () => { current = false }
    }, [ready])
    return Loaded ? <Loaded {...props} /> : null
  }
  return [Part, fetch]
}

export const [SettingsModal, fetchSettings] = part(() => import('../../features/settings/SettingsModal').then(module => module.SettingsModal))
export const [LanguageBrowser, fetchLanguages] = part(() => import('../../features/languages/LanguageBrowser').then(module => module.LanguageBrowser))
export const [AiViewPanel, fetchActivity] = part(() => import('../../features/activity/AiViewPanel').then(module => module.AiViewPanel))

export const [Tour] = part(() => import('../tour/Tour').then(module => module.Tour))

/** How long the first picture has the app to itself. */
const FIRST_PICTURE_MS = 1500
/** Fetches the parts one after the other, while nothing else is to do. */
export function useDialogsAhead(): void {
  useEffect(() => {
    const idle = (work: () => void) => { if (typeof requestIdleCallback === 'function') requestIdleCallback(work, { timeout: 4000 }); else setTimeout(work) }
    const timer = setTimeout(() => idle(() => void fetchSettings().then(fetchLanguages).then(fetchActivity).catch((error: unknown) => reportFault('Opening', error))), FIRST_PICTURE_MS)
    return () => clearTimeout(timer)
  }, [])
}
