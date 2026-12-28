/** What holds memory in the interface says so here: a cache or a canvas gives its name and a function that tells how
 * many bytes it has at the moment. Several under one name are added up. */
const holders = new Set<{ name: string; bytes: () => number }>()

/** Counts something in from now on. What comes back takes it out again. */
export function countsFor(name: string, bytes: () => number): () => void {
  const holder = { name, bytes }
  holders.add(holder)
  return () => { holders.delete(holder) }
}

/** How many there are of each name at the moment, and how many bytes they have together. */
export function countedResources(): { name: string; items: number; bytes: number }[] {
  const found = new Map<string, { name: string; items: number; bytes: number }>()
  for (const { name, bytes } of holders) {
    const row = found.get(name) ?? { name, items: 0, bytes: 0 }
    row.items += 1
    row.bytes += Math.max(0, Math.round(bytes()))
    found.set(name, row)
  }
  return [...found.values()].sort((a, b) => b.bytes - a.bytes)
}
