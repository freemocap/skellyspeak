import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import type { Standing } from '../../../domain/world/pace'
import { reducedMotion } from '../../../platform/appearance/motion'
import { toCanvas } from '../art/canvas'
import { PERSON, skelly } from '../art/people'
import type { Sprite } from '../art/pixels'
import { newStones, sizeOf, stairs, type StairsPlan } from '../art/stairs'
import { crispScale } from '../PixelArt'
import { climbing, standingOn, type Pose } from './climbing'
import type { StepWords } from './words'

/** Now and then he looks around. */
const [STILL_MS, LOOKS_MS] = [5200, 1100]
const LARGEST = 2
/** What two names keep between them, in CSS pixels. */
const APART = 2

const drawn = new Map<string, Sprite>()
function artOf(plan: StairsPlan): Sprite {
  const key = [plan.count, plan.step, plan.laid, plan.enough, plan.now].join('/')
  const art = drawn.get(key) ?? stairs(plan)
  drawn.set(key, art)
  return art
}

function show(paint: CanvasRenderingContext2D, { plan, x, y, facing, frame, flip, falling }: Pose): void {
  paint.clearRect(0, 0, paint.canvas.width, paint.canvas.height)
  const art = toCanvas(artOf(plan))
  if (falling) {
    const { left, top, width, height } = newStones(falling.before, plan)
    paint.drawImage(toCanvas(artOf(falling.before)), 0, 0)
    paint.drawImage(art, left, top, width, height, left, Math.round(top - falling.above), width, height)
  } else paint.drawImage(art, 0, 0)
  paint.save()
  paint.translate(Math.round(x), Math.round(y))
  if (flip) paint.scale(-1, 1)
  paint.drawImage(toCanvas(skelly(facing, frame)), -PERSON.anchorX, -PERSON.anchorY)
  paint.restore()
}

/** The stairs with the little skeleton on them, and the name of every step under it. Pressing a step puts him there.
 * When something has changed, it can be seen happening. */
export function Climb({ standing, words, label, disabled = false, onStep }: {
  standing: Standing
  words: readonly StepWords[]
  label: string
  disabled?: boolean
  /** Not set where nobody can choose. */
  onStep?: (step: number) => void
}) {
  const tr = useI18n()
  const { count, step, laid, enough } = standing
  const plan = useMemo<StairsPlan>(() => ({ count, step, laid, enough, now: step }), [count, step, laid, enough])
  const { width, height } = sizeOf(count)
  const canvas = useRef<HTMLCanvasElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(() => crispScale(1))
  useLayoutEffect(() => {
    const box = frame.current
    if (!box) return
    const fit = () => {
      const ratio = window.devicePixelRatio || 1, room = box.clientWidth
      if (room > 0) setScale(Math.max(1, Math.min(Math.round(LARGEST * ratio), Math.floor((room * ratio) / width))) / ratio)
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    return () => observer.disconnect()
  }, [width])

  // Where the names would run into each other, only the step he stands on shows its own.
  const names = useRef<HTMLDivElement>(null)
  const [crowded, setCrowded] = useState(false)
  useLayoutEffect(() => {
    const row = names.current
    if (!row) return
    const measure = () => {
      const written = [...row.querySelectorAll('.pace-step > span')].map(name => name.getBoundingClientRect()).filter(({ width }) => width > 0).sort((a, b) => a.left - b.left)
      setCrowded(written.some(({ left }, nth) => nth > 0 && written[nth - 1].right + APART > left))
    }
    measure()
    // A dialog is shown only after this has run.
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    return () => observer.disconnect()
  }, [scale, words, tr.locale])

  const before = useRef<StairsPlan | null>(null)
  useEffect(() => {
    const paint = canvas.current?.getContext('2d', { willReadFrequently: true })
    const last = before.current
    before.current = plan
    if (!paint) return
    let next = 0, rest: ReturnType<typeof setTimeout> | undefined
    const stand = () => show(paint, standingOn(plan))
    const idle = () => {
      stand()
      if (reducedMotion()) return
      rest = setTimeout(() => {
        show(paint, { ...standingOn(plan), facing: 'side', flip: plan.now === plan.count - 1 })
        rest = setTimeout(idle, LOOKS_MS)
      }, STILL_MS)
    }
    if (!last || last.count !== plan.count || reducedMotion()) idle()
    else {
      const passes = climbing(last, plan), began = performance.now()
      const turn = (time: number) => {
        const pose = passes(Math.max(0, time - began))
        if (!pose) { idle(); return }
        show(paint, pose)
        next = requestAnimationFrame(turn)
      }
      turn(began)
    }
    return () => { cancelAnimationFrame(next); clearTimeout(rest) }
  }, [plan])

  return <div className="pace-climb" ref={frame}>
    <canvas ref={canvas} className="pixel-art" width={width} height={height} style={{ width: width * scale, height: height * scale }} aria-hidden="true" />
    <div ref={names} className="pace-steps" data-crowded={crowded || undefined} role={onStep ? 'radiogroup' : 'list'} aria-label={label} style={{ width: width * scale, gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}>
      {words.map(({ name, about }, nth) => onStep
        ? <button key={name} type="button" role="radio" className="pace-step" aria-checked={nth === step} data-now={nth === step || undefined} disabled={disabled} title={tr(about)} onClick={() => onStep(nth)}><span>{tr(name)}</span></button>
        : <span key={name} role="listitem" className="pace-step" data-now={nth === step || undefined} title={tr(about)}><span>{tr(name)}</span></span>)}
    </div>
  </div>
}
