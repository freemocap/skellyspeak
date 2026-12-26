import type { CSSProperties } from 'react'
import type { WordForm, WordKind } from '../../../../generated/contracts'
import type { Script } from './PickLines'

const EDGES: Record<WordKind, string> = {
  doing: 'var(--word-doing)', thing: 'var(--word-thing)', quality: 'var(--word-quality)', small: 'var(--word-small)', phrase: 'var(--word-phrase)',
}
/** The color that says what a word is good for. */
export const edgeOf = (kind: WordKind) => ({ '--word': EDGES[kind] }) as CSSProperties

/** What stands on a piece of paper: a word, how it is read, and what it means as far as that is shown. */
export function WordFace({ form: { text, romanized, meaning }, script, meanings, joined = false }: { form: WordForm; script: Script; meanings: boolean; joined?: boolean }) {
  return <>
    <span className="answer-text" lang={script.lang} dir={script.dir}>{text}{joined && <span className="tile-joint" aria-hidden="true">‑</span>}</span>
    {script.latin && romanized && <small className="answer-latin" dir="ltr">{romanized}</small>}
    {meanings && meaning && <small className="tile-meaning" dir="auto">{meaning}</small>}
  </>
}
