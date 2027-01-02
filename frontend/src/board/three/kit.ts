// What the modelled styles share: a seeded builder, and the things that stand in more than one of them.
import * as THREE from 'three'
import { random } from '../../art/pictures'
import { ball, box, part, standing, type Foot, type Things, type V3 } from './shapes'

export const TAU = Math.PI * 2
export type XZ = [number, number]
export type Kit = Things & {
  chance: () => number
  /** What is added from now on belongs to the thing that stands here, see `standing`. */
  stand: (foot: Foot) => void
  add: (shape: THREE.BufferGeometry, color: string, at: V3, turn?: V3, scale?: V3) => void
  /** The same for a thing that shines by itself. */
  shine: (shape: THREE.BufferGeometry, color: string, at: V3, turn?: V3, scale?: V3) => void
}

/** Builds one landscape. The same seed gives the same one. `size`: of the things on it, see `SCENERY_SIZE`. */
export function build(seed: number, size: number, make?: (kit: Kit) => void): Things {
  const lit: THREE.BufferGeometry[] = []
  const glow: THREE.BufferGeometry[] = []
  const add: Kit['add'] = (shape, color, at, turn, scale) => void lit.push(part(shape, color, at, turn, scale))
  const shine: Kit['shine'] = (shape, color, at, turn, scale) => void glow.push(part(shape, color, at, turn, scale))
  const { stand, resize } = standing({ lit, glow })
  make?.({ lit, glow, chance: random(seed), stand, add, shine })
  resize(size)
  return { lit, glow }
}

export const dome = (radius: number) => new THREE.SphereGeometry(radius, 9, 5, 0, TAU, 0, Math.PI / 2)
export const gem = (radius: number) => new THREE.OctahedronGeometry(radius)
const noise = (n: number) => Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1

/** A ragged peak. Points at the same place are moved the same way, so the sides stay closed. */
function crag(radius: number, high: number, seed: number) {
  const shape = new THREE.ConeGeometry(radius, high, 7, 4)
  const points = shape.getAttribute('position')
  for (let i = 0; i < points.count; i++) {
    const [x, y, z] = [points.getX(i), points.getY(i), points.getZ(i)]
    if (y > high / 2 - 0.001 || y < 0.001 - high / 2) continue
    const key = Math.round(x * 997) * 31 + Math.round(y * 997) * 17 + Math.round(z * 997) + seed
    const push = 1 + (noise(key) - 0.5) * 0.6
    points.setXYZ(i, x * push, y + (noise(key * 3 + 1) - 0.5) * high * 0.14, z * push)
  }
  return shape
}
/** A peak of rock with its foot on the ground. Above `above`, it is covered in snow. */
export function peak(
  { lit }: Kit,
  [x, z]: XZ,
  radius: number,
  high: number,
  color: string,
  above = Infinity,
  white = '#e4ecff',
) {
  const shape = part(crag(radius, high, Math.round(x * 100)), color, [x, high / 2, z])
  const points = shape.getAttribute('position')
  const colors = shape.getAttribute('color')
  const snow = new THREE.Color(white)
  for (let i = 0; i < points.count; i += 3) {
    const y = (points.getY(i) + points.getY(i + 1) + points.getY(i + 2)) / 3
    if (y > above) for (let k = i; k < i + 3; k++) colors.setXYZ(k, snow.r, snow.g, snow.b)
  }
  lit.push(shape)
}
export function rock({ add, chance, stand }: Kit, [x, z]: XZ, size: number, color = '#807c84') {
  stand([x, z])
  add(ball(size, 0), color, [x, size * 0.4, z], [chance() * 3, chance() * 3, 0], [1.2, 0.7, 1])
}
export function sheep({ add, stand }: Kit, [x, z]: XZ, turn: number) {
  stand([x, z])
  const at = (along: number, y: number, side: number): V3 => [
    x + along * Math.cos(turn) + side * Math.sin(turn),
    y,
    z - along * Math.sin(turn) + side * Math.cos(turn),
  ]
  add(ball(0.064, 1), '#f4efe2', at(0, 0.085, 0), [0, turn, 0], [1.3, 0.95, 1])
  add(ball(0.034, 1), '#2c2420', at(0.092, 0.11, 0), [0, turn, 0], [1.2, 1, 0.9])
  for (const along of [-0.04, 0.04])
    for (const side of [-0.028, 0.028]) add(box(0.014, 0.05, 0.014), '#2c2420', at(along, 0.025, side))
}
