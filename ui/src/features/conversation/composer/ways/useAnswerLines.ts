import { useEffect, useRef, useState } from 'react'
import type { AnswerLinesView } from '../../../../domain/conversation/answer-lines'
import type { AnswerLines, AnswerWay } from '../../../../generated/contracts'
import { executeAction, nativeError, readWorkspace } from '../../../../platform/ipc/workspace'
import type { FormsState } from './WordForms'

const KIND: Partial<Record<AnswerWay, AnswerLines>> = { built: 'build', picked: 'pick' }

/** Whether there are lines to answer the last message with. They are asked for as soon as somebody who picks
 * or builds has something to answer, once for each message, and again only when they press for it. */
export function useAnswerLines(way: AnswerWay, messageId: string | null, lines: AnswerLinesView | undefined, active: boolean) {
  const kind = KIND[way], lane = way === 'picked' ? lines?.picked : way === 'built' ? lines?.built : undefined
  const [failure, setFailure] = useState<{ of: string; error: string } | null>(null)
  const asked = useRef(new Set<string>())
  const of = kind && messageId ? `${kind} ${messageId}` : null
  const ask = async (again: boolean) => {
    if (!kind || !messageId || !of) return
    asked.current.add(of); setFailure(null)
    try { await executeAction(await readWorkspace(), { kind: 'requestAnswerLines', messageId, lines: kind, again }) }
    catch (error) { setFailure({ of, error: nativeError(error) }) }
  }
  const wanted = active && of !== null && lane !== undefined && lane.lines === null && lane.state === null && !asked.current.has(of)
  useEffect(() => { if (wanted) void ask(false) }, [wanted, of])
  const error = failure && failure.of === of ? failure.error : lane?.lines ? null : lane?.error ?? null
  const lost = (state: string | null | undefined) => ['failed', 'unknown', 'cancelled'].includes(state ?? '')
  const failed = error !== null || (!lane?.lines && lost(lane?.state))
  // Words can be used before their forms are there, and also if they never come.
  const words = lines?.built.lines?.words
  const forms: FormsState = words?.every(word => word.forms !== null) ? 'there' : lost(lines?.built.forms.state) ? 'failed' : 'coming'
  return { state: of === null ? 'nothing' as const : lane?.lines ? 'there' as const : failed ? 'failed' as const : 'coming' as const, forms, error, again: () => void ask(true) }
}
