/** Does something once it has been quiet for `rest` ms, however often it is asked for in the meantime, and after `most` ms
 * even if it never gets quiet. What the core is asked for between two of its steps holds up the step after them. */
export function whenQuiet(work: () => void, rest: number, most = Infinity): { ask: () => void; stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined, first = 0
  const stop = () => { clearTimeout(timer); timer = undefined }
  return {
    ask: () => {
      const now = Date.now()
      if (timer === undefined) first = now
      clearTimeout(timer)
      timer = setTimeout(() => { timer = undefined; work() }, Math.max(0, Math.min(rest, first + most - now)))
    },
    stop,
  }
}
