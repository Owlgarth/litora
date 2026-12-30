// The lines along the corners of a piece, so that its roofs, walls and outline can be seen. They have the colour of
// `--edge-0`: light for a dark player, dark for a light one. The flat board draws the same lines.
import * as THREE from 'three'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import type { PieceKind } from '../pieces'
import { pieceGeometry } from './figures'
import { keep, once } from './models'
import type { Look } from './seats'

const WIDTH = 1.2 // px on the screen
const SHORT = 0.065 // shorter lines, for example on the teeth of a tower, would only blur the colour
const CORNER = 30 // degrees; flatter corners, for example of the head of a Warden, get no line
const OPACITY: Record<Look, number> = { normal: 1, ghost: 0.65, dim: 0.22 }

export const edgeGeometry = once((kind: PieceKind) => {
  const corners = new THREE.EdgesGeometry(pieceGeometry(kind), CORNER)
  const { array } = corners.getAttribute('position')
  const long: number[] = []
  const end = new THREE.Vector3()
  for (let i = 0; i < array.length; i += 6) {
    const line = Array.from(array.slice(i, i + 6))
    if (end.fromArray(line, 0).distanceTo(new THREE.Vector3().fromArray(line, 3)) >= SHORT) long.push(...line)
  }
  corners.dispose()
  return new LineSegmentsGeometry().setPositions(long)
})

const made = new Map<string, LineMaterial>()
export function edgeMaterial(color: string, look: Look): LineMaterial {
  const key = `${color}|${look}`
  const known = made.get(key)
  if (known) return known
  const material = new LineMaterial({
    color: new THREE.Color(color).getHex(),
    linewidth: WIDTH,
    transparent: look !== 'normal',
    opacity: OPACITY[look],
  })
  made.set(key, keep(material))
  return material
}
