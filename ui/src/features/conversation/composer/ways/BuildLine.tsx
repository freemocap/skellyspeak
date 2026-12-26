import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ToolbarIcon } from '../../../../components/controls/ToolbarIcon'
import { useI18n } from '../../../../components/localization/i18n'
import { around, finished, pauseAfter, possible, says, shown, spoken, timesOf, type Placed } from '../../../../domain/conversation/building'
import type { LineIdea, WordsToBuild } from '../../../../generated/contracts'
import { playEffect } from '../../../../platform/audio/world/world-sound'
import { SendPad } from './AnswerPanel'
import type { Script } from './PickLines'
import { useCarry } from './useCarry'
import { useGlide } from './useGlide'
import { OwnWord, WordForms, type FormsState } from './WordForms'
import { edgeOf, WordFace } from './WordTile'
import { WordTray } from './WordTray'

/** The line with this word at this place, or without it. */
function put(line: readonly Placed[], one: Placed, to: number | null): readonly Placed[] {
  const others = line.filter(({ key }) => key !== one.key)
  const next = to === null ? others : [...others.slice(0, to), one, ...others.slice(to)]
  return next.length === line.length && next.every((other, at) => other === line[at]) ? line : next
}

/** A line made out of words. Pressing one puts it at the end, and then its forms lie right under the line: one press
 * turns it. Any word in the line can be chosen, turned, pulled to another place and taken out again. Any line can be
 * sent: whoever hears it decides whether they understand. */
export function BuildLine({ words, forms, script, meanings, disabled, pay = null, onAgain, onSend }: {
  words: WordsToBuild
  forms: FormsState
  script: Script
  /** What every word means stands under it. */
  meanings: boolean
  disabled: boolean
  /** What the line brings. */
  pay?: ReactNode
  /** Asks for the forms once more. */
  onAgain: () => void
  onSend: (text: string) => void
}) {
  const tr = useI18n()
  const [line, setLine] = useState<readonly Placed[]>([])
  const [chosen, setChosen] = useState<string | null>(null)
  const [asks, setAsks] = useState(false)
  /** What somebody wants to say, in their own language, for as long as they are looking for the words. */
  const [goal, setGoal] = useState<LineIdea | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const row = useRef<HTMLDivElement>(null)
  const count = useRef(0)
  const glide = useGlide(area)
  const { held, carry, pulled } = useCarry({
    area, row, rtl: script.dir === 'rtl', disabled,
    onOver: (placed, to) => { setChosen(placed.key); glide(() => setLine(now => put(now, now.find(({ key }) => key === placed.key) ?? placed, to))) },
    onEnd: () => playEffect({ kind: 'tile' }),
  })
  const lay = (word: number | null): Placed => ({ key: `w${count.current += 1}`, word, turn: null, flowing: false, own: '' })
  const wordOf = ({ word }: Placed) => word === null ? null : words.words[word]
  const current = line.find(({ key }) => key === chosen) ?? null
  const currentWord = current && wordOf(current)
  const reached = goal !== null && says(words, line, goal)
  const [before, after] = around(words, asks)

  const add = (word: number | null) => {
    if (pulled.current) return
    const placed = lay(word)
    glide(() => { setLine([...line, placed]); setChosen(placed.key) })
    playEffect({ kind: 'tile' })
  }
  const change = (key: string, more: Partial<Placed>) => glide(() => setLine(line.map(one => one.key === key ? { ...one, ...more } : one)))
  const takeOut = (key: string) => {
    const at = line.findIndex(one => one.key === key), beside = line[at - 1] ?? line[at + 1] ?? null
    glide(() => { setLine(line.filter(one => one.key !== key)); setChosen(beside?.key ?? null) })
    playEffect({ kind: 'turn' })
  }
  const step = (placed: Placed) => (event: KeyboardEvent) => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      const next = [...row.current!.querySelectorAll<HTMLElement>('[data-tile]')].filter(node => node.dataset.tile !== placed.key)
      takeOut(placed.key); next.at(Math.max(0, line.indexOf(placed) - 1))?.focus()
      return
    }
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!by) return
    event.preventDefault()
    const to = line.indexOf(placed) + (script.dir === 'rtl' ? -by : by)
    if (to >= 0 && to < line.length) { setChosen(placed.key); glide(() => setLine(put(line, placed, to))) }
  }

  const ideas = useMemo(() => possible(words), [words])
  const many = useMemo(() => words.words.some(({ forms }) => { const times = timesOf(forms); return forms === null || times.some(time => forms[time].length > (times.length > 1 ? 4 : 6)) }), [words])
  return <div className="build" ref={area} data-many={many || undefined}>
    <div className="answer-row">
      <div className="build-line" role="group" aria-label={tr('Your line')} dir={script.dir}>
        {goal && <p className="build-goal" data-reached={reached || undefined} dir="auto" lang={tr.browserLocale}>
          {reached && <ToolbarIcon name="check" size={14} />}<span>{goal.meaning}</span>
          <button type="button" aria-label={tr('Say something else')} title={tr('Say something else')} onClick={() => setGoal(null)}><ToolbarIcon name="close" size={12} /></button></p>}
        <div className="build-words" ref={row}>
          {line.length === 0 && <span className="build-hint" lang={tr.browserLocale} dir="auto">{tr('Press words, in the order you would say them')}</span>}
          {line.length > 0 && before && <span className="build-mark" aria-hidden="true">{before}</span>}
          {line.map((placed, at) => {
            const form = shown(words, placed), word = wordOf(placed), pause = pauseAfter(words, line, at), picked = placed.key === chosen
            return [<span key={placed.key} className="placed" data-joined={word?.joined || undefined}>
              <button type="button" className={word ? 'tile' : 'tile tile-own'} data-tile={placed.key} data-from={`t${placed.word ?? 'own'}`} style={word ? edgeOf(word.kind) : undefined} data-turns={timesOf(word?.forms ?? null).length > 0 || undefined} data-held={held?.placed.key === placed.key ? '' : undefined}
                aria-pressed={picked} disabled={disabled} onClick={() => { if (!pulled.current) setChosen(placed.key) }} onKeyDown={step(placed)} onPointerDown={carry(() => placed)}>
                <span className="tile-face" key={word ? form.text : 'own'} data-turned={placed.turn ? '' : undefined}><WordFace form={form} script={script} meanings={meanings} joined={word?.joined} /></span></button>
              {picked && !held && <button type="button" className="tile-out" aria-label={tr('Take it out')} title={tr('Take it out')} disabled={disabled} onClick={() => takeOut(placed.key)}><ToolbarIcon name="close" size={12} /></button>}
            </span>, pause !== null && <button key={`${placed.key} pause`} type="button" className="build-pause" aria-pressed={pause} aria-label={tr('A short pause')} title={tr('A short pause')} disabled={disabled}
              onClick={() => change(placed.key, { flowing: pause })}>{words.marks.pause}</button>]
          })}
          {line.length > 0 && <button type="button" className="tile build-end" data-turns role="switch" aria-checked={asks} aria-label={tr('You ask something')} title={asks ? tr('You ask something') : tr('You say something')} disabled={disabled}
            onClick={() => { setAsks(!asks); playEffect({ kind: 'turn' }) }}><span className="tile-face" key={String(asks)} data-turned="">{after || '–'}{meanings && <small lang={tr.browserLocale}>{asks ? tr('ask') : tr('say')}</small>}</span></button>}
        </div>
      </div>
      <SendPad label={tr('Send this line')} pay={pay} disabled={disabled || !finished(line)} onPress={() => onSend(spoken(words, line, asks, script.lang))} />
    </div>
    <div className="build-forms" data-empty={!current || undefined}>
      {current && !currentWord ? <OwnWord key={current.key} own={current.own} script={script} disabled={disabled} onWrite={own => change(current.key, { own })} />
        : current && currentWord ? <WordForms key={current.key} words={words} placed={current} word={currentWord} state={forms} script={script} disabled={disabled} onAgain={onAgain} onTurn={turn => { change(current.key, { turn }); playEffect({ kind: 'turn' }) }} />
        : line.length > 0 ? <p className="build-note">{tr('Press a word in your line to change its form')}</p>
        : !goal && ideas.length > 0 ? <div className="build-ideas" role="group" aria-label={tr('Ideas')}><small>{tr('Ideas')}</small>
          {ideas.map(idea => <button key={idea.text} type="button" dir="auto" disabled={disabled} onClick={() => setGoal(idea)}>{idea.meaning}</button>)}</div>
        : null}
    </div>
    <WordTray words={words} script={script} meanings={meanings} disabled={disabled} onAdd={add} onPull={word => carry(() => lay(word))} />
    {held && <span className="tile tile-held" aria-hidden="true" dir={script.dir} style={{ ...edgeOf(wordOf(held.placed)?.kind ?? 'small'), left: held.left, top: held.top, width: held.width }}><WordFace form={shown(words, held.placed)} script={script} meanings={meanings} joined={wordOf(held.placed)?.joined} /></span>}
  </div>
}
