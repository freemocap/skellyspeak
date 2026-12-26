import { create } from 'zustand'
import { chosen, offering, waysHere, WAYS, type KeptWays, type Saying, type WaysHere } from '../../domain/conversation/answer-ways'
import type { AnswerWay } from '../../generated/contracts'

const KEPT = 'skellyspeak:answer-ways'

interface AnswerWaysState extends KeptWays {
  choose: (way: AnswerWay) => void
  offer: (way: AnswerWay, offered: boolean) => void
}

/** What was kept, as far as it still means something. */
function saved(): KeptWays {
  const raw = localStorage.getItem(KEPT)
  if (raw === null) return { used: [], hidden: [] }
  const { used, hidden } = JSON.parse(raw) as Record<string, unknown>
  const known = (ways: unknown) => WAYS.filter(way => Array.isArray(ways) && ways.includes(way))
  return { used: known(used).sort((a, b) => (used as unknown[]).indexOf(a) - (used as unknown[]).indexOf(b)), hidden: known(hidden) }
}

/** How somebody answers on this device: at a desk aloud, on the train by picking. Like the layout of the
 * recorder it belongs to the device, not to a conversation or a language. */
export const useAnswerWaysStore = create<AnswerWaysState>((set, get) => {
  const keep = (next: KeptWays) => {
    localStorage.setItem(KEPT, JSON.stringify({ used: next.used, hidden: next.hidden }))
    set({ used: next.used, hidden: next.hidden })
  }
  return {
    ...saved(),
    choose: way => keep(chosen(way, get())),
    offer: (way, offered) => keep(offering(way, offered, get())),
  }
})

export function useWaysHere(saying: Saying): WaysHere {
  const { used, hidden } = useAnswerWaysStore()
  return waysHere({ used, hidden }, saying)
}
