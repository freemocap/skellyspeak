import type { TranscriptionInspectionResult } from '../../generated/contracts'
import { invoke } from './native'

/** The core keeps the sound of the last thing that was said in a talk, and the picture of it. Both are large, and are
 * only sent to whoever wants to hear or see them. */
export function inspectTake(recordingId: string): Promise<TranscriptionInspectionResult> {
  return invoke('inspect_take', { recordingId })
}
