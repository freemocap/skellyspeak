import { saveMyLanguage, saveScriptScale } from '../../platform/ipc/my-languages'
import { languages } from '../../platform/ipc/tauri'
import { create } from 'zustand'
import { applyFontSizeAction, type FontSizeAction } from '../../domain/input/font-size'
import { browserLocale, UI_LOCALE_METADATA } from '../../domain/localization'
import { configureAudioVolumes } from '../../platform/audio/audio-volume'
import { reportFault } from '../../platform/diagnostics/faults'
import { getSettings, saveSettings } from '../../platform/ipc/tauri'
import type { Settings } from '../../types'

/// The preferences Rust owns, as one value with one writer.
///
/// One record, one writer: every surface reads this store and writes through it,
/// so two components cannot hold two views of a record only Rust may change.

export type PreferenceKey =
  | 'auto_speak' | 'auto_send' | 'always_romanize' | 'auto_translate'
  | 'always_pronunciation' | 'fast_mode' | 'xp_effects'

export type LanguageField = 'target_language' | 'native_language'

/// Mirror the native language onto the document: UI strings come from
/// `requireUiLocale` (domain/localization) and text direction from the
/// registry, so an Arabic native gets a right-to-left UI rather than just
/// Arabic words.
function applyUiLanguage(locale: string): void {
  const tag = browserLocale(locale)
  document.documentElement.dir = UI_LOCALE_METADATA[locale].direction
  document.documentElement.lang = tag
}

interface SettingsState {
  settings: Settings | null
  /** The record as the core reported it last. What was only just pressed is in `settings` already, and not here. */
  confirmed: Settings | null
  /** Identity of the latest projection read; reset with the public store state. */
  readRequest: { changed: boolean } | null
  /// Bumped when a **write** lands, never by a read. Callers use it as a reload
  /// key and as "a save has happened since mount", so a read must not look like
  /// one.
  revision: number
  /** Settings invalidation for learning evidence; appearance-only writes retain it. */
  evidenceRevision: number
  /// A language write is in flight. Kept separate from the reading-preference
  /// flag because the two gate different controls; one shared flag would disable
  /// the language pickers while a reading toggle saved, and the reverse.
  savingLanguage: boolean
  /// A reading preference is in flight, for the same reason.
  savingPreference: boolean

  /// Read the record for the active conversation: at startup, and again whenever
  /// the active conversation changes.
  ///
  /// The record describes that conversation's scope. It carries the scope's
  /// conversation id and settings revision, and Rust refuses a write against a
  /// scope that has moved on — which is why a chat switch is a reason to re-read.
  /// A read is not a change: nothing was written, so the revision stays.
  load: () => Promise<void>

  /// Read again and count it as a change, because a surface other than this store
  /// wrote the record: AI access writes through its own commands.
  refresh: () => Promise<void>

  /// Write a draft and adopt what Rust reports. Returns that value so a caller
  /// holding a draft can merge edits typed while the write was in flight.
  save: (next: Settings, baseline: Settings) => Promise<Settings>

  /// Read, change, write: the one shape every preference edit takes.
  ///
  /// A fresh read is the baseline, because a cached copy would overwrite whatever
  /// else changed since it was read. `change` returns null when the edit would
  /// write what is already there. A failure is reported under `faultContext`
  /// rather than thrown, because every caller is a control the learner has
  /// already moved on from.
  update: (change: (current: Settings) => Settings | null, faultContext: string) => Promise<void>

  saveScriptScale: (language: string, scale: number | null) => Promise<void>
  saveMyLanguage: (language: string, variety: string | null) => Promise<void>
  selectLanguageVariety: (language: string, variety: string) => Promise<void>
  setLanguage: (field: LanguageField, value: string) => Promise<void>
  setPreference: (key: PreferenceKey) => Promise<void>
  /** The learner's own numbers for the difficulty that follows them, or none for the usual ones. */
  setPacing: (pacing: Settings['pacing']) => Promise<void>
  /** How fast one language is played from now on. The others keep theirs. */
  setVoiceSpeed: (language: string, speed: number) => Promise<void>
  /** Heard at once, while its slider still moves, and written once that rests. */
  setVolume: (key: 'voice_volume' | 'effects_volume', value: number) => void
  changeTextSize: (action: FontSizeAction) => void
}

const initialState = {
  settings: null as Settings | null,
  confirmed: null as Settings | null,
  readRequest: null as { changed: boolean } | null,
  revision: 0,
  evidenceRevision: 0,
  savingLanguage: false,
  savingPreference: false,
}

/** Theme/palette writes advance the native learner revision without changing
 * evidence. Keep every other settings change and scope identity conservative. */
function changesEvidenceScope(previous: Settings | null, next: Settings): boolean {
  if (!previous) return true
  if (previous.theme === next.theme && JSON.stringify(previous.appearance) === JSON.stringify(next.appearance)) return true
  const keys = Object.keys({ ...previous, ...next }) as (keyof Settings)[]
  return keys.some(key => {
    if (key === 'theme' || key === 'appearance') return false
    if (key === 'scope') return previous.scope?.sessionId !== next.scope?.sessionId
      || previous.scope?.conversationId !== next.scope?.conversationId
      || previous.scope?.settingsRevision !== next.scope?.settingsRevision
      || previous.scope?.rewardRevision !== next.scope?.rewardRevision
    return JSON.stringify(previous[key]) !== JSON.stringify(next[key])
  })
}

const sameLanguages = (one: Settings, other: Settings): boolean => one.target_language === other.target_language && one.target_variety === other.target_variety
  && one.native_language === other.native_language && one.native_variety === other.native_variety && one.interface_locale === other.interface_locale

/** How long a slider has to rest before its volume is written. */
const RESTING_MS = 500

export const useSettingsStore = create<SettingsState>((set, get) => {
  const moved: Partial<Record<'voice_volume' | 'effects_volume', number>> = {}
  let resting: ReturnType<typeof setTimeout> | undefined
  /// Adopt a record Rust produced. `changed` is false for a plain read: the same
  /// record, described again.
  const adopt = (saved: Settings, changed: boolean) => {
    applyUiLanguage(saved.interface_locale)
    set((state) => ({
      settings: saved, confirmed: saved, readRequest: null,
      revision: changed ? state.revision + 1 : state.revision,
      evidenceRevision: changed && changesEvidenceScope(state.confirmed ?? state.settings, saved) ? state.evidenceRevision + 1 : state.evidenceRevision,
    }))
  }
  const read = async (changed: boolean): Promise<Settings> => {
    // A newer read inherits an unadopted write notification. It may replace
    // the projection, but must not lose the invalidation that write requires.
    const request = { changed: changed || get().readRequest?.changed === true }
    set({ readRequest: request })
    const fresh = await getSettings()
    if (get().readRequest === request) adopt(fresh, request.changed)
    return fresh
  }

  return {
    ...initialState,

    load: async () => { await read(false) },
    refresh: async () => { await read(true) },

    save: async (next, baseline) => {
      await saveSettings(next, baseline)
      return read(true)
    },

    update: async (change, faultContext) => {
      const shown = get().settings
      const pressed = shown && change(shown)
      // It shows in the picture after the press, and goes back if it cannot be saved. Another language brings another
      // conversation along, which has to be there first.
      const ahead = pressed && sameLanguages(shown, pressed) ? pressed : null
      if (ahead) set(state => ({ settings: ahead, confirmed: state.confirmed ?? shown }))
      try {
        const current = await getSettings()
        const next = change(current)
        if (!next) return
        await saveSettings(next, current)
        await read(true)
      } catch (error) {
        if (ahead && get().settings === ahead) set({ settings: shown })
        reportFault(faultContext, error)
      }
    },

    saveScriptScale: async (language, scale) => {
      if (get().savingLanguage) throw new Error('A language change is already being saved.')
      set({ savingLanguage: true })
      try {
        await saveScriptScale(language, scale)
        await read(true)
      } finally { set({ savingLanguage: false }) }
    },

    saveMyLanguage: async (language, variety) => {
      if (get().savingLanguage) throw new Error('A language change is already being saved.')
      set({ savingLanguage: true })
      try {
        await saveMyLanguage(language, variety)
        await read(true)
      } finally { set({ savingLanguage: false }) }
    },

    // The browser explicitly chooses a variety after selecting its conversation.
    // Failures propagate to the browser; never claim success after a partial save.
    selectLanguageVariety: async (language, variety) => {
      if (get().savingLanguage) throw new Error('A language change is already being saved.')
      const definition = languages().find(item => item.code === language)
      if (!definition?.varieties.some(item => item.id === variety)) throw new Error('The selected variety is unavailable.')
      set({ savingLanguage: true })
      try {
        const current = await getSettings()
        const switched = current.target_language === language ? current : await get().save({ ...current, target_language: language, target_variety: definition.defaultVariety }, current)
        if (switched.target_variety !== variety) await get().save({ ...switched, target_variety: variety }, switched)
      } finally { set({ savingLanguage: false }) }
    },

    setLanguage: async (field, value) => {
      if (get().savingLanguage) return
      set({ savingLanguage: true })
      try {
        await get().update(current => ({ ...current, [field]: value, ...(field === 'native_language' ? { native_variety: languages().find(l => l.code === value)!.defaultVariety } : {}), ...(field === 'target_language' ? { target_variety: current.target_varieties[value] ?? languages().find(l => l.code === value)!.defaultVariety } : {}) }), 'Saving language')
      } finally {
        set({ savingLanguage: false })
      }
    },

    // The conversation's own reading preferences.
    setPreference: async key => {
      if (get().savingPreference) return
      set({ savingPreference: true })
      try {
        await get().update(current => ({ ...current, [key]: key === 'xp_effects' ? current.xp_effects === false : !current[key] }), 'Saving reading preference')
      } finally {
        set({ savingPreference: false })
      }
    },

    setPacing: async pacing => {
      if (get().savingPreference) return
      set({ savingPreference: true })
      try {
        await get().update(({ pacing: _, ...current }) => ({ ...current, ...(pacing ? { pacing } : {}) }), 'Saving difficulty')
      } finally {
        set({ savingPreference: false })
      }
    },

    setVoiceSpeed: async (language, speed) => {
      if (get().savingPreference) return
      set({ savingPreference: true })
      try {
        await get().update(current => ({ ...current, voice_speeds: { ...current.voice_speeds, [language]: speed } }), 'Saving voice speed')
      } finally {
        set({ savingPreference: false })
      }
    },

    setVolume: (key, value) => {
      const { settings } = get()
      if (!settings) return
      const next = { ...settings, [key]: value }
      configureAudioVolumes(next)
      set({ settings: next })
      moved[key] = value
      clearTimeout(resting)
      resting = setTimeout(() => {
        const change = { ...moved }
        delete moved.voice_volume; delete moved.effects_volume
        void get().update(current => ({ ...current, ...change }), 'Saving volume')
      }, RESTING_MS)
    },

    // Reading size is a learner preference, not transient WebView zoom. Both the
    // keyboard and the native View menu call this one path.
    changeTextSize: (action) => {
      void get().update(current => {
        const textSize = applyFontSizeAction(current.text_size, action)
        return textSize === current.text_size ? null : { ...current, text_size: textSize }
      }, 'Changing text size')
    },
  }
})
