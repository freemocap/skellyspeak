import { createPortal } from 'react-dom'
import { supportsPopover } from './popover-support'
import { useI18n } from '../localization/i18n'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/** A top-layer popover escapes scroll clipping and remains usable by touch/keyboard. It hangs
 * on a sign of its own, or on whatever `trigger` shows, which `label` then names. With `onPress` pressing it does
 * that, and the tip is only for whoever points at it. */
export function InfoTip({ children, label, trigger, onOpenChange, onPress }: { children: ReactNode; label?: string; trigger?: ReactNode; onOpenChange?: (open: boolean) => void; onPress?: () => void }) {
  const tr = useI18n()
  const nativePopover = supportsPopover()
  const [open, setOpen] = useState(false)
  useEffect(() => { onOpenChange?.(open) }, [open, onOpenChange])
  const anchor = useRef<HTMLButtonElement>(null)
  const tip = useRef<HTMLSpanElement>(null)
  const shown = useRef(false)
  const pinned = useRef(false)
  const close = () => { pinned.current = false; setOpen(false) }
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (!anchor.current?.contains(event.target as Node) && !tip.current?.contains(event.target as Node)) close()
    }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') close() }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [open])
  const id = useId()
  useLayoutEffect(() => {
    const element = tip.current!
    if (!open) { if (shown.current && nativePopover) element.hidePopover(); shown.current = false; return }
    const rect = anchor.current!.getBoundingClientRect()
    if (nativePopover) element.showPopover()
    shown.current = true
    const width = element.getBoundingClientRect().width
    element.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`
    const height = element.getBoundingClientRect().height
    element.style.top = `${Math.max(8, rect.bottom + height + 8 > window.innerHeight ? rect.top - height - 4 : rect.bottom + 4)}px`
  }, [open, children])
  const content = <span ref={tip} id={id} className="info-tip-content" role="tooltip" popover={nativePopover ? "manual" : undefined} hidden={!nativePopover && !open}>{children}</span>
  return <span className={trigger ? 'info-tip on-sign' : 'info-tip'} onMouseEnter={() => setOpen(true)} onMouseLeave={() => { if (!pinned.current) setOpen(false) }}>
    <button ref={anchor} type="button" aria-label={label ?? tr("Information")} aria-describedby={open ? id : undefined} aria-expanded={open} onFocus={() => setOpen(true)} onBlur={event => { if (!tip.current?.contains(event.relatedTarget as Node)) close() }} onClick={() => { if (onPress) { close(); onPress(); return } pinned.current = !pinned.current; setOpen(pinned.current) }} onKeyDown={event => { if (event.key === 'Escape') close() }}>{trigger ?? 'ⓘ'}</button>
    {nativePopover || !open ? content : createPortal(content, anchor.current?.closest('dialog[open]') ?? document.body)}
  </span>
}
