import { useCallback, useEffect, useRef, useState } from 'react'
import { reportFault } from '../../../platform/diagnostics/faults'
import { nativeError } from '../../../platform/ipc/workspace'

/** For walking up to somebody: in a chat where nothing has been said, they speak
 * first, by the same start their "partner starts" button gives. `greet` names the
 * chat just opened; the start waits until that chat has been read, and happens once.
 * If it cannot start, the ordinary choices for beginning a conversation stay, unless they
 * are standing there and it may yet: then they wait. */
export function usePartnerFirst({ chatId, begun, start, waits = false }: {
  chatId: string | null
  /** Whether anything has been said in the open chat, or null until that is known. */
  begun: boolean | null
  /** Has the partner open the conversation; null when that is not possible now. */
  start: (() => Promise<void>) | null
  /** The two of them stay together until it is possible. */
  waits?: boolean
}): { greet: (chatId: string) => void; arriving: boolean } {
  const [awaited, setAwaited] = useState<string | null>(null)
  const asked = useRef(false)
  const latest = useRef(start)
  latest.current = start
  const possible = start !== null
  useEffect(() => {
    if (awaited === null || chatId === null || (chatId === awaited && begun === null)) return
    if (chatId !== awaited || begun || (!asked.current && !possible && !waits)) { setAwaited(null); return }
    if (asked.current || !possible) return
    asked.current = true
    latest.current?.().catch((error: unknown) => {
      reportFault('Starting conversation', nativeError(error))
      setAwaited(null)
    })
  }, [awaited, chatId, begun, possible, waits])
  const greet = useCallback((id: string) => { asked.current = false; setAwaited(id) }, [])
  return { greet, arriving: awaited !== null && awaited === chatId }
}
