import { useWorldStore } from '../../state/world/world'

/** The session that everything in a game is asked of. */
export function worldSession(): string {
  const { snapshot } = useWorldStore.getState()
  if (!snapshot) throw new Error('There is no village yet.')
  return snapshot.sessionId
}
