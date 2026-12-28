import { useRef, useState } from 'react'
import { useI18n } from '../localization/i18n'
import { SaveSlots } from './SaveSlots'

/** Compact trigger button that opens the save manager in a native modal dialog.
 * Used in Settings and on the startup refusal screen so save switching is always reachable. */
export function SavesDialogButton() {
  const tr = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)

  const show = () => {
    setOpen(true)
    dialog.current?.showModal()
  }
  const close = () => {
    dialog.current?.close()
    setOpen(false)
  }

  return <>
    <button type="button" className="btn" onClick={show}>{tr('Manage saves')}</button>
    <dialog
      ref={dialog}
      className="saves-dialog"
      aria-labelledby="saves-dialog-title"
      onClose={() => setOpen(false)}
      onClick={event => {
        const rect = event.currentTarget.getBoundingClientRect()
        if (
          event.target === event.currentTarget
          && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)
        ) close()
      }}
    >
      <header className="saves-dialog-head one-row">
        <h2 id="saves-dialog-title">{tr('Saves')}</h2>
        <button type="button" className="btn" onClick={close}>{tr('Close')}</button>
      </header>
      {open && <SaveSlots variant="panel" />}
    </dialog>
  </>
}
