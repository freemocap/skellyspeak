import type { ReactNode } from 'react'
import { useI18n } from '../../components/localization/i18n'
import { Glyph } from './PixelArt'

/** Something that did not work, laid over the scene: tried again, or read and put away. */
export function Trouble({ onRetry, onDismiss, children }: { onRetry?: () => void; onDismiss?: () => void; children: ReactNode }) {
  const tr = useI18n()
  return <div className="world-alert world-frame" role="alert">
    <p>{children}</p>
    {onDismiss && <button type="button" className="world-button icon" aria-label={tr('Dismiss')} onClick={onDismiss}><Glyph name="cross" /></button>}
    {onRetry && <button type="button" className="world-button" onClick={onRetry}>{tr('Try again')}</button>}
  </div>
}
