import { useCallback, useEffect, useRef, useState } from 'react'
import { left } from '../going'

/** Something that belongs to a name and has to be fetched. As soon as there is another name there is nothing of the old one. */
export function useLoaded<T>(name: string | null, load: () => Promise<T | null>): { value: T | null; failure: unknown; waiting: boolean; retry: () => void } {
  const [found, setFound] = useState<{ name: string; value: T | null; failure: unknown } | null>(null)
  const [tries, setTries] = useState(0)
  const latest = useRef(load)
  latest.current = load
  useEffect(() => {
    if (name === null) return
    let current = true
    latest.current().then(value => { if (current) setFound({ name, value, failure: null }) }, (failure: unknown) => { if (current && !left(failure)) setFound({ name, value: null, failure }) })
    return () => { current = false }
  }, [name, tries])
  const retry = useCallback(() => { setFound(null); setTries(count => count + 1) }, [])
  const here = found?.name === name && name !== null ? found : null
  return { value: here?.value ?? null, failure: here?.failure ?? null, waiting: name !== null && here === null, retry }
}
