import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { messageKey } from '../../../domain/localization'
import { useI18n } from '../../../components/localization/i18n'
import { ToolbarIcon } from '../../../components/controls/ToolbarIcon'
import { useIsMobile } from '../../../components/layout/useIsMobile'
import type { Settings } from '../../../types'

type QuickSetting = 'auto_speak' | 'auto_send' | 'auto_translate' | 'always_romanize' | 'always_pronunciation' | 'fast_mode' | 'xp_effects'
/// Its name, and what it does for whoever asks.
type Toggle = [QuickSetting, string, string]

/// The conversation's own settings: one icon button in the chat header, whose name
/// and tooltip summarize secondary settings. Difficulty lives in the header while
/// the bar has room for it; a narrow bar is one row and hands the select to this
/// sheet, where it leads. A phone gets a bottom sheet over a scrim; a desktop
/// window gets a panel on the inline end that leaves the chat readable beside it.
/// Both render into the body so no clipping or stacking context of the chat
/// header can hide them.
///
/// It is one thin row for each subject: its name, and beside it what can be set. What a
/// setting does stands in its tooltip.
///
/// The toggles are the same Settings record the Settings modal edits — Rust owns
/// it, and these are a second VIEW of one variable, not a copy.
export function ConversationSettings({ visiting = false, summary, open, onOpenChange, settings, saving, onToggle, speed, nativePicker, ways, difficulty, promptControls, showRomanization, exportDisabled, onExport, restart, microphone }: {
  /// In a village, where XP has no part in it.
  visiting?: boolean
  /// The current settings in a few words ("Reading aloud"), shown on
  /// the button that changes them.
  summary?: string
  open: boolean
  onOpenChange: (open: boolean) => void
  settings: Settings | null
  saving: boolean
  onToggle: (key: QuickSetting) => Promise<void>
  /// How fast the language of this conversation is played.
  speed: ReactNode
  nativePicker: ReactNode
  /// Which ways to answer the key beside the answer offers.
  ways: ReactNode
  /// The difficulty select, when the header has no room for it; it leads the sheet.
  difficulty?: ReactNode
  promptControls?: ReactNode
  showRomanization: boolean
  exportDisabled: boolean
  onExport: () => void
  /// Begins the conversation again, where the header has no room for that.
  restart?: { disabled: boolean; run: () => void }
  /// Opens the recording settings, where the recorder has no room for a button of its own.
  microphone?: () => void
}) {
  const tr = useI18n()
  const isMobile = useIsMobile()
  const toggleButton = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const close = useRef(() => onOpenChange(false))
  close.current = () => onOpenChange(false)

  useEffect(() => {
    if (!open) return
    panel.current?.focus()
    const dismiss = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (target instanceof Element && target.closest('[role="dialog"]:not(.conversation-settings)')) return
      if (panel.current?.contains(target) || toggleButton.current?.contains(target)) return
      close.current()
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('[role="dialog"]:not(.conversation-settings)')) return
      close.current()
      toggleButton.current?.focus()
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const groups: [string, Toggle[]][] = [
    ['Reading help', [
      ...(showRomanization ? [['always_romanize', 'Romanization', 'Always show romanization under each word'] as Toggle] : []),
      ['auto_translate', 'Translation', 'Always show the translation under each reply'],
      ['always_pronunciation', 'Pronunciation', 'Show saved pronunciation in replies and coach advice'],
    ]],
    ['Speech', [
      ['auto_speak', 'Read aloud', 'Speak each reply automatically'],
      ['auto_send', 'Auto-send', 'Send speech transcriptions immediately'],
    ]],
    ...(visiting ? [] : [['Rewards', [
      ['xp_effects', messageKey('XP effects'), messageKey('Show XP badges, progress bars and reward sounds')],
      ['fast_mode', 'Fast mode', messageKey('Automatically dismiss new XP badges')],
    ]] as [string, Toggle[]]]),
  ]

  const row = (name: string, settings: ReactNode) => <section key={name} className="conversation-settings-group" aria-label={name}><h3>{name}</h3><div>{settings}</div></section>
  const sheet = open && createPortal(<>
    {isMobile && <div className="conversation-settings-scrim" aria-hidden="true" />}
    <div ref={panel} id="chat-settings" tabIndex={-1} role="dialog" aria-modal={isMobile} aria-labelledby="chat-settings-title"
      className={`conversation-settings ${isMobile ? 'conversation-settings-sheet' : 'conversation-settings-panel'}`}>
      <div className="conversation-settings-head one-row">
        <h2 id="chat-settings-title">{tr("Conversation settings")}</h2>
        <button type="button" className="conversation-settings-close" aria-label={tr("Close")} title={tr("Close")} onClick={() => { close.current(); toggleButton.current?.focus() }}>
          <ToolbarIcon name="close" size={16} />
        </button>
      </div>
      <div className="conversation-settings-body">
        {difficulty && row(tr('Difficulty'), difficulty)}
        {row(tr('Explain in'), nativePicker)}
        {row(tr('Ways to answer'), ways)}
        {promptControls}
        {groups.map(([heading, toggles]) => row(tr(heading), <>
          {toggles.map(([key, label, description]) => <label key={key} className="lit-switch" title={tr(description)}>
            <input type="checkbox" role="switch" checked={key === 'xp_effects' ? settings?.xp_effects !== false : settings?.[key] ?? false} disabled={!settings || saving}
              onChange={() => void onToggle(key)} />{tr(label)}
          </label>)}
          {heading === 'Speech' && speed && <span className="conversation-speed"><span>{tr('Voice speed')}</span>{speed}</span>}
        </>))}
        <div className="conversation-settings-actions">
        {microphone && <button type="button" className="conversation-settings-export" title={tr('Recording settings')} onClick={() => { close.current(); microphone() }}>
          <ToolbarIcon name="mic" size={15} />{tr('Microphone')}
        </button>}
        {restart && <button type="button" className="conversation-settings-export" title={tr('Restart conversation')} disabled={restart.disabled} onClick={() => { close.current(); restart.run() }}>
          <ToolbarIcon name="reload" size={15} />{tr('Start over')}
        </button>}
        <button type="button" className="conversation-settings-export" title={tr('Conversation YAML')} disabled={exportDisabled} onClick={() => { close.current(); onExport() }}>
          <ToolbarIcon name="update" size={15} />{tr('Export')}
        </button>
        </div>
      </div>
    </div>
  </>, document.body)

  return <>
    <button ref={toggleButton} type="button" className="chat-config-toggle" aria-expanded={open} aria-controls="chat-settings"
      aria-label={summary ? `${tr("Conversation settings")}: ${summary}` : tr("Conversation settings")}
      title={summary ? `${open ? tr("Hide conversation settings") : tr("Show conversation settings")}: ${summary}` : open ? tr("Hide conversation settings") : tr("Show conversation settings")}
      onClick={() => onOpenChange(!open)}>
      <ToolbarIcon name="settings" size={17} />
    </button>
    {sheet}
  </>
}
