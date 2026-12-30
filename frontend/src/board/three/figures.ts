// The shapes of all pieces. White parts take the colour of the player.
import * as THREE from 'three'
import type { Piece, PieceKind } from '../pieces'
import { ball, box, cone, cylinder, merge, once, part, sign } from './models'

/** A roof with two sides. Its gable looks to the front, so that both sides can be seen from the camera. */
function roof(width: number, height: number, depth: number) {
  const gable = new THREE.Shape([
    new THREE.Vector2(-width / 2, 0),
    new THREE.Vector2(width / 2, 0),
    new THREE.Vector2(0, height),
  ])
  return new THREE.ExtrudeGeometry(gable, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2)
}

const PIECES: Record<PieceKind, () => THREE.BufferGeometry[]> = {
  road: () => [part(box(0.6, 0.1, 0.15), '#ffffff', [0, 0.05, 0])],
  ship: () => [
    part(box(0.42, 0.1, 0.17), '#eeeeee', [0, 0.07, 0]),
    part(cone(0.1, 0.16, 4), '#eeeeee', [0.28, 0.07, 0], [0, 0, -Math.PI / 2]),
    part(cylinder(0.012, 0.012, 0.44, 5), '#777777', [0, 0.3, 0]),
    part(box(0.27, 0.27, 0.035), '#ffffff', [0, 0.35, 0.02]),
  ],
  settlement: () => [
    part(box(0.29, 0.15, 0.23), '#ffffff', [0, 0.075, 0]),
    part(roof(0.37, 0.2, 0.3), '#c4c4c4', [0, 0.14, 0]),
    part(roof(0.27, 0.14, 0.02), '#ffffff', [0, 0.145, 0.147]),
    part(box(0.07, 0.1, 0.02), '#3a3a3a', [0, 0.05, 0.118]),
  ],
  city: () => [
    part(box(0.27, 0.2, 0.27), '#ffffff', [0.09, 0.1, 0.01]),
    part(roof(0.33, 0.2, 0.34), '#c4c4c4', [0.1, 0.19, 0.01]),
    part(roof(0.23, 0.14, 0.02), '#ffffff', [0.1, 0.195, 0.187]),
    part(box(0.2, 0.42, 0.2), '#ffffff', [-0.14, 0.21, -0.02]),
    part(box(0.25, 0.05, 0.25), '#d0d0d0', [-0.14, 0.43, -0.02]),
    ...[-1, 0, 1].flatMap((x) =>
      [-1, 0, 1]
        .filter((z) => x || z)
        .map((z) => part(box(0.055, 0.06, 0.055), '#e8e8e8', [-0.14 + x * 0.097, 0.48, -0.02 + z * 0.097])),
    ),
    part(box(0.13, 0.02, 0.13), '#5a5a5a', [-0.14, 0.456, -0.02]),
    part(box(0.07, 0.11, 0.02), '#3a3a3a', [0.09, 0.055, 0.148]),
  ],
  knight: () => [
    part(cylinder(0.15, 0.17, 0.06, 14), '#cfcfcf', [0, 0.03, 0]),
    part(cylinder(0.07, 0.12, 0.24, 8), '#ffffff', [0, 0.18, 0]),
    part(ball(0.085), '#eeeeee', [0, 0.36, 0]),
    part(cone(0.05, 0.1, 6), '#ffffff', [0, 0.47, 0]),
    part(cylinder(0.012, 0.012, 0.52, 5), '#555555', [0.15, 0.27, 0.03]),
    part(box(0.03, 0.18, 0.15), '#e6e6e6', [-0.12, 0.2, 0.04]),
  ],
}
export const pieceGeometry = once((kind: PieceKind) => merge(PIECES[kind]()))

export const wallGeometry = once<'wall', THREE.BufferGeometry>(() =>
  merge(
    [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
      const angle = (i * Math.PI) / 4
      const at: [number, number, number] = [Math.sin(angle) * 0.31, 0.07, Math.cos(angle) * 0.31]
      return part(box(0.24, 0.15, 0.07), i % 2 ? '#a9a4b0' : '#918b99', at, [0, angle, 0])
    }),
  ),
)

const CROWN: Record<NonNullable<Piece['capital']>, string> = {
  science: '#6fa3d6',
  trade: '#e9c14c',
  politics: '#d0647c',
}
/** The crown of a Capital in the colour of its track. Its dark inside makes it a ring when it is seen from above. */
export const crownGeometry = once((track: NonNullable<Piece['capital']>) => {
  const points = [0, 1, 2, 3, 4, 5].flatMap((i) => {
    const angle = (i * Math.PI) / 3 + Math.PI / 6
    const [x, z] = [Math.cos(angle), Math.sin(angle)]
    return [
      part(cone(0.075, 0.2, 4), CROWN[track], [x * 0.215, 0.2, z * 0.215], [z * 0.25, -angle, -x * 0.25]),
      part(ball(0.036), '#fffaf0', [x * 0.24, 0.31, z * 0.24]),
    ]
  })
  return merge([
    part(cylinder(0.245, 0.215, 0.12, 18), CROWN[track], [0, 0.06, 0]),
    part(cylinder(0.25, 0.245, 0.03, 18), '#38271a', [0, 0.015, 0]),
    part(cylinder(0.17, 0.17, 0.02, 18), '#7a1f2b', [0, 0.125, 0]),
    ...points,
  ])
})

/** In front of a pillaged City: a dashed line on the ground. */
export const dashGeometry = once<'dash', THREE.BufferGeometry>(() =>
  merge([-0.24, -0.08, 0.08, 0.24].map((x) => part(box(0.1, 0.03, 0.055), '#2b1f18', [x, 0.015, 0.25]))),
)

/** The pole of the Trader. The flag on it has the colour of the owner. */
export const poleGeometry = once((edge: string) =>
  merge([
    part(cylinder(0.13, 0.17, 0.07, 12), '#6b4a2f', [0, 0.035, 0]),
    part(cylinder(0.026, 0.026, 0.86, 6), '#3a2d1e', [0, 0.46, 0]),
    part(ball(0.05), '#d9b264', [0, 0.91, 0]),
    part(box(0.44, 0.31, 0.02), edge, [0.235, 0.7, 0], [-0.5, 0, 0]), // the line around the flag
  ]),
)
/** A little in front of its border, and turned towards the camera. */
export const flagGeometry = once<'flag', THREE.BufferGeometry>(() =>
  merge([part(box(0.385, 0.255, 0.03), '#ffffff', [0.235, 0.705, 0.008], [-0.5, 0, 0])]),
)

export const figureGeometry = once((kind: 'bandit' | 'corsair') =>
  merge(
    kind === 'bandit'
      ? [
          part(cylinder(0.25, 0.28, 0.07, 20), '#1d1a24', [0, 0.035, 0]),
          part(cylinder(0.255, 0.255, 0.02, 20), '#d9b264', [0, 0.08, 0]),
          part(cylinder(0.09, 0.22, 0.4, 12), '#2f2b3a', [0, 0.29, 0]),
          part(cylinder(0.135, 0.105, 0.05, 12), '#3d384b', [0, 0.485, 0]),
          part(ball(0.135, 2), '#2f2b3a', [0, 0.6, 0]),
          part(cone(0.11, 0.17, 12), '#2f2b3a', [0, 0.73, -0.035], [-0.3, 0, 0]),
          part(ball(0.095, 2), '#08070a', [0, 0.595, 0.06]),
        ]
      : [
          part(box(0.62, 0.15, 0.25), '#241f2b', [0, 0.1, 0]),
          part(box(0.66, 0.025, 0.28), '#d9b264', [0, 0.18, 0]),
          part(cone(0.14, 0.26, 4), '#241f2b', [0.42, 0.11, 0], [0, 0, -Math.PI / 2]),
          part(box(0.16, 0.13, 0.25), '#241f2b', [-0.25, 0.25, 0]),
          part(cylinder(0.016, 0.018, 0.85, 6), '#6a5a42', [0.02, 0.6, 0]),
          part(cylinder(0.012, 0.014, 0.55, 6), '#6a5a42', [-0.22, 0.52, 0]),
          part(box(0.42, 0.24, 0.03), '#36303f', [0.02, 0.46, 0.03]),
          part(box(0.32, 0.18, 0.03), '#413a4c', [0.02, 0.74, 0.03]),
          part(box(0.22, 0.2, 0.03), '#36303f', [-0.22, 0.62, 0.03]),
          part(box(0.17, 0.08, 0.02), '#a5313c', [0.11, 0.98, 0]),
        ],
  ),
)

/** The shield of a Warden, the same sign as on the flat board. The key: colour|mark|level|active or rests|look|edge. */
export const shieldMaterial = once((key: string) => {
  const [color = '', mark = '', level = '1', state, look, edge = '#000'] = key.split('|')
  const active = state === 'active'
  const map = sign((c) => {
    c.lineCap = c.lineJoin = 'round'
    const shield = (size: number) => {
      const shape = new Path2D()
      const [x, y] = [100 * size, 128 - 106 * size]
      shape.moveTo(128 - x, y + 14 * size)
      shape.quadraticCurveTo(128, y - 22 * size, 128 + x, y + 14 * size)
      shape.lineTo(128 + x, y + 112 * size)
      shape.quadraticCurveTo(128 + 92 * size, y + 180 * size, 128, y + 222 * size)
      shape.quadraticCurveTo(128 - 92 * size, y + 180 * size, 128 - x, y + 112 * size)
      shape.closePath()
      return shape
    }
    c.fillStyle = color
    c.fill(shield(1))
    c.lineWidth = 13
    c.strokeStyle = edge
    c.stroke(shield(1))
    if (!active) {
      c.fillStyle = '#e9dcbc'
      c.fill(shield(0.66))
    }
    c.strokeStyle = active ? mark : '#2b1f18'
    c.lineWidth = active ? 26 : 20
    const size = active ? 1 : 0.72
    for (let i = 0; i < Number(level); i++) {
      const y = 122 + (i - (Number(level) - 1) / 2) * 50 * size
      c.beginPath()
      c.moveTo(128 - 50 * size, y + 25 * size)
      c.lineTo(128, y - 25 * size)
      c.lineTo(128 + 50 * size, y + 25 * size)
      c.stroke()
    }
  })
  const pale = look === 'normal' ? {} : { opacity: look === 'dim' ? 0.22 : 0.65, depthWrite: false }
  return new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: look === 'normal' ? 0.5 : 0, ...pale })
})
