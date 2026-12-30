import { useI18n } from '../../../components/localization/i18n'
import { OwnName } from '../../../components/localization/OwnName'
import { talkIn } from '../../../domain/world/talk'
import type { VillageNpcView, VillageView, WorldCatalog } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { calledIn, goingOn } from '../residents'
import { Friendship } from '../Signs'

/** Somebody at the place being looked at, whose picture is above. */
export function ResidentRow({ npc, inside, village, catalog, language, busy, onTalk }: { npc: VillageNpcView; /** The learner is in their place. */ inside: boolean; village: VillageView; catalog: WorldCatalog; language: LanguageInfo; busy: boolean; onTalk: () => void }) {
  const tr = useI18n()
  return <div className="resident-row">
    <div>
      <strong><OwnName lang={language.languageTag} dir={language.direction}>{npc.displayName}</OwnName>{npc.romanizedName && <small>{npc.romanizedName}</small>}</strong>
      <span className="world-note">{goingOn(village, npc, tr, inside)}</span>
      <Friendship npc={npc} name={calledIn(language.code, npc, tr.locale)} policy={catalog.behavioralShaping} />
    </div>
    <button type="button" className="world-button" disabled={busy} aria-label={tr('Talk to {name}', { name: calledIn(language.code, npc, tr.locale) })} onClick={onTalk}>{talkIn(npc, inside).open ? tr('Keep talking') : tr('Talk')}</button>
  </div>
}
