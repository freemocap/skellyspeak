import { useI18n } from '../localization/i18n'
import { ToolbarIcon } from './ToolbarIcon'

/** Unfolds what could be said, and folds it up again. */
export function IdeasKey({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const tr = useI18n()
  return <button type="button" className="row-key ideas-key" aria-pressed={open} aria-expanded={open} aria-label={tr('Ideas')} title={tr('You could say')} onClick={onToggle}><ToolbarIcon name="chat" size={16} /><span>{tr('Ideas')}</span></button>
}
