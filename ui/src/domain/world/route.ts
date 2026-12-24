/** Finding a way across a tile grid, for walkers and for laying paths. */
export interface Tile { x: number; y: number }

interface Step { index: number; score: number }

function push(heap: Step[], step: Step): void {
  heap.push(step)
  let at = heap.length - 1
  while (at > 0) {
    const parent = (at - 1) >> 1
    if (heap[parent].score <= heap[at].score) break
    ;[heap[parent], heap[at]] = [heap[at], heap[parent]]
    at = parent
  }
}

function pop(heap: Step[]): Step {
  const first = heap[0]
  const last = heap.pop() as Step
  if (heap.length === 0) return first
  heap[0] = last
  let at = 0
  for (;;) {
    const left = at * 2 + 1
    const right = left + 1
    let least = at
    if (left < heap.length && heap[left].score < heap[least].score) least = left
    if (right < heap.length && heap[right].score < heap[least].score) least = right
    if (least === at) return first
    ;[heap[least], heap[at]] = [heap[at], heap[least]]
    at = least
  }
}

/** The cheapest walk between two tiles, both ends included, or null when there is
 * none. `cost` is what one step onto a tile costs; Infinity blocks it. Below 1 a
 * tile draws the route towards it without the search weighing every way round.
 * Diagonal steps never cut the corner of a blocked tile. */
export function findRoute(
  width: number, height: number, from: Tile, to: Tile, cost: (x: number, y: number) => number, diagonal = true,
): Tile[] | null {
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && Number.isFinite(cost(x, y))
  if (!open(to.x, to.y)) return null
  const total = width * height
  const best = new Float64Array(total).fill(Infinity)
  const came = new Int32Array(total).fill(-1)
  const start = from.y * width + from.x
  const goal = to.y * width + to.x
  const ahead = (x: number, y: number) => {
    const dx = Math.abs(x - to.x)
    const dy = Math.abs(y - to.y)
    return diagonal ? Math.max(dx, dy) + 0.414 * Math.min(dx, dy) : dx + dy
  }
  const heap: Step[] = []
  best[start] = 0
  push(heap, { index: start, score: ahead(from.x, from.y) })
  while (heap.length > 0) {
    const { index } = pop(heap)
    if (index === goal) break
    const x = index % width
    const y = (index - x) / width
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue
      const slant = dx !== 0 && dy !== 0
      if (slant && (!diagonal || !open(x + dx, y) || !open(x, y + dy))) continue
      if (!open(x + dx, y + dy)) continue
      const next = (y + dy) * width + x + dx
      const reached = best[index] + cost(x + dx, y + dy) * (slant ? 1.414 : 1)
      if (reached >= best[next]) continue
      best[next] = reached
      came[next] = index
      push(heap, { index: next, score: reached + ahead(x + dx, y + dy) })
    }
  }
  if (!Number.isFinite(best[goal])) return null
  const route: Tile[] = []
  for (let at = goal; at !== -1; at = came[at]) route.push({ x: at % width, y: Math.floor(at / width) })
  return route.reverse()
}
