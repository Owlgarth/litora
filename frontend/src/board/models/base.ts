// The hexagon under a Village, a City and a Warden. It parts what belongs to a player from the picture of the Tile.
import { box, cylinder, part, type Face, type V3 } from './solids'

export const RADIUS = { settlement: 0.285, city: 0.375, knight: 0.25 }
const TOP = 0.05
// Flat in front: it cannot be taken for one of the Tiles, which have a point there.
const TURN = Math.PI / 6

/** Ivory with a dark rim: it stands out from every Tile, and from every colour of a player. */
export function hexBase(r: number): Face[] {
  const rim = part(cylinder(r, r, TOP - 0.008, 6, TURN), '#33261b', [0, (TOP - 0.008) / 2, 0])
  const top = part(cylinder(r - 0.034, r - 0.034, 0.012, 6, TURN), '#fbf4e2', [0, TOP - 0.006, 0])
  return [...rim, ...top]
}

/** A City wall runs along the six sides of the hexagon, with a post at each corner. */
export function hexWall(r: number, light: string, dark: string): Face[] {
  const faces: Face[] = []
  for (let i = 0; i < 6; i++) {
    const side = (i * Math.PI) / 3
    const out = (r - 0.022) * Math.cos(Math.PI / 6)
    const at: V3 = [Math.sin(side) * out, TOP + 0.047, Math.cos(side) * out]
    faces.push(...part(box(r - 0.04, 0.095, 0.05), i % 2 ? light : dark, at, [0, side, 0]))
    const corner = side + Math.PI / 6
    const [x, z] = [Math.sin(corner) * (r - 0.03), Math.cos(corner) * (r - 0.03)]
    faces.push(...part(box(0.078, 0.165, 0.078), light, [x, TOP + 0.08, z], [0, corner, 0]))
    faces.push(...part(box(0.092, 0.026, 0.092), dark, [x, TOP + 0.172, z], [0, corner, 0]))
  }
  return faces
}
