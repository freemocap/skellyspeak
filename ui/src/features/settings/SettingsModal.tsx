import { AppLanguageFields } from './language/AppLanguageFields'
import { useExecutionPreferences } from '../../state/settings/useExecutionPreferences'
import { ErrorNotice } from '../../components/feedback/ErrorNotice'
import { errorMessage } from '../../platform/diagnostics/error-details'
import { ShowHelp } from './onboarding/ShowHelp'
import { TEXT_SIZE } from '../../generated/contracts'
import { AppearanceSettings } from './appearance/AppearanceSettings'
import { messageKey } from '../../domain/localization'
import { useI18n } from '../../components/localization/i18n'
import { InfoTip } from '../../components/controls/InfoTip'
import { configureAudioVolumes } from '../../platform/audio/audio-volume'
import { configureRewardSounds } from '../../platform/audio/reward-sounds'
import { Gift } from '../../components/controls/Gift'
import { Slider } from '../../components/controls/Slider'
import { SourceLink } from '../../components/controls/SourceLink'
import { MusicVolume } from './MusicVolume'
import { UpdateNews } from './UpdateNews'
import { VoiceSpeeds } from './VoiceSpeeds'
import { MicrophoneSelector } from '../../components/media/MicrophoneSelector'
import { MicrophoneCheck } from '../../components/media/MicrophoneCheck'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Settings, Shortcuts } from '../../types'
import { logInfo, languages } from '../../platform/ipc/tauri'
import { comboFromEvent, SHORTCUT_DEFAULTS, type ShortcutAction } from '../../domain/input/keyboard'
import { VarietyField } from './language/VarietyField'
import { t, type UiLang } from '../../domain/localization'
import { useIsMobile } from '../../components/layout/useIsMobile'
import { reportFault } from '../../platform/diagnostics/faults'
import { SettingsDialog } from './SettingsDialog'
import { ToolbarIcon, type ToolbarIconName } from '../../components/controls/ToolbarIcon'
import { openOverlay } from '../../domain/input/back'
import { useSettingsStore } from '../../state/settings/settings'
import { usePaceStore } from '../../state/world/pace'
import { languageLabel } from '../../domain/language/language-label'
import { openDownloads, versionName } from '../../platform/updates/updater'
import { useUpdateStore } from '../../state/session/update'

import { SettingsModels } from './models/SettingsModels'
import { AiExecutionSettings } from '../../components/controls/AiExecutionSettings'
import { SettingsAccess } from './access/SettingsAccess'
import { FactoryReset } from './workspace/FactoryReset'
import { MemoryUse } from './workspace/MemoryUse'
import { PerformanceUse } from './workspace/PerformanceUse'
import { ResponseTimes } from './workspace/ResponseTimes'
import { StorageUse } from './workspace/StorageUse'
import { SaveDataCopy } from '../../components/persistence/SaveDataCopy'
import { SavesDialogButton } from '../../components/persistence/SavesDialogButton'
import { SaveSync } from '../../components/persistence/SaveSync'
import { reloadForSave } from '../../platform/ipc/saves'

type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error'

/// How long an edit rests before it is written. Long enough that typing into a
/// text field is one write rather than one per keystroke, short enough that
/// closing the modal straight after a change still catches it.
const AUTOSAVE_DEBOUNCE_MS = 500

type SectionId = 'models' | 'keys' | 'languages' | 'voice' | 'shortcuts' | 'updates' | 'reading' | 'appearance' | 'data'

function SaveStatus({ state }: { state: SaveState }) {
  const tr = useI18n()
  if (state === 'error')
    return (
      <ErrorNotice as="span" error={state} className="save-status error">
        {tr("Not saved: check the logs")}</ErrorNotice>
    )
  if (state === 'saving' || state === 'pending')
    return <span className="save-status">{tr("Saving…")}</span>
  if (state === 'saved') return <span className="save-status saved">{tr("Saved ✓")}</span>
  return null
}

/// Shortcut recorder: click to arm, press a combo. Esc resets to default.
function ShortcutField({
  label,
  action,
  value,
  ui,
  onChange,
}: {
  label: string
  action: ShortcutAction
  value: string
  ui: UiLang
  onChange: (v: string) => void
}) {
  const tr = useI18n()
  const [recording, setRecording] = useState(false)
  // Shortcut labels localize via settings.sc.<action>; falls back to the
  // English label when the key is missing.
  const displayLabel = t(ui, label)
  return (
    <div className="form-row">
      <label>{displayLabel}</label>
      <input
        aria-label={displayLabel}
        title={tr('Click, then press the keys. Esc resets it.')}
        data-shortcut-capture={recording || undefined}
        className="shortcut-input"
        value={recording ? t(ui, 'press keys…') : value || SHORTCUT_DEFAULTS[action]}
        readOnly
        onFocus={() => setRecording(true)}
        onBlur={() => setRecording(false)}
        onKeyDown={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (e.key === 'Escape') {
            onChange(SHORTCUT_DEFAULTS[action])
            ;(e.target as HTMLInputElement).blur()
            return
          }
          if (e.key === 'Control' || e.key === 'Alt' || e.key === 'Shift' || e.key === 'Meta')
            return
          onChange(comboFromEvent(e))
          ;(e.target as HTMLInputElement).blur()
        }}
      />
    </div>
  )
}

const SECTIONS: { id: SectionId; labelKey: string; icon: ToolbarIconName }[] = [
  { id: 'appearance', labelKey: messageKey('Appearance'), icon: 'appearance' },
  { id: 'reading', labelKey: messageKey('Reading & display'), icon: 'reading' },
  { id: 'keys', labelKey: messageKey('AI access'), icon: 'key' },
  { id: 'models', labelKey: messageKey('Models'), icon: 'models' },
  { id: 'languages', labelKey: messageKey('Languages'), icon: 'globe' },
  { id: 'voice', labelKey: messageKey('Audio & Voice'), icon: 'voice' },
  { id: 'shortcuts', labelKey: messageKey('Shortcuts'), icon: 'keyboard' },
  { id: 'updates', labelKey: messageKey('Updates'), icon: 'update' },
  { id: 'data', labelKey: messageKey('Your data'), icon: 'data' },
]

const SECTION_LABEL_KEY: Record<SectionId, string> = Object.fromEntries(
  SECTIONS.map((s) => [s.id, s.labelKey])
) as Record<SectionId, string>

interface RowDef {
  section: SectionId
  label: string
  kw: string
  node: ReactNode
  /// Rows that do not apply to the current configuration — e.g. the custom
  /// server fields while the provider is set to cloud. Hidden everywhere,
  /// search included: offering a field that is ignored is worse than absent.
  hidden?: boolean
}

const SHORTCUT_ROWS: { action: ShortcutAction; label: string }[] = [
  { action: 'mic', label: messageKey('Toggle microphone') },
  { action: 'speak', label: messageKey('Speak last reply') },
  { action: 'panel', label: messageKey('Toggle analysis panel') },
  { action: 'settings', label: messageKey('Open settings') },
]

export function SettingsModal({
  onClose: closeModal,
  onBusyChange,
}: {
  onClose: () => void
  onBusyChange?: (busy: boolean) => void
}) {
  const executionPreferences = useExecutionPreferences()
  const tr = useI18n()
  const [settings, setSettings] = useState<Settings | null>(null)
  useEffect(() => { if (settings) configureRewardSounds(settings.xp_effects === false ? 'no' : settings.reward_sounds, settings.auto_speak) }, [settings?.xp_effects, settings?.reward_sounds, settings?.auto_speak])
  const [loadError, setLoadError] = useState<string | null>(null)
  useEffect(() => {
    if (!settings) return
    try { configureAudioVolumes(settings) }
    catch (error) {
      reportFault('Audio settings', error)
      setLoadError(errorMessage(error))
      setSettings(null)
    }
  }, [settings === null, settings?.master_volume, settings?.voice_volume, settings?.effects_volume])
  // The last state known to be on disk. Autosave fires whenever `settings`
  // drifts from this, and this catches up once the write lands.
  const [persisted, setPersisted] = useState<Settings | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [routeBusy, setRouteBusy] = useState(false)
  const [modelsBusy, setModelsBusy] = useState(false)
  const accessBusy = routeBusy || modelsBusy
  const [configurationRevision, setConfigurationRevision] = useState(0)
  const { running, stage: updating, read: readVersion, check: checkUpdates } = useUpdateStore()
  const [section, setSection] = useState<SectionId>('keys')
  const [search, setSearch] = useState('')
  const isMobile = useIsMobile()
  // The app's UI language follows the learner's NATIVE language.
  const ui = tr.locale

  useEffect(() => {
    logInfo('[settings] modal opened')
    // The store owns the record; this is a re-read so the draft starts from what
    // Rust holds right now. It does not count as a settings change.
    void useSettingsStore.getState().load()
      .then(() => {
        const s = useSettingsStore.getState().settings
        if (!s) throw new Error('Settings are still loading.')
        setSettings(s)
        setPersisted(s)
        logInfo('[settings] loaded')
      })
      .catch((e: unknown) => {
        reportFault('Loading settings', e)
        setLoadError(String(e instanceof Error ? e.message : e))
        setSettings(null)
      })
  }, [])
  useEffect(() => { void readVersion() }, [readVersion])
  /** On a phone the answer stands in a fold, which opens for it. */
  const updatesFold = useRef<HTMLDetailsElement>(null)
  const askForUpdates = () => {
    setSearch('')
    setSection('updates')
    if (updatesFold.current) { updatesFold.current.open = true; updatesFold.current.scrollIntoView({ block: 'nearest' }) }
    void checkUpdates(true)
  }

  // AI access writes its own commands, so it re-reads through the store. That is
  // a real change to the record, hence `refresh` rather than `reload`.
  const refreshFromBackend = useCallback(async () => {
    setConfigurationRevision(value => value + 1)
    await useSettingsStore.getState().refresh()
    const fresh = useSettingsStore.getState().settings
    if (fresh) { setSettings(fresh); setPersisted(fresh) }
  }, [])

  // ── Autosave ────────────────────────────────────────────────────────────
  // Supported preference edits save after a short pause; access owns its own writes.
  const dirty = !!settings && !!persisted && JSON.stringify(settings) !== JSON.stringify(persisted)

  useEffect(() => {
    if (!settings || !dirty) return
    // Serialize writes and require explicit retry after failure.
    if (saveState === 'saving' || saveState === 'error') return
    const timer = setTimeout(() => {
      setSaveState('saving')
      logInfo('[settings] autosaving')
      Promise.resolve().then(async () => {
        if (!persisted) throw new Error('Settings are still loading.')
        // The store writes and adopts the result, so every reader of the record
        // sees it without the modal having to announce the change.
        return useSettingsStore.getState().save(settings, persisted)
      })
        .then((fresh) => {
          setSettings(current => {
            if (!current) return fresh
            const next = { ...fresh }
            for (const key of Object.keys(current) as (keyof Settings)[]) {
              if (key !== 'scope' && JSON.stringify(current[key]) !== JSON.stringify(settings[key])) Object.assign(next, { [key]: current[key] })
            }
            return next
          })
          setPersisted(fresh)
          setSaveState('saved')
        })
        .catch((e) => {
          // Preserve the draft on failure and report it in the shared fault bar.
          reportFault('Saving settings', e)
          setSaveState('error')
        })
    }, AUTOSAVE_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [settings, dirty, saveState])

  const onClose = useCallback(() => {
    if (accessBusy || dirty || saveState === 'saving') return
    closeModal()
  }, [accessBusy, dirty, saveState, closeModal])

  useEffect(() => { onBusyChange?.(accessBusy || dirty || saveState === 'saving') }, [accessBusy, dirty, saveState, onBusyChange])
  useEffect(() => openOverlay(onClose), [onClose])

  // Let "Saved" fade back to nothing so the footer is not permanently shouting.
  useEffect(() => {
    if (saveState !== 'saved') return
    const t = setTimeout(() => setSaveState('idle'), 1800)
    return () => clearTimeout(t)
  }, [saveState])

  if (!settings) {
    return (
      <SettingsDialog onClose={onClose} title={tr("Settings")}>
        <div className="settings-modal">
          {loadError ? <><ErrorNotice as="p" error={loadError}>{loadError}</ErrorNotice><button type="button" className="btn" onClick={onClose}>{tr("Close")}</button></> : <p className="center-note">{tr("Loading…")}</p>}
        </div>
      </SettingsDialog>
    )
  }

  const setShortcuts = (patch: Partial<Shortcuts>) =>
    setSettings({ ...settings, shortcuts: { ...settings.shortcuts, ...patch } })

  // Localized display label for a registry row (English label = search index).

  // ── Row registry: adding a setting = one entry here ──────────────────────
  // Display labels localize via the settings.row.<id> convention (English
  // fallbacks double as the search index).
  const toggle = (name: string, about: string, on: boolean, onChange: (on: boolean) => void) => <label className="lit-switch" title={about}>
    <input type="checkbox" checked={on} onChange={event => onChange(event.target.checked)} />{name}</label>
  const rows: Record<string, RowDef> = {
    models: {
      section: 'models', label: tr('Models'), kw: 'model standard fast transcription automatic on demand assessment coaching reading brief',
      node: <div inert={routeBusy}><AiExecutionSettings {...executionPreferences} /><SettingsModels refreshKey={configurationRevision} onBusyChange={setModelsBusy} onChanged={refreshFromBackend} /></div>,
    },
    provider_mode: {
      section: 'keys', label: tr('AI access'), kw: 'provider server token key account custom hosted',
      node: <div inert={modelsBusy}><SettingsAccess refreshKey={configurationRevision} onBusyChange={setRouteBusy} onChanged={refreshFromBackend} /></div>,
    },
    target_language: {
      section: 'languages',
      label: tr('I want to learn'),
      kw: 'target language learn spanish studying',
      node: (
        <div className="form-row">
          <label>{tr("I want to learn")}</label>
          <select
            value={settings.target_language}
            onChange={(e) => {
              // New language choices start at their configured variety.
              setSettings({ ...settings, target_language: e.target.value, target_variety: languages().find(l => l.code === e.target.value)!.defaultVariety })
            }}
          >
            {languages().map((l) => (
              <option key={l.code} value={l.code}>
                {languageLabel(l, tr.locale)}
              </option>
            ))}
          </select>
        </div>
      ),
    },
    target_variety: {
      section: 'languages',
      label: tr('Variety'),
      kw: 'dialect regional variety accent region levantine mexican',
      node: (
        <div className="form-row">
          <label>{tr("Variety")} <InfoTip>{tr('Speech variety matching is not guaranteed.')}</InfoTip></label>
          <VarietyField
            presets={
              languages().find((l) => l.code === settings.target_language)?.varieties ?? []
            }
            value={settings.target_variety}
            onChange={(v) => setSettings({ ...settings, target_variety: v })}
          />
        </div>
      ),
    },
    difficulty: {
      section: 'languages', label: tr('Difficulty'), kw: 'difficulty level hard easy adaptive follows steps pacing',
      node: <div className="form-row"><label htmlFor="open-difficulty">{tr('Difficulty')}</label>
        <button id="open-difficulty" aria-label={`${tr('Difficulty')}: ${tr('Open')}`} type="button" className="btn" onClick={() => { onClose(); usePaceStore.getState().show({ languageId: settings.target_language, varietyId: settings.target_variety }) }}>{tr('Open')}</button></div>,
    },
    interface_locale: {
      section: 'languages', label: tr('App language'), kw: 'interface ui locale native language explanations variety dialect',
      node: <AppLanguageFields value={settings} onChange={choice => setSettings({ ...settings, ...choice })} />,
    },
    conversation_help: {
      section: 'languages', label: tr('Replay intro'), kw: 'onboarding tutorial help guide story introduction beginning',
      node: <ShowHelp onShown={onClose} />,
    },
    audio_volume: {
      section: 'voice', label: tr('Volume'), kw: 'audio master overall volume voice speech tts effects sound mute rewards',
      node: <div className="audio-volume-controls">
        {(['master_volume', 'voice_volume', 'effects_volume'] as const).map((key, index) => <div className={`audio-volume-row${index ? ' audio-volume-channel' : ''}`} key={key}>
          <label htmlFor={key}>{tr(['Overall volume', 'Voice volume', 'Sound effects volume'][index])}</label>
          <Slider id={key} min={0} max={100} value={settings[key]} onTurn={volume => setSettings({ ...settings, [key]: volume })} />
          <output htmlFor={key}>{settings[key]}%</output>
        </div>)}
        <MusicVolume />
        <div className="audio-volume-channel audio-effects-toggles">
          <label className="check-label"><input type="checkbox" checked={settings.reward_sounds !== 'no'}
            onChange={event => setSettings({ ...settings, reward_sounds: event.target.checked ? 'yes' : 'no' })} />{tr("Sound effects")}</label>
          {settings.reward_sounds !== 'no' && <label className="check-label"><input type="checkbox" checked={settings.reward_sounds === 'follow_tts'}
            onChange={event => setSettings({ ...settings, reward_sounds: event.target.checked ? 'follow_tts' : 'yes' })} />{tr("Only with Read aloud")}</label>}
        </div>
      </div>,
    },
    microphone: {
      section: 'voice',
      label: tr('Microphone'),
      kw: 'microphone input device recording yeti',
      node: (
        <>
          <MicrophoneSelector value={settings.microphone_device_id} onChange={microphone_device_id => setSettings({ ...settings, microphone_device_id })} />
          <MicrophoneCheck device={settings.microphone_device_id} />
        </>
      ),
    },
    tts_rate: {
      section: 'voice', label: tr('Voice speed'), kw: 'voice speech speed rate slower faster',
      node: <VoiceSpeeds value={settings} onChange={change => setSettings({ ...settings, ...change })} />,
    },
    auto_speak: {
      section: 'reading', label: tr('Read aloud'), kw: 'auto speak tts voice speech playback audio read aloud',
      node: toggle(tr('Read aloud'), tr('Speak each reply automatically'), settings.auto_speak, auto_speak => setSettings({ ...settings, auto_speak })),
    },
    auto_send: {
      section: 'voice', label: tr('Auto-send'), kw: 'auto send transcription mic speech stt voice input',
      node: toggle(tr('Auto-send'), tr('Send speech transcriptions immediately'), settings.auto_send, auto_send => setSettings({ ...settings, auto_send })),
    },
    appearance: { section: 'appearance', label: tr('Appearance'), kw: 'theme light dark system palette color warm cool appearance animation motion follow reduced full', node: <AppearanceSettings settings={settings} onChange={setSettings} /> },
    text_size: {
      section: 'appearance', label: tr('Text size'), kw: 'font text size reading display accessibility',
      node: <div className="form-row"><label htmlFor="reading-size">{tr('Text size')} · {settings.text_size}%</label>
        <Slider id="reading-size" min={TEXT_SIZE.min} max={TEXT_SIZE.max} step={TEXT_SIZE.step} value={settings.text_size} onTurn={text_size => setSettings({ ...settings, text_size })} />
      </div>,
    },

    text_spacing: {
      section: 'appearance', label: tr('Word spacing'), kw: 'word spacing reading accessibility',
      node: <div className="form-row"><label htmlFor="reading-spacing">{tr('Word spacing')} · {`${settings.text_spacing}px`}</label><Slider id="reading-spacing" min={0} max={12} value={settings.text_spacing} onTurn={text_spacing => setSettings({ ...settings, text_spacing })} /></div>,
    },
    always_romanize: {
      section: 'reading', label: tr('Romanization'), kw: 'romanization always show latin arabic pinyin pronunciation',
      node: toggle(tr('Romanization'), tr('Always show romanization under each word'), settings.always_romanize, always_romanize => setSettings({ ...settings, always_romanize })),
    },
    xp_effects: {
      section: 'reading', label: tr('XP effects'), kw: 'xp rewards cards bars animation sound off',
      node: toggle(tr('XP effects'), tr('Show XP badges, progress bars and reward sounds'), settings.xp_effects !== false, xp_effects => setSettings({ ...settings, xp_effects })),
    },
    fast_mode: {
      section: 'reading', label: tr('Fast mode'), kw: 'xp reward cards fast mode animation dismiss progress',
      node: toggle(tr('Fast mode'), tr('Automatically dismiss new XP badges'), settings.fast_mode, fast_mode => setSettings({ ...settings, fast_mode })),
    },
    always_pronunciation: {
      section: 'reading', label: tr('Pronunciation'), kw: 'pronunciation phonetic reading coach reply',
      node: toggle(tr('Pronunciation'), tr('Show saved pronunciation in replies and coach advice'), settings.always_pronunciation, always_pronunciation => setSettings({ ...settings, always_pronunciation })),
    },
    auto_translate: {
      section: 'reading', label: tr('Translation'), kw: 'translation always show native meaning under reply',
      node: toggle(tr('Translation'), tr('Always show the translation under each reply'), settings.auto_translate, auto_translate => setSettings({ ...settings, auto_translate })),
    },
    app_updates: {
      section: 'updates',
      label: tr('Application updates'),
      kw: 'update updates upgrade version release install newer check',
      node: updating === 'idle' || updating === 'checking'
        ? <div className="update-controls"><button type="button" className="btn" disabled={updating === 'checking'} onClick={() => void checkUpdates(true)}>{tr("Check for updates")}</button><button type="button" className="btn" onClick={() => { void openDownloads().catch(error => reportFault('Opening downloads', error)) }}>{tr("Downloads")}</button><InfoTip>{tr("On Android, the update is a file to open.")}</InfoTip></div>
        : <UpdateNews />,
    },
    about: {
      section: 'updates', label: tr('About'), kw: 'about source code github free donate gift foundation license',
      node: <Gift />,
    },
    data_sync: {
      section: 'data',
      label: tr('Sync with Google Drive'),
      kw: 'sync google drive cloud device phone backup automatic',
      node: <SaveSync variant="panel" showFiles={false} activeSaveId={null} onJoined={reloadForSave} />,
    },
    data_saves: {
      section: 'data',
      label: tr('Saves'),
      kw: 'save saves profile slot switch load new game',
      node: <SavesDialogButton />,
    },
    data_copy: {
      section: 'data',
      label: tr('Save a copy of my data'),
      kw: 'data export backup save copy download workspace conversations',
      node: <SaveDataCopy />,
    },
    storage: { section: 'data', label: tr('Storage'), kw: 'storage space size cache speech audio recordings limit capacity clear delete backup', node: <StorageUse /> },
    memory: { section: 'data', label: tr('Memory'), kw: 'memory ram heap canvas', node: <MemoryUse /> },
    response_times: { section: 'data', label: tr('Response times'), kw: 'response times speed slow wait latency seconds', node: <ResponseTimes /> },
    performance: { section: 'data', label: tr('Performance'), kw: 'performance fps benchmark webgl globe slow lag frame diagnostics stall', node: <PerformanceUse /> },
    data_reset: {
      section: 'data',
      label: tr('Delete my data'),
      kw: 'data delete erase factory reset wipe start over',
      node: <FactoryReset />,
    },
  }
  for (const sr of SHORTCUT_ROWS) {
    rows[`shortcut_${sr.action}`] = {
      section: 'shortcuts',
      label: t(ui, sr.label),
      kw: `keyboard shortcut hotkey key combo ${sr.label}`,
      node: (
        <ShortcutField label={sr.label} ui={ui} action={sr.action} value={settings.shortcuts[sr.action]} onChange={v => setShortcuts({ [sr.action]: v })} />
      ),
    }
  }

  const supported = new Set(['conversation_help', 'models', 'appearance', 'app_updates', 'about', 'tts_rate', 'microphone', 'xp_effects', 'fast_mode', 'audio_volume', 'auto_send', 'auto_speak', 'provider_mode', 'target_language', 'target_variety', 'difficulty', 'native_variety', 'interface_locale', 'native_language', 'text_size', 'text_spacing', 'always_romanize', 'always_pronunciation', 'auto_translate', 'data_sync', 'data_saves', 'data_copy', 'storage', 'memory', 'response_times', 'data_reset'])
  for (const [id, row] of Object.entries(rows)) {
    if (!supported.has(id)) row.node = <fieldset disabled title={tr('Coming soon')}>{row.node}</fieldset>
    else if (id !== 'provider_mode' && id !== 'models' && accessBusy) row.node = <fieldset disabled>{row.node}</fieldset>
  }

  const q = search.trim().toLowerCase()
  const searching = q.length > 0
  const allRows = Object.entries(rows).filter(([, r]) => !r.hidden).sort(([, a], [, b]) => SECTIONS.findIndex(group => group.id === a.section) - SECTIONS.findIndex(group => group.id === b.section))
  // Mobile groups settings in collapsible sections; search exposes matching rows.
  const stacked = isMobile && !searching
  const visibleRows = searching
    ? allRows.filter(
        ([, r]) => r.label.toLowerCase().includes(q) || r.kw.includes(q)
      )
    : stacked
      ? allRows
      : allRows.filter(([, r]) => r.section === section)

  // A heading is printed wherever the section changes going down the list —
  // while searching to show where a hit came from, while stacked to divide the
  // one long scroll into the same groups the desktop nav has. Resolved here,
  // not during the map, so nothing mutates while rendering.
  const showGroupHeadings = searching || stacked
  let runningSection: SectionId | null = null
  const renderRows = visibleRows.map(([id, row]) => {
    const heading = showGroupHeadings && row.section !== runningSection ? row.section : null
    runningSection = row.section
    return { id, row, heading }
  })

  // Everything saves itself, so there is something to say about it only while it does, or where it could not.
  const closing = <span className="settings-closing">
    <SaveStatus state={dirty && saveState === 'idle' ? 'pending' : saveState} />
    {saveState === 'error' && <button className="btn" onClick={() => setSaveState('idle')}>{tr("Retry save")}</button>}
    <button type="button" className="row-key settings-close" aria-label={tr("Close")} title={tr("Close")} disabled={accessBusy || dirty || saveState === 'saving'} onClick={onClose}><ToolbarIcon name="close" size={18} /></button>
  </span>
  const about = <p className="settings-about">
    <button type="button" className="settings-version" onClick={askForUpdates} title={tr("Check for updates")}>{running ? versionName(running) : '…'}</button>
    <SourceLink>GitHub</SourceLink>
  </p>

  return (
    <SettingsDialog onClose={onClose} title={tr("Settings")}>
      <div
        className="settings-modal"
        onFocusCapture={(e) => {
          const t = e.target as HTMLElement
          if (t.tagName === 'INPUT' || t.tagName === 'SELECT') {
            t.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
          }
        }}
      >
        <aside className="settings-nav">
          <div className="one-row">
            <input
              className="settings-search"
              placeholder={tr("Search settings…")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label={tr("Search settings")}
              disabled={accessBusy || dirty || saveState === 'saving'}
            />
            {isMobile && closing}
          </div>
          {!isMobile && (
            <nav className="settings-tree">
              {SECTIONS.map((s) => (
                <button
                  key={s.id}
                  disabled={accessBusy || dirty || saveState === 'saving'}
                  type="button"
                  className={`nav-item ${!searching && section === s.id ? 'active' : ''}`}
                  onClick={() => {
                    setSearch('')
                    setSection(s.id)
                  }}
                >
                  <span className="nav-icon"><ToolbarIcon name={s.icon} size={18} /></span>
                  {t(ui, s.labelKey)}
                </button>
              ))}
            </nav>
          )}
          {!isMobile && about}
        </aside>
        <main className="settings-content">
          {!isMobile && <div className="settings-head one-row"><h2>{searching ? `“${search.trim()}”` : t(ui, SECTION_LABEL_KEY[section])}</h2>{closing}</div>}
          <div className="settings-scroll" inert={saveState === 'saving'}>
            {searching && visibleRows.length === 0 && (
              <p className="center-note">{t(ui, "Nothing matches “{q}”.", { q: search.trim() })}</p>
            )}
            {stacked ? SECTIONS.map(group => <details className="settings-section" key={group.id} ref={group.id === 'updates' ? updatesFold : undefined}>
              <summary>{t(ui, group.labelKey)}</summary>
              {allRows.filter(([, row]) => row.section === group.id).map(([id, row]) => <div key={id} className="settings-entry">{row.node}</div>)}
            </details>) : renderRows.map(({ id, row, heading }) => (
              <div key={id} className="settings-entry">
                {heading && (
                  <p className="settings-group-k">{t(ui, SECTION_LABEL_KEY[heading])}</p>
                )}
                {row.node}
              </div>
            ))}
            {!searching && visibleRows.length === 0 && (
              <p className="center-note">{tr("Nothing here yet.")}</p>
            )}
            {isMobile && about}
          </div>
        </main>
      </div>
    </SettingsDialog>
  )
}
