/** What has been read from the core stays true until something is written. Commands are told apart by their names, and
 * whatever is not known to be a read counts as a write. */
const READS = /^(?:get|list|watch|read|inspect|preview|view|check|claim|initialize|refresh|record|export|mic|microphone_test)_|^(?:ai_window_state|preferred_languages|hosted_account|local_server_available|latest_github_release|begin_reading|run_reading|cancel_reading|conversation_drill_candidates|drill_attempts)$/
/** These change what is said, met or built, and no setting. */
const TALKS = /^(?:execute_command|set_practice_view|open_npc_conversation|enter_place|plant_flag|set_active_village|set_ring_pace|purchase_shop_item|upgrade_building|build_on_lot|set_ai_view_selection)$/
let written = 0
let settings = 0

/** Called for every command. What it returns belongs to the end of the command, because a read that sets out before that
 * may still find things as they were. */
export function noteCommand(command: string): () => void {
  if (READS.test(command)) return () => {}
  const count = () => { written += 1; if (!TALKS.test(command)) settings += 1 }
  count()
  return count
}
/** Moves whenever anything has been written, `settingsWritten` only when that may have been a setting. */
export const anythingWritten = (): number => written
export const settingsWritten = (): number => settings

/** Reads something once and keeps it for as long as `state` says the same. Whoever asks meanwhile shares the one read. */
export function keptRead<T>(read: () => Promise<T>, state: () => unknown): () => Promise<T> {
  let kept: { state: unknown; value: Promise<T> } | null = null
  return () => {
    const now = state()
    if (kept !== null && kept.state === now) return kept.value
    const own = { state: now, value: read() }
    kept = own
    own.value.catch(() => { if (kept === own) kept = null })
    return own.value
  }
}
