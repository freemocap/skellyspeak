import { useMemo, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react'
import { useUiDirection } from '../../../../components/localization/useUiDirection'
import { SavedGlossText } from '../../../../components/reading/SavedGlossText'
import type { Shown } from '../../../../domain/conversation/answer-ways'
import type { WordForm, WordKind } from '../../../../generated/contracts'
import type { Script } from './PickLines'

const EDGES: Record<WordKind, string> = {
  doing: 'var(--word-doing)', thing: 'var(--word-thing)', quality: 'var(--word-quality)', small: 'var(--word-small)', phrase: 'var(--word-phrase)',
}
/** The color that says what a word is good for. */
export const edgeOf = (kind: WordKind) => ({ '--word': EDGES[kind] }) as CSSProperties

const DOTS = [2.5, 7, 11.5].flatMap(y => [2.5, 6.5].map(x => [x, y] as const))
/** Where a word is taken hold of, as in any list that can be put in order. */
export const Grip = () => <svg className="grip-dots" viewBox="0 0 9 14" width="9" height="14" aria-hidden="true">{DOTS.map(([x, y]) => <circle key={`${x} ${y}`} cx={x} cy={y} r="1.25" />)}</svg>

/** A piece of paper by its grip, whatever is on it: pressed it goes to the other place, and pulled it goes along. It is
 * a thing of the interface, with its grip on the same side whichever way the words on it run. */
export function Tile({ id, from, className = 'tile', style, held = false, piled = false, label, hint, disabled, onTake, onPull, onKeyDown, children }: {
  id: string
  /** The tile that it comes from, if it was not there before. */
  from?: string
  className?: string
  style?: CSSProperties
  held?: boolean
  /** There are other forms under this one. */
  piled?: boolean
  label: string
  hint: string
  disabled: boolean
  onTake: () => void
  onPull: (down: ReactPointerEvent<HTMLElement>) => void
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void
  children: ReactNode
}) {
  const direction = useUiDirection()
  return <span className={className} dir={direction} data-tile={id} data-from={from} data-turns={piled || undefined} data-held={held ? '' : undefined} style={style} onKeyDown={onKeyDown}>
    <button type="button" className="tile-grip" aria-label={label} title={hint} disabled={disabled} onClick={onTake} onPointerDown={onPull}><Grip /></button>
    {children}
  </span>
}

/** A word on such a paper. It is the same word as in a message: pressed, it opens and says more about itself. */
export function TileWord({ form: { text, romanized, meaning }, joined = false, script, shown, disabled, pulled, onPull, more }: {
  form: WordForm
  joined?: boolean
  script: Script
  shown: Shown
  disabled: boolean
  /** Whether the press that just ended was a pull. */
  pulled: RefObject<boolean>
  onPull: (down: ReactPointerEvent<HTMLElement>) => void
  more: (close: () => void) => ReactNode
}) {
  const segments = useMemo(() => [{ start: 0, end: text.length, kind: 'gloss' as const, gloss: meaning, ...(romanized ? { romanization: romanized } : {}) }], [text, meaning, romanized])
  return <span className="tile-word" lang={script.lang}
    // A mouse can pull at the word itself as well. A finger there scrolls.
    onPointerDown={event => { if (event.pointerType === 'mouse' && !disabled) onPull(event) }} onClickCapture={event => { if (pulled.current) event.stopPropagation() }}>
    <SavedGlossText text={text} segments={segments} glance revealAids={shown.meanings} showAids={shown.meanings} showSound={shown.sounds} more={more} />
    {joined && <span className="tile-joint" aria-hidden="true">‑</span>}
  </span>
}
