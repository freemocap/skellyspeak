import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { InfoTip } from '../../../components/controls/InfoTip'
import { SourceLink } from '../../../components/controls/SourceLink'
import { useOverlayLayer } from '../../../components/dialogs/useOverlayLayer'
import { useI18n } from '../../../components/localization/i18n'
import { DAYS, coverage, heldOn, shareOn, type Cover } from '../../../domain/world/coverage'
import { WIDE, fromSheet, onSheet } from '../../../domain/world/flat'
import type { Globe } from '../../../domain/world/globe-grid'
import type { At } from '../../../domain/world/land'
import { TONGUES, babel, secondIn } from '../../../domain/world/tongues'
import type { HeldLand } from '../../../generated/contracts'
import { countsFor } from '../../../platform/diagnostics/resources'
import { nativeError } from '../../../platform/ipc/workspace'
import { getHeldLand } from '../../../platform/ipc/world'
import { css, letGo } from '../art/canvas'
import { AmongKeys } from '../Layers'
import { Glyph } from '../PixelArt'
import { Trouble } from '../Trouble'
import { babelInks, numbersOf } from './babel-inks'
import { globeGrain } from './camera'
import { ClearedLine, usePercent } from './ClearedLine'
import { FlatPainter, spotOf } from './flat-painter'
import { Tip, type Pointed } from './Tip'
import { inOneLine, writeNames, type Called } from './tongue-names'

const OWN = new Map(TONGUES.map(({ code, own }) => [code, own]))
const DAY_MS = 86_400_000
/** More names than this would lie over what they are about. */
const MOST_NAMES = 60

/** One line of the table: a language, or the whole world. */
interface Row { code: string | null; name: string; ink?: string; cover: Cover }

/** The whole world at once on a flat sheet, and how much of it is clear of brambles: of all land, and of the land where each
 * language is spoken. A day that is pointed at in the line under it is shown on the map. */
export function FlatMap({ globe, own, among, called, onGo, onClose }: {
  globe: Globe
  /** The languages that the learner has chosen, by their codes. */
  own: readonly string[]
  /** The languages that are wanted, by their codes, or null for all of them. */
  among: ReadonlySet<string> | null
  called: (code: string, own: string) => Called
  /** Back to the globe, and to this place on it. */
  onGo: (at: At) => void
  onClose: () => void
}) {
  const tr = useI18n(), percent = usePercent()
  const page = useRef<HTMLElement>(null), room = useRef<HTMLDivElement>(null), sheet = useRef<HTMLCanvasElement>(null), names = useRef<HTMLDivElement>(null)
  useOverlayLayer(page, onClose, false)
  const [now] = useState(() => Date.now())
  const [held, setHeld] = useState<readonly HeldLand[]>([])
  const [trouble, setTrouble] = useState<string | null>(null)
  const read = useCallback(() => { setTrouble(null); getHeldLand().then(setHeld, (error: unknown) => setTrouble(nativeError(error))) }, [])
  useEffect(read, [read])

  const [picked, setPicked] = useState<string | null>(null)
  const [day, setDay] = useState(0)
  const [tip, setTip] = useState<Pointed | null>(null)
  const [size, setSize] = useState({ dots: 0, width: 0 })

  const inks = useMemo(() => babelInks(own), [own])

  // --- The numbers ---
  const numbers = useMemo(() => coverage(globe.ground, held, now), [globe, held, now])
  const rows = useMemo((): Row[] => {
    const each = babel().codes.flatMap((code, nth): Row[] => among && !among.has(code) ? [] : [{ code, name: called(code, OWN.get(code) ?? code).name, ink: css(inks[nth + 1]), cover: numbers.of(code) }])
      .filter(({ cover }) => cover.land > 0)
    return [{ code: null, name: tr('World'), cover: numbers.world }, ...each.sort((a, b) => shareOn(b.cover, 0) - shareOn(a.cover, 0) || b.cover.land - a.cover.land)]
  }, [among, called, inks, numbers, tr])
  const one = rows.find(({ code }) => code === picked) ?? rows[0]
  const dateOf = useCallback((off: number) => new Intl.DateTimeFormat(tr.browserLocale, { day: 'numeric', month: 'short' }).format(now + off * DAY_MS), [now, tr.browserLocale])
  const area = (km2: number) => tr.number(km2, { notation: 'compact', maximumSignificantDigits: 3 })

  // --- The map ---
  const painter = useRef<FlatPainter | null>(null)
  useLayoutEffect(() => {
    const box = room.current!
    const measure = () => {
      const ratio = devicePixelRatio || 1, wide = Math.min(box.clientWidth, box.clientHeight * WIDE) * ratio
      const grain = globeGrain(wide, wide / WIDE, ratio), dots = Math.floor(wide / grain)
      setSize({ dots, width: dots * grain / ratio })
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(box)
    return () => watch.disconnect()
  }, [])
  const shown = useMemo(() => one.code !== null ? new Set([one.code]) : among, [one.code, among])
  useLayoutEffect(() => {
    if (size.dots < 1 || !sheet.current) return
    painter.current ??= new FlatPainter(globe, sheet.current)
    painter.current.lay(size.dots, shown && numbersOf(shown), inks)
  }, [globe, inks, shown, size.dots])
  useLayoutEffect(() => { painter.current?.show(heldOn(held, now, day)) }, [day, globe, held, inks, now, shown, size.dots])
  useEffect(() => {
    const stop = countsFor('flat map', () => painter.current?.bytes ?? 0)
    return () => { stop(); letGo(painter.current?.canvas) }
  }, [])
  useLayoutEffect(() => {
    if (size.width < 1) return
    const written = writeNames(names.current!, at => { const { x, y } = onSheet(at); return { x: x * size.width, y: y * size.width / WIDE, front: 1 } }, MOST_NAMES, (code, own) => shown && !shown.has(code) ? null : called(code, own))
    written.place([], { width: size.width, height: size.width / WIDE })
    return written.clear
  }, [called, shown, size.width])

  /** What there is under the hand: where that is, and the languages that people speak there. */
  const under = ({ clientX, clientY }: MouseEvent) => {
    const { left, top, width, height } = sheet.current!.getBoundingClientRect(), at = fromSheet((clientX - left) / width, (clientY - top) / height)
    if (!at) return null
    const all = babel(), { land, cell } = spotOf(globe, at)
    return { at, spoken: land ? [all.first[cell], secondIn(all, cell)].filter(Boolean).map(nth => all.codes[nth - 1]) : [] }
  }
  const point = (event: MouseEvent) => {
    const spoken = under(event)?.spoken ?? []
    setTip(spoken.length ? { text: spoken.map(code => inOneLine(called(code, OWN.get(code) ?? code))).join(', '), x: event.clientX, y: event.clientY } : null)
  }
  const pick = useCallback((code: string | null) => setPicked(before => before === code ? null : code), [])
  const press = (event: MouseEvent) => pick(under(event)?.spoken.find(code => !among || among.has(code)) ?? null)
  const go = (event: MouseEvent) => { const spot = under(event); if (spot) onGo(spot.at) }

  // It has hundreds of rows, and none of them changes as somebody goes along the days.
  const table = useMemo(() => <div className="flat-table world-frame" role="table" aria-label={tr('Cleared')}>
    <div role="row" className="flat-row flat-heads"><span role="columnheader">{tr('Language')}</span><span role="columnheader">{tr('Cleared')}</span><span role="columnheader">{tr('In 30 days')}</span></div>
    <div role="rowgroup" className="flat-rows">{rows.map(({ code, name, ink, cover }) => <div key={code ?? ''} role="row" className="flat-row" data-none={shareOn(cover, 0) === 0 || undefined} style={{ '--tongue': ink ?? 'var(--world-gold)' } as CSSProperties}>
      <span role="rowheader"><button type="button" aria-pressed={code === one.code} onClick={() => pick(code)}><i aria-hidden="true" /><span>{name}</span></button></span>
      <span role="cell">{percent(shareOn(cover, 0))}</span><span role="cell">{percent(shareOn(cover, DAYS))}</span>
    </div>)}</div>
  </div>, [one.code, percent, pick, rows, tr])

  return <section ref={page} className="flat-page" role="dialog" aria-label={tr('Flat map')}>
    <header className="flat-head one-row">
      <button type="button" className="world-button" autoFocus aria-label={tr('Globe')} onClick={onClose}><Glyph name="map" /><span>{tr('Globe')}</span></button>
      <AmongKeys />
    </header>
    <div ref={room} className="flat-room">
      <div className="flat-sheet" style={{ width: size.width, height: size.width / WIDE }} onPointerMove={event => { if (event.pointerType !== 'touch') point(event) }} onPointerLeave={() => setTip(null)} onClick={press} onDoubleClick={go}>
        <canvas ref={sheet} role="img" aria-label={tr('World map')} />
        <div ref={names} className="flat-names" aria-hidden="true" />
      </div>
    </div>
    <div className="flat-line">
      <header className="flat-one one-row" style={{ '--tongue': one.ink } as CSSProperties}>
        {one.ink && <i aria-hidden="true" />}<h2 className="world-heading">{one.name}</h2>
        <strong>{percent(shareOn(one.cover, day))}</strong>
        <span className="row-name">{tr('{cleared} of {all} km²', { cleared: area(one.cover.clear[day + DAYS]), all: area(one.cover.land) })}</span>
        <span className="flat-day">{day !== 0 && dateOf(day)}</span>
        <InfoTip><span className="layers-about"><span>{tr('Dashed: with no more talks.')}</span><span>{tr('The first place of a ring stays clear.')}</span><span>{tr('Language areas are drawn by hand.')}</span><span><SourceLink path="content/world/tongues.yaml" /></span></span></InfoTip>
      </header>
      <ClearedLine cover={one.cover} day={day} dateOf={dateOf} onDay={setDay} />
    </div>
    {table}
    {tip && <Tip {...tip} />}
    {trouble && <Trouble onRetry={read}>{tr('Couldn’t load the numbers: {reason}', { reason: trouble })}</Trouble>}
  </section>
}
