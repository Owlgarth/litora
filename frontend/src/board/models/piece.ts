// One piece with everything on it: the hexagon under it, its City wall and the crown of a Capital.
import { hexBase, hexWall, RADIUS } from './base'
import { crown, pieceModel, type Kind, type Model, type ModelStyle, type Track } from './looks'
import { cylinder, part, type Face, type V3 } from './solids'

export type Wanted = {
  kind: Kind
  active?: boolean
  wall?: boolean
  capital?: Track | null
  /** Of a road, in units of the map, before the size of the pieces is taken into account. */
  length?: number
  /** Of a road, in radians. */
  angle?: number
  /** How large the pieces are drawn. Only the place of a crown depends on it. */
  size?: number
  /** How much wider the hexagon and the wall on it are. */
  spread?: number
}

/** How far each building is raised, so that its foot stands on the hexagon. */
const LIFT: Record<ModelStyle, number> = { Miniature: 0.016, Fantasy: 0, Blocks: 0.02, Football: 0.014 }
const WALL: Record<ModelStyle, [light: string, dark: string]> = {
  Miniature: ['#9a948a', '#6b655c'],
  Fantasy: ['#a8987a', '#6f624c'],
  Blocks: ['#8f8a80', '#625e56'],
  Football: ['#8b929c', '#3c414a'],
}
/** On the highest point of each City. */
const CROWN_AT: Record<ModelStyle, V3> = {
  Miniature: [-0.112, 0.53, -0.036],
  Fantasy: [0, 0.553, -0.054],
  Blocks: [-0.126, 0.54, -0.077],
  Football: [0, 0.38, -0.06],
}

const moved = (faces: Face[], by: (point: V3) => V3): Face[] =>
  faces.map(({ a, b, c, color }) => ({ a: by(a), b: by(b), c: by(c), color }))

/** A building or a Warden as it stands on its hexagon. */
function based(style: ModelStyle, kind: 'settlement' | 'city' | 'knight', model: Model, spread: number): Model {
  // Smaller, so that the hexagon shows all around. A stadium is wider than a house.
  const small = style === 'Football' && kind === 'city' ? 0.84 : 0.9
  // A Warden stands back and to the left, so that its sign has room in front of it.
  const [left, back] = kind === 'knight' ? [-0.055, -0.045] : [0, 0]
  const place = ([x, y, z]: V3): V3 => [x * small + left, y * small + LIFT[style], z * small + back]
  return {
    team: moved(model.team, place),
    fixed: [...moved(model.fixed, place), ...hexBase(RADIUS[kind] * spread)],
  }
}

export function compose(style: ModelStyle, wanted: Wanted): Model {
  const { kind, active = true, wall, capital, length = 0.6, angle = 0, size = 1, spread = 1 } = wanted
  const bare = pieceModel(style, kind, { active, length }, angle)
  const model = kind === 'road' || kind === 'ship' ? bare : based(style, kind, bare, spread)
  if (wall) model.fixed.push(...hexWall(RADIUS.city * spread, ...WALL[style]))
  if (capital) {
    const [x, y, z] = CROWN_AT[style]
    // A larger City would lift its crown into the Number marker above it, so the crown sits lower.
    const at: V3 = [x, y - (style === 'Football' ? 0.1 : 0.3) * (1 - 1 / Math.max(1, size)), z]
    // Over a stadium, the crown stands on a pole.
    if (style === 'Football') model.fixed.push(...part(cylinder(0.014, 0.014, at[1], 6), '#eef1f4', [x, at[1] / 2, z]))
    model.fixed.push(...moved(crown(style, capital).fixed, ([px, py, pz]) => [px + x, py + at[1], pz + z]))
  }
  return model
}
