import { useEffect, useLayoutEffect } from 'react'
import { DEFAULT_APPEARANCE, type SurfacePalette } from '../../generated/contracts'
import { applyMotion } from './motion'
import type { Settings } from '../../types'

/** Apply learner-owned appearance at the app boundary, including portaled overlays. What is
 * on screen may wear a palette of its own; every menu and dialog over it then does as well. */
export function useAppearance(settings: Settings | null, worn?: SurfacePalette) {
  const appearance = settings?.appearance ?? DEFAULT_APPEARANCE
  const theme = settings?.theme ?? 'light'
  useLayoutEffect(() => applyMotion(appearance.motion), [appearance.motion])
  useEffect(() => {
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => { root.dataset.theme = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme }
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [theme])
  const palette = worn ?? appearance.palette
  // Before the page is painted, or it would show for a moment in the last one's colours.
  useLayoutEffect(() => { document.documentElement.dataset.palette = palette }, [palette])
}
