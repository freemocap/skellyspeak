import { useI18n } from '../../../components/localization/i18n'
import type { CafeGoodView } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { dish } from '../art/dishes'
import { PixelArt } from '../PixelArt'

/** Everything there is to put on the tray, with what it is called for whoever wants to read that. */
export function Shelf({ menu, tray, words, full, away, language, onPut }: {
  menu: readonly CafeGoodView[]
  tray: readonly string[]
  words: boolean
  full: boolean
  /** Something else stands in its place for now, and it keeps its room. */
  away: boolean
  language: LanguageInfo
  onPut: (good: string) => void
}) {
  const tr = useI18n()
  return <div className="cafe-shelf" role="group" aria-label={tr('On the menu')} inert={away} data-away={away ? '' : undefined}>
    {menu.map(good => {
      const count = tray.filter(other => other === good.id).length
      return <button key={good.id} type="button" className="world-button cafe-good" data-good={good.id} disabled={full} aria-label={tr(good.label)} title={words ? undefined : tr(good.label)} onClick={() => onPut(good.id)}>
        <Good id={good.id} />
        {words && <span lang={language.languageTag} dir={language.direction}>{good.name}</span>}
        {count > 0 && <b className="cafe-many">{tr.number(count)}</b>}
      </button>
    })}
  </div>
}

export function Good({ id, scale = 3 }: { id: string; scale?: number }) {
  const art = dish(id)
  return art && <PixelArt art={art} scale={scale} />
}
