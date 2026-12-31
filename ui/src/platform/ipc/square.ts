import type { PickSquarePersonInput, PrepareSquareRoundInput, SquarePickedView, SquareResultView, SquareRoundView, SquareView } from '../../generated/contracts'
import { invoke } from './native'

export const getSquare = (villageId: string) => invoke<SquareView>('get_square', { villageId })

/** Has a round written and checked, with everything that is said in it. That takes some seconds, and nothing has begun by it. */
export const prepareSquareRound = (sessionId: string, input: PrepareSquareRoundInput) => invoke<SquareRoundView>('prepare_square_round', { sessionId, input })

export const beginSquareRound = (sessionId: string, roundId: string) => invoke<null>('begin_square_round', { sessionId, roundId })

/** Somebody in the crowd was pressed, whether they are the one or not. */
export const pickSquarePerson = (sessionId: string | null, input: PickSquarePersonInput) => invoke<SquarePickedView>('pick_square_person', { sessionId, input })

/** Ends a round, whenever it is, and pays for everybody who was found in it. */
export const finishSquareRound = (sessionId: string, roundId: string) => invoke<SquareResultView>('finish_square_round', { sessionId, roundId })
