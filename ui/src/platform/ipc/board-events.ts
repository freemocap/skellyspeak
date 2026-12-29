/** Neighbors write while the learner reads. The core sends the whole board again each time. */
export async function onBoardUpdated(handler: (board: unknown) => void): Promise<() => void> {
  const { listen } = await import('@tauri-apps/api/event')
  return listen<unknown>('board-updated', ({ payload }) => handler(payload))
}
