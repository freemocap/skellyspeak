import { invoke } from './native'

/** Since when the page has known of an answer, and since when it has waited for its voice. */
export interface AnswerMoments { turnId: string; received: number; asked: number }

/** Told in one go, once the voice can be heard or nobody waits for it any more: nothing has to wait for this. A failure
 * is written down like that of every other request. */
export function noteAnswerMoments({ turnId, received, asked }: AnswerMoments, playing: number | null): void {
  const now = performance.now(), ago = (at: number) => Math.max(0, Math.round(now - at))
  void invoke('note_screen_moments', { turnId, receivedMsAgo: ago(received), voiceAskedMsAgo: ago(asked), playingMsAgo: playing === null ? null : ago(playing) }).catch(() => {})
}
