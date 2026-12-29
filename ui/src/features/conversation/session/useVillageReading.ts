import { useEffect, useRef, useState } from 'react'
import type { ConversationSnapshot } from '../../../generated/contracts'
import { whenQuiet } from '../../../platform/ipc/when-quiet'
import { useWorldStore } from '../../../state/world/world'

/** What comes of an answer comes in steps. The village is read once they have rested for so long, and after so long at the latest. */
const REST_MS = 300
const LATEST_MS = 1200

/** Reads the village again for a talk that is held in it. What an answer was good for is seen as soon as it is heard, or at
 * once if nobody says it aloud: reading the village holds up the voice. Hearing and assessing go on beside the answer and
 * can still settle a deed or a goodbye. `voicing` is the time between an answer and the first sound of it. */
export function useVillageReading({ visiting, conversationId, snapshot, voicing }: { visiting: boolean; conversationId: string | null; snapshot: ConversationSnapshot | null; voicing: boolean }): void {
  const [soon] = useState(() => whenQuiet(() => { void useWorldStore.getState().refresh() }, REST_MS, LATEST_MS))
  const answered = snapshot?.turns.filter(turn => turn.state === 'succeeded').length ?? 0
  const revision = snapshot && answered > 0 && !snapshot.turns.some(turn => turn.state === 'pending') ? snapshot.revision : null
  const last = useRef<{ conversationId: string | null; answered: number; revision: number } | null>(null)
  useEffect(() => {
    if (!visiting) last.current = null
    const before = last.current?.conversationId === conversationId ? last.current : null
    if (!visiting || revision === null || voicing || before?.revision === revision) return
    last.current = { conversationId, answered, revision }
    if (before?.answered === answered) soon.ask()
    else void useWorldStore.getState().refresh()
  }, [visiting, conversationId, answered, revision, voicing, soon])
  useEffect(() => () => soon.stop(), [soon])
}
