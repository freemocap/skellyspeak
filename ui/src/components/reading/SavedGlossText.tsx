import { ReadingTemplateContext, useReadingScope } from './ReadingContext'
import { languageFor } from '../../platform/ipc/tauri'
import { sentenceBlanks } from '../../domain/reading/sentence-blanks'
import { createPortal } from 'react-dom'
import { positionWordHelp, wordHelpLayer } from './word-help-layer'
import { GlossHelpParts } from './GlossHelpParts'
import { WordHelpContent } from './WordHelpContent'
import { useMessageUnits, useWordLookedUp } from './looking-up'
import { PinnedLayer } from './PinnedLayer'
import { UnannotatedText } from './UnannotatedText'
import { SpeechFollowText } from './SpeechFollowText'
import { useWordDecoration } from './word-decoration'
import { useI18n } from '../localization/i18n'
import { useUiDirection } from '../localization/useUiDirection'
import { useReadingPreferences } from './ReadingPreferences'
import { glossDisplayGroups } from '../../domain/reading/gloss-display'
import { Fragment, memo, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { TextPart } from '../../domain/reading/text-part'
import type { GlossSegment } from '../../generated/contracts'

/** How long a pointer rests on a word before it gets a glance at what that means. */
const GLANCE_MS = 320

/** Saved UTF-16 anchors select exact source occurrences; reading never requests analysis.
 * `more` is what else can be done with a word, in its open card, and gets what closes that. With `glance` the pointer
 * only gets the meaning, after a moment, and can still press whatever lies under it. `part` and `onKey` are those of TargetText. */
export const SavedGlossText = memo(function SavedGlossText({ text, part: shown, segments, afterSegment, decorateSegment, interactive = true, onKey = false, showAids = true, revealAids = false, showSound, graphTarget, more, glance = false }: { part?: TextPart; onKey?: boolean; more?: (close: () => void) => ReactNode; glance?: boolean; graphTarget?: Record<string, string>; showSound?: boolean; revealAids?: boolean; showAids?: boolean; interactive?: boolean; text: string; segments: GlossSegment[]; afterSegment?: (start: number, end: number) => ReactNode; decorateSegment?: (node: ReactNode, start: number, end: number) => ReactNode }) {
  const tr = useI18n()
  const uiDirection = useUiDirection()
  const scope = useReadingScope()
  const { autoTranslate, alwaysRomanize, alwaysPronunciation, supportsRomanization } = useReadingPreferences()
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set())
  const [hovered, setHovered] = useState<number | null>(null)
  const hoveredWord = useRef<HTMLElement | null>(null)
  const helper = useRef<HTMLSpanElement>(null)
  const helperId = useId()
  const layer = wordHelpLayer(hoveredWord.current)
  // There is no key within a key, so the card lies beside this one.
  const renderHelp = (node: ReactNode) => layer.popover && !onKey ? node : createPortal(node, layer.host)
  const hoverExit = useRef<ReturnType<typeof setTimeout> | null>(null)
  const keepHover = () => { if (hoverExit.current !== null) clearTimeout(hoverExit.current); hoverExit.current = null }
  const leaveHover = () => { keepHover(); if (glance) setHovered(null); else hoverExit.current = setTimeout(() => setHovered(null), 200) }
  useEffect(() => () => { if (hoverExit.current !== null) clearTimeout(hoverExit.current) }, [])
  // Both hosts of this text — the reply tray and the message stream — scroll and
  // clip their own box, so a helper anchored inside one of them is cut off at its
  // edge. Desktop uses the top layer; touch uses an unclipped portal to avoid
  // the device's top-layer scaling bug. Both stay beside the source word.
  useLayoutEffect(() => {
    const element = helper.current
    const word = hoveredWord.current
    if (!element || !word) return
    if (element.hasAttribute('popover')) element.showPopover()
    const position = () => positionWordHelp(element, word)
    position()
    const observer = new ResizeObserver(position); observer.observe(element)
    window.visualViewport?.addEventListener('resize', position)
    window.visualViewport?.addEventListener('scroll', position)
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    const dismiss = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key !== 'Escape' : word.contains(event.target as Node) || element.contains(event.target as Node)) return
      setRevealed(new Set()); setHovered(null)
      if (event instanceof KeyboardEvent) word.focus()
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', dismiss)
    return () => {
      observer.disconnect()
      window.visualViewport?.removeEventListener('resize', position)
      window.visualViewport?.removeEventListener('scroll', position)
      window.removeEventListener('resize', position); window.removeEventListener('scroll', position, true)
      document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', dismiss)
      if (element.isConnected && element.hasAttribute('popover')) element.hidePopover()
    }
  }, [hovered, revealed, autoTranslate, alwaysRomanize, alwaysPronunciation, showAids])
  useEffect(() => { setRevealed(new Set()); setHovered(null) }, [text])
  const [pressed] = revealed
  useWordLookedUp(text, pressed ?? hovered, pressed !== undefined)
  const decorate = useWordDecoration(text)
  const pieces = []
  const from = shown?.start ?? 0, to = shown?.end ?? text.length
  let cursor = from
  const template = useContext(ReadingTemplateContext)
  const blanks = sentenceBlanks(text, template)
  const wordSegments = segments.filter(segment => !blanks.some(blank => segment.start < blank.end && segment.end > blank.start))
  const groups = glossDisplayGroups(text, wordSegments).filter(group => group.start >= from && group.end <= to)
  useMessageUnits(text, shown ? 0 : groups.length)
  for (const segment of groups) {
    const annotations = segment.parts.filter(part => part.kind === 'gloss' && part.gloss !== null)
    // Under the word, a clitic group reads as one word: its sounds run together
    // ("al-" + "aklah" → "al-aklah") and its meanings read as a phrase. The
    // per-part values stay in the helper, where there is room.
    const phrase = (field: 'gloss' | 'romanization' | 'pronunciation') => annotations.map(part => field === 'pronunciation' && part.romanization ? undefined : part[field]).filter(Boolean).join(field === 'gloss' ? ' ' : '')
    const joined = (field: 'gloss' | 'romanization' | 'pronunciation', className: string) => {
      const value = phrase(field)
      return value ? <span className={className} dir="auto" data-gloss-start={segment.start} data-gloss-end={segment.end} {...graphTarget}>{value}</span> : null
    }
    if (segment.start > cursor) pieces.push(<Fragment key={`gap-${cursor}`}><UnannotatedText inline source={{ text, start: cursor }} text={text.slice(cursor, segment.start)} interactive={interactive} onKey={onKey} more={more} /></Fragment>)
    const source = text.slice(segment.start, segment.end)
    const open = revealed.has(segment.start)
    const hovering = hovered === segment.start && !open
    const close = () => { setRevealed(new Set()); setHovered(null) }
    const toggle = () => {
      keepHover(); setHovered(null)
      setRevealed(previous => {
      return previous.has(segment.start) ? new Set<number>() : new Set([segment.start])
    })
    }
    const piece = interactive && annotations.length > 0
      ? <span className="wu saved-word" key={segment.start} data-source-start={segment.start} data-source-end={segment.end} onPointerEnter={event => { keepHover(); if (event.pointerType === 'mouse' && revealed.size === 0) { hoveredWord.current = event.currentTarget; if (glance || onKey) hoverExit.current = setTimeout(() => setHovered(segment.start), GLANCE_MS); else setHovered(segment.start) } }} onPointerLeave={leaveHover}>
          {onKey ? <span data-speech-source className="word-on-key" onPointerDown={() => { keepHover(); setHovered(null) }}>{source}</span> : <span data-speech-source className={`reading-word${open ? ' revealed' : ''}`} role="button" tabIndex={0} aria-expanded={open} aria-controls={open || hovering ? helperId : undefined}
            onClick={event => { event.stopPropagation(); hoveredWord.current = event.currentTarget; toggle() }}
            onDoubleClick={event => event.stopPropagation()}
            onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); hoveredWord.current = event.currentTarget; toggle() } }}>
            {source}
          </span>}
          {(open || hovering) && renderHelp(<span id={helperId} ref={helper} className={`saved-word-help${segment.parts.length > 1 ? ' gloss-fragments' : ''}`} data-glance={glance && !open ? '' : undefined} dir={uiDirection} popover={layer.popover ? "manual" : undefined} data-word-help-layer={!layer.popover ? "portal" : undefined}
            role="group" aria-label={tr("Word help")} {...graphTarget}
            onPointerEnter={keepHover} onPointerLeave={leaveHover}
            onClick={event => event.stopPropagation()}>
            {open && <PinnedLayer host={helper} onClose={() => { setRevealed(new Set()); setHovered(null); hoveredWord.current?.focus() }} />}
            {glance && !open ? <GlossHelpParts text={text} parts={annotations} />
              : <WordHelpContent text={text} start={segment.start} end={segment.end} parts={annotations} onClose={close}>{(open || onKey) && more?.(close)}</WordHelpContent>}
          </span>)}
          {showAids && (revealAids || autoTranslate) && joined('gloss', 'wg')}
          {(showSound ?? (showAids && (revealAids || alwaysRomanize))) && supportsRomanization && joined('romanization', 'wroman')}
          {(showSound ?? (showAids && (revealAids || alwaysPronunciation))) && joined('pronunciation', 'wpronunciation')}
        </span>
      : <UnannotatedText inline source={{ text, start: segment.start }} key={segment.start} text={source} interactive={interactive} onKey={onKey} more={more} />
    // Words without a note are decorated where they are drawn.
    const marked = decorate && interactive && annotations.length > 0 ? <Fragment key={segment.start}>{decorate(piece, segment.start, segment.end)}</Fragment> : piece
    pieces.push(decorateSegment ? <Fragment key={segment.start}>{decorateSegment(marked, segment.start, segment.end)}</Fragment> : marked)
    if (afterSegment) pieces.push(<Fragment key={`credit-${segment.start}`}>{afterSegment(cursor, segment.end)}</Fragment>)
    cursor = segment.end
  }
  if (cursor < to) pieces.push(<Fragment key={`gap-${cursor}`}><UnannotatedText inline source={{ text, start: cursor }} text={text.slice(cursor, to)} interactive={interactive} onKey={onKey} more={more} /></Fragment>)
  if (afterSegment && cursor < to) pieces.push(<Fragment key="credit-tail">{afterSegment(cursor, to)}</Fragment>)
  // Its letters are those of its language, as in text without notes.
  return <SpeechFollowText text={text.slice(from, to)} source={shown && { text, start: from }}><span className="w preserve-space" dir="auto" lang={scope ? languageFor(scope.language, scope.variety ?? undefined)?.languageTag : undefined}>{pieces}</span></SpeechFollowText>
})
