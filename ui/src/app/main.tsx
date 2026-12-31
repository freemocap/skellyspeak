import '../platform/compat/safari15'
import { loadLocale, t } from '../domain/localization'
import { reportDiagnosticBridgeFailure, reportFault, reportUnhandledError } from '../platform/diagnostics/faults'
import { installDiagnosticCapture, logDiagnostic, logInfo } from '../platform/diagnostics/log'
import { guardDevelopmentMeasures } from '../platform/diagnostics/development-measures'
import { installInterfaceResources, noteAppMounted } from '../platform/diagnostics/interface-resources'
import ReactDOM from 'react-dom/client'
import App from './App'
import { CrashBoundary } from './CrashBoundary'
import { isTauri, invoke, loadLanguages } from '../platform/ipc/tauri'
import type { AppError, StartupState } from '../generated/contracts'
import { useCredentialCleanup } from '../features/startup/CredentialCleanup'
import { StartupRefusal } from '../features/startup/StartupRefusal'
import '../styles/index.css'
import { installNativePlaybackLifecycle, installPlaybackLifecycle } from '../platform/audio/playback-lifecycle'
import { currentWindowLabel } from '../platform/ipc/window'
import { currentWorkspace } from '../platform/ipc/workspace'
import { initStores } from '../state/init'
import { useNavigationStore } from '../state/navigation/navigation'
import { useOnboardingStore } from '../state/settings/onboarding'
import { useSettingsStore } from '../state/settings/settings'

installDiagnosticCapture()
if (isTauri) installInterfaceResources()
// React's development build keeps a props diff for every render; see the module.
if (import.meta.env.DEV) guardDevelopmentMeasures()
window.addEventListener('diagnostic-bridge-failed', reportDiagnosticBridgeFailure)
window.addEventListener('unhandled-ui-error', reportUnhandledError)
// The web lifecycle covers focus, visibility and pagehide. Only the native
// window events cover a desktop suspend or close, so both are installed; the
// unlisten they return lasts as long as the process does.
const playback = installPlaybackLifecycle()
if (isTauri) {
  void installNativePlaybackLifecycle(playback)
    .catch((error: unknown) => reportFault('Installing native playback lifecycle', error))
}

// The popped-out observability window runs the same bundle as the main one
// and is told apart by its WINDOW LABEL (set by the Rust dev command). Routing on the
// label rather than a URL query avoids putting '?' inside the PathBuf that
// WebviewUrl::App wants.
const DEV_WINDOW_LABEL = 'ai'

async function isDevWindow(): Promise<boolean> {
  return await currentWindowLabel() === DEV_WINDOW_LABEL
}

async function mount(dev: boolean) {
  const Shown = dev ? (await import('./windows/DevWindow')).default : App
  noteAppMounted()
  logInfo('[app] mounted')
  const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement)
  root.render(<CrashBoundary><Shown /></CrashBoundary>)
}

/// A refused workspace has no store, so the shell cannot mount. The reason and
/// the reset are all this screen can offer, and they are enough to recover.
function mountRefusal(error: AppError) {
  const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement)
  root.render(<StartupRefusal error={error} />)
}

// The language registry comes from Rust and every picker needs it
// synchronously, so it is fetched before the first render. Outside Tauri
// there is no backend at all — App renders its "run via tauri dev" notice.
async function start() {
  const dev = await isDevWindow()
  if (isTauri && !dev) {
    const startup = await invoke<StartupState>('get_startup_state')
    if (startup.refusal) { mountRefusal(startup.refusal); return }
    // A reset that could not finish clearing is reported rather than discarded.
    if (startup.cleanup) reportFault('Finishing the factory reset', new Error(startup.cleanup.message))
    useCredentialCleanup.setState({ error: startup.credentialCleanup })
    await loadLanguages()
    // The first picture is in the learner's language, the only one that is read. That is known by now, except of somebody new.
    await Promise.all([initStores(), currentWorkspace().then(({ learner }) => loadLocale(learner.preferences.interfaceLocale))])
    const { preferences } = useOnboardingStore.getState()
    await loadLocale(preferences?.onboardingRequired ? preferences.interfaceLocale : useSettingsStore.getState().settings?.interface_locale)
    useNavigationStore.getState().arrive()
  }
  if (isTauri && dev) await loadLanguages()
  await mount(dev)
}
void start().catch(async (error: unknown) => {
  await logDiagnostic('startup', error)
  const message = error instanceof Error ? error.message
    : typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : String(error)
  ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
    <div className="not-tauri" role="alert">
      <p>{t('english', 'Could not open SkellySpeak: {message}', { message })}</p>
      <button className="btn" onClick={() => window.location.reload()}>{t('english', 'Retry startup')}</button>
    </div>
  )
})
