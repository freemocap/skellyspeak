import { useEffect, useState } from 'react'

/** Longer than any face is wide, in pixels of the screen. What is too much of it lies outside at its far end. */
const LONG = 8000

/** How many pixels of the screen one CSS pixel has, also after the window has gone to another screen or was zoomed. */
function usePixelRatio(): number {
  const [ratio, setRatio] = useState(() => window.devicePixelRatio || 1)
  useEffect(() => {
    const screen = window.matchMedia(`(resolution: ${ratio}dppx)`)
    const change = () => setRatio(window.devicePixelRatio || 1)
    screen.addEventListener('change', change)
    return () => screen.removeEventListener('change', change)
  }, [ratio])
  return ratio
}

/** One arrow across the empty face of the recorder, towards the pad. Its line and its head are a single stroke, measured
 * in whole pixels of the screen, so that they meet in the middle and are sharp at every zoom. It points to the right;
 * the styles turn it where the pad is on the left (styles/components/voice.css). */
export function PadArrow() {
  const ratio = usePixelRatio()
  const thick = Math.max(1, Math.round(2 * ratio)), arm = Math.round(7 * ratio), edge = arm + thick
  const tall = thick + 2 * edge, middle = tall / 2, tip = LONG - thick
  return <svg className="voice-arrow" aria-hidden="true" viewBox={`0 0 ${LONG} ${tall}`} preserveAspectRatio="xMaxYMid slice" style={{ height: tall / ratio }}
    fill="none" stroke="currentColor" strokeWidth={thick} strokeLinecap="round" strokeLinejoin="round">
    <path d={`M0 ${middle}H${tip}M${tip - arm} ${middle - arm}L${tip} ${middle}L${tip - arm} ${middle + arm}`} />
  </svg>
}
