import { voiceSpeed } from '../../domain/language/voice-speed'
import type { RunGuideAction } from '../../components/learning/GuideActions'
import { ErrorNotice } from '../../components/feedback/ErrorNotice'
import { ConversationErrorScope } from './reading/ConversationErrorScope'
import { ConversationReadingProvider } from './reading/ConversationReadingProvider'
import { useLookedUp } from './reading/useLookedUp'
import { LookingUpContext } from '../../components/reading/looking-up'
import { interruptSpeech } from '../../platform/audio/speech'
import { ConversationDirectionSettings } from './session/ConversationDirectionSettings'
import type { CoachControl, ConversationStartConfig } from '../../generated/contracts'
import { AskCoachContext } from '../../components/learning/AskCoachButton'
import { useI18n } from '../../components/localization/i18n'
import { TargetPhrase } from '../../components/reading/TargetPhrase'
import { TargetText } from '../../components/reading/TargetText'
import { TranscriptionInspector } from './speech/TranscriptionInspector'
import { useSpokenTake } from './speech/useSpokenTake'
import { useVillageReading } from './session/useVillageReading'
import { ConversationExport } from './session/ConversationExport'
import { PracticeDivider } from './messages/PracticeDivider'
import { LiveCoachReview } from './coaching/LiveCoachReview'
import { AccessOffer } from './session/AccessOffer'
import { OpeningStatus } from './session/OpeningStatus'
import { useNavigationStore } from '../../state/navigation/navigation'
import { ConversationStart } from './session/ConversationStart'
import { PersonaProfileDialog } from './partners/PersonaProfileDialog'
import { DifficultySelect } from '../../components/controls/DifficultySelect'
import { ConversationHeader, type DifficultyPlace } from './session/ConversationHeader'
import { ConversationSettings } from './session/ConversationSettings'
import { VoiceSpeed } from '../../components/controls/VoiceSpeed'
import { ToolbarIcon } from '../../components/controls/ToolbarIcon'
import { NewPersonaDialog } from './partners/NewPersonaDialog'
import { PersonaPicker } from './partners/PersonaPicker'
import { useConversationDetails } from './session/useConversationDetails'
import { AnswerComposer } from './composer/ways/AnswerComposer'
import { AnswerSwitch } from './composer/ways/AnswerSwitch'
import { IdeasKey } from '../../components/controls/IdeasKey'
import { answersIn } from '../../domain/conversation/answer-lines'
import { HelpSwitches } from '../../components/reading/HelpSwitches'
import { useAnswering } from './composer/ways/useAnswering'
import type { TakeLine } from '../../domain/conversation/answer-ways'
import { ShownHelp, useLineHelpStore, useShownHelp } from '../../state/settings/line-help'
import { WaysOffered } from './composer/ways/WaysOffered'
import { ErrorDetails } from '../../components/feedback/ErrorDetails'
import { RequestFailure } from './messages/RequestFailure'
import { ReceivedText } from './messages/PendingBubble'
import { PendingTurn } from './messages/PendingTurn'
import { useTurnDisplayKeys } from './messages/useTurnDisplayKeys'
import { usePartnerFirst } from './session/usePartnerFirst'
import { usePendingMessage } from './session/usePendingMessage'
import { ReadingPreferencesProvider } from '../../components/reading/ReadingPreferences'
import { configureRewardSounds, stopRewardSounds } from '../../platform/audio/reward-sounds'
import { RewardPresentationProvider } from './progress/RewardPresentation'
import { AiStatus } from './composer/AiStatus'
import { TurnReplyHelp } from './composer/TurnReplyHelp'
import { useSkillNavigationStore } from '../../state/navigation/skill-navigation'
import { aiTraySlot } from '../../state/navigation/ai-tray'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { openOverlay } from '../../domain/input/back'
import { noteFault } from '../../platform/diagnostics/faults'
import { dropGardenSeed } from '../../platform/ipc/garden'
import { createContact as createContactRequest, executeAction, executeFor, readWorkspace, nativeError } from '../../platform/ipc/workspace'
import type { Settings, StoredTurn } from '../../types'
import type { PersonaDetails } from '../../generated/contracts'
import type { TalkMoment } from '../../domain/world/talk'
import { unreportedInput, type InputEvidence } from '../../domain/learning/evidence/skills'
import { PracticeContext } from './session/PracticeContext'
import { SkillRewards } from './progress/SkillRewards'
import { XpChip, type ConversationProgressSection } from './progress/XpChip'
import { translatedName } from '../../domain/localization'
import { conversationProgressSectionId } from './progress/ConversationProgress'
import { isTauri, languageFor } from '../../platform/ipc/tauri'
import { languageLabel } from '../../domain/language/language-label'
import { personaName } from './partners/personaLimits'
import { useSettingsStore } from '../../state/settings/settings'
import { useSessionStore } from '../../state/session/session'
// Where the narrow-window layout puts the learner: the shell's navigation state
// decides it, so the type lives with that state.
import type { MobileLocation } from '../../state/navigation/navigation'
import { useMessageSpeech } from './speech/useMessageSpeech'
import { comboFromEvent } from '../../domain/input/keyboard'
import { LiveRecording } from '../../components/media/LiveRecording'
import { useRecorderLayout } from '../../components/media/useRecorderLayout'
import { ResizeHandle, useStoredSize } from '../../components/layout/ResizeHandle'
import { useUiDirection } from '../../components/localization/useUiDirection'
import { MicrophoneSelector } from '../../components/media/MicrophoneSelector'
import { MicrophoneCheck } from '../../components/media/MicrophoneCheck'
import { MicrophoneFailure } from '../../components/media/MicrophoneFailure'
import { EditFeedback } from './coaching/EditFeedback'
import { ConversationTurn, type TurnActions } from './messages/ConversationTurn'
import type { TurnShape } from './messages/TurnView'
import { DetailDialog } from '../../components/dialogs/DetailDialog'
import { AnalysisContent } from './reading/AnalysisContent'
import { PartnerMessageAnalysis } from './reading/PartnerMessageAnalysis'
import { CoachAnalysisPanel } from './coaching/CoachAnalysisPanel'
import { logInfo, logWarn } from '../../platform/diagnostics/log'
import { ChatHistory } from './session/ChatHistory'
import { latestAnswered } from '../../domain/conversation/turns'
import { revisionChanges } from '../../domain/conversation/revision-changes'
import { useConversation } from './session/useConversation'
import { useConversationScroll } from './messages/useConversationScroll'
import { useMicRecorder } from '../../platform/audio/useMicRecorder'
import { usePersistentToggle } from '../../components/persistence/usePersistentToggle'
import { useWidthTier } from '../../components/layout/useWidthTier'
import { reportFault } from '../../platform/diagnostics/faults'
import { needsProviderSetup } from '../../domain/access/providers'

/// Number of conversation stripe hues: the .chat[data-stripe] rules in
/// conversation/message styles and the --chat-stripe-* tokens in tokens.css.
const CHAT_STRIPES = 5

/** What the partner has said in a turn, as far as it has arrived. */
const spokenBy = (turn: StoredTurn): string => turn.assistant?.reply || turn.execution?.nativePreview?.capture?.text || ''

/** The conversation that is open: who it is with, and how often they have answered. */
export interface OpenChat { conversationId: string | null; contactId: string | null; replies: number }

export default function ConversationPage({
  active,
  nearby = false,
  nativePicker,
  mobileSurface,
  historyOpen = false,
  onHistoryOpenChange,
  onOpenSettings,
  onSkillStartReady,
  onGuideActionReady,
  onOpenChatReady,
  onPartnerChange,
  onWriteReady,
  layout = 'page',
  head,
  scene,
  news,
  aside,
  lines,
  ideas,
  overture,
  onMoment,
  onRestart,
}: {
  active: boolean
  /// The talk is closed, and whoever it was with is still there: what they were about to say is heard to its end.
  nearby?: boolean
  /// `visit` is the window a conversation with a villager is held in, over their village:
  /// only the conversation and the recorder, with `head` above them, which finds a place for
  /// the chat's own tools. `scene` begins what is said, `news` ends it, `aside` lies between it
  /// and the answer, and `lines` is what the learner could say next, above the answer, around the
  /// whole answers that are written for what was just said.
  /// `overture` is what they are about to say, where that is written already: it can be read
  /// before there is any AI to talk with.
  layout?: 'page' | 'visit' | 'visit-roomy'
  head?: (tools: ReactNode) => ReactNode
  scene?: ReactNode
  news?: ReactNode
  aside?: ReactNode
  lines?: (written: ReactNode) => ReactNode
  /// The key that unfolds them, for the row of controls under the answer, and beside it the switches
  /// for what stands with each of them, as long as they are there. `written`: whole answers can be
  /// among them, whatever else there is.
  ideas?: (help: ReactNode, written: boolean) => ReactNode
  overture?: string | null
  /// What was said last and who is doing what, for the village to show.
  onMoment?: (moment: TalkMoment) => void
  /// Archives the current villager visit and opens a fresh conversation with them.
  onRestart?: () => Promise<void>
  /// What each way to answer brings, where messages bring anything.
  /// The explanation-language picker, kept in the conversation settings panel.
  nativePicker: ReactNode
  mobileSurface: MobileLocation
  historyOpen?: boolean
  onHistoryOpenChange?: (open: boolean) => void
  /// Open the Settings modal. It lands on the AI provider section, which is
  /// where every "configure a provider" failure is asking the learner to go.
  onGuideActionReady?: (action: RunGuideAction | null) => void
  onSkillStartReady?: (action: ((language: string, variety: string, skillId: string, subskillId?: string | null) => Promise<void>) | null) => void
  /// Opens a chat the learner has walked into: its partner speaks first when
  /// nothing has been said there yet.
  onOpenChatReady?: (action: ((conversationId: string) => Promise<void>) | null) => void
  /// The contact the open conversation is with, or null for none, and how many
  /// messages they have answered.
  onPartnerChange?: (open: OpenChat) => void
  /// Puts a line that help outside the page offered into the message being written:
  /// all of it, or only its start.
  onWriteReady?: (action: TakeLine | null) => void
  onOpenSettings?: () => void
}) {
  const tr = useI18n()
  const workspace = useRef<HTMLDivElement>(null)
  const composer = useRef<HTMLDivElement>(null)
  const stopSpeechRef = useRef<() => void>(() => {})
  const selectionVersion = useSkillNavigationStore((state) => state.sequence)
  const skillSelection = useSkillNavigationStore((state) => state.selected)
  const selectSkill = useSkillNavigationStore((state) => state.select)
  const [selectedMessage, setSelectedMessage] = useState<{ id: number; side: 'user' | 'assistant' } | null>(null)
  const [pinnedId, setPinnedId] = useState<number | null>(null)
  const [sending, setSending] = useState(false)
  const [restarting, setRestarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const errorRef = useRef(error)
  errorRef.current = error
  const [input, setInputState] = useState('')
  const inputRevision = useRef(0)
  const setInput = useCallback((value: string | ((previous: string) => string)) => { inputRevision.current += 1; setInputState(value) }, [])
  const inputEvidence = useRef<InputEvidence>(unreportedInput())
  const draftRecording = useRef<string | null>(null)
  const [sentRecording, setSentRecording] = useState<{ recordingId: string; turnId: string } | null>(null)
  // A repair retains its source and explicitly confirms removal of dependent turns.
  const [editingTurnId, setEditingTurnId] = useState<number | null>(null)
  const [acceptedEditSource, setAcceptedEditSource] = useState<string | null>(null)
  const [editRevision, setEditRevision] = useState<number | null>(null)
  const [revisionConfirmation, setRevisionConfirmation] = useState<{ text: string; input: InputEvidence; revision: number; exchangeCount: number } | null>(null)
  const connection = useSessionStore((state) => state.connection)
  const signingIn = useSessionStore((state) => state.signingIn)
  const startHostedSignIn = useSessionStore((state) => state.startHostedSignIn)
  const settings = useSettingsStore((state) => state.settings)
  // Bumped when a settings **write** lands. Switching conversations reloads the
  // record without bumping it: a different scope is not a settings change.
  const settingsVersion = useSettingsStore((state) => state.revision)
  useEffect(() => {
    if (settings) configureRewardSounds(settings.xp_effects === false ? 'no' : settings.reward_sounds, settings.auto_speak)
    if (!active) stopRewardSounds()
  }, [settings?.xp_effects, settings?.reward_sounds, settings?.auto_speak, active])
  useEffect(() => () => stopRewardSounds(), [])
  const [panelTab, setPanelTab] = useState<'coaching' | 'progress'>('coaching')
  const [coachDraft, setCoachDraft] = useState('')
  const [coachRevealRequest, setCoachRevealRequest] = useState(0)
  const mode = useNavigationStore(state => state.mode)
  const [reviewing, setReviewing] = useState<Set<number>>(new Set())
  const consumeCoachDraft = useCallback(() => setCoachDraft(''), [])
  const { open: breakOpen, toggle: toggleBreak } = usePersistentToggle('skellyspeak_break', true)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [difficultyPlace, setDifficultyPlace] = useState<DifficultyPlace>('header')
  // Panel reload counter: bumped when the coach thread is reset externally.
  const [threadReload, setThreadReload] = useState(0)

  const streamRef = useRef<HTMLDivElement | null>(null)
  const breakRef = useRef<HTMLDivElement | null>(null)

  const settingsRef = useRef<Settings | null>(null)
  settingsRef.current = settings
  const sendRef = useRef<(text: string) => Promise<void>>(async () => {})
  const toggleMicRef = useRef<() => void>(() => {})
  const toggleBreakRef = useRef<() => void>(() => {})

  const setHistoryOpen = useCallback(
    (open: boolean) => onHistoryOpenChange?.(open),
    [onHistoryOpenChange]
  )

  /// Everything tied to the conversation leaving the screen. The turns
  /// themselves are set by whoever swapped them.
  const resetView = useCallback(() => {
    setPinnedId(null)
    setSelectedMessage(null)
    setCoachDraft('')
    setCoachRevealRequest(0)
    setReviewing(new Set())
    setError(null)
    setSending(false)
    setEditingTurnId(null)
    setAcceptedEditSource(null)
    setRevisionConfirmation(null)
    stopSpeechRef.current()
    setThreadReload((v) => v + 1)
  }, [])

  const {
    turns,
    chats,
    currentChatId,
    openChat,
    startNew: startNewConversation,
    startFromPhrase,
    startFromSkill,
    runGuideAction,
    removeChat,
    sendMessage,
    pendingReply,
    snapshotRevision,
    readError, retryRead, olderError, loadingOlder, loadOlder,
    snapshot,
  } = useConversation({
    settings,
    setHistoryOpen,
    resetView,
    active,
  })

  useEffect(() => {
    onSkillStartReady?.(settings && !sending ? startFromSkill : null)
    return () => onSkillStartReady?.(null)
  }, [onSkillStartReady, settings, sending, startFromSkill])

  // A sent message holds its place until native storage has its turn.
  const pending = usePendingMessage(turns)
  const pendingMessage = pending.message
  const releasePending = pending.release
  useEffect(() => releasePending(), [currentChatId, releasePending])
  const selectedChatRef = useRef(currentChatId)
  selectedChatRef.current = currentChatId
  const details = useConversationDetails(currentChatId, snapshotRevision)
  const [creatingConversation, setCreatingConversation] = useState(false)
  const creatingContactConversation = useRef(false)
  const [contactError, setContactError] = useState<string | null>(null)
  // A contact is the container; its entry shows the persona it speaks through.
  const contactChoices = (details.directory?.contacts ?? []).flatMap(contact => {
    const persona = details.directory?.personas.find(item => item.id === contact.personaId)
    return !contact.archived && persona && persona.languageId === settings?.target_language
      ? [{ id: contact.id, name: personaName(persona.details), symbol: persona.details.vibe[0] }]
      : []
  })
  const activeContactId = details.contact?.id ?? ''
  const contactChats = chats.filter(chat => details.directory?.conversations.some(item => item.id === chat.id && item.contactId === activeContactId))
  async function createContactConversation(contactId: string) {
    if (creatingContactConversation.current) return
    creatingContactConversation.current = true; setCreatingConversation(true); setContactError(null)
    try { await details.beforeSend(); await openChat(await details.createConversation(contactId)) }
    catch (reason) { setContactError(nativeError(reason)) }
    finally { creatingContactConversation.current = false; setCreatingConversation(false) }
  }
  // Choosing a persona means choosing the contact it speaks through: open that
  // contact's most recent conversation, or give them one if they have none.
  async function chooseContact(contactId: string) {
    if (contactId === activeContactId || creatingContactConversation.current) return
    const conversations = (details.directory?.conversations ?? []).filter(item => item.contactId === contactId && !item.archived)
    const recent = conversations.sort((a, b) => b.lastUsed - a.lastUsed)[0]
    if (recent) {
      creatingContactConversation.current = true; setCreatingConversation(true); setContactError(null)
      try { await details.beforeSend(); await openChat(recent.id) }
      catch (reason) { setContactError(nativeError(reason)) }
      finally { creatingContactConversation.current = false; setCreatingConversation(false) }
      return
    }
    await createContactConversation(contactId)
  }
  async function createPersona(next: PersonaDetails) {
    if (!settings || creatingContactConversation.current) return
    creatingContactConversation.current = true; setCreatingConversation(true); setContactError(null)
    try {
      await details.beforeSend()
      const conversation = await createContactRequest(settings.target_language, next)
      setNewPersonaOpen(false)
      await openChat(conversation)
    } catch (reason) { setContactError(nativeError(reason)); throw reason }
    finally { creatingContactConversation.current = false; setCreatingConversation(false) }
  }
  const [editingPersonaId, setEditingPersonaId] = useState<string | null>(null)
  const editingPersona = details.directory?.personas.find(item => item.id === editingPersonaId)
  const [newPersonaOpen, setNewPersonaOpen] = useState(false)
  // The tab shows the persona being talked to. Creating another belongs to the
  // header picker, so nothing here can overwrite this one by accident.
  function targetLanguageLabel(id: string) { return details.directory?.languages.find(item => item.id === id)?.name ?? id }

  useEffect(() => {
    // A settings **save** supersedes the missing-provider banner. The revision is
    // zero until a write lands, so a first read never clears a real failure.
    if (settingsVersion > 0 && errorRef.current && needsProviderSetup(errorRef.current)) {
      errorRef.current = null
      setError(null)
    }
  }, [settingsVersion, currentChatId])

  // The record describes the active conversation's scope, so switching chats
  // re-reads it. This does not bump the revision: nothing was written.
  useEffect(() => {
    void useSettingsStore.getState().load().catch((error: unknown) => reportFault('Loading settings', error))
  }, [currentChatId])

  const streamTail = pendingMessage ? `sending:${pendingMessage.key}:${pendingMessage.phase}`
    : (() => { const last = turns.filter(turn => !turn.replacedBy).at(-1); return last ? `${last.id}:${last.assistant ? 'reply' : 'pending'}` : null })()
  const streamScroll = useConversationScroll(streamRef, currentChatId, snapshot?.messages[0]?.sequence, snapshot && turns, streamTail, active)
  // New messages go to the tail; revisions stay at the message being edited.
  const jumpToLatest = useRef(streamScroll.jumpToLatest)
  jumpToLatest.current = streamScroll.jumpToLatest
  const pendingKey = pendingMessage?.key
  useEffect(() => { if (pendingKey && !pendingMessage?.editing) jumpToLatest.current() }, [pendingKey])

  const tier = useWidthTier()
  const visiting = layout !== 'page'
  // The window over the village is laid out like a phone until it is wide enough for both halves.
  const isMobile = visiting ? layout === 'visit' : tier !== 'full'
  const turnTo = useCallback((surface: MobileLocation) => {
    const navigation = useNavigationStore.getState()
    if (visiting) navigation.turnTo(surface); else navigation.openConversation(surface)
  }, [visiting])
  function openCoach(id?: number) {
    if (id !== undefined) setPinnedId(id)
    setPanelTab('coaching')
    if (!breakOpen) toggleBreak()
    if (isMobile) turnTo('panel')
    // Phones: opening moves no focus, so nothing scrolls to reveal the field and
    // no keyboard opens over the popover. The learner taps the field to ask.
    if (!isMobile) requestAnimationFrame(() => breakRef.current?.querySelector<HTMLTextAreaElement>('.coach-input')?.focus({ preventScroll: true }))
  }
  /** A header counter: the learning panel's Progress tab, scrolled to the section that leads with the counter's number. */
  function openProgress(section: ConversationProgressSection) {
    setPanelTab('progress')
    if (!breakOpen) toggleBreak()
    if (isMobile) turnTo('panel')
    requestAnimationFrame(() => document.getElementById(conversationProgressSectionId(section))?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }
  const [exportOpen, setExportOpen] = useState(false)
  const [inspectionOpen, setInspectionOpen] = useState(false)
  useEffect(() => setInspectionOpen(false), [currentChatId, active])
  useEffect(() => { draftRecording.current = null; setSentRecording(null) }, [currentChatId, active])
  const [analysisOpen, setAnalysisOpen] = useState(false)
  const guideCoachOpen = useRef(openCoach)
  guideCoachOpen.current = openCoach
  useEffect(() => {
    onGuideActionReady?.(async action => {
      await runGuideAction(action)
      if (action.kind === 'coach') {
        setCoachRevealRequest(request => request + 1)
        guideCoachOpen.current()
      }
    })
    return () => onGuideActionReady?.(null)
  }, [onGuideActionReady, runGuideAction])
  function askCoach(question: string) {
    setAnalysisOpen(false)
    setCoachDraft(question)
    openCoach()
  }
  useEffect(() => { setAnalysisOpen(false) }, [currentChatId, settingsVersion])
  const readingSettingsBusy = useNavigationStore(state => state.settingsBusy)
  const readingOverlay = useNavigationStore(state => state.overlay)
  const readingQuestion = useNavigationStore(state => state.readingQuestion)
  useEffect(() => {
    if (!readingQuestion || !active || !currentChatId || readingSettingsBusy || readingOverlay) return
    askCoach(readingQuestion)
    useNavigationStore.getState().draftReadingQuestion(null)
  }, [readingQuestion, active, currentChatId, readingSettingsBusy, readingOverlay])

  const onBubbleTap = useCallback(
    (id: number) => {
      setPinnedId(id)
      setAnalysisOpen(true)
    },
    []
  )
  const [startDraft, setStartDraft] = useState<{ id: string; value: ConversationStartConfig } | null>(null)
  // The header's partner menu, which the start card's Change partner also opens.
  const [partnerMenuOpen, setPartnerMenuOpen] = useState(false)
  const startConfiguration = startDraft?.id === currentChatId ? startDraft.value : details.conversation ? {
    difficulty: details.conversation.settings.difficulty, varietyId: details.conversation.settings.varietyId, direction: details.conversation.settings.direction,
  } : null
  const acceptingSend = useRef(false)
  useEffect(() => setSending(pendingReply || acceptedEditSource !== null), [pendingReply, snapshotRevision, acceptedEditSource])
  useEffect(() => {
    if (acceptedEditSource && turns.some(turn => turn.replacesTurnId === acceptedEditSource)) {
      setAcceptedEditSource(null)
      setEditingTurnId(null)
    }
  }, [acceptedEditSource, turns])
  /** Sends `text` as a new message, or as a revision of `editing`. It holds its
   * place from the first moment; a new message's text moves out of the draft
   * into its bubble, and if it is rejected the bubble keeps it with Retry. */
  async function submitText(text: string, made: InputEvidence, revision?: number,
    recording: string | null = made.modality === 'speech_transcript' ? draftRecording.current : null, editing: number | null = editingTurnId, fromDraft = true) {
    if (acceptingSend.current) return
    acceptingSend.current = true
    // What somebody had to look up before they answered. Putting an earlier message right answers nothing new.
    const provenance = editing === null ? { ...looked.found(), ...made } : made
    const submittedChatId = currentChatId
    const submittedRecording = recording
    const edited = editing !== null ? turns.find(item => item.id === editing) : undefined
    // A recording's text fills the bubble that has held its place since it stopped.
    const key = submittedRecording && pendingMessage?.phase === 'transcribing' ? pendingMessage.key : submittedRecording ?? crypto.randomUUID()
    pending.hold({ key, editing: edited?.turnId ? { id: edited.id, turnId: edited.turnId } : null, text, phase: 'sending' })
    if (editing === null && fromDraft) {
      setInput('')
      inputEvidence.current = unreportedInput()
      answering.clear()
    }
    const submittedDraftRevision = inputRevision.current
    let acceptedTurnId: string | null = null
    let editedSource: string | null = null
    setSending(true)
    setError(null)
    try {
      await details.beforeSend()
      if (selectedChatRef.current !== submittedChatId) return
      if (editing !== null) {
        const turn = edited
        if (!turn?.turnId || !snapshot || revision === undefined) throw new Error('Revision source is unavailable. Reopen the message to edit it.')
        acceptedTurnId = (await executeAction(snapshot, { kind: 'reviseTurn', conversationId: snapshot.conversationId, turnId: turn.turnId, text, input: provenance, expectedRevision: revision })).entityId
        editedSource = turn.turnId
      } else if (snapshot && !snapshot.opening && turns.length === 0) {
        if (!startConfiguration) throw new Error('Conversation settings are unavailable.')
        const { conversationId } = snapshot
        acceptedTurnId = (await executeFor(conversationId, expectedRevision => ({ kind: 'startConversation', conversationId, configuration: startConfiguration, message: text, input: provenance, expectedRevision }), () => selectedChatRef.current === submittedChatId)).entityId
      } else acceptedTurnId = (await sendMessage(text, currentChatId, provenance)).entityId
      if (selectedChatRef.current !== submittedChatId) return
      if (submittedRecording && acceptedTurnId) {
        setSentRecording({ recordingId: submittedRecording, turnId: acceptedTurnId })
        if (draftRecording.current === submittedRecording) draftRecording.current = null
      }
      if (fromDraft && inputRevision.current === submittedDraftRevision) {
        setInput('')
        inputEvidence.current = unreportedInput()
      }
      if (editedSource) setAcceptedEditSource(editedSource)
      setRevisionConfirmation(null)
    } catch (reason) {
      if (selectedChatRef.current !== submittedChatId) return
      if (editing !== null) {
        // An edit stays in the composer, so the learner can adjust, resend or cancel it.
        pending.release(key)
        setError(nativeError(reason))
        if (inputRevision.current === submittedDraftRevision) setInput(text)
      } else pending.fail(key, nativeError(reason), () => submitRef.current(text, provenance, undefined, submittedRecording, null, false))
      setRevisionConfirmation(null)
      setEditRevision(null)
      setSending(false)
    } finally { acceptingSend.current = false }
  }
  const submitRef = useRef(submitText)
  submitRef.current = submitText
  // Nobody can answer anything before there is AI access.
  const unanswerable = turns.length === 0 && !error && !sending && connection?.configured === false
  const foretold = visiting && unanswerable ? overture ?? null : null
  const { greet, arriving } = usePartnerFirst({
    chatId: currentChatId,
    begun: snapshot && startConfiguration ? snapshot.opening !== null || turns.length > 0 || pendingMessage !== null : null,
    start: startConfiguration && connection?.configured !== false ? () => startConversation(startConfiguration) : null,
    waits: visiting,
  })
  // The learner's line counts from the moment it is sent, theirs from its first word.
  const saidTurns = turns.filter(turn => !turn.replacedBy)
  const latest = (said: (turn: StoredTurn) => boolean) => saidTurns.reduce((last, turn, index) => said(turn) ? index : last, -1)
  const theirTurn = latest(turn => spokenBy(turn) !== '')
  const myTurn = pendingMessage?.text && !pendingMessage.editing ? saidTurns.length : latest(turn => turn.user !== null)
  const theirText = theirTurn < 0 ? null : spokenBy(saidTurns[theirTurn])
  const myText = myTurn < 0 ? null : saidTurns[myTurn]?.user ?? pendingMessage?.text ?? null
  const looked = useLookedUp(visiting ? theirText : null, (text, start) => {
    // Whatever somebody looks up in the words of a villager is planted, and comes up again in the garden.
    const messageId = saidTurns.find(turn => spokenBy(turn) === text)?.assistant?.messageId
    if (messageId) dropGardenSeed({ messageId, start }).catch((error: unknown) => noteFault('Garden', error))
  })
  // Until the first line of somebody walked up to is on record, the chat still looks as
  // if nobody had begun it, and a message would try to begin it a second time.
  const occupied = sending || arriving

  async function startConversation(configuration: ConversationStartConfig) {
    if (acceptingSend.current || sending) throw new Error('A conversation action is already pending.')
    if (!snapshot || snapshot.conversationId !== currentChatId) throw new Error('The conversation is not ready.')
    const reviewed = snapshot
    const owner = currentChatId
    acceptingSend.current = true
    setSending(true)
    try {
      await details.beforeSend()
      if (selectedChatRef.current !== owner) throw new Error('The conversation changed before starting.')
      const { conversationId } = reviewed
      await executeFor(conversationId, expectedRevision => ({ kind: 'startConversation', conversationId, configuration, message: null, input: null, expectedRevision }), () => selectedChatRef.current === owner)
    } catch (reason) {
      if (selectedChatRef.current === owner) setSending(false)
      throw reason
    } finally { acceptingSend.current = false }
  }

  async function send(text: string) {
    const message = text.trim()
    if (!message || acceptingSend.current || (occupied && editingTurnId === null)) return
    const provenance = { ...answering.made(message), revision: editingTurnId !== null }
    stopSpeechRef.current()
    if (editingTurnId !== null) {
      const turn = turns.find(item => item.id === editingTurnId)
      const scope = snapshot?.revisionSuffixCounts.find(item => item.turnId === turn?.turnId)
      if (!scope || !snapshot) { setError('Revision source is unavailable. Reopen the message to edit it.'); return }
      // A failed admission requires a fresh native preview; the draft stays intact.
      const revision = editRevision ?? snapshot.revision
      if (scope.exchangeCount) {
        setRevisionConfirmation({ text: message, input: provenance, revision, exchangeCount: scope.exchangeCount })
        return
      }
      await submitText(message, provenance, revision)
    } else await submitText(message, provenance)
  }
  sendRef.current = send

  const cancelEdit = useCallback(() => {
    inputEvidence.current = unreportedInput()
    setEditingTurnId(null)
    setInput('')
  }, [])
  toggleBreakRef.current = toggleBreak
  // Configurable keyboard shortcuts. Modifier combos work while typing;
  // the handler ignores repeat events and the shortcut-capture inputs.
  useEffect(() => {
    const shortcuts = settings?.shortcuts
    if (!shortcuts) return
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return
      const target = e.target as HTMLElement | null
      if (target?.closest?.('[data-shortcut-capture]')) return
      const combo = comboFromEvent(e)
      const inField = /^(input|textarea|select)$/i.test(target?.tagName ?? '')
      const hasMod = e.ctrlKey || e.altKey || e.metaKey
      if (!hasMod && inField) return
      if (combo === shortcuts.mic) {
        e.preventDefault()
        toggleMicRef.current()
      } else if (combo === shortcuts.panel) {
        e.preventDefault()
        toggleBreakRef.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [settings?.shortcuts])

  const activeTurns = turns.filter(turn => !turn.replacedBy)
  const turnDisplayKeys = useTurnDisplayKeys(currentChatId, turns)
  const editingTurn = turns.find((turn) => turn.id === editingTurnId)
  /** Coach controls act on the turn's decision as it is when they run. */
  const coachControl = async (turnId: string, control: CoachControl): Promise<void> => {
    if (!snapshot) throw new Error('Coaching is unavailable.')
    await executeAction(snapshot, { kind: 'coachControl', turnId, control })
  }
  const editChanges = editingTurn?.user != null ? revisionChanges(editingTurn.user, input) : 0
  const explicitlySelectedTurn = activeTurns.find(turn => turn.id === selectedMessage?.id)
  const selectedTurn = explicitlySelectedTurn ?? activeTurns.at(-1)
  const selectedSide = explicitlySelectedTurn ? selectedMessage!.side : selectedTurn?.assistant ? 'assistant' : 'user'
  useEffect(() => { if (selectedMessage && !explicitlySelectedTurn) setSelectedMessage(null) }, [selectedMessage, explicitlySelectedTurn])
  const selectMessage = (id: number, side: 'user' | 'assistant'): void => {
    setSelectedMessage({ id, side })
    setPanelTab('coaching')
    if (!breakOpen) toggleBreak()
    if (isMobile) turnTo('panel')
  }
  const coachedTurn = selectedTurn ?? activeTurns.find(turn => turn.id === pinnedId) ?? activeTurns.at(-1)
  const editBlocked = acceptingSend.current || acceptedEditSource !== null
  const canEdit = (turn: TurnShape): boolean => Boolean(turn.turnId) && turn.user !== null
  /** Puts a sent message in the composer; sending replaces it. */
  const startEdit = (selected: TurnShape): void => {
    setEditingTurnId(selected.id)
    setEditRevision(snapshot?.revision ?? null)
    setInput(selected.user ?? '')
    setError(null)
    inputEvidence.current = { ...unreportedInput(), recording_ids: snapshot?.turns.find(turn => turn.id === selected.turnId)?.recordingIds }
    // On phones, leave the microphone visible until the learner taps to type.
    if (!isMobile) composer.current?.querySelector('textarea')?.focus()
  }
  const latestAssistantId = latestAnswered(activeTurns)?.id ?? null

  // Romanization shows for targets whose script needs it (Arabic → ALA-LC).
  const showRomanization =
    settings != null && languageFor(settings.target_language, settings.target_variety)?.romanization != null

  // RTL targets render message lines right-to-left.
  const rtl =
    settings != null && languageFor(settings.target_language, settings.target_variety)?.direction === 'rtl'

  useEffect(() => {
    onOpenChatReady?.(async id => { await openChat(id); greet(id) })
    return () => onOpenChatReady?.(null)
  }, [onOpenChatReady, openChat, greet])

  // Between two chats the last partner stands until the next one has been read.
  const partnerId = currentChatId && !details.conversation ? undefined : details.contact?.id ?? null
  const answered = activeTurns.filter(turn => turn.user !== null && turn.assistant?.messageId).length
  useEffect(() => { if (partnerId !== undefined) onPartnerChange?.({ conversationId: currentChatId, contactId: partnerId, replies: answered }) }, [onPartnerChange, currentChatId, partnerId, answered])

  const savingReading = useSettingsStore((state) => state.savingPreference)
  const toggleSetting = useSettingsStore((state) => state.setPreference)
  const setVoiceSpeed = useSettingsStore(state => state.setVoiceSpeed)

  const targetLanguage = settings ? languageFor(settings.target_language, settings.target_variety) : null
  const nativeLanguage = settings ? languageFor(settings.native_language, settings.native_variety) : null
  const targetLanguageName = targetLanguage ? languageLabel(targetLanguage, tr.locale) : ''
  const nativeLanguageName = nativeLanguage ? languageLabel(nativeLanguage, tr.locale) : ''
  const romanized = Boolean(targetLanguage?.romanization)
  const pinnedTurn = activeTurns.find(t => t.id === (pinnedId ?? latestAssistantId) && t.assistant) ?? null

  const mic = useMicRecorder({
    owner: active && currentChatId ? { kind: 'conversation', id: currentChatId } : null,
    onTranscribe: (text, recordingId) => {
      if (text) {
        draftRecording.current = recordingId
        inputEvidence.current.modality = 'speech_transcript'
        const autoSend = settingsRef.current?.auto_send && (!occupied || editingTurnId !== null)
        inputEvidence.current.recording_ids = autoSend
          ? [recordingId]
          : [...new Set([...(inputEvidence.current.recording_ids ?? []), recordingId])]
        if (autoSend) {
          logInfo('[mic] auto-send enabled — sending transcription')
          void sendRef.current(text)
        } else {
          setInput((prev) => (prev ? `${prev} ${text}` : text))
        }
      } else logWarn('[mic] transcription was empty (silence?)')
    },
  })
  const { ideas: unfolded, show: showLineHelp } = useLineHelpStore()
  const answering = useAnswering({
    language: targetLanguage, device: settings ? settings.microphone_device_id : undefined, recording: mic.recording, editing: editingTurnId !== null,
    ideas: unfolded ? answersIn(activeTurns.at(-1)?.assistant?.lines).map(({ text }) => text) : [],
    evidence: inputEvidence, onInput: setInput, field: () => composer.current?.querySelector<HTMLTextAreaElement>('.field') ?? null, about: `${currentChatId} ${latestAssistantId}`, onTakeReady: onWriteReady,
    submit: (text, evidence) => { if (!occupied) void submitText(text, evidence, undefined, null, null, false) },
  })
  // With Auto-send a recording is sent the moment it stops, so its message holds
  // its place while it is transcribed. A failed take keeps it, with Retry sending
  // the same audio again; a take whose text went to the draft, or that held no
  // speech, lets it go.
  const take = mic.pendingRecordings.at(-1) ?? null
  const takeKey = take ? `${take.recordingId}:${take.state}` : null
  const autoSends = Boolean(settings?.auto_send) && (!occupied || editingTurnId !== null)
  const followedTake = useRef<string | null>(null)
  useEffect(() => {
    if (!take || followedTake.current === takeKey) return
    followedTake.current = takeKey
    if (take.state === 'processing') {
      if (autoSends) pending.hold({ key: take.recordingId, editing: editingTurn?.turnId ? { id: editingTurn.id, turnId: editingTurn.turnId } : null, text: null, phase: 'transcribing' })
    } else if (take.state === 'failed') pending.fail(take.recordingId, nativeError(take.failure), () => mic.retry(take.recordingId))
    else pending.release(take.recordingId, 'transcribing')
  }, [takeKey])
  const takeFailed = take?.state === 'failed' ? take : null
  const speech = useMessageSpeech(snapshot, currentChatId, Boolean(settings?.auto_speak), active, voiceSpeed(settings), (settings?.master_volume ?? 100) * (settings?.voice_volume ?? 100) / 10000, mic.recording || mic.transcribing, nearby)
  stopSpeechRef.current = () => { speech.stop(); interruptSpeech() }
  // Between an answer and its first sound they are about to speak, and nobody turns away from them.
  const voicing = speech.phase === 'preparing' || speech.phase === 'buffering'
  const doing = mic.recording ? 'recording' : speech.phase === 'playing' ? 'speaking' : unanswerable ? null : occupied || pendingReply || mic.transcribing || voicing ? 'thinking' : answering.puzzled ? 'puzzled' : null
  useEffect(() => {
    onMoment?.({ theirs: foretold ? { turn: 0, text: foretold } : theirText === null ? null : { turn: theirTurn, text: theirText }, mine: myText === null ? null : { turn: myTurn, text: myText }, doing, way: answering.way })
  }, [onMoment, foretold, theirTurn, theirText, myTurn, myText, doing, answering.way])
  useVillageReading({ visiting, conversationId: currentChatId, snapshot, voicing })
  const toggleMic = () => { stopSpeechRef.current(); void mic.toggleMic() }
  // Tap or Hold: in Hold the microphone records while the pad is held down.
  const [voiceMode, setVoiceMode] = useState<'tap' | 'hold'>('tap')
  const holdSession = useRef<{ ready: Promise<void>; released: boolean } | null>(null)
  const holdStart = () => {
    if (holdSession.current || mic.recording || mic.transcribing) return
    stopSpeechRef.current()
    holdSession.current = { ready: mic.toggleMic(), released: false }
  }
  const holdEnd = () => {
    const session = holdSession.current
    if (!session || session.released) return
    session.released = true
    const stopped = mic.stopMic()
    void Promise.all([session.ready, stopped]).then(() => {
      if (holdSession.current === session) holdSession.current = null
    })
  }
  toggleMicRef.current = toggleMic
  const [recordingSettings, setRecordingSettings] = useState(false)
  // Opened reply help keeps the height it is dragged to, so the learner decides how much it takes.
  const [helpPlace, setHelpPlace] = useState<HTMLElement | null>(null)
  const [replyHelpHeight, setReplyHelpHeight] = useStoredSize('reply-help')
  const uiDirection = useUiDirection()
  const recorder = useRecorderLayout('chat', uiDirection)

  // Where the docked coach panel does not fit (compact and narrow), the coach
  // covers the conversation as a sheet: Back, Escape, the scrim and its close
  // control fold it away.
  const coachCovers = isMobile && mobileSurface === 'panel'
  const closeCoach = useCallback(() => turnTo('chat'), [turnTo])
  useEffect(() => {
    if (!active || !coachCovers) return
    const release = openOverlay(closeCoach)
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') closeCoach() }
    window.addEventListener('keydown', onKey)
    return () => { release(); window.removeEventListener('keydown', onKey) }
  }, [active, coachCovers, closeCoach])
  // The coach slides in only after the learner opens it, not on first open of the page.
  const [surfaceSwitched, setSurfaceSwitched] = useState(false)
  const shownSurface = useRef(mobileSurface)
  useEffect(() => {
    if (shownSurface.current === mobileSurface) return
    shownSurface.current = mobileSurface
    setSurfaceSwitched(true)
  }, [mobileSurface])
  const latestTurn = activeTurns.at(-1)
  // Bind the recording to the accepted send receipt, never to matching text.
  const spoken = useSpokenTake(mic.lastTake)
  const recordingTurnId = spoken && sentRecording?.recordingId === spoken.recordingId
    ? activeTurns.find(turn => turn.turnId === sentRecording?.turnId)?.id ?? null : null
  const inspectLatest = () => useNavigationStore.getState().inspectAi({ conversationId: snapshot?.conversationId ?? null, turnId: latestTurn?.turnId ?? null, operationKind: null })
  const replyHelp = (turn = latestTurn, inline = false) => (
    <ConversationErrorScope conversationId={snapshot?.conversationId} turn={turn?.execution}>
      <TurnReplyHelp inline={inline} place={inline ? null : helpPlace} turn={turn} conversationId={snapshot?.conversationId} onAsk={askCoach} busy={sending}
        onUse={answering.use} />
    </ConversationErrorScope>
  )
  // A new conversation's voice panel suggests the authored greeting to say.
  const greeting = turns.length === 0 && snapshot && !snapshot.opening ? snapshot.starterGreeting : null
  const greetingPrompt = greeting ? tr.rich('Say {greeting}', { greeting: <>
    <b className="target-word"><bdi dir={rtl ? 'rtl' : 'ltr'}><TargetText text={greeting.text} /></bdi></b>
    {greeting.romanized && <> (<bdi dir="ltr">{greeting.romanized}</bdi>)</>}
  </> }) : undefined
  const composerActivity = (
    <div className="composer-activity">
      <AiStatus transcribing={mic.transcribing} scheduling={sending && !pendingReply} turns={snapshot?.turns ?? []}
        synthesizing={speech.phase === 'preparing'} buffering={speech.phase === 'buffering'} latest={latestTurn?.assistant ? latestTurn.execution ?? undefined : undefined} onInspectLatest={inspectLatest}
        beside={null} />
    </div>
  )
  const traySlot = <div className="ai-tray-slot" ref={active && !coachCovers ? aiTraySlot : undefined} />
  const coachButton = <button type="button" className="chat-coach" aria-label={tr("Coach")} aria-expanded={coachCovers} onClick={() => openCoach()}>
    <ToolbarIcon name="idea" size={15} /><span>{tr("Coach")}</span></button>
  const answerSwitch = <AnswerSwitch here={{ ...answering.here, way: answering.way }} saying={answering.saying} small={isMobile} disabled={mic.recording || mic.transcribing || mic.starting} onChoose={answering.choose} />
  // On the very first level everything says what it means.
  // Whoever is at the beginning gets every help with what they can say, until they turn it off.
  const beginning = ['absolute_zero', 'beginner'].includes(details.conversation?.settings.difficulty ?? '')
  const shownHelp = useShownHelp({ meanings: beginning, sounds: showRomanization && (beginning || settings?.always_romanize === true) })
  const helpSwitches = <HelpSwitches shown={shownHelp} onShow={showLineHelp} letters={showRomanization} />
  const microphoneBusy = !settings || mic.starting || mic.recording || mic.transcribing
  const { way } = answering
  // The switches for what stands with a line are there as long as there are lines: one to read aloud, those the answer is
  // made of, or those that were unfolded. While what was heard waits to be sent, there are none.
  const waits = way === 'said' && !mic.recording && input.length > 0
  // Whole answers can be written as soon as there is something to answer, for whoever has to find the words themselves.
  const written = (way === 'said' || way === 'typed') && !occupied && Boolean(latestTurn?.assistant?.messageId)
  const ideasKey = (beside: ReactNode) => ideas ? ideas(beside, written) : written && <><IdeasKey open={unfolded} onToggle={() => showLineHelp({ ideas: !unfolded })} />{unfolded && beside}</>
  const help = waits ? null : way === 'said' && answering.offered !== null ? helpSwitches : way === 'picked' ? <>{ideasKey(null)}{helpSwitches}</> : ideasKey(helpSwitches)
  // One thin row for everything else. On a phone the help makes room for what the AI is at, which nobody needs it for.
  const working = isMobile && doing === 'thinking' && !voicing
  // Words to build with bring ideas of their own, which are behind the same key.
  const controls = (own?: ReactNode) => <>{answerSwitch}{!working && (way === 'built' ? <>{own ?? ideasKey(null)}{helpSwitches}</> : <>{help}{own}</>)}{composerActivity}
    {isMobile && <span className="composer-more">{replyHelp()}{coachButton}</span>}</>
  const chatComposer = (
        <div className="composer" data-editing={editingTurnId !== null ? "" : undefined} ref={composer}>
          {editingTurnId !== null && (
            <div className="edit-banner">
              <ToolbarIcon name="edit" size={15} />
              <strong>{acceptedEditSource ? tr("Edit saved. Updating…") : tr("Fix your message")}</strong>
              {!acceptedEditSource && editingTurn?.user != null && <span className="edit-banner-changes">{editChanges === 0
                ? tr("Sending replaces your message") : tr("Changes from your original", { count: editChanges })}</span>}
              <button type="button" disabled={acceptedEditSource !== null} onClick={cancelEdit}>
                {tr("Cancel")}</button>
            </div>
          )}
          {editingTurn && !acceptedEditSource && <EditFeedback onControl={editingTurn.turnId ? control => coachControl(editingTurn.turnId!, control) : undefined} key={editingTurn.id} decision={editingTurn.coachDecision} feedback={editingTurn.coach} error={editingTurn.coachError} reviewing={reviewing.has(editingTurn.id)} />}
          {/* A failed take offers Retry, which sends its audio again; its message's
              bubble shows it when Auto-send had sent it. */}
          {mic.failure != null && !(takeFailed && pendingMessage?.key === takeFailed.recordingId) && <MicrophoneFailure failure={mic.failure} busy={mic.recording || mic.transcribing || signingIn}
            onRetry={takeFailed ? () => mic.retry(takeFailed.recordingId) : undefined} onRecordAgain={toggleMic} onSignIn={() => void startHostedSignIn()}
            onUseDefault={() => void useSettingsStore.getState().update(current => ({ ...current, microphone_device_id: null }), 'Changing microphone').then(() => toggleMicRef.current())} />}
          {/* Help that is open lies over the whole width, above the answer. Its top edge is a grip. */}
          <div className="composer-help" ref={setHelpPlace} data-sized={replyHelpHeight === null ? undefined : ''}
            style={replyHelpHeight === null ? undefined : { '--reply-help-height': `${Math.round(replyHelpHeight)}px` } as CSSProperties}>
            <ResizeHandle className="reply-help-resize" label={tr("Resize the reply help panel")} axis="y" grow={-1} size={replyHelpHeight}
              min={120} max={Math.round(window.innerHeight * 0.8)} onResize={setReplyHelpHeight}
              measure={() => composer.current?.querySelector('.composer-help .reply-help')?.getBoundingClientRect().height ?? 0} />
          </div>
          {/* The AI View's tray rises here, right above the pill that opens it, while this conversation
              shows and the coach does not cover it. */}
          {isMobile && traySlot}
          <AnswerComposer answering={answering} active={active} busy={occupied}
            message={latestTurn?.assistant?.messageId ? { id: latestTurn.assistant.messageId, lines: latestTurn.assistant.lines } : null}
            script={{ lang: targetLanguage?.languageTag, dir: rtl ? 'rtl' : 'ltr' }} shown={shownHelp}
            greeting={greeting ?? null} lead={lines} controls={controls} voice={{
              settingsOpen: recordingSettings, onSettings: setRecordingSettings, prompt: greetingPrompt,
              // The picture goes as soon as the message is on its way, or lies there as a draft.
              stream: mic.starting || mic.recording || (mic.transcribing && !autoSends) ? <LiveRecording active={mic.recording} source={mic.waveSource} spectrum={mic.spectrum} time={recorder.time} /> : null,
              layout: recorder, mode: voiceMode, onMode: setVoiceMode, onHoldStart: holdStart, onHoldEnd: holdEnd, autoSend: settings?.auto_send ?? false, onAutoSend: () => void toggleSetting('auto_send'),
              microphoneSelector: <MicrophoneSelector value={settings?.microphone_device_id ?? null} disabled={microphoneBusy}
                onChange={microphone_device_id => { void useSettingsStore.getState().update(current => ({ ...current, microphone_device_id }), 'Changing microphone') }} />,
              microphoneCheck: <MicrophoneCheck device={settings?.microphone_device_id ?? null} disabled={microphoneBusy} />,
              device: settings ? settings.microphone_device_id : undefined, silentTake: mic.silentTake !== null, onDismissSilentTake: mic.dismissSilentTake, micShortcut: settings?.shortcuts.mic,
              input, available: isTauri && connection?.configured === true, sending: editingTurnId !== null ? acceptingSend.current || acceptedEditSource !== null : occupied,
              health: mic.health, deviceLabel: mic.deviceLabel, starting: mic.starting, recording: mic.recording, transcribing: mic.transcribing,
              targetLanguageTag: targetLanguage?.languageTag, targetLanguageName: targetLanguage?.endonym ?? '',
              onInput: setInput, onSend: text => { void send(text) }, onDiscardRecording: mic.cancel, onToggleRecording: toggleMic,
            }} />
        </div>
  )

  // Both surfaces share message capabilities, availability and action handlers. What a message can do stays the same
  // object, so that a message is drawn again only when something about it has changed.
  const handlers = useRef<TurnActions | null>(null)
  handlers.current = {
    startPhrase: startFromPhrase,
    showActivity: turnId => useNavigationStore.getState().inspectAi({ conversationId: snapshot?.conversationId ?? null, turnId, operationKind: null }),
    controlReply: async (turnId, control) => { await executeAction(await readWorkspace(), { kind: 'controlTurn', turnId, control }) },
    retryGloss: async operationId => { await executeAction(await readWorkspace(), { kind: 'retryGloss', operationId }) },
    askCoach, select: selectMessage, tap: onBubbleTap,
    play: speech.resume, seek: speech.seek, stop: speech.stop,
    expandRecording: () => setInspectionOpen(true),
    addContext: async (turnId, note) => { await executeAction(await readWorkspace(), { kind: 'reassessFeedback', turnId, note }) },
    retryHelp: async turnId => { await executeAction(await readWorkspace(), { kind: 'controlTurn', turnId, control: 'retry' }) },
    coach: coachControl, edit: startEdit,
  }
  const [act] = useState(() => Object.fromEntries((Object.keys(handlers.current!) as (keyof TurnActions)[])
    .map(name => [name, (...args: unknown[]) => (handlers.current![name] as (...args: unknown[]) => unknown)(...args)])) as unknown as TurnActions)
  const quiet = mic.recording || mic.transcribing
  const renderTurn = (turn: typeof activeTurns[number], onlySide?: 'user' | 'assistant') => {
    const messageId = turn.assistant?.messageId, own = Boolean(messageId) && speech.messageId === messageId, retained = messageId && speech.retained?.audio.messageId === messageId ? speech.retained : null
    return <ConversationTurn key={onlySide ? `message:${onlySide}:${turn.turnId ?? turn.id}` : turn.turnId ? turnDisplayKeys.get(turn.turnId) : turn.id}
      turn={turn} conversationId={snapshot?.conversationId} onlySide={onlySide} visiting={visiting} native={isTauri}
      pendingEdit={pendingMessage?.editing?.id === turn.id ? pendingMessage : undefined}
      editing={turn.id === editingTurnId} editable={canEdit(turn)} editDisabled={editBlocked}
      reviewing={turn.analysisState === 'pending' || reviewing.has(turn.id)}
      selectedSide={selectedTurn?.id === turn.id && (!visiting || !isMobile || coachCovers) ? selectedSide : undefined}
      focused={!(visiting && isMobile) && (pinnedId ?? latestAssistantId) === turn.id}
      speechError={speech.failure?.messageId === messageId ? speech.failure ?? undefined : undefined}
      retained={retained} time={retained ? speech.time : 0} playing={own && speech.phase === 'playing'} preparing={own && (speech.phase === 'preparing' || speech.phase === 'buffering')}
      quiet={quiet} active={active} rate={voiceSpeed(settings)} volume={(settings?.master_volume ?? 100) * (settings?.voice_volume ?? 100) / 10000}
      recording={turn.id === recordingTurnId ? spoken : null}
      rtl={rtl} act={act} />
  }

  const practised = settings?.target_language, selectedSkill = skillSelection && skillSelection.target === practised ? skillSelection.skillId : null
  const practising = useMemo(() => ({ chatId: currentChatId, selectionVersion, selected: selectedSkill, select: (skillId: string) => { if (!practised) throw new Error('Settings are not loaded'); selectSkill({ target: practised, skillId }) } }),
    [currentChatId, selectionVersion, selectedSkill, practised, selectSkill])

  // The coach: beside the conversation at full width; a full-screen modal where
  // the docked panel does not fit (compact and narrow).
  const coachSeen = useRef(false)
  coachSeen.current ||= active && (isMobile ? coachCovers : breakOpen)
  const coachPanel = (
      <section
        className={`break ${breakOpen || isMobile ? '' : 'collapsed'}`}
        ref={breakRef}
      >
        {!breakOpen && !isMobile && <button type="button" className="break-edge" onClick={toggleBreak} aria-expanded={false}><ToolbarIcon name="idea" size={16} /><span>{tr("Coach")}</span></button>}

        {/* Private coaching and message assessment, from when somebody first looks. */}
        {currentChatId && coachSeen.current && <CoachAnalysisPanel
          targetLanguageName={targetLanguage ? translatedName(tr.locale, targetLanguage.name) : ''}
          key={`${currentChatId}:${settings?.target_language}:${settings?.native_language}:${threadReload}`}
          coachingContent={<>{selectedTurn && renderTurn(selectedTurn, selectedSide)}{selectedTurn && selectedSide === 'assistant' ? <AnalysisContent showMessages={false} replyHelp={replyHelp(selectedTurn, true)} partnerOnly requestOnOpen={false} key={selectedTurn.turnId} turn={selectedTurn} conversationId={snapshot?.conversationId} onAsk={askCoach} nativeLanguageName={nativeLanguageName} showRomanization={showRomanization} rtl={rtl} /> : <>
          <LiveCoachReview key={coachedTurn?.id} revealOnView={!selectedTurn} turn={coachedTurn} onEdit={coachedTurn && canEdit(coachedTurn) && !editBlocked && editingTurnId !== coachedTurn.id ? () => startEdit(coachedTurn) : undefined} visible={active && mode === 'practice' && panelTab === 'coaching' && (isMobile || breakOpen)} nativeLanguageName={nativeLanguageName} rtl={rtl} onControl={async control => {
            if (!coachedTurn?.turnId) throw new Error('Coaching is unavailable.')
            await coachControl(coachedTurn.turnId, control)
          }} /></>}</>}
          chatId={currentChatId}
          conversationBusy={sending || details.saving}
          onCollapse={isMobile ? closeCoach : toggleBreak}
          tab={panelTab}
          onTab={setPanelTab}
          autoSendDraft
          draftQuestion={coachDraft}
          revealRequest={coachRevealRequest}
          onDraftConsumed={consumeCoachDraft}
          pinnedTurn={pinnedTurn}
          nativeLanguageName={nativeLanguageName}
          showRomanization={showRomanization}
          rtl={rtl}
        />}

      </section>
  )

  // The difficulty select sits beside the partner whenever the header has room
  // for it. The header measures its own room and says when the select has to
  // lead the settings sheet instead; it is never wrapped onto a second row.
  const difficultyControl = !visiting && details.conversation && <DifficultySelect value={!snapshot?.opening && startConfiguration ? startConfiguration.difficulty : details.conversation.settings.difficulty} saving={details.saving} onChange={async difficulty => { if (!snapshot?.opening && startConfiguration && currentChatId) setStartDraft({ id: currentChatId, value: { ...startConfiguration, difficulty } }); else await details.saveDifficulty(difficulty) }} />

  const restartConversation = useCallback(async () => {
    if (!onRestart || restarting) return
    stopSpeechRef.current()
    setRestarting(true)
    try { await onRestart() }
    catch (cause) { reportFault('Restarting conversation', nativeError(cause)) }
    finally { setRestarting(false) }
  }, [onRestart, restarting])
  const cannotRestart = sending || pendingReply || restarting || !currentChatId
  const restartButton = visiting && onRestart && (
    <button type="button" className="world-button icon talk-restart" aria-label={tr('Restart conversation')} title={tr('Restart conversation')}
      disabled={cannotRestart} onClick={() => void restartConversation()}>
      <ToolbarIcon name="reload" size={15} />
    </button>
  )

  const conversationSettings = <ConversationSettings visiting={visiting} summary={settings?.auto_speak ? tr("Reading aloud") : undefined} open={settingsOpen} onOpenChange={setSettingsOpen} settings={settings} saving={savingReading} onToggle={toggleSetting}
    speed={settings && <VoiceSpeed label={tr('Voice speed in {language}', { language: targetLanguageLabel(settings.target_language) })} speed={voiceSpeed(settings)} disabled={savingReading} className="chat-language-picker" onChange={speed => void setVoiceSpeed(settings.target_language, speed)} />}
    nativePicker={nativePicker} ways={<WaysOffered />} difficulty={difficultyPlace === 'settings' && difficultyControl ? difficultyControl : undefined} restart={isMobile && restartButton ? { disabled: cannotRestart, run: () => void restartConversation() } : undefined} microphone={isMobile && answering.way === 'said' ? () => setRecordingSettings(true) : undefined} showRomanization={showRomanization} exportDisabled={!currentChatId} onExport={() => setExportOpen(true)}
    promptControls={!visiting && snapshot?.opening && details.conversation && <ConversationDirectionSettings conversationId={snapshot.conversationId} topics={snapshot.topicChoices} direction={details.conversation.settings.direction} />} />

  return (
    <ConversationReadingProvider snapshot={snapshot} conversation={details.conversation}><ShownHelp value={shownHelp}><LookingUpContext value={visiting ? looked.lookingUp : null}><AskCoachContext value={act.askCoach}><ReadingPreferencesProvider settings={settings}><RewardPresentationProvider enabled={settings?.xp_effects !== false} chatId={currentChatId} active={active}><PracticeContext value={practising}>
    <div className="guided-workspace">
    <div
      ref={workspace}
      className={`split ${visiting ? 'visit-conversation' : ''} ${isMobile ? 'mobile-conversation' : ''} ${coachCovers ? 'mobile-coach' : ''} ${surfaceSwitched ? 'surface-switched' : ''}`}
    >
      <ChatHistory
        open={historyOpen}
        chats={contactChats}

        currentId={currentChatId}
        languageName={targetLanguageName}
        onClose={() => setHistoryOpen(false)}
        onOpenChat={(id) => void openChat(id)}
        onNewChat={() => void startNewConversation()}
        onDeleteChat={(id) => void removeChat(id)}
      />
      {/* ── Chat half (paper) ─────────────────────────────────────────── */}
      <section className="chat" data-stripe={Array.from(currentChatId ?? '').reduce((sum, char) => sum + char.charCodeAt(0), 0) % CHAT_STRIPES}>
        {visiting ? <div className="talk-head">{head?.(<>{!isMobile && restartButton}{conversationSettings}</>)}</div> : <ConversationHeader leading={<button type="button" className="chat-conversations" aria-label={tr("Conversations")} title={tr("Conversations")}
            aria-expanded={historyOpen} onClick={() => setHistoryOpen(!historyOpen)}><ToolbarIcon name="menu" size={17} /></button>}
          persona={<PersonaPicker choices={contactChoices} currentId={activeContactId} open={partnerMenuOpen} onOpenChange={setPartnerMenuOpen}
          busy={creatingConversation} onSelect={id => { void chooseContact(id) }} onEdit={() => setEditingPersonaId(details.persona?.id ?? null)} onCreate={() => setNewPersonaOpen(true)} />} error={details.error}
          difficulty={difficultyControl} onDifficultyPlace={setDifficultyPlace}>
          <div className="chat-heading-actions">
          <XpChip chatId={currentChatId} onOpen={openProgress} />
          {conversationSettings}
          <button type="button" className="chat-new" aria-label={tr("New conversation")} title={tr("New conversation")} disabled={creatingConversation || !currentChatId} onClick={() => void startNewConversation()}><ToolbarIcon name="plus" size={17} /></button>
          </div>
        </ConversationHeader>}
        <SkillRewards chatId={currentChatId} active={active} />
        <div className="stream" data-editing={editingTurnId !== null ? '' : undefined} ref={streamRef} onScroll={streamScroll.onScroll}>
          {visiting && scene}
          {readError && <ErrorNotice as="div" error={readError}><p>{tr("Conversation updates stopped.")} {readError}</p><button type="button" onClick={retryRead}>{tr("Retry reading conversation")}</button></ErrorNotice>}
          {snapshot?.hasOlder && <button type="button" disabled={loadingOlder} onClick={() => void loadOlder()}>{loadingOlder ? tr("Loading older messages…") : tr("Load older messages")}</button>}
          {olderError && <ErrorNotice as="p" error={olderError}>{olderError}</ErrorNotice>}
          {unanswerable ? <>
            {foretold && <div className="partner-turn"><span className="partner-reaction-slot" aria-hidden="true" /><div className="msg chat-message bot"><ReceivedText text={foretold} streaming={false} rtl={rtl} /></div></div>}
            <AccessOffer title={visiting && details.persona ? tr('Sign in to answer {name}', { name: personaName(details.persona.details) }) : tr('Choose how to connect to AI.')}
              onOther={onOpenSettings ?? (() => useNavigationStore.getState().showOverlay('settings'))} />
          </> : turns.length === 0 && !readError && !error && !pendingMessage && (
            snapshot && (snapshot.opening || arriving ? <OpeningStatus snapshot={snapshot} starting={arriving} onActivity={() => useNavigationStore.getState().showOverlay('activity')} /> : startConfiguration && <ConversationStart conversationId={snapshot.conversationId} value={startConfiguration} onChange={value => setStartDraft({ id: snapshot.conversationId, value })} partnerSymbol={contactChoices.find(choice => choice.id === activeContactId)?.symbol} partnerName={details.persona ? personaName(details.persona.details) : undefined} key={snapshot.conversationId} topics={snapshot.topicChoices} busy={sending || pendingReply} onStart={startConversation} targetTag={targetLanguage?.languageTag ?? undefined} targetDir={rtl ? 'rtl' : 'ltr'} recording={mic.recording} transcribing={mic.transcribing} canPartnerStart={!input.trim() && !mic.recording && !mic.transcribing} onChangePartner={() => setPartnerMenuOpen(true)} onAboutPartner={details.persona ? () => setEditingPersonaId(details.persona!.id) : undefined} />)
          )}
          {snapshot?.phraseSeed && !visiting && <details><summary>{tr('Starting phrase')}</summary><p><TargetPhrase text={snapshot.phraseSeed} /></p></details>}
          {activeTurns.map(turn => <Fragment key={turn.turnId ? turnDisplayKeys.get(turn.turnId) ?? turn.turnId : turn.id}>{renderTurn(turn)}</Fragment>)}
          {pendingMessage && !pendingMessage.editing && <PendingTurn key={pendingMessage.key} message={pendingMessage} rtl={rtl} onOpenSettings={onOpenSettings}
            onDismiss={() => releasePending(pendingMessage.key)} />}
          {visiting && news}
          {streamScroll.unseen && <button type="button" className="stream-jump" onClick={streamScroll.jumpToLatest}>{tr("New messages")}</button>}
          {error && <RequestFailure error={error} onOpenSettings={onOpenSettings} />}
        </div>

        {!isMobile && !(visiting && unanswerable) && <>{visiting && aside}{chatComposer}</>}
      </section>

      {!isMobile && breakOpen && <PracticeDivider workspace={workspace} />}

      {isMobile && !(visiting && unanswerable) && <div className="chat mobile-composer">{visiting && aside}{chatComposer}</div>}
      {coachCovers && <div className="coach-scrim" aria-hidden="true" onClick={closeCoach} />}

      {coachPanel}

    </div>

      {contactError && <ErrorDetails label={tr("Partner")} errorKey={contactError}>{contactError}</ErrorDetails>}
      {newPersonaOpen && settings && <NewPersonaDialog key="new-persona" language={settings.target_language} romanized={romanized} busy={creatingConversation}
        onCreate={createPersona} onClose={() => setNewPersonaOpen(false)} />}
      {editingPersona && <PersonaProfileDialog key={editingPersona.id} persona={editingPersona} language={targetLanguageLabel(editingPersona.languageId)} romanized={Boolean(languageFor(editingPersona.languageId)?.romanization)} onSave={details.savePersona} onNewPersona={() => { setEditingPersonaId(null); setNewPersonaOpen(true) }} onClose={() => setEditingPersonaId(null)} />}
      {inspectionOpen && spoken?.seen && <TranscriptionInspector key={spoken.recordingId} result={spoken.seen}
        rate={voiceSpeed(settings)} volume={(settings?.master_volume ?? 100) * (settings?.voice_volume ?? 100) / 10000} enabled={!mic.recording && !mic.transcribing}
        onClose={() => setInspectionOpen(false)} />}
      {revisionConfirmation && <DetailDialog title={tr("Revise earlier message")} onClose={() => setRevisionConfirmation(null)}>
        <p>{tr("This revision removes ")}{revisionConfirmation.exchangeCount} {tr(" later turns. Coach history is kept.")}</p>
        <div className="detail-actions">
          <button type="button" onClick={() => setRevisionConfirmation(null)}>{tr("Cancel")}</button>
          <button type="button" disabled={acceptingSend.current || acceptedEditSource !== null} onClick={() => void submitText(revisionConfirmation.text, revisionConfirmation.input, revisionConfirmation.revision)}>{tr("Revise and remove later turns")}</button>
        </div>
      </DetailDialog>}
      {exportOpen && currentChatId && <ConversationExport key={currentChatId} conversationId={currentChatId} onClose={() => setExportOpen(false)} />}
      {analysisOpen && (pinnedTurn?.assistant ? <PartnerMessageAnalysis key={pinnedTurn.turnId} assistant={pinnedTurn.assistant} conversationId={snapshot?.conversationId} onClose={() => setAnalysisOpen(false)} /> : <DetailDialog title={tr("Message analysis")} onClose={() => setAnalysisOpen(false)}>
        <h2>{tr("Message analysis")}</h2>
        <p>{tr("Press Analysis on a reply.")}</p>
      </DetailDialog>)}

    </div>
    </PracticeContext></RewardPresentationProvider></ReadingPreferencesProvider></AskCoachContext></LookingUpContext></ShownHelp></ConversationReadingProvider>
  )
}
