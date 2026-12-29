import { AiRetryContext } from '../../../components/feedback/AiRetry'
import { executeAction, readWorkspace } from '../../../platform/ipc/workspace'
import { useMemo, useRef, type ReactNode } from 'react'
import type { TurnView } from '../../../generated/contracts'
import { ErrorInspectionContext } from '../../../components/feedback/ErrorDetails'
import { useNavigationStore } from '../../../state/navigation/navigation'

function errorNode(turn: TurnView, error: string): string | null {
  try {
    const details: unknown = JSON.parse(error)
    if (details && typeof details === 'object' && 'diagnostics' in details) {
      const diagnostics = details.diagnostics
      if (diagnostics && typeof diagnostics === 'object' && 'node' in diagnostics && typeof diagnostics.node === 'string'
        && 'engine' in diagnostics && diagnostics.engine === turn.nativeGraph?.engine
        && 'run' in diagnostics && diagnostics.run === turn.nativeGraph?.run
        && Object.hasOwn(turn.nativeGraph?.nodes ?? {}, diagnostics.node)) return diagnostics.node
    }
  } catch { /* Plain error text has no executable identity. */ }
  return null
}

/** Keep error inspection tied to the recorded exchange, including older messages. What can be done stays the same for as
 * long as it is the same exchange, however often that moves on: whatever listens for it is not drawn again. */
export function ConversationErrorScope({ conversationId, turn, onInspect, children }: {
  conversationId?: string; turn?: TurnView; onInspect?: () => void; children: ReactNode
}) {
  const now = useRef({ turn, onInspect })
  now.current = { turn, onInspect }
  const turnId = turn?.id, failed = turn !== undefined && ['failed', 'unknown'].includes(turn.state)
  const retry = useMemo(() => turnId && failed
    ? async () => { await executeAction(await readWorkspace(), {kind:'controlTurn', turnId, control:'retry'}) } : null, [turnId, failed])
  const inspect = useMemo(() => conversationId && turnId ? (error: string) => {
    now.current.onInspect?.()
    useNavigationStore.getState().inspectAi({ conversationId, turnId, operationKind: errorNode(now.current.turn!, error) })
  } : null, [conversationId, turnId])
  return <AiRetryContext value={retry}><ErrorInspectionContext value={inspect}>{children}</ErrorInspectionContext></AiRetryContext>
}
