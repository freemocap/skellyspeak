import type { CafeResultView, CafeSaidView, CafeServedView, CafeShiftView, CafeView, SayCafeOrderInput, ServeCafeGuestInput, StartCafeShiftInput } from '../../generated/contracts'
import { invoke } from './native'

export const getCafe = (villageId: string) => invoke<CafeView>('get_cafe', { villageId })

export const startCafeShift = (sessionId: string, input: StartCafeShiftInput) => invoke<CafeShiftView>('start_cafe_shift', { sessionId, input })

/** Brings somebody what is on the tray. They only take it if it is what they wanted. */
export const serveCafeGuest = (sessionId: string, input: ServeCafeGuestInput) => invoke<CafeServedView>('serve_cafe_guest', { sessionId, input })

/** Whether an order that was said back into this recording was understood. */
export const sayCafeOrder = (sessionId: string, input: SayCafeOrderInput) => invoke<CafeSaidView>('say_cafe_order', { sessionId, input })

/** Ends a shift, whenever it is, and pays for whoever was served in it. */
export const finishCafeShift = (sessionId: string, shiftId: string) => invoke<CafeResultView>('finish_cafe_shift', { sessionId, shiftId })
