import type { RefObject } from 'react'
import { useOverlayLayer } from '../dialogs/useOverlayLayer'

/** The open card of a word lies over everything else, so that a way back closes it, and nothing under it. */
export function PinnedLayer({ host, onClose }: { host: RefObject<HTMLElement | null>; onClose: () => void }) {
  useOverlayLayer(host, onClose, false)
  return null
}
