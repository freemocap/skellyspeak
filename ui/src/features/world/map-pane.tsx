import { useRef, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { ResizeHandle, useStoredSize } from '../../components/layout/ResizeHandle'
import { useI18n } from '../../components/localization/i18n'

/** How much of the window one of them can take. */
const MOST = { width: 0.7, height: 0.8 }

/** What a panel over the map needs so that it can be dragged larger and smaller: by its upper edge, and by the side that
 * is towards the middle of the window. It keeps the size it is left at, each under an `id` of its own, and has the one
 * that its styles give it until then. On a phone it lies across the foot of the window, and only its upper edge moves
 * (styles/features/world/overland.css). */
export function useMapPane<E extends HTMLElement>({ id, inner, least }: {
  id: string
  /** Which of its sides is towards the middle. */
  inner: 'start' | 'end'
  /** Smaller than this there is no use in it, in CSS pixels. */
  least: { width: number; height: number }
}): { pane: { ref: RefObject<E | null>; style: CSSProperties; 'data-wide'?: ''; 'data-tall'?: '' }; grips: ReactNode } {
  const tr = useI18n()
  const ref = useRef<E>(null)
  const [width, setWidth] = useStoredSize(`${id}-width`), [height, setHeight] = useStoredSize(`${id}-height`)
  const box = () => ref.current!.getBoundingClientRect(), label = tr('Resize panel')
  return {
    pane: {
      ref,
      style: { ...(width !== null && { '--panel-width': `${Math.round(width)}px` }), ...(height !== null && { '--panel-height': `${Math.round(height)}px` }) } as CSSProperties,
      ...(width !== null && { 'data-wide': '' }), ...(height !== null && { 'data-tall': '' }),
    },
    grips: <>
      <ResizeHandle className="map-grip" label={label} axis="y" grow={-1} size={height} min={least.height} max={Math.round(innerHeight * MOST.height)} squeezed measure={() => box().height} onResize={setHeight} />
      <ResizeHandle className={inner === 'end' ? 'map-grip at-end' : 'map-grip at-start'} label={label} axis="x" grow={inner === 'end' ? 1 : -1} size={width} min={least.width} max={Math.round(innerWidth * MOST.width)} squeezed measure={() => box().width} onResize={setWidth} />
    </>,
  }
}
