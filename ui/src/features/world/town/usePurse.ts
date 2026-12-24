import { useEffect, useRef, useState, type RefObject } from 'react'
import { playRewardSound } from '../../../platform/audio/reward-sounds'
import type { Target, TownEngine } from './engine'

/** Few enough to follow, more for a bigger sum. */
const piecesFor = (coins: number) => Math.max(1, Math.min(14, Math.round(coins / 2)))

/** The number on the counter. Coins earned since the learner last looked fly over
 * from whoever paid them and are counted as they land; spending just subtracts. */
export function usePurse({ balance, engine, active, payer, counter }: {
  balance: number
  engine: TownEngine | null
  active: boolean
  /** Who the next coins come from. */
  payer: RefObject<Target | null>
  counter: RefObject<HTMLElement | null>
}): number {
  const [shown, setShown] = useState(balance)
  const counted = useRef(balance)
  const latest = useRef(0)
  useEffect(() => {
    if (!active || !engine || balance === counted.current) return
    const before = counted.current
    const earned = balance - before
    counted.current = balance
    // A newer change takes over the counter, whatever is still in the air.
    const turn = ++latest.current
    const element = counter.current
    if (earned < 0 || !element) { setShown(balance); return }
    const pieces = piecesFor(earned)
    let landed = 0
    engine.coins(payer.current ?? 'hero', element.getBoundingClientRect(), pieces, () => {
      if (turn !== latest.current) return
      landed += 1
      setShown(landed === pieces ? balance : before + Math.round((earned * landed) / pieces))
      // Rung from the scene: the flash that comes with the sound would replace the counter's own frame.
      if (landed === 1) playRewardSound({ kind: 'xp', xp: earned }, element.closest<HTMLElement>('.world-scene') ?? element)
      element.animate?.([{ transform: 'translateY(-2px)' }, { transform: 'none' }], { duration: 90, easing: 'steps(2)' })
    })
  }, [balance, engine, active, payer, counter])
  return shown
}
