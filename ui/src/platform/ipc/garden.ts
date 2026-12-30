import type {
  DropGardenSeedInput, FinishGardenRoundInput, GardenHeardView, GardenPickedView, GardenPlantInput, GardenResultView, GardenRoundView, GardenView, GardenWateredView, HearGardenWordInput, NoteGardenCallInput, StartGardenRoundInput, WaterGardenPlantInput,
} from '../../generated/contracts'
import { invoke } from './native'

export const getGarden = (villageId: string) => invoke<GardenView>('get_garden', { villageId })

export const startGardenRound = (sessionId: string, input: StartGardenRoundInput) => invoke<GardenRoundView>('start_garden_round', { sessionId, input })

/** A word was called, and this is what somebody took for it. */
export const noteGardenCall = (sessionId: string, input: NoteGardenCallInput) => invoke<null>('note_garden_call', { sessionId, input })

/** Whose word was said into this recording, out of those that were there. */
export const hearGardenWord = (sessionId: string, input: HearGardenWordInput) => invoke<GardenHeardView>('hear_garden_word', { sessionId, input })

/** What became of a word that was said to a plant. */
export const waterGardenPlant = (sessionId: string, input: WaterGardenPlantInput) => invoke<GardenWateredView>('water_garden_plant', { sessionId, input })

/** Ends a round, whenever it is. What was known has grown by then. */
export const finishGardenRound = (sessionId: string, input: FinishGardenRoundInput) => invoke<GardenResultView>('finish_garden_round', { sessionId, input })

export const pickGardenFlower = (sessionId: string, input: GardenPlantInput) => invoke<GardenPickedView>('pick_garden_flower', { sessionId, input })

/** The learner does not want a word. It never comes back. */
export const leaveOutGardenPlant = (sessionId: string, input: GardenPlantInput) => invoke<GardenView>('leave_out_garden_plant', { sessionId, input })

/** A word was looked up in a talk, and is planted. */
export const dropGardenSeed = (input: DropGardenSeedInput) => invoke<boolean>('drop_garden_seed', { sessionId: null, input })
