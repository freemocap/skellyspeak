import { useEffect } from 'react'
import { UpdateNews } from '../../features/settings/UpdateNews'
import { useUpdateStore } from '../../state/session/update'

/** A newer version, at the top of the window wherever somebody is. The app asks when it starts, and when it is looked
 * at again after a long while: a phone keeps it open for days. */
export function UpdateBanner() {
  const quiet = useUpdateStore(({ stage }) => stage === 'idle' || stage === 'checking')
  const check = useUpdateStore(state => state.check)
  useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible') void check(false) }
    look()
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [check])
  return quiet ? null : <div className="update-bar"><UpdateNews /></div>
}
