import { createContext, useContext, useRef, type CSSProperties, type ReactNode } from 'react'
import { ResizeHandle, useStoredSize } from './ResizeHandle'

/** How much of the window's height one of them can take. */
const MOST = 0.8
/** Whether heights are kept on this device. An example in the documentation keeps nothing. */
export const HeightsKept = createContext(true)

/** A panel at the foot of something, which can be dragged higher and lower at its top edge and keeps that height, each
 * under an `id` of its own. Until somebody has done that it is as high as its styles make it. What is in it fills it, and
 * where there is no room for all of it, it has less (styles/components/panels.css). */
export function Resizable({ id, label, min, className, children }: {
  id: string
  label: string
  /** Lower than this there is no use in it, in CSS pixels. */
  min: number
  className?: string
  children: ReactNode
}) {
  const [height, setHeight] = useStoredSize(useContext(HeightsKept) ? id : null)
  const panel = useRef<HTMLDivElement>(null)
  return <div ref={panel} className={className ? `resizable ${className}` : 'resizable'} data-sized={height === null ? undefined : ''}
    style={height === null ? undefined : { '--panel-height': `${Math.round(height)}px` } as CSSProperties}>
    <ResizeHandle className="resizable-grip" label={label} axis="y" grow={-1} size={height} min={min} max={Math.round(innerHeight * MOST)} squeezed
      measure={() => panel.current!.getBoundingClientRect().height} onResize={setHeight} />
    {children}
  </div>
}
