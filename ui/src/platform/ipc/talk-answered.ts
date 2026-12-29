import type { TalkAnswered } from '../../generated/contracts'
import { isTauri } from './tauri'

/** An answer in a talk, told as soon as it is a message. Everything else about the talk follows by itself. */
export async function onTalkAnswered(hear: (answer: TalkAnswered) => void): Promise<() => void> {
  if (!isTauri) return () => {}
  const { listen } = await import('@tauri-apps/api/event')
  return listen<TalkAnswered>('talk-answered', ({ payload }) => hear(payload))
}
