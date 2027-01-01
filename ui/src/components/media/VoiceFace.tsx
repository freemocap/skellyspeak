import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ToolbarIcon } from '../controls/ToolbarIcon'
import { useI18n } from '../localization/i18n'

/** Where the picture of what is said stands, and what lies over it while a recording goes on: how long it has been,
 * the way to throw it away, and a word about a microphone that hears nothing. */
export function VoiceFace({ recording, quiet, title, onDiscard, children }: {
  recording: boolean
  /** Nothing has been heard for a while. */
  quiet: boolean
  title?: string
  onDiscard?: () => void
  children: ReactNode
}) {
  const tr = useI18n()
  const seconds = Math.floor(useElapsed(recording))
  return <div className="voice-face" title={title}>
    {children}
    {/* Whoever owns the recorder announces it, so the band is for sight only. */}
    {recording && quiet && <div className="voice-face-notice" aria-hidden="true">{tr('No sound: check mute, or move closer')}</div>}
    {recording && <>
      <span className="voice-chip"><span className="voice-dot" aria-hidden="true" />{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
      {onDiscard && <button type="button" className="voice-discard-recording" onClick={onDiscard}
        aria-label={tr('Discard recording')} title={tr('Discard recording without transcribing')}><ToolbarIcon name="trash" size={15} /></button>}
    </>}
  </div>
}

/** Seconds since recording began, for the chip in the stream. */
function useElapsed(running: boolean): number {
  const [elapsed, setElapsed] = useState(0)
  const began = useRef(0)
  useEffect(() => {
    if (!running) return
    began.current = performance.now()
    setElapsed(0)
    const timer = setInterval(() => setElapsed((performance.now() - began.current) / 1000), 250)
    return () => clearInterval(timer)
  }, [running])
  return elapsed
}
