import { useSyncExternalStore } from 'react'
import { noSpectrum, type SpectrumFeed } from '../../domain/audio/spectrum-feed'

/** Whether there is a picture of what was said, of this recording or of the last one. */
export function useHeard(spectrum: SpectrumFeed | null): boolean {
  const feed = spectrum ?? noSpectrum
  return useSyncExternalStore(feed.subscribe, () => feed.get() !== null)
}
