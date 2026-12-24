/** Run a stepwise job, giving the page a turn whenever it has held on for a while,
 * so whatever covers the wait keeps moving. */
export async function paced<T>(job: Generator<void, T, void>, breathe: () => Promise<void>, budget = 8): Promise<T> {
  let since = performance.now()
  for (;;) {
    const step = job.next()
    if (step.done) return step.value
    if (performance.now() - since < budget) continue
    await breathe()
    since = performance.now()
  }
}

/** Run a stepwise job straight through. */
export function drained<T>(job: Generator<void, T, void>): T {
  for (;;) {
    const step = job.next()
    if (step.done) return step.value
  }
}
