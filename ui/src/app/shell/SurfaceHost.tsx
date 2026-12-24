import { GuideActionContext, type RunGuideAction } from '../../components/learning/GuideActions'
import { useI18n } from '../../components/localization/i18n'
import { lazy, Suspense, useCallback, useRef, useState } from 'react'
import { ActiveSurfaceContext } from '../../components/dialogs/useOverlayLayer'
import { SkillEvidenceContext, useSkillEvidence } from '../../state/learning/useSkillEvidence'
import { useNavigationStore } from '../../state/navigation/navigation'
import { useSettingsStore } from '../../state/settings/settings'
import { isTauri } from '../../platform/ipc/tauri'
import ConversationPage from '../../features/conversation/ConversationPage'
import { VisitStrip } from '../../features/world/VisitStrip'
import WorldPage from '../../features/world/WorldPage'
import { NativePicker } from '../../features/settings/language/LanguagePickers'
import { usePracticeSwipe } from '../navigation/usePracticeSwipe'
import { NotTauriNotice } from './NotTauriNotice'
import { PageBoundary } from './PageBoundary'
import { ReturnStrip } from './ReturnStrip'

const SkillsPage = lazy(() => import('../../features/skills/SkillsPage'))
const DrillPage = lazy(() => import('../../features/drill/DrillPage'))

/// Which surface is on screen, and how it is mounted.
///
/// Every surface stays MOUNTED once shown and is hidden with CSS rather than
/// unmounted: the conversation keeps its draft, scroll position and coach panel
/// while the learner is in Practice or Skills. The two destinations carry a
/// return strip back to the conversation, and a conversation with a villager
/// carries one back to the village. That rule lives here with the markup it governs.
export function SurfaceHost() {
  const guideAction = useRef<RunGuideAction | null>(null)
  const registerGuideAction = useCallback((action: RunGuideAction | null) => { guideAction.current = action }, [])
  const skillStart = useRef<((language: string, variety: string, skillId: string, subskillId?: string | null) => Promise<void>) | null>(null)
  const registerSkillStart = useCallback((action: typeof skillStart.current) => { skillStart.current = action }, [])
  const openChatAction = useRef<((conversationId: string) => Promise<void>) | null>(null)
  const registerOpenChat = useCallback((action: typeof openChatAction.current) => { openChatAction.current = action }, [])
  // Who the open conversation is with; the world knows whether that is a villager.
  const [partner, setPartner] = useState<string | null>(null)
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
    }}><div className="content" {...swipe}>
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
              <WorldPage active={inWorld} onTalk={async conversationId => {
                if (!openChatAction.current) throw new Error('The conversation is not ready.')
                await openChatAction.current(conversationId)
                // The chat brings its own language: wait for it, so the page never shows in the last one.
                await useSettingsStore.getState().load()
                openConversation('chat')
              }} />
            </ActiveSurfaceContext>
          </PageBoundary>
        </div>
        <div className={`page-holder conversation-holder ${conversing ? '' : 'hidden'}`} aria-hidden={!conversing}>
          <PageBoundary>
            <VisitStrip contactId={partner} active={conversing} />
            <ActiveSurfaceContext value={conversing}><SkillEvidenceContext value={evidence}><ConversationPage active={conversing} mobileSurface={mobileSurface}
              nativePicker={<NativePicker />}
              historyOpen={historyOpen}
              onHistoryOpenChange={setHistoryOpen}
              onOpenSettings={() => showOverlay('settings')}
              onNewChatReady={registerNewChat}
              onSkillStartReady={registerSkillStart}
              onGuideActionReady={registerGuideAction}
              onOpenChatReady={registerOpenChat}
              onPartnerChange={setPartner}
            /></SkillEvidenceContext></ActiveSurfaceContext>
          </PageBoundary>
        </div>
      </>)}
    </div></GuideActionContext>
  )
}
