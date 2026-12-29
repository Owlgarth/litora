import type { MapShape } from '../api/types'

export type Point = { x: number; y: number }
export type BoardMap = {
  hexes: Map<string, Point & { sea: boolean }>
  vertices: Map<string, Point & { hexes: string[] }>
  edges: Map<string, Point & { hexes: string[]; ends: [string, string]; angle: number }>
  box: { x: number; y: number; w: number; h: number }
}

/** The corners of a hex in the order N, NE, SE, S, SW, NW. */
const corner = (i: number): Point => {
  const angle = ((60 * i - 90) * Math.PI) / 180
  return { x: Math.cos(angle), y: Math.sin(angle) }
}

/** Where everything is. One unit is the side of a hex, and (0, 0) is the middle of the map. */
export function boardMap(shape: MapShape): BoardMap {
  const raw = shape.hexes.map((hex) => ({ ...hex, x: Math.sqrt(3) * (hex.q + hex.r / 2), y: 1.5 * hex.r }))
  const xs = raw.map((hex) => hex.x)
  const ys = raw.map((hex) => hex.y)
  const middle = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
  const map: BoardMap = { hexes: new Map(), vertices: new Map(), edges: new Map(), box: { x: 0, y: 0, w: 0, h: 0 } }

  for (const hex of raw) {
    const at = { x: hex.x - middle.x, y: hex.y - middle.y }
    map.hexes.set(hex.id, { ...at, sea: hex.sea })
    hex.vertices.forEach((id, i) => {
      const known = map.vertices.get(id)
      if (known) known.hexes.push(hex.id)
      else map.vertices.set(id, { x: at.x + corner(i).x, y: at.y + corner(i).y, hexes: [hex.id] })
    })
  }
  for (const { id, vertices } of shape.edges) {
    const [from, to] = vertices
    const a = map.vertices.get(from ?? '')
    const b = map.vertices.get(to ?? '')
    if (!from || !to || !a || !b) continue
    map.edges.set(id, {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      hexes: a.hexes.filter((hex) => b.hexes.includes(hex)),
      ends: [from, to],
      angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
    })
  }
  const w = Math.max(...xs) - Math.min(...xs) + 2.2
  const h = Math.max(...ys) - Math.min(...ys) + 2.4
  map.box = { x: -w / 2, y: -h / 2, w, h }
  return map
}

export const placeOf = (map: BoardMap, id: string): Point | undefined =>
  map.hexes.get(id) ?? map.vertices.get(id) ?? map.edges.get(id)
