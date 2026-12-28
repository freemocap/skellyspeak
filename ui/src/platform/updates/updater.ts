const RELEASES_URL = 'https://github.com/freemocap/skellyspeak/releases/latest'
/// Desktop installs signed updates; Android downloads its package in the browser.
/// iOS updates are delivered by TestFlight or the App Store.

import { invoke, isTauri } from '../ipc/tauri'
import { isNewer } from '../../domain/update/semver'
import { logInfo } from '../diagnostics/log'

export type UpdateChannel = 'install' | 'download' | 'app-store' | 'development'

/// The running build, and how that kind of build is brought up to date.
export interface RunningApp { version: string; channel: UpdateChannel }

interface Common {
  version: string
  currentVersion: string
  channel: UpdateChannel
  notes: string
}

/// Desktop: download, install, then restart.
export interface InstallableUpdate extends Common {
  kind: 'install'
  install: (onProgress?: (downloaded: number, total: number | null) => void) => Promise<void>
}

/// Mobile: download the package in the browser, for the user to install.
export interface DownloadableUpdate extends Common {
  kind: 'download'
  url: string
  open: () => Promise<void>
}

export type UpdateOffer = InstallableUpdate | DownloadableUpdate

/// Every check ends in exactly one of these; none of them is silent.
export type UpdateCheck =
  | UpdateOffer
  | { kind: 'current'; currentVersion: string; channel: UpdateChannel }
  /// Nothing is offered to a test build, which is signed with another key, or where a store does it.
  | { kind: 'unmanaged'; currentVersion: string; channel: 'app-store' | 'development' }

async function getUpdateChannel(): Promise<UpdateChannel> {
  if (!isTauri) throw new Error('Update checks need the desktop or mobile app.')
  const channel = await invoke<string>('get_update_channel')
  if (channel !== 'install' && channel !== 'download' && channel !== 'app-store' && channel !== 'development') {
    throw new Error(`Unknown update channel: ${channel}`)
  }
  return channel
}

interface LatestRelease {
  version: string
  /// The package for this device, or the release’s page if it has none.
  url: string
  notes: string
}

/// A test build carries the number of the version before it.
export const versionName = ({ version, channel }: RunningApp): string => `v${version}${channel === 'development' ? '-dev' : ''}`

export async function runningApp(): Promise<RunningApp> {
  const channel = await getUpdateChannel()
  const { getVersion } = await import('@tauri-apps/api/app')
  return { version: await getVersion(), channel }
}

/// Throws on any failure — an unreachable server is a real problem, and an app
/// that looks current because it never managed to ask is the worst outcome.
export async function checkForUpdate(): Promise<UpdateCheck> {
  const { version: currentVersion, channel } = await runningApp()
  if (channel === 'development' || channel === 'app-store') return { kind: 'unmanaged', currentVersion, channel }
  const offer = channel === 'install' ? await checkDesktop() : await checkMobile(currentVersion)
  return offer ?? { kind: 'current', currentVersion, channel }
}

async function checkDesktop(): Promise<InstallableUpdate | null> {
  const { check } = await import('@tauri-apps/plugin-updater')
  const update = await check()
  if (!update) {
    logInfo('[updater] desktop: already current')
    return null
  }
  logInfo(`[updater] desktop: ${update.currentVersion} -> ${update.version}`)
  return {
    kind: 'install', channel: 'install',
    version: update.version,
    currentVersion: update.currentVersion,
    notes: update.body ?? '',
    install: async (onProgress) => {
      let downloaded = 0
      let total: number | null = null
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') total = event.data.contentLength ?? null
        else if (event.event === 'Progress') {
          downloaded += event.data.chunkLength
          onProgress?.(downloaded, total)
        } else if (event.event === 'Finished') onProgress?.(total ?? downloaded, total)
      })
      logInfo('[updater] desktop: staged, awaiting restart')
    },
  }
}

async function checkMobile(currentVersion: string): Promise<DownloadableUpdate | null> {
  // The core makes this call: connect-src does not let the webview reach
  // api.github.com, and widening it for one call widens it for all of them.
  const latest = await invoke<LatestRelease>('latest_github_release')
  if (!isNewer(latest.version, currentVersion)) {
    logInfo(`[updater] mobile: ${currentVersion} is current (newest ${latest.version})`)
    return null
  }
  logInfo(`[updater] mobile: ${currentVersion} -> ${latest.version} available`)
  return {
    kind: 'download', channel: 'download',
    version: latest.version,
    currentVersion,
    notes: latest.notes,
    url: latest.url,
    open: async () => {
      const { openUrl } = await import('@tauri-apps/plugin-opener')
      await openUrl(latest.url)
    },
  }
}

/// Open the page with everything there is to download in the system browser.
export async function openDownloads(): Promise<void> {
  const { openUrl } = await import('@tauri-apps/plugin-opener')
  await openUrl(RELEASES_URL)
}

/// Restart into the freshly installed version. Desktop only — nothing else
/// stages an update in place.
export async function restartIntoUpdate(): Promise<void> {
  if (await getUpdateChannel() !== 'install') {
    throw new Error('Only desktop builds can restart into an installed update.')
  }
  const { relaunch } = await import('@tauri-apps/plugin-process')
  await relaunch()
}
