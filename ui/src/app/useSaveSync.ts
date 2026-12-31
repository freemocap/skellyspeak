import { useEffect, useRef } from 'react'
import { getSyncStatus, onSaveJoined, syncNow } from '../platform/ipc/sync'
import { isTauri } from '../platform/ipc/tauri'
import { useSettingsStore } from '../state/settings/settings'
import { useWorldStore } from '../state/world/world'

const RESUME_PULL_MS = 2 * 60 * 1000

/** Keeps open screens in step when Drive sync merges remote changes, and pulls
 * again when returning to the app after two minutes or more away. */
export function useSaveSync(reloadEvidence: () => void) {
  const reloadRef = useRef(reloadEvidence)
  reloadRef.current = reloadEvidence

  useEffect(() => {
    if (!isTauri) return
    let disposed = false
    let stop: (() => void) | null = null
    let hiddenAt: number | null = null

    void onSaveJoined(() => {
      if (disposed) return
      void useWorldStore.getState().refresh()
      void useSettingsStore.getState().load().catch(() => {})
      reloadRef.current()
    }).then(unlisten => {
      if (disposed) unlisten()
      else stop = unlisten
    }).catch(() => {})

    const triggerIfEnabled = () => {
      void getSyncStatus()
        .then(status => {
          if (!disposed && status.enabled) return syncNow()
        })
        .catch(() => {})
    }

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now()
        triggerIfEnabled()
      } else if (document.visibilityState === 'visible') {
        const away = hiddenAt === null ? 0 : Date.now() - hiddenAt
        hiddenAt = null
        if (away >= RESUME_PULL_MS) triggerIfEnabled()
      }
    }

    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', onVisibility)
      stop?.()
    }
  }, [])
}
