import type { ReactNode } from 'react'
import { experienceProfile } from '../../../domain/learning/statistics/experience-profile'
import { useI18n } from '../../../components/localization/i18n'
import type { SkillSnapshot } from '../../../domain/learning/evidence/skills'
import type { TreeNode } from '../../../domain/learning/catalog/skillTree'
import { domainColors, skillDomain } from '../../../domain/learning/catalog/skill-domains'

/** A skill at a glance: its name with its level and XP in one row, what it covers, what counts, and the owner's
 * actions (`children`). */
export function SkillOverview({ node, snapshot, variety, children }: { node: TreeNode; snapshot: SkillSnapshot; variety?: string; children: ReactNode }) {
  const tr = useI18n()
  const domain = node.kind === 'root' ? null : skillDomain(snapshot, node)
  // Variety-filtered evidence has no native level projection. Keep every value in scope.
  const level = variety === undefined ? snapshot.profile.levels?.skills.find(item => item.skillId === node.id) : undefined
  const progress = variety === undefined ? snapshot.profile.skills.find(item => item.skill_id === node.id) : experienceProfile(snapshot, variety).skills.find(item => item.id === node.id)
  return <section className="skill-overview" style={domain ? { borderColor: domainColors(domain.id).bright } : undefined}>
    <header className="one-row">
      <h2>{tr(node.label)}</h2>
      {domain && domain.id !== node.id && <small>{tr(domain.label)}</small>}
      {progress && <span className="skill-overview-progress">
        {level && <span>{tr('Lv {value0}', { value0: level.level })} · {tr('{value0}/{value1}', { value0: level.points, value1: level.nextThreshold })}</span>}
        {progress.effort > 0 && <span>{tr.number(progress.effort)} {tr(" effort")}</span>}
        <strong>{tr.number(progress.xp)} {tr(" XP")}</strong>
      </span>}
    </header>
    {node.description && <p className="skill-overview-lead">{tr(node.description)}</p>}
    {node.criterion && <p className="skill-overview-criterion"><strong>{tr('Counts when')}</strong> {tr(node.criterion)}</p>}
    {children && <div className="skill-overview-actions">{children}</div>}
  </section>
}
