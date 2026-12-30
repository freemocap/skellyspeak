import { useRef, useState, type KeyboardEvent } from 'react'
import { ToolbarIcon } from '../../../../components/controls/ToolbarIcon'
import { useI18n } from '../../../../components/localization/i18n'
import { around, finished, pauseAfter, says, shown as formOf, spoken, timesOf, turned, type Placed, type Turn } from '../../../../domain/conversation/building'
import type { LineIdea, WordsToBuild } from '../../../../generated/contracts'
import { playEffect } from '../../../../platform/audio/world/world-sound'
import { useUiDirection } from '../../../../components/localization/useUiDirection'
import type { Shown } from '../../../../domain/conversation/answer-ways'
import { SendPad } from './AnswerPanel'
import type { Script } from './PickLines'
import { useCarry } from './useCarry'
import { useGlide } from './useGlide'
import { WordForms, type FormsState } from './WordForms'
import { edgeOf, Grip, Tile, TileWord } from './WordTile'
import { WordTray } from './WordTray'

/** The line with this word at this place, or without it. */
function put(line: readonly Placed[], one: Placed, to: number | null): readonly Placed[] {
  const others = line.filter(({ key }) => key !== one.key)
  const next = to === null ? others : [...others.slice(0, to), one, ...others.slice(to)]
  return next.length === line.length && next.every((other, at) => other === line[at]) ? line : next
}

/** A line made out of words. Every one of them is a word as it is anywhere else, which opens and shows its meaning, its
 * sound and its forms. By its grip it goes into the line, along it and out of it. Any line can be sent: whoever hears
 * it decides whether they understand. */
export function BuildLine({ words, goal, forms, script, shown, disabled, onDropGoal, onAgain, onSend }: {
  words: WordsToBuild
  /** What somebody wants to say, in their own language, for as long as they are looking for the words. */
  goal: LineIdea | null
  forms: FormsState
  script: Script
  shown: Shown
  disabled: boolean
  onDropGoal: () => void
  /** Asks for the forms once more. */
  onAgain: () => void
  onSend: (text: string) => void
}) {
  const tr = useI18n()
  const direction = useUiDirection()
  const [line, setLine] = useState<readonly Placed[]>([])
  const [asks, setAsks] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  const row = useRef<HTMLDivElement>(null)
  const count = useRef(0)
  const glide = useGlide(area)
  const { held, carry, pulled } = useCarry({
    area, row, rtl: script.dir === 'rtl', disabled,
    onOver: (placed, to) => glide(() => setLine(now => put(now, now.find(({ key }) => key === placed.key) ?? placed, to))),
    onEnd: () => playEffect({ kind: 'tile' }),
  })
  const lay = (word: number | null, turn: Turn | null = null): Placed => ({ key: `w${count.current += 1}`, word, turn, flowing: false, own: '' })
  const wordOf = ({ word }: Placed) => word === null ? null : words.words[word]
  const reached = goal !== null && says(words, line, goal)
  const [before, after] = around(words, asks)

  const add = (word: number | null, turn?: Turn) => {
    if (pulled.current) return
    const placed = lay(word, turn)
    glide(() => setLine([...line, placed]))
    playEffect({ kind: 'tile' })
  }
  const change = (key: string, more: Partial<Placed>) => glide(() => setLine(line.map(one => one.key === key ? { ...one, ...more } : one)))
  const takeOut = (key: string) => {
    if (pulled.current) return
    glide(() => setLine(line.filter(one => one.key !== key)))
    playEffect({ kind: 'turn' })
  }
  const step = (placed: Placed) => (event: KeyboardEvent<HTMLElement>) => {
    // What is pressed in the open card, or written on a paper of one's own, moves nothing.
    if (event.target instanceof HTMLInputElement || (event.target as Element).closest('.saved-word-help')) return
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      const next = [...row.current!.querySelectorAll<HTMLElement>('[data-tile]')].filter(node => node.dataset.tile !== placed.key)
      takeOut(placed.key); next.at(Math.max(0, line.indexOf(placed) - 1))?.querySelector<HTMLElement>('.tile-grip')?.focus()
      return
    }
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!by) return
    event.preventDefault()
    const to = line.indexOf(placed) + (script.dir === 'rtl' ? -by : by)
    if (to >= 0 && to < line.length) glide(() => setLine(put(line, placed, to)))
  }

  const hint = tr('Drag to move. Press to take out.')
  return <div className="build" ref={area} data-explained={shown.meanings || shown.sounds || undefined}>
    <div className="build-line" role="group" aria-label={tr('Your line')}>
      {goal && <p className="build-goal" data-reached={reached || undefined} dir="auto" lang={tr.browserLocale}>
        {reached && <ToolbarIcon name="check" size={14} />}<span>{goal.meaning}</span>
        <button type="button" aria-label={tr('Say something else')} title={tr('Say something else')} onClick={onDropGoal}><ToolbarIcon name="close" size={12} /></button></p>}
      <div className="build-words" ref={row} dir={line.length > 0 ? script.dir : direction}>
        {line.length === 0 && <><span className="build-empty">{tr('Press or drag words here')}</span>
          <span className="tile build-room" aria-hidden="true"><TileWord form={words.words[0]} script={script} shown={shown} disabled pulled={pulled} onPull={() => {}} more={() => null} /></span></>}
        {line.length > 0 && before && <span className="build-mark" aria-hidden="true">{before}</span>}
        {line.map((placed, at) => {
          const form = formOf(words, placed), word = wordOf(placed), pause = pauseAfter(words, line, at)
          const paper = { id: placed.key, from: `t${placed.word ?? 'own'}`, held: held?.placed.key === placed.key, hint, disabled, onTake: () => takeOut(placed.key), onPull: carry(() => placed), onKeyDown: step(placed) }
          return [<span key={placed.key} className="placed" data-joined={word?.joined || undefined}>{word
            ? <Tile {...paper} label={tr('Take {word} out', { word: form.text })} style={edgeOf(word.kind)} piled={timesOf(word.forms).length > 0}>
              <TileWord key={form.text} form={form} joined={word.joined} script={script} shown={shown} disabled={disabled} pulled={pulled} onPull={paper.onPull} more={close => <div className="tile-more">
                <WordForms word={word} is={turned(words, placed)} state={forms} script={script} disabled={disabled} onAgain={onAgain} onTurn={turn => { close(); change(placed.key, { turn }); playEffect({ kind: 'turn' }) }} />
                <button type="button" className="btn" disabled={disabled} onClick={() => { close(); takeOut(placed.key) }}><ToolbarIcon name="close" size={13} />{tr('Take it out')}</button>
              </div>} />
            </Tile>
            : <Tile {...paper} className="tile tile-own" label={tr('Take {word} out', { word: placed.own.trim() || tr('Your own word') })}>
              <input className="tile-write" value={placed.own} autoFocus maxLength={60} disabled={disabled} style={{ inlineSize: `${Math.max(5, placed.own.length + 1)}ch` }} aria-label={tr('A word of your own')} placeholder="…" lang={script.lang} dir="auto" autoCorrect="off" spellCheck={false} enterKeyHint="done"
                onChange={event => change(placed.key, { own: event.target.value })} onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur() }} />
            </Tile>}</span>, pause !== null && <button key={`${placed.key} pause`} type="button" className="build-pause" aria-pressed={pause} aria-label={tr('A short pause')} title={tr('A short pause')} disabled={disabled}
            onClick={() => change(placed.key, { flowing: pause })}>{words.marks.pause}</button>]
        })}
        {line.length > 0 && <button type="button" className="tile build-end" role="switch" aria-checked={asks} aria-label={tr('You ask something')} title={asks ? tr('You ask something') : tr('You say something')} disabled={disabled}
          onClick={() => { setAsks(!asks); playEffect({ kind: 'turn' }) }}><span className="tile-face" key={String(asks)} data-turned="">{after || '–'}</span></button>}
      </div>
    </div>
    <SendPad label={tr('Send this line')} disabled={disabled || !finished(line)} onPress={() => onSend(spoken(words, line, asks, script.lang))} />
    <WordTray words={words} forms={forms} script={script} shown={shown} disabled={disabled} pulled={pulled} onAdd={add} onPull={word => carry(() => lay(word))} onAgain={onAgain} />
    {held && <span className="tile tile-held" aria-hidden="true" dir={direction} style={{ ...edgeOf(wordOf(held.placed)?.kind ?? 'small'), left: held.left, top: held.top }}><span className="tile-grip"><Grip /></span><span className="tile-word answer-text" lang={script.lang}>{formOf(words, held.placed).text}</span></span>}
  </div>
}
