// The simple bodies that all models are made of, each one in one colour.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ART } from '../../art/basics'

export type V3 = [number, number, number]
/** A shape in one colour, at its place inside of a model. */
export function part(
  shape: THREE.BufferGeometry,
  color: string,
  position: V3 = [0, 0, 0],
  rotation: V3 = [0, 0, 0],
  scale: V3 = [1, 1, 1],
) {
  const geometry = shape.index ? shape.toNonIndexed() : shape
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation))
  geometry.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...position), turn, new THREE.Vector3(...scale)))
  geometry.deleteAttribute('uv')
  geometry.computeVertexNormals()
  const { count } = geometry.getAttribute('position')
  const colors = new Float32Array(count * 3)
  const paint = new THREE.Color(color)
  for (let i = 0; i < count; i++) paint.toArray(colors, i * 3)
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}
export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
export const cylinder = (top: number, bottom: number, h: number, sides = 8) =>
  new THREE.CylinderGeometry(top, bottom, h, sides)
export const cone = (radius: number, h: number, sides = 7) => new THREE.ConeGeometry(radius, h, sides)
export const ball = (radius: number, detail = 1) => new THREE.IcosahedronGeometry(radius, detail)
export const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)

/** What stands on a Tile: the things that the light falls on, and the things that shine by themselves. */
export type Things = { lit: THREE.BufferGeometry[]; glow: THREE.BufferGeometry[] }

/** Where a thing stands. `null`: for what lies along the ground, such as a fence. It only grows upward. */
export type Foot = [x: number, z: number] | null

/**
 * For the size of the scenery: every thing grows or shrinks around its own foot, so that all stay where they are. What
 * is added after `stand` belongs to the thing that stands there. What is added before the first one keeps its size.
 */
export function standing({ lit, glow }: Things) {
  const things: { foot: Foot; lit: number; glow: number }[] = []
  return {
    stand: (foot: Foot) => void things.push({ foot, lit: lit.length, glow: glow.length }),
    resize: (size: number) => {
      if (size === 1) return
      things.forEach((thing, i) => {
        const next = things[i + 1]
        resize([...lit.slice(thing.lit, next?.lit), ...glow.slice(thing.glow, next?.glow)], thing.foot, size)
      })
    },
  }
}

/** The directions to the six sides of a landscape, each one opposite to the one three places further. */
const SIDES = Array.from({ length: 6 }, (_, i) => [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3)] as const)
const INSIDE = (ART * Math.sqrt(3)) / 2 // from the middle of a landscape to its sides

/** How far the parts go from the middle, towards one side. */
function reach(parts: THREE.BufferGeometry[], [nx, nz]: readonly [number, number]) {
  let far = -Infinity
  for (const shape of parts) {
    const points = shape.getAttribute('position')
    for (let i = 0; i < points.count; i++) far = Math.max(far, points.getX(i) * nx + points.getZ(i) * nz)
  }
  return far
}

/** A thing that grows does not go over the sides: it moves inwards, and what is too wide for that grows less. */
function resize(parts: THREE.BufferGeometry[], foot: Foot, size: number) {
  if (!parts.length) return
  if (!foot) return parts.forEach((shape) => shape.scale(1, size, 1))
  const before = SIDES.map((side) => reach(parts, side))
  const allowed = before.map((far) => Math.max(INSIDE, far))
  const fits = [0, 1, 2].map(
    (i) => ((allowed[i] ?? 0) + (allowed[i + 3] ?? 0)) / ((before[i] ?? 0) + (before[i + 3] ?? 0)),
  )
  const by = Math.min(size, ...fits)
  const [x, z] = foot
  for (const shape of parts) shape.translate(-x, 0, -z).scale(by, by, by).translate(x, 0, z)
  SIDES.forEach((side, i) => {
    const over = reach(parts, side) - (allowed[i] ?? INSIDE)
    if (over > 0) for (const shape of parts) shape.translate(-side[0] * over, 0, -side[1] * over)
  })
}
