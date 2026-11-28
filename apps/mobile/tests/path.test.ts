import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { coverTransform, distance, findPath, nearestOnGraph } from '@/src/city/path'

const map = JSON.parse(readFileSync(new URL('../src/city/map.json', import.meta.url), 'utf8'))

test('every door is reachable from the spawn, along walkways only', () => {
  for (const building of map.buildings) {
    const door = map.nodes[building.door]
    const path = findPath(map, map.nodes[map.spawn], door)
    assert.ok(distance(path.at(-1)!, door) < 1, building.id)
    for (let i = 1; i < path.length; i++) {
      const mid = { x: (path[i - 1]!.x + path[i]!.x) / 2, y: (path[i - 1]!.y + path[i]!.y) / 2 }
      assert.ok(distance(nearestOnGraph(map, mid).point, mid) < 1, `${building.id} leaves the street at step ${i}`)
    }
  }
})

test('the route to the design studio turns at its junction', () => {
  const path = findPath(map, map.nodes.spawn, map.nodes.design_door)
  assert.ok(path.some((p) => distance(p, map.nodes.design_junction) < 1))
})

test('a tap off the street walks to the nearest walkway', () => {
  const path = findPath(map, map.nodes.spawn, { x: 900, y: 1400 })
  assert.ok(distance(path.at(-1)!, nearestOnGraph(map, { x: 900, y: 1400 }).point) < 1)
})

test('two points on the same street need no detour', () => {
  assert.equal(findPath(map, { x: 540, y: 1500 }, { x: 540, y: 1600 }).length, 2)
})

test('the painting covers any screen', () => {
  for (const view of [
    { width: 393, height: 851 },
    { width: 400, height: 700 },
    { width: 800, height: 600 },
  ]) {
    const { scale, x, y } = coverTransform(view, map.width, map.height)
    assert.ok(map.width * scale >= view.width - 0.001 && map.height * scale >= view.height - 0.001)
    assert.ok(x <= 0.001 && y <= 0.001)
  }
})

test('disconnected walkways do not create a route across the gap', () => {
  const graph = { nodes: { a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, c: { x: 100, y: 0 }, d: { x: 110, y: 0 } }, edges: [['a', 'b'], ['c', 'd']] }
  assert.deepEqual(findPath(graph, graph.nodes.a, graph.nodes.d), [graph.nodes.a])
})


test('expanded districts connect to the spawn and cover ten times the original area', () => {
  assert.equal(map.width * map.height, 10 * 1080 * 3000)
  for (const name of ['district_1_branch_2', 'district_5_branch_8', 'district_9_13']) {
    const destination = map.nodes[name]
    const route = findPath(map, map.nodes[map.spawn], destination)
    assert.ok(distance(route.at(-1)!, destination) < 1, name)
  }
})


test('expanded routes include connected corners', () => {
  const route = findPath(map, map.nodes.district_1_1, map.nodes.district_1_4)
  assert.ok(route.some((p) => distance(p, map.nodes.district_1_2) < 1))
  assert.ok(route.some((p) => distance(p, map.nodes.district_1_3) < 1))
})
