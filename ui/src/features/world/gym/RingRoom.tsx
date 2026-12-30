import type { GymStation } from '../../../generated/contracts'
import { BagRoom } from './BagRoom'
import type { Room } from './room'
import { SpeedRoom } from './SpeedRoom'

/** Where one boxes: at the heavy bag or at the small one. */
export function RingRoom({ room, station }: { room: Room; station: Exclude<GymStation, 'bar'> }) {
  return station === 'bag' ? <BagRoom room={room} /> : <SpeedRoom room={room} />
}
