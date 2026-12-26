import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { useI18n } from '../../../../components/localization/i18n'
import { deal, spoken, type Laid } from '../../../../domain/conversation/building'
import { seedFrom } from '../../../../domain/world/noise'
import type { LinesToBuild } from '../../../../generated/contracts'
import { SendPad } from './AnswerPanel'
import type { Script } from './PickLines'
import { useGlide } from './useGlide'

/** A line with this word at this place, or without it. */
function moved(line: readonly string[], id: string, to: number | null): readonly string[] {
  const others = line.filter(other => other !== id)
  const next = to === null ? others : [...others.slice(0, to), id, ...others.slice(to)]
  return next.length === line.length && next.every((other, at) => other === line[at]) ? line : next
}

/** Words to put in order. In the tray one press puts a word at the end of the line. In the line a press
 * opens its other forms, and pulling it moves it; so do the arrow keys. Any line can be sent: whoever
 * hears it decides whether they understand. */
export function BuildLine({ lines, seed, script, easy, meanings, disabled, onSend }: {
  lines: LinesToBuild
  /** The same words lie the same way for the same message. */
  seed: string
  script: Script
  /** Every word lies there in its right form and does not have to be turned. */
  easy: boolean
  meanings: boolean
  disabled: boolean
  onSend: (text: string) => void
}) {
  const tr = useI18n()
  const [tiles, setTiles] = useState<readonly Laid[]>(() => deal(lines, seed, easy))
  const [line, setLine] = useState<readonly string[]>([])
  const [turning, setTurning] = useState<string | null>(null)
  const [held, setHeld] = useState<{ id: string; left: number; top: number; width: number } | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const row = useRef<HTMLDivElement>(null)
  const pulled = useRef(false)
  const glide = useGlide(area)
  const laid = useMemo(() => new Map(tiles.map(one => [one.tile.id, one])), [tiles])
  const placed = line.map(id => laid.get(id)!)
  const turns = ({ tile }: Laid) => !easy && tile.forms.length > 1

  useEffect(() => {
    if (turning === null) return
    const leave = (event: PointerEvent) => { if (!(event.target as Element).closest('.turn-card, .build-line > .tile')) setTurning(null) }
    document.addEventListener('pointerdown', leave)
    return () => document.removeEventListener('pointerdown', leave)
  }, [turning])

  const add = (id: string) => (event: MouseEvent<HTMLButtonElement>) => {
    const next = [...area.current!.querySelectorAll<HTMLElement>('.build-tray > .tile:not(:disabled)')].find(node => node.dataset.tile !== id)
    setTurning(null)
    glide(() => setLine([...line, id]))
    // Whoever goes by keyboard goes on with the words that are left.
    if (event.detail === 0) next?.focus()
  }
  const putBack = (id: string) => { setTurning(null); glide(() => setLine(moved(line, id, null))) }
  const flip = (id: string) => () => { if (!pulled.current) setTurning(turning === id ? null : id) }
  const step = (id: string) => (event: KeyboardEvent) => {
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); putBack(id); return }
    if (event.key === 'Escape' && turning) { event.stopPropagation(); setTurning(null); return }
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!by) return
    event.preventDefault()
    const to = line.indexOf(id) + (script.dir === 'rtl' ? -by : by)
    if (to >= 0 && to < line.length) { setTurning(null); glide(() => setLine(moved(line, id, to))) }
  }
  const carry = (id: string) => (down: ReactPointerEvent<HTMLButtonElement>) => {
    if (down.button !== 0 || disabled) return
    const grip = down.currentTarget.getBoundingClientRect(), from = area.current!.getBoundingClientRect()
    pulled.current = false
    const move = (event: PointerEvent) => {
      const dx = event.clientX - down.clientX, dy = event.clientY - down.clientY
      if (!pulled.current && Math.hypot(dx, dy) < 6) return
      if (!pulled.current) { pulled.current = true; setTurning(null) }
      setHeld({ id, left: grip.left - from.left + dx, top: grip.top - from.top + dy, width: grip.width })
      const box = row.current!.getBoundingClientRect()
      const before = [...row.current!.querySelectorAll<HTMLElement>('[data-tile]')].filter(node => {
        const { left, width, top, bottom } = node.getBoundingClientRect(), middle = left + width / 2
        return node.dataset.tile !== id && (bottom < event.clientY || (top < event.clientY && (script.dir === 'rtl' ? middle > event.clientX : middle < event.clientX)))
      }).length
      const inside = event.clientY < box.bottom + 14 && event.clientY > box.top - 40
      glide(() => setLine(now => moved(now, id, inside ? before : null)))
    }
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up)
      setHeld(null)
      // The press that ends the pull is not one that opens the word.
      setTimeout(() => { pulled.current = false })
    }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }

  const face = (one: Laid) => {
    const { text, romanized, meaning } = one.tile.forms[one.shown]
    return <><span className="answer-text">{text}</span>{script.latin && romanized && <small className="answer-latin" dir="ltr">{romanized}</small>}{meanings && <small dir="auto">{meaning}</small>}</>
  }
  const open = turning === null ? undefined : laid.get(turning)
  return <div className="build" ref={area}>
    <div className="answer-row">
      <div className="build-line" ref={row} role="group" aria-label={tr('Your line')} lang={script.lang} dir={script.dir}>
        {placed.length === 0 && <span className="build-hint" lang={tr.browserLocale} dir="auto">{tr('Press words, in the order you would say them')}</span>}
        {placed.map(one => <button key={one.tile.id} type="button" className="tile" data-tile={one.tile.id} data-turns={turns(one) || undefined} data-held={held?.id === one.tile.id ? '' : undefined}
          aria-expanded={turns(one) ? turning === one.tile.id : undefined} title={turns(one) ? tr('Press it for its other forms') : undefined} disabled={disabled}
          onClick={flip(one.tile.id)} onKeyDown={step(one.tile.id)} onPointerDown={carry(one.tile.id)}>{face(one)}</button>)}
      </div>
      <SendPad label={tr('Send this line')} disabled={disabled || placed.length === 0} onPress={() => { setTurning(null); onSend(spoken(lines, placed)) }} />
    </div>
    <div className="build-tray" role="group" aria-label={tr('Words to build with')} lang={script.lang} dir={script.dir}>
      {tiles.map(one => line.includes(one.tile.id)
        ? <span key={one.tile.id} className="tile hollow" aria-hidden="true">{face(one)}</span>
        : <button key={one.tile.id} type="button" className="tile" data-tile={one.tile.id} data-turns={turns(one) || undefined} disabled={disabled} onClick={add(one.tile.id)}>{face(one)}</button>)}
    </div>
    {open && <TurnCard one={open} script={script} area={area.current!} turns={turns(open)} onBack={() => putBack(open.tile.id)}
      onTurn={shown => { setTurning(null); setTiles(tiles.map(one => one === open ? { ...one, shown } : one)) }} />}
    {held && <span className="tile tile-held" aria-hidden="true" lang={script.lang} dir={script.dir} style={{ left: held.left, top: held.top, width: held.width }}>{face(laid.get(held.id)!)}</span>}
  </div>
}

/** The other forms of a word in the line, right under it, and the way out for it. */
function TurnCard({ one, script, area, turns, onTurn, onBack }: { one: Laid; script: Script; area: HTMLElement; turns: boolean; onTurn: (shown: number) => void; onBack: () => void }) {
  const tr = useI18n()
  const card = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const word = area.querySelector(`.build-line > [data-tile="${CSS.escape(one.tile.id)}"]`)
    if (!word || !card.current) return
    const whole = area.getBoundingClientRect(), own = word.getBoundingClientRect(), width = card.current.offsetWidth
    setAt({ left: Math.max(0, Math.min(own.left + own.width / 2 - width / 2, whole.right - width) - whole.left), top: own.bottom - whole.top + 6 })
  }, [area, one.tile.id])
  // Which one belongs there is not for the order to say.
  const forms = one.tile.forms.map((form, shown) => ({ form, shown })).sort((a, b) => seedFrom(a.form.text + one.tile.id) - seedFrom(b.form.text + one.tile.id))
  return <div className="turn-card" ref={card} style={at ?? { left: 0, top: 0, visibility: 'hidden' }}>
    {turns && forms.map(({ form: { text, romanized, meaning }, shown }) => <button key={shown} type="button" aria-pressed={shown === one.shown} onClick={() => onTurn(shown)}>
      <strong className="answer-text" lang={script.lang} dir={script.dir}>{text}</strong>
      {script.latin && romanized && <small className="answer-latin" dir="ltr">{romanized}</small>}
      <small dir="auto">{meaning}</small>
    </button>)}
    <button type="button" className="turn-back" onClick={onBack}>{tr('Put it back')}</button>
  </div>
}
