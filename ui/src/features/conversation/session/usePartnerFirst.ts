import { useCallback, useEffect, useRef, useState } from 'react'
import { reportFault } from '../../../platform/diagnostics/faults'
import { nativeError } from '../../../platform/ipc/workspace'

/** For walking up to somebody: in a chat where nothing has been said, they speak
 * first, by the same start their "partner starts" button gives. `greet` names the
 * chat just opened; the start waits until that chat has been read, and happens once.
 * If it cannot start, the ordinary choices for beginning a conversation stay. */
export function usePartnerFirst({ chatId, begun, start }: {
  chatId: string | null
  /** Whether anything has been said in the open chat, or null until that is known. */
  begun: boolean | null
  /** Has the partner open the conversation; null when that is not possible now. */
  start: (() => Promise<void>) | null
}): { greet: (chatId: string) => void; arriving: boolean } {
  const [awaited, setAwaited] = useState<string | null>(null)
  const asked = useRef(false)
  const latest = useRef(start)
  latest.current = start
  useEffect(() => {
    if (awaited === null || chatId === null || (chatId === awaited && begun === null)) return
    if (chatId !== awaited || begun || (!asked.current && !latest.current)) { setAwaited(null); return }
    if (asked.current) return
    asked.current = true
    latest.current?.().catch((error: unknown) => {
      reportFault('Starting conversation', nativeError(error))
      setAwaited(null)
    })
  }, [awaited, chatId, begun])
  const greet = useCallback((id: string) => { asked.current = false; setAwaited(id) }, [])
  return { greet, arriving: awaited !== null && awaited === chatId }
}
