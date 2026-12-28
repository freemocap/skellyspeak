import { useSyncExternalStore } from 'react'

/** How loud it is at the microphone that is being recorded from, or null while there is none. It changes ten times a second,
 * and only the lamp shows it, so it is no state of the recorder: a whole conversation would be drawn again with it. */
let level: number | null = null
const listeners = new Set<() => void>()

export function setMicrophoneLevel(next: number | null): void {
  if (next === level) return
  level = next
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
const now = () => level
export const useMicrophoneLevel = (): number | null => useSyncExternalStore(subscribe, now, now)
