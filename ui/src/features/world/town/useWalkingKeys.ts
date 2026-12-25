import { useEffect, type RefObject } from 'react'
import { unlockRewardAudio } from '../../../platform/audio/reward-sounds'
import type { TownEngine } from './engine'
import { DIRECTIONS } from './keys'

/** Walking by keyboard, and E or Enter for whatever is within reach, as long as there is an `engine`
 * to walk with. Escape does what `leave` says. Keys meant for a field or a panel stay there. */
export function useWalkingKeys(engine: TownEngine | null, scene: RefObject<HTMLElement | null>, leave: RefObject<() => void>): void {
  useEffect(() => {
    if (!engine) return
    const directionOf = ({ key }: KeyboardEvent) => DIRECTIONS[key.length === 1 ? key.toLowerCase() : key]
    const press = (event: KeyboardEvent) => {
      const at = event.target as HTMLElement
      if (event.ctrlKey || event.metaKey || event.altKey || at.closest('input, textarea, select, dialog, [role="dialog"]')) return
      if (at !== document.body && !scene.current?.contains(at)) return
      if (event.key === 'Escape') { leave.current(); return }
      const direction = directionOf(event)
      if (direction) { event.preventDefault(); unlockRewardAudio(); engine.press(direction, true) }
      else if (!event.repeat && (event.key.toLowerCase() === 'e' || (event.key === 'Enter' && at === document.body))) engine.interact()
    }
    // Letting go counts wherever the keyboard is by then, and when it is taken away altogether.
    const release = (event: KeyboardEvent) => { const direction = directionOf(event); if (direction) engine.press(direction, false) }
    const lose = () => { for (const direction of new Set(Object.values(DIRECTIONS))) engine.press(direction, false) }
    window.addEventListener('keydown', press)
    window.addEventListener('keyup', release)
    window.addEventListener('blur', lose)
    return () => { window.removeEventListener('keydown', press); window.removeEventListener('keyup', release); window.removeEventListener('blur', lose) }
  }, [engine, scene, leave])
}
