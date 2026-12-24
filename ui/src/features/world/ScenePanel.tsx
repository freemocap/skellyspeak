import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useOverlayLayer } from '../../components/dialogs/useOverlayLayer'
import { useI18n } from '../../components/localization/i18n'
import type { Covered } from './covered'
import { Glyph } from './PixelArt'

/** A menu over the globe or a village: beside the scene where there is room, a tray
 * along the bottom where there is not. The scene stays in view and keeps moving, and the
 * panel says how much of it is hidden so the camera can keep its subject clear. */
export function ScenePanel({ label, picture, heading, footer, shape = 'side', stays = false, onClose, onCover, children }: {
  label: string
  /** Fills the top of the panel from edge to edge. */
  picture?: ReactNode
  heading?: ReactNode
  /** Stays in reach under whatever scrolls. */
  footer?: ReactNode
  shape?: 'side' | 'talk' | 'sheet'
  /** Something to read while doing something else: a press beside it leaves it open. */
  stays?: boolean
  onClose: () => void
  onCover?: (covered: Covered) => void
  children: ReactNode
}) {
  const tr = useI18n()
  const panel = useRef<HTMLElement>(null)
  const cover = useRef(onCover)
  cover.current = onCover
  useOverlayLayer(panel, onClose, !stays)
  useEffect(() => { panel.current?.focus({ preventScroll: true }) }, [])
  useLayoutEffect(() => {
    const element = panel.current
    const scene = element?.parentElement
    if (!element || !scene) return
    const measure = () => {
      const [box, view] = [element.getBoundingClientRect(), scene.getBoundingClientRect()]
      // Behind another page nothing has a size; what was covered still will be after.
      if (view.width === 0) return
      // Standing beside the scene it hides one end of it; along the bottom, the foot.
      const beside = shape !== 'sheet' && box.width < view.width * 0.6
      const onTheLeft = box.left + box.right < view.left + view.right
      cover.current?.({
        left: beside && onTheLeft ? box.right - view.left : 0,
        right: beside && !onTheLeft ? view.right - box.left : 0,
        bottom: beside ? 0 : view.bottom - box.top,
      })
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(element)
    watch.observe(scene)
    return () => watch.disconnect()
  }, [shape])
  return <section ref={panel} className={`world-frame scene-panel ${shape}`} role="dialog" aria-label={label} tabIndex={-1}>
    {picture}
    {heading && <header className="scene-panel-head">{heading}</header>}
    <button type="button" className="world-button icon scene-panel-close" aria-label={tr('Close {value0}', { value0: label })} onClick={onClose}><Glyph name="cross" /></button>
    <div className="scene-panel-body">{children}</div>
    {footer && <footer className="scene-panel-foot">{footer}</footer>}
  </section>
}
