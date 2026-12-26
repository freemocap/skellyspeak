import { GuideActionContext, type RunGuideAction } from '../../components/learning/GuideActions'
import { useI18n } from '../../components/localization/i18n'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActiveSurfaceContext } from '../../components/dialogs/useOverlayLayer'
import { SkillEvidenceContext, useSkillEvidence } from '../../state/learning/useSkillEvidence'
import { useNavigationStore } from '../../state/navigation/navigation'
import { useSettingsStore } from '../../state/settings/settings'
import { useWorldStore } from '../../state/world/world'
import { openOverlay } from '../../domain/input/back'
import { QUIET, talkIn, type TalkMoment } from '../../domain/world/talk'
import { isTauri } from '../../platform/ipc/tauri'
import ConversationPage, { type OpenChat } from '../../features/conversation/ConversationPage'
import { Coins } from '../../features/world/Counters'
import { TalkAside } from '../../features/world/talk/TalkAside'
import { faceIn } from '../../features/world/Portrait'
import { TalkHead } from '../../features/world/talk/TalkHead'
import { VisitStrip } from '../../features/world/VisitStrip'
import WorldPage from '../../features/world/WorldPage'
import { NativePicker } from '../../features/settings/language/LanguagePickers'
import { usePracticeSwipe } from '../navigation/usePracticeSwipe'
import { NotTauriNotice } from './NotTauriNotice'
import { PageBoundary } from './PageBoundary'
import { ReturnStrip } from './ReturnStrip'
import { useVisitWindow, type Opening } from './useVisitWindow'
import { WindowGrips } from './WindowGrips'

const SkillsPage = lazy(() => import('../../features/skills/SkillsPage'))
const DrillPage = lazy(() => import('../../features/drill/DrillPage'))

/// Which surface is on screen, and how it is mounted.
///
/// Every surface stays MOUNTED once shown and is hidden with CSS rather than
/// unmounted: the conversation keeps its draft, scroll position and coach panel
/// while the learner is in Practice or Skills. The two destinations carry a
/// return strip back to the conversation. That rule lives here with the markup it governs.
///
/// A conversation with a villager is held in their village: the same mounted conversation
/// is then laid out as a window over it, and the village stays on screen and goes on.
export function SurfaceHost() {
  const guideAction = useRef<RunGuideAction | null>(null)
  const registerGuideAction = useCallback((action: RunGuideAction | null) => { guideAction.current = action }, [])
  const skillStart = useRef<((language: string, variety: string, skillId: string, subskillId?: string | null) => Promise<void>) | null>(null)
  const registerSkillStart = useCallback((action: typeof skillStart.current) => { skillStart.current = action }, [])
  const openChatAction = useRef<((conversationId: string) => Promise<void>) | null>(null)
  const registerOpenChat = useCallback((action: typeof openChatAction.current) => { openChatAction.current = action }, [])
  const writeAction = useRef<((text: string, whole: boolean) => void) | null>(null)
  const registerWrite = useCallback((action: typeof writeAction.current) => { writeAction.current = action }, [])
  // Who the open conversation is with; the world knows whether that is a villager.
  const [partner, setPartner] = useState<OpenChat>({ conversationId: null, contactId: null, replies: 0 })
  const tr = useI18n()
  const evidence = useSkillEvidence()
  const page = useNavigationStore((state) => state.page)
  const mobileSurface = useNavigationStore((state) => state.mobileSurface)
  const skillsOpened = useNavigationStore((state) => state.skillsOpened)
  const historyOpen = useNavigationStore((state) => state.historyOpen)
  const overlay = useNavigationStore((state) => state.overlay)
  const setHistoryOpen = useNavigationStore((state) => state.setHistoryOpen)
  const showOverlay = useNavigationStore((state) => state.showOverlay)
  const openConversation = useNavigationStore((state) => state.openConversation)
  const registerNewChat = useNavigationStore((state) => state.registerNewChat)
  const practiceView = useNavigationStore((state) => state.practiceView)
  const drillOpened = useNavigationStore((state) => state.drillOpened)
  // Practice takes the conversation's place on screen while it shows; the
  // conversation stays mounted underneath. Practice itself is mounted only once
  // it has been asked for.
  const drilling = page === 'guided' && practiceView === 'drill'
  const conversing = page === 'guided' && !drilling
  const inWorld = page === 'world'
  // The conversation held in the village, from when it can be shown until its goodbye.
  const visit = useWorldStore(state => state.visit)
  const talkTo = useWorldStore(state => state.talkTo)
  const endVisit = useWorldStore(state => state.endVisit)
  // Nothing is paid before there is a village to spend it in.
  const coins = useWorldStore(({ snapshot, catalog }) => snapshot?.villages.length ? catalog?.behavioralShaping.economy_rewards.coins_per_message ?? null : null)
  const pays = useMemo(() => coins && { coins, draw: (amount: number) => <Coins amount={amount} /> }, [coins])
  const overture = useWorldStore(({ snapshot, visit }) => {
    const host = visit && snapshot?.villages.find(village => village.id === visit.villageId)?.npcs.find(npc => npc.id === visit.npcId)
    return host ? talkIn(host, visit.inside).firstLine : null
  })
  const [ready, setReady] = useState<string | null>(null)
  const [moment, setMoment] = useState<TalkMoment>(QUIET)
  const stage = useRef<HTMLDivElement>(null)
  const holder = useRef<HTMLDivElement>(null)
  const card = useRef<Opening | null>(null)
  const visiting = inWorld && visit !== null && ready === visit.conversationId
  const { shown, covered, roomy, expanded, movable, toggle, grab, nudge } = useVisitWindow({ open: visiting, here: inWorld, holder, from: card })
  const windowed = inWorld && shown
  /** The top of the window carries it, wherever there is nothing on it to press. */
  const onTop = (event: { target: EventTarget }) => windowed && movable && event.target instanceof Element && event.target.closest('.talk-top') !== null
    && event.target.closest('button, a, input, select, textarea, [role="dialog"], [role="tooltip"]') === null
  // Turning to another chat on its own page is leaving: the window would show somebody else.
  const held = useRef<string | null>(null)
  useEffect(() => {
    const present = visit !== null && partner.conversationId === visit.conversationId
    if (visit !== null && !present && held.current === visit.conversationId) endVisit()
    held.current = present ? visit.conversationId : null
  }, [visit, partner.conversationId, endVisit])
  const restartVisit = useCallback(async () => {
    const activeVisit = useWorldStore.getState().visit
    if (!activeVisit || !openChatAction.current) return
    const opened = await talkTo(activeVisit.villageId, activeVisit.npcId, {
      inside: activeVisit.inside,
      errand: activeVisit.errand,
      restart: true,
    })
    if (!opened) return
    await openChatAction.current(opened.conversationId)
    setReady(opened.conversationId)
  }, [talkTo])
  const write = useCallback((text: string, whole: boolean) => writeAction.current?.(text, whole), [])
  // The back button of a phone leaves the conversation before it leaves the village.
  useEffect(() => visiting ? openOverlay(endVisit) : undefined, [visiting, endVisit])

  // Swiping between the halves is only meaningful with nothing over them.
  const swipe = usePracticeSwipe(
    direction => useNavigationStore.getState().openConversation(direction === 'next' ? 'panel' : 'chat'),
    page === 'guided' && !drilling && !historyOpen && overlay === null,
  )

  return (
    <GuideActionContext value={async action => {
      if (!guideAction.current) throw new Error('The conversation is not ready.')
      await guideAction.current(action)
      openConversation(action.kind === 'coach' ? 'panel' : 'chat')
    }}><div ref={stage} className="content" {...swipe}>
      {skillsOpened && <div className={`page-holder destination-page ${page === 'skills' ? '' : 'hidden'}`} aria-hidden={page !== 'skills'}>
        <ReturnStrip />
        <ActiveSurfaceContext value={page === 'skills'}><PageBoundary><Suspense fallback={<p role="status">{tr("Loading progress…")}</p>}><SkillsPage onPractice={async (language, variety, skillId) => {
          if (!skillStart.current) throw new Error('The conversation is not ready to start.')
          await skillStart.current(language, variety, skillId)
          openConversation('chat')
        }} /></Suspense></PageBoundary></ActiveSurfaceContext>
      </div>}
      {!isTauri ? (page !== 'skills' &&
        <NotTauriNotice />
      ) : (<>
        {drillOpened && <div className={`page-holder destination-page ${drilling ? '' : 'hidden'}`} aria-hidden={!drilling}>
          <ReturnStrip />
          <ActiveSurfaceContext value={drilling}><PageBoundary>
            <Suspense fallback={<p role="status">{tr("Loading Practice…")}</p>}><DrillPage active={drilling} /></Suspense>
          </PageBoundary></ActiveSurfaceContext>
        </div>}
        <div className={`page-holder ${inWorld ? '' : 'hidden'}`} aria-hidden={!inWorld}>
          <PageBoundary>
            <ActiveSurfaceContext value={inWorld}>
              <WorldPage active={inWorld} talk={visiting ? { npcId: visit.npcId, moment, covered } : null} onTalk={async conversationId => {
                if (!openChatAction.current) throw new Error('The conversation is not ready.')
                await openChatAction.current(conversationId)
                // The chat brings its own language: wait for it, so the window never shows in the last one.
                await useSettingsStore.getState().load()
                useNavigationStore.getState().turnTo('chat')
                const panel = stage.current?.querySelector('.world-scene > .scene-panel')
                const face = panel?.querySelector('.room .portrait')?.getBoundingClientRect()
                card.current = panel ? { card: panel.getBoundingClientRect(), face: face ? faceIn(face) : null } : null
                setReady(conversationId)
              }} />
            </ActiveSurfaceContext>
          </PageBoundary>
        </div>
        <div ref={holder} className={`page-holder conversation-holder ${windowed ? 'visiting world-frame' : ''} ${conversing || windowed ? '' : 'hidden'}`} data-fixed={windowed && !movable ? '' : undefined} aria-hidden={!conversing && !visiting}
          onPointerDown={event => { if (onTop(event)) grab(null)(event) }} onDoubleClick={event => { if (onTop(event)) toggle() }}>
          {windowed && movable && <WindowGrips grab={grab} nudge={nudge} />}
          <PageBoundary>
            <VisitStrip contactId={partner.contactId} replies={partner.replies} active={conversing} way={moment.way} onWrite={write} />
            <ActiveSurfaceContext value={conversing || visiting}><SkillEvidenceContext value={evidence}><ConversationPage active={conversing || visiting} mobileSurface={mobileSurface}
              layout={windowed ? roomy ? 'visit-roomy' : 'visit' : 'page'}
              head={tools => <TalkHead replies={partner.replies} moment={moment} tools={tools} whole={!movable} expanded={expanded} onExpand={toggle} onLeave={endVisit} />}
              overture={overture}
              aside={<TalkAside replies={partner.replies} moment={moment} onWrite={write} onLeave={endVisit} />}
              onMoment={setMoment}
              onRestart={visiting ? restartVisit : undefined}
              pays={pays}
              nativePicker={<NativePicker />}
              historyOpen={historyOpen}
              onHistoryOpenChange={setHistoryOpen}
              onOpenSettings={() => showOverlay('settings')}
              onNewChatReady={registerNewChat}
              onSkillStartReady={registerSkillStart}
              onGuideActionReady={registerGuideAction}
              onOpenChatReady={registerOpenChat}
              onPartnerChange={setPartner}
              onWriteReady={registerWrite}
            /></SkillEvidenceContext></ActiveSurfaceContext>
          </PageBoundary>
        </div>
      </>)}
    </div></GuideActionContext>
  )
}
