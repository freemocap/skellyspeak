import type { KeyboardEvent } from 'react'
import { useI18n } from '../../components/localization/i18n'
import { EDGES } from '../../domain/world/window-place'
import type { VisitWindow } from './useVisitWindow'

const STEP = 32

/** What a window is pulled at: its four sides and four corners. The side towards the village
 * can be reached and moved with the keyboard as well. */
export function WindowGrips({ grab, nudge }: Pick<VisitWindow, 'grab' | 'nudge'>) {
  const tr = useI18n()
  const keys = (event: KeyboardEvent) => {
    const wider = event.key === 'ArrowLeft' || event.key === 'ArrowUp'
    if (!wider && event.key !== 'ArrowRight' && event.key !== 'ArrowDown') return
    event.preventDefault()
    nudge(wider ? STEP : -STEP)
  }
  return <>
    {EDGES.map(edge => <div key={edge} className="window-grip" data-edge={edge} aria-hidden="true" onPointerDown={grab(edge)} />)}
    <div className="window-grip-key" role="separator" aria-orientation="vertical" tabIndex={0} aria-label={tr('Resize the conversation')} onKeyDown={keys} />
  </>
}
