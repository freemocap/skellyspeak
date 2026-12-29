import { useImperativeHandle, useRef, type Ref } from 'react'
import { letGo } from './art/canvas'

export interface CurtainHandle {
  /** Holds on to what a scene shows at this moment. */
  hold: (picture: HTMLCanvasElement) => void
  /** Lets the next one be seen. */
  clear: () => Promise<void>
}

const CLEARS = { duration: 280, easing: 'ease-out', fill: 'both' } as const

/** The last picture of a scene that has gone lies over the next one until that is drawn. Both show the same place from the
 * same spot, so all that anybody sees is that it comes to life. */
export function Curtain({ ref }: { ref: Ref<CurtainHandle> }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useImperativeHandle(ref, () => ({
    hold(picture) {
      const own = canvas.current
      if (!own || picture.width === 0) return
      own.width = picture.width
      own.height = picture.height
      own.getContext('2d')?.drawImage(picture, 0, 0)
      own.hidden = false
    },
    async clear() {
      const own = canvas.current
      if (!own || own.hidden) return
      const fading = own.animate?.([{ opacity: 1 }, { opacity: 0 }], CLEARS)
      await fading?.finished.catch(() => {})
      own.hidden = true
      letGo(own)
      fading?.cancel()
    },
  }), [])
  return <canvas ref={canvas} className="world-curtain" aria-hidden="true" hidden />
}
