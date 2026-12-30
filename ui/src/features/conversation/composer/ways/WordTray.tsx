import { useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react'
import { ToolbarIcon } from '../../../../components/controls/ToolbarIcon'
import { useI18n } from '../../../../components/localization/i18n'
import type { Shown } from '../../../../domain/conversation/answer-ways'
import { sorted, timesOf, type Turn } from '../../../../domain/conversation/building'
import { messageKey } from '../../../../domain/localization'
import type { WordKind, WordsToBuild } from '../../../../generated/contracts'
import type { Script } from './PickLines'
import { useNarrow, useWholeRows } from './useWholeRows'
import { WordForms, type FormsState } from './WordForms'
import { edgeOf, Tile, TileWord } from './WordTile'

const KINDS: Record<WordKind, string> = {
  phrase: messageKey('Short answers'), doing: messageKey('Doing'), thing: messageKey('Things'), quality: messageKey('How and when'), small: messageKey('Little words'),
}
/** With less room than this there is no place for the names beside the words, and they become tabs. */
const TABS = 540

/** All the words there are, by what they are good for: every kind has rows of its own behind its name, or, where there is
 * little room, a tab. They stay there however often they are used, and one that can be turned to other forms lies there
 * as a pile. Among them is a blank paper, for a word that does not lie there. */
export function WordTray({ words, forms, script, shown, disabled, pulled, onAdd, onPull, onAgain }: {
  words: WordsToBuild
  forms: FormsState
  script: Script
  shown: Shown
  disabled: boolean
  pulled: RefObject<boolean>
  /** Without a word it is the blank paper. */
  onAdd: (word: number | null, turn?: Turn) => void
  onPull: (word: number | null) => (down: ReactPointerEvent<HTMLElement>) => void
  onAgain: () => void
}) {
  const tr = useI18n()
  const tray = useRef<HTMLDivElement>(null)
  const tabs = useNarrow(tray, TABS)
  const kinds = sorted(words)
  const [picked, setPicked] = useState<WordKind | null>(null)
  const open = kinds.find(({ kind }) => kind === picked) ?? kinds[0]
  const hint = tr('Press or drag to add it')
  const walk = (event: KeyboardEvent<HTMLElement>) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!by) return
    event.preventDefault()
    const way = getComputedStyle(event.currentTarget).direction === 'rtl' ? -by : by, next = kinds[(kinds.indexOf(open) + way + kinds.length) % kinds.length]
    setPicked(next.kind)
    event.currentTarget.querySelector<HTMLElement>(`[data-kind="${next.kind}"]`)?.focus()
  }
  const blank = <button type="button" className="tile tile-own tile-blank" data-tile="town" lang={tr.browserLocale} dir="auto" disabled={disabled} title={tr('A name, a place, whatever is missing')} onClick={() => onAdd(null)}><ToolbarIcon name="edit" size={13} /><span>{tr('Your own word')}</span></button>
  const lying = kinds.map(({ kind, words: own }, nth) => <div key={kind} className="build-kind" style={edgeOf(kind)} role={tabs ? 'tabpanel' : 'group'} aria-label={tr(KINDS[kind])}>
    {!tabs && <span className="build-kind-name" aria-hidden="true">{tr(KINDS[kind])}</span>}
    <div className="build-kind-words">
      {own.map(at => {
        const word = words.words[at]
        return <Tile key={at} id={`t${at}`} piled={timesOf(word.forms).length > 0} label={tr('Add {word}', { word: word.text })} hint={hint} disabled={disabled} onTake={() => onAdd(at)} onPull={onPull(at)}>
          <TileWord form={word} joined={word.joined} script={script} shown={shown} disabled={disabled} pulled={pulled} onPull={onPull(at)} more={close => <div className="tile-more">
            <button type="button" className="btn primary" disabled={disabled} onClick={() => { close(); onAdd(at) }}><ToolbarIcon name="plus" size={14} />{tr('Add it')}</button>
            <WordForms word={word} is={null} state={forms} script={script} disabled={disabled} onAgain={onAgain} onTurn={turn => { close(); onAdd(at, turn) }} />
          </div>} />
        </Tile>
      })}
      {(tabs || nth === 0) && blank}
    </div>
  </div>)
  return <div className="build-tray" ref={tray} role="group" aria-label={tr('Words to build with')}>
    {tabs ? <>
      <div className="build-tabs" role="tablist" aria-label={tr('Kinds of words')} onKeyDown={walk}>
        {kinds.map(({ kind }) => <button key={kind} type="button" role="tab" data-kind={kind} style={edgeOf(kind)} aria-selected={kind === open.kind} tabIndex={kind === open.kind ? 0 : -1} onClick={() => setPicked(kind)}>{tr(KINDS[kind])}</button>)}
      </div>
      {/* All of them lie on each other, so that the tray is as high as the highest and nothing moves from tab to tab. */}
      <div className="build-pile">{lying.map((one, nth) => <Shelf key={kinds[nth].kind} away={kinds[nth] !== open} shown={shown}>{one}</Shelf>)}</div>
    </> : <Shelf shown={shown}>{lying}</Shelf>}
  </div>
}

/** Rows of words, of which only whole ones are to be seen. */
function Shelf({ away = false, shown: { meanings, sounds }, children }: { away?: boolean; shown: Shown; children: ReactNode }) {
  const shelf = useRef<HTMLDivElement>(null)
  useWholeRows(shelf, '[data-tile]', { groups: '.build-kind', shown: `${meanings} ${sounds}` })
  return <div className="build-shelf whole-rows" ref={shelf} data-away={away || undefined}>{children}</div>
}
