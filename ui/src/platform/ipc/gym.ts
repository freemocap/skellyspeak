import type {
  AddGymEquipmentInput, GymAddedView, GymBoutResultView, GymBoutView, GymComboView, GymLandedView, GymLiftView, GymLineInput, GymPeekView, GymPicksInput, GymPicksView, GymResultView, GymRoundView, GymView, GymWordHitView, HitGymWordInput,
  LandGymComboInput, LiftGymLineInput, PeekGymLineInput, SpeechAudio, StartGymBoutInput, StartGymRoundInput, ThrowGymComboInput,
} from '../../generated/contracts'
import { invoke } from './native'

export const getGym = (villageId: string) => invoke<GymView>('get_gym', { villageId })

export const startGymRound = (sessionId: string, input: StartGymRoundInput) => invoke<GymRoundView>('start_gym_round', { sessionId, input })

/** What became of a line that was said into this recording. */
export const liftGymLine = (sessionId: string, input: LiftGymLineInput) => invoke<GymLiftView>('lift_gym_line', { sessionId, input })

/** Has a look at a covered word of a line, or hears it once more, for a coin out of the purse of the round as long as there is one. */
export const peekGymLine = (sessionId: string, input: PeekGymLineInput) => invoke<GymPeekView>('peek_gym_line', { sessionId, input })

/** A line that never comes back. As long as nothing was lifted another one takes its place. */
export const leaveOutGymLine = (sessionId: string, input: GymLineInput) => invoke<GymRoundView>('leave_out_gym_line', { sessionId, input })

/** Ends a round, whenever it is, and pays for what was lifted in it. */
export const finishGymRound = (sessionId: string, roundId: string) => invoke<GymResultView>('finish_gym_round', { sessionId, roundId })

/** Puts something into the gym of a village, for coins. */
export const addGymEquipment = (sessionId: string, input: AddGymEquipmentInput) => invoke<GymAddedView>('add_gym_equipment', { sessionId, input })

/** What there is to box with. It is the same for a whole day. */
export const getGymPicks = (input: GymPicksInput) => invoke<GymPicksView>('get_gym_picks', { input })

export const startGymBout = (sessionId: string, input: StartGymBoutInput) => invoke<GymBoutView>('start_gym_bout', { sessionId, input })

/** Gets ready what is said next in one go, so that a recording has something to belong to. */
export const throwGymCombo = (sessionId: string, input: ThrowGymComboInput) => invoke<GymComboView>('throw_gym_combo', { sessionId, input })

/** What became of everything that was said into this recording. */
export const landGymCombo = (sessionId: string, input: LandGymComboInput) => invoke<GymLandedView>('land_gym_combo', { sessionId, input })

/** Something was said at the speed bag that should have been one of these places, the likeliest first. */
export const hitGymWord = (sessionId: string, input: HitGymWordInput) => invoke<GymWordHitView>('hit_gym_word', { sessionId, input })

/** Ends a bout, whenever it is, and pays for what landed in it. */
export const finishGymBout = (sessionId: string, boutId: string) => invoke<GymBoutResultView>('finish_gym_bout', { sessionId, boutId })

/** A line in the voice of whoever said it, or null where that is no longer there. */
export const gymLineVoice = (itemId: string) => invoke<SpeechAudio | null>('get_gym_line_voice', { itemId })
