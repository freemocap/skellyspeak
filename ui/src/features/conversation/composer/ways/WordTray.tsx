import type { PointerEvent as ReactPointerEvent } from 'react'
import { ToolbarIcon } from '../../../../components/controls/ToolbarIcon'
import { useI18n } from '../../../../components/localization/i18n'
import { sorted, timesOf } from '../../../../domain/conversation/building'
import { messageKey } from '../../../../domain/localization'
import type { WordKind, WordsToBuild } from '../../../../generated/contracts'
import type { Script } from './PickLines'
import { edgeOf, WordFace } from './WordTile'

const KINDS: Record<WordKind, string> = {
  phrase: messageKey('Short answers'), doing: messageKey('Doing'), thing: messageKey('Things'), quality: messageKey('How and when'), small: messageKey('Little words'),
}

/** All the words there are, by what they are good for. They stay there however often they are used, and one that can
 * be turned to other forms lies there as a pile. Among them is a blank paper, for a word that does not lie there. */
export function WordTray({ words, script, meanings, disabled, onAdd, onPull }: {
  words: WordsToBuild
  script: Script
  meanings: boolean
  disabled: boolean
  /** Without a word it is the blank paper. */
  onAdd: (word: number | null) => void
  onPull: (word: number | null) => (down: ReactPointerEvent<HTMLElement>) => void
}) {
  const tr = useI18n()
  // A finger that moves over them scrolls, and presses to take one.
  const pull = (word: number | null) => (event: ReactPointerEvent<HTMLElement>) => { if (event.pointerType !== 'touch') onPull(word)(event) }
  return <div className="build-tray" role="group" aria-label={tr('Words to build with')} dir={script.dir}>
    {sorted(words).map(({ kind, words: own }, nth) => <div key={kind} className="build-kind" data-kind={kind} style={edgeOf(kind)} role="group" aria-label={tr(KINDS[kind])}>
      <span className="build-kind-name" aria-hidden="true" dir="auto">{tr(KINDS[kind])}</span>
      {own.map(at => {
        const word = words.words[at]
        return <button key={at} type="button" className="tile" data-tile={`t${at}`} data-turns={timesOf(word.forms).length > 0 || undefined} disabled={disabled} title={meanings ? undefined : word.meaning}
          onClick={() => onAdd(at)} onPointerDown={pull(at)}><WordFace form={word} script={script} meanings={meanings} joined={word.joined} /></button>
      })}
      {nth === 0 && <button type="button" className="tile tile-own" data-tile="town" lang={tr.browserLocale} dir="auto" disabled={disabled} onClick={() => onAdd(null)} onPointerDown={pull(null)}><ToolbarIcon name="edit" size={14} /><span>{tr('Your own word')}</span></button>}
    </div>)}
  </div>
}
