import type { ReadingScope } from '../../../components/reading/ReadingContext'
import type { Shown } from '../../../domain/conversation/answer-ways'
import type { GymPolicy, GymStation, GymView, VillageView, WorldSnapshot } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import type { RefObject } from 'react'
import type { Choices } from './choices'
import type { useSounds } from '../lines/useSounds'

/** What every room of the gym knows of: whose it is, how it was set up, and what stands around it. */
export interface Room {
  village: VillageView
  snapshot: WorldSnapshot
  active: boolean
  language: LanguageInfo
  /** What stands with every line, the switches for that, and whether the language has letters of its own. */
  help: { shown: Shown; onShow: (change: Partial<Shown>) => void; letters: boolean }
  scope: ReadingScope
  choices: Choices
  /** How hard it is at this station: where somebody has set it, or null as long as it follows them. */
  challenge: { value: number | null; onChange: (value: number | null) => void }
  policy: GymPolicy
  view: GymView | null
  onView: (view: GymView) => void
  sounds: ReturnType<typeof useSounds>
  /** How fast and how loud voices are here. */
  loudness: { rate: number; volume: number }
  /** The screen that all of it is on. */
  host: RefObject<HTMLElement | null>
  onLeave: () => void
  /** What ends whatever is going on here, for whoever goes back. */
  onOut: (leave: () => void) => void
  /** Has the space bar do this as long as it is wanted. Gives back what ends that. */
  onSpace: (act: () => void) => () => void
  hall: { view: GymView | null; policy: GymPolicy; station: GymStation; onStation: (station: GymStation) => void; coins: number; adding: boolean; onAdd: () => void }
}
