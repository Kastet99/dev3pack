// Walking on a hand-placed waypoint graph. Pure functions in painting coordinates.

export interface Point {
  x: number
  y: number
}

export interface Graph {
  nodes: Record<string, Point>
  edges: [string, string][] | string[][]
}

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

interface Spot {
  point: Point
  edge: [string, string]
}

/** The closest point of any walkway to `target`. */
export function nearestOnGraph(graph: Graph, target: Point): Spot {
  let best: Spot | null = null
  let bestDistance = Infinity
  for (const [from, to] of graph.edges as [string, string][]) {
    const a = graph.nodes[from]!
    const b = graph.nodes[to]!
    const dx = b.x - a.x
    const dy = b.y - a.y
    const length = dx * dx + dy * dy
    const t = length ? Math.max(0, Math.min(1, ((target.x - a.x) * dx + (target.y - a.y) * dy) / length)) : 0
    const point = { x: a.x + dx * t, y: a.y + dy * t }
    const d = distance(point, target)
    if (d < bestDistance) {
      bestDistance = d
      best = { point, edge: [from, to] }
    }
  }
  if (!best) throw new Error('The walk graph has no edges.')
  return best
}

/**
 * Shortest walk from `start` to the walkway point nearest `target`.
 * Returns the points to visit, beginning with where the walker stands.
 */
export function findPath(graph: Graph, start: Point, target: Point): Point[] {
  const from = nearestOnGraph(graph, start)
  const to = nearestOnGraph(graph, target)
  const sameEdge = from.edge[0] === to.edge[0] && from.edge[1] === to.edge[1]
  if (sameEdge) return dedupe([start, from.point, to.point])

  const nodes: Record<string, Point> = { ...graph.nodes, $from: from.point, $to: to.point }
  const links = new Map<string, string[]>()
  const link = (a: string, b: string) => {
    links.set(a, [...(links.get(a) ?? []), b])
    links.set(b, [...(links.get(b) ?? []), a])
  }
  for (const [a, b] of graph.edges as [string, string][]) link(a, b)
  link('$from', from.edge[0])
  link('$from', from.edge[1])
  link('$to', to.edge[0])
  link('$to', to.edge[1])

  const cost = new Map<string, number>([['$from', 0]])
  const previous = new Map<string, string>()
  const open = new Set<string>(['$from'])
  while (open.size) {
    let current = ''
    let lowest = Infinity
    for (const id of open) {
      const value = cost.get(id)!
      if (value < lowest) {
        lowest = value
        current = id
      }
    }
    open.delete(current)
    if (current === '$to') break
    for (const next of links.get(current) ?? []) {
      const value = lowest + distance(nodes[current]!, nodes[next]!)
      if (value < (cost.get(next) ?? Infinity)) {
        cost.set(next, value)
        previous.set(next, current)
        open.add(next)
      }
    }
  }
  if (!cost.has('$to')) return [start]
  const route: Point[] = []
  for (let id: string | undefined = '$to'; id; id = previous.get(id)) route.unshift(nodes[id]!)
  return dedupe([start, ...route])
}

function dedupe(points: Point[]): Point[] {
  return points.filter((p, i) => i === 0 || distance(p, points[i - 1]!) > 0.5)
}

/** How a painting of `width` x `height` covers a view: scale, then offset. */
export function coverTransform(view: { width: number; height: number }, width: number, height: number) {
  'worklet' // The camera calls this on the UI thread.
  const scale = Math.max(view.width / width, view.height / height)
  return { scale, x: (view.width - width * scale) / 2, y: (view.height - height * scale) / 2 }
}
