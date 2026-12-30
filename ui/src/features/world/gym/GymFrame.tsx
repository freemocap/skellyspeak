import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { useI18n } from '../../../components/localization/i18n'
import type { WorldSnapshot } from '../../../generated/contracts'
import { useReducedMotion } from '../../../platform/appearance/motion'
import { playRewardSound } from '../../../platform/audio/reward-sounds'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import { Coins } from '../Counters'
import type { Trouble } from '../going'
import { Glyph } from '../PixelArt'
import { SoundButton } from '../SoundButton'
import { flyCoins } from './flying-coins'

/** The purse in the head of a room, and the coins that fly to it. What has been earned here and is not in the book yet is counted
 * as well, until the round has paid. */
export function usePurse(host: RefObject<HTMLElement | null>, from: () => { x: number; y: number } | undefined, over: boolean) {
  const still = useReducedMotion()
  const purse = useRef<HTMLSpanElement>(null)
  const [flown, setFlown] = useState(0)
  const latest = useRef({ from, over })
  latest.current = { from, over }
  const pay = useCallback((coins: number) => {
    const [room, to, where] = [host.current, purse.current, latest.current.from()]
    // Whatever lands after the round has paid is in the book already.
    const landed = () => { if (!latest.current.over) setFlown(sum => sum + coins); if (to) playRewardSound({ kind: 'xp', xp: coins }, to) }
    if (!room || !to || !where || still) landed(); else flyCoins(room, where, to.getBoundingClientRect(), coins, landed)
  }, [host, still])
  useEffect(() => { if (over) setFlown(0) }, [over])
  return { purse, flown, pay }
}

/** Anything that is drawn in a room of the gym. */
export interface Drawn { setActive: (active: boolean) => void; resize: () => void; dispose: () => void }

/** Has a room drawn on its canvas as long as it is there. */
export function useStage<Stage extends Drawn>(make: (canvas: HTMLCanvasElement, still: boolean) => Stage, active: boolean): { canvas: RefObject<HTMLCanvasElement | null>; stage: RefObject<Stage | null> } {
  const still = useReducedMotion()
  const canvas = useRef<HTMLCanvasElement>(null), stage = useRef<Stage | null>(null)
  const making = useRef(make)
  making.current = make
  useLayoutEffect(() => {
    if (!canvas.current) return
    const made = making.current(canvas.current, still)
    stage.current = made
    const watch = new ResizeObserver(() => made.resize())
    watch.observe(canvas.current)
    return () => { watch.disconnect(); made.dispose(); stage.current = null }
  }, [still])
  useEffect(() => { stage.current?.setActive(active) }, [active, still])
  return { canvas, stage }
}

/** A room of the gym: its head, the picture, what stands before and after a round, and the panel under it. */
export function GymFrame({ title, leaves, progress, snapshot, flown, purse, canvas, notice, task, trouble, onLeave, board, children }: {
  title: string
  /** What the way out is called, where it does not lead out of the gym. */
  leaves?: string
  progress?: ReactNode
  snapshot: WorldSnapshot
  flown: number
  purse: Ref<HTMLSpanElement>
  canvas: Ref<HTMLCanvasElement>
  /** What it is busy with. */
  notice?: string | null
  /** What there is to do now, in a few words. */
  task?: string | null
  trouble: Trouble | null
  onLeave: () => void
  board?: ReactNode
  children?: ReactNode
}) {
  const tr = useI18n()
  return <>
    <header className="gym-head one-row">
      <button type="button" className="world-button icon" aria-label={leaves ?? tr('Leave the gym')} onClick={onLeave}><Glyph name="cross" /></button>
      <h1 className="world-heading">{title}</h1>
      {progress}
      <span className="gym-gap" />
      <SoundButton />
      <span ref={purse} className="world-chip"><span className="sr-only">{tr('Coins')}</span><Coins amount={snapshot.coinBalance + flown} /></span>
    </header>
    <div className="gym-room">
      <canvas ref={canvas} className="pixel-art gym-stage" aria-hidden="true" />
      {task && <p className="gym-notice gym-task world-chip" role="status">{task}</p>}
      {!trouble && board}
      {notice && !trouble && <p className="gym-notice world-chip" role="status">{notice}</p>}
      {trouble && <div className="gym-board"><div className="world-frame"><ErrorNotice error={trouble.error} dismissible={false} onRetry={trouble.retry}>{errorMessage(trouble.error)}</ErrorNotice></div></div>}
    </div>
    {children}
  </>
}
