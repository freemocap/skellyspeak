import { useI18n } from '../../../components/localization/i18n'
import type { VillageNpcView, WorldCatalog } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { calledIn, occupationOf } from '../residents'
import { Friendship } from '../Signs'

/** Somebody at the place being looked at, whose picture is above. */
export function ResidentRow({ npc, catalog, language, busy, onTalk }: { npc: VillageNpcView; catalog: WorldCatalog; language: LanguageInfo; busy: boolean; onTalk: () => void }) {
  const tr = useI18n()
  return <div className="resident-row">
    <div>
      <strong><span lang={language.languageTag} dir={language.direction}>{npc.displayName}</span>{npc.romanizedName && <small>{npc.romanizedName}</small>}</strong>
      <span className="world-note">{tr(occupationOf(catalog, npc))}</span>
      <Friendship npc={npc} name={calledIn(language.code, npc, tr.locale)} policy={catalog.behavioralShaping} />
    </div>
    <button type="button" className="world-button" disabled={busy} aria-label={tr('Talk to {name}', { name: calledIn(language.code, npc, tr.locale) })} onClick={onTalk}>{npc.visitOpen ? tr('Keep talking') : tr('Talk')}</button>
  </div>
}
