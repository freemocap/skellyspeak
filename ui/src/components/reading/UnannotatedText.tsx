import { Fragment, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { SpeechFollowText } from './SpeechFollowText'
import { ReadingTemplateContext, useReadingActions, useReadingScope, type ReadingSelection } from './ReadingContext'
import { languageFor } from '../../platform/ipc/tauri'
import { readingWords, readingPassage } from '../../domain/reading/word-boundaries'
import { WordHoverHelp } from './WordHoverHelp'
import { useMessageUnits, useWordLookedUp } from './looking-up'
import { useWordDecoration } from './word-decoration'

function ReadingWord({ text, selection, whole, start, onKey, more }: { text: string; selection: ReadingSelection; whole: string; start: number } & Pick<Unannotated, 'onKey' | 'more'>) {
  const anchor = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  const [pinned, setPinned] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cancel = useCallback(() => { if (timer.current !== null) clearTimeout(timer.current); timer.current = null }, [])
  const close = useCallback(() => { cancel(); setOpen(false); setPinned(false) }, [cancel])
  useEffect(() => cancel, [cancel])
  useWordLookedUp(whole, open && selection.aid !== 'completions' ? start : null, pinned)
  const enter = () => { cancel(); if (!open) timer.current = setTimeout(() => setOpen(true), 300) }
  const leave = () => { cancel(); if (!pinned) timer.current = setTimeout(close, 200) }
  const toggle = () => { cancel(); if (pinned) close(); else { setPinned(true); setOpen(true) } }
  const rests = { onPointerEnter: (event: PointerEvent) => { if (event.pointerType === 'mouse') enter() }, onPointerLeave: leave }
  const card = open && <WordHoverHelp selection={selection} anchor={anchor} pinned={pinned} onEnter={cancel} onLeave={leave} onClose={close}>{(pinned || onKey) && more?.(close)}</WordHoverHelp>
  // What the key does comes instead of the card.
  if (onKey) return <><span data-speech-source ref={anchor} className="word-on-key" {...rests} onPointerDown={close}>{text}</span>{card}</>
  return <><span data-speech-source ref={anchor} className="reading-word" role="button" tabIndex={0} aria-expanded={open} {...rests}
    onPointerDown={cancel}
    onClick={event => {
      event.stopPropagation()
      const selected = window.getSelection()
      if (selected && !selected.isCollapsed && anchor.current?.contains(selected.anchorNode)) return
      toggle()
    }}
    onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); toggle() } }}>{text}</span>{card}</>
}

interface Unannotated {
  text: string; interactive?: boolean; inline?: boolean
  /** The text that this is a part of. */
  source?: { text: string; start: number }
  /** See TargetText. */
  onKey?: boolean
  more?: (close: () => void) => ReactNode
}

/** Word boundaries add actions without changing the source's inline typography. The same text is drawn once, however
 * often what is around it changes. */
export const UnannotatedText = memo(function UnannotatedText({ text, interactive = true, inline = false, source, onKey, more }: Unannotated) {
  const template = useContext(ReadingTemplateContext)
  const actions = useReadingActions()
  const scope = useReadingScope()
  const locale = scope ? languageFor(scope.language, scope.variety ?? undefined)?.languageTag : undefined
  const parts = useMemo(() => readingWords(text, locale, template).map(part => ({ ...part, selection: scope ? { ...readingPassage(source?.text ?? text, (source?.start ?? 0) + part.start, (source?.start ?? 0) + part.end, locale), scope, ...(template && part.blank ? { aid: 'completions' as const } : {}) } : null })), [text, locale, scope, template, source?.text, source?.start])
  // Whoever draws a part of a text does not know how much there is in all of it.
  const unitCount = useMemo(() => source?.text !== undefined ? 0 : parts.filter(part => part.word || part.blank).length, [source?.text, parts])
  const whole = source?.text ?? text, from = source?.start ?? 0, decorate = useWordDecoration(whole)
  useMessageUnits(whole, unitCount)
  const mayAct = interactive && actions && scope
  // Among other pieces of the same text the voice is followed over all of them.
  const spoken = inline ? undefined : source
  if (!mayAct && !decorate) return <SpeechFollowText text={text} source={spoken}><span data-speech-source className={inline ? undefined : "target-text"} dir={inline ? undefined : "auto"} lang={locale}>{text}</span></SpeechFollowText>
  return <SpeechFollowText text={text} source={spoken}><span className={inline ? undefined : "target-text"} dir={inline ? undefined : "auto"} lang={locale} data-reading-language={scope?.language} data-reading-variety={scope?.variety ?? undefined}>{parts.map(part => {
    const plain: ReactNode = <span data-speech-source key={part.start}>{text.slice(part.start, part.end)}</span>
    if (!part.word && !part.blank) return plain
    const drawn = mayAct ? <ReadingWord key={part.start} text={text.slice(part.start, part.end)} selection={part.selection!} whole={whole} start={from + part.start} onKey={onKey} more={more} /> : plain
    return decorate ? <Fragment key={part.start}>{decorate(drawn, from + part.start, from + part.end)}</Fragment> : drawn
  })}</span></SpeechFollowText>
}, (before, now) => before.text === now.text && before.interactive === now.interactive && before.inline === now.inline
  && before.source?.text === now.source?.text && before.source?.start === now.source?.start && before.onKey === now.onKey && before.more === now.more)
