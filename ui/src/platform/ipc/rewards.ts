import { invoke } from './native'
import type { RewardEvent } from '../../generated/contracts'

export function claimRewardEvents(target: string, ids: string[]): Promise<RewardEvent[]> {
  return invoke('claim_reward_events', { target, ids })
}
