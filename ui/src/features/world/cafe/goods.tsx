import type { ComponentProps } from 'react'
import type { HelpSwitches } from '../../../components/reading/HelpSwitches'
import type { MessagePlay } from '../../../components/reading/MessageTools'
import type { CafeGoodView } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { dish } from '../art/dishes'
import type { AboutOf, Known } from '../lines/useAbout'
import { PixelArt } from '../PixelArt'

/** What something on the menu looks like. */
export function Good({ id, scale = 3 }: { id: string; scale?: number }) {
  const art = dish(id)
  return art && <PixelArt art={art} scale={scale} />
}

/** And the line that it is called by. What that means came with it. */
export const goodLine = ({ id, label, name }: CafeGoodView, varietyId: string): Known & { id: string } => ({ id, label, text: name, varietyId })

/** How lines are shown and heard in the café, wherever they stand. */
export interface Lines {
  language: LanguageInfo
  varietyId: string
  about: AboutOf
  help: ComponentProps<typeof HelpSwitches>
  voice: (line: Known) => MessagePlay
}
