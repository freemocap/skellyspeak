import { useCallback, useEffect, useRef, useState } from 'react'
import type { Difficulty, Persona, PersonaDetails, Snapshot } from '../../../generated/contracts'
import { currentWorkspace, executeAction, nativeError, readWorkspace } from '../../../platform/ipc/workspace'
import { whenQuiet } from '../../../platform/ipc/when-quiet'

/** A conversation moves on some forty times over one message. Who it is with, and how it is held, is read again when it
 * rests, which is also what the next message goes by. */
const REST_MS = 400
const LATEST_MS = 3000

/** Directory reads and explicit edits; no inference or automatic retries. */
export function useConversationDetails(chatId: string | null, revision: number) {
  const [directory, setDirectory] = useState<Snapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const readGeneration = useRef(0)
  const scope = useRef(chatId)
  scope.current = chatId
  const personaPending = useRef<Promise<Persona> | null>(null)
  const pending = useRef<Promise<void> | null>(null)
  const moved = useRef<(() => void) | null>(null)
  const refresh = useCallback(async () => {
    const generation = ++readGeneration.current
    const next = await currentWorkspace()
    if (generation === readGeneration.current) { setDirectory(next); setError(null) }
    return next
  }, [])
  useEffect(() => {
    if (!chatId) { setDirectory(null); return }
    let active = true
    const read = () => { void refresh().catch(reason => { if (active) setError(nativeError(reason)) }) }
    const soon = whenQuiet(read, REST_MS, LATEST_MS)
    moved.current = soon.ask
    read()
    return () => { active = false; readGeneration.current++; soon.stop(); moved.current = null }
  }, [chatId, refresh])
  useEffect(() => { moved.current?.() }, [revision])
  const conversation = directory?.conversations.find(item => item.id === chatId)
  const contact = directory?.contacts.find(item => item.id === conversation?.contactId)
  const persona = directory?.personas.find(item => item.id === contact?.personaId)

  const saveDifficulty = (difficulty: Difficulty): Promise<void> => {
    if (!conversation || !directory) return Promise.reject(new Error('Conversation settings are unavailable.'))
    if (pending.current) return Promise.reject(new Error('Wait for the current settings save.'))
    const owner = conversation
    setSaving(true); setError(null)
    const write = (async () => {
      try {
        const latest = await readWorkspace()
        if (scope.current !== owner.id) throw new Error('The selected conversation changed before saving.')
        const current = latest.conversations.find(item => item.id === owner.id)
        if (!current || current.settingsRevision !== owner.settingsRevision) throw new Error('Conversation settings changed. Reload before saving.')
        await executeAction(latest, { kind: 'updateSettings', conversationId: owner.id, expectedRevision: owner.settingsRevision, settings: { ...current.settings, difficulty } })
        await refresh()
      } catch (reason) { setError(nativeError(reason)); throw reason }
      finally { pending.current = null; setSaving(false) }
    })()
    pending.current = write
    return write
  }
  const savePersona = (owner: Persona, details: PersonaDetails): Promise<Persona> => {
    if (personaPending.current) return Promise.reject(new Error('Wait for the current persona save.'))
    const write = (async () => {
      try {
        const latest = await readWorkspace()
        await executeAction(latest, { kind: 'updatePersona', personaId: owner.id, expectedRevision: owner.revision, details })
        const next = await refresh()
        const saved = next.personas.find(item => item.id === owner.id)
        if (!saved) throw new Error('Saved persona is unavailable.')
        return saved
      } finally { personaPending.current = null }
    })()
    personaPending.current = write
    return write
  }
  const createConversation = async (contactId: string) => {
    const latest = await readWorkspace()
    const owner = latest.contacts.find(item => item.id === contactId && !item.archived)
    if (!owner) throw new Error('This contact is unavailable.')
    const receipt = await executeAction(latest, { kind: 'createConversation', contactId, title: 'Conversation' })
    return receipt.entityId
  }
  return { directory, conversation, contact, persona, error, saving, saveDifficulty, savePersona, createConversation,
    beforeSend: async () => { if (pending.current) await pending.current; if (personaPending.current) await personaPending.current },
  }
}
