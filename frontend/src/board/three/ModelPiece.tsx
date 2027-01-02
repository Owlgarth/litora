// The pieces of the styles with models, on the 3D board: the same models as on the flat one.
import { memo, useMemo } from 'react'
import * as THREE from 'three'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { ModelStyle } from '../models/looks'
import { compose, type Wanted } from '../models/piece'
import { shield } from '../models/shield'
import { normalOf, type Face } from '../models/solids'
import { roadLength, type Piece } from '../pieces'
import { keep, once, paintedMaterial, paleMaterial, signGeometry, texture } from './models'
import { Mover } from './movement'
import { seatMaterial, type Look, type SeatColors } from './seats'

type V3 = [x: number, y: number, z: number]
const LARGE = { road: 1, ship: 1.05, settlement: 1.16, city: 1.06, knight: 1.08 }
// The ground is seen at a slant and the building covers it: the hexagon is a little wider than on the flat board.
const SPREAD = 1.18
const AROUND = 0.009 // how wide the line around a piece is
const CORNER = 30 // degrees; flatter corners get no line
const SHORT = 0.065 // shorter lines would only blur the colour
const OPACITY: Record<Look, number> = { normal: 1, ghost: 0.65, dim: 0.22 }

function geometryOf(faces: Face[]) {
  const points = new Float32Array(faces.length * 9)
  const normals = new Float32Array(faces.length * 9)
  const colors = new Float32Array(faces.length * 9)
  const paint = new THREE.Color()
  faces.forEach((face, i) => {
    const normal = normalOf(face)
    paint.set(face.color)
    ;[face.a, face.b, face.c].forEach((point, k) => {
      points.set(point, i * 9 + k * 3)
      normals.set(normal, i * 9 + k * 3)
      paint.toArray(colors, i * 9 + k * 3)
    })
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}

/** The shape a little larger, seen from inside: a line around it. Its corners move along the middle of their sides. */
function hull(source: THREE.BufferGeometry) {
  const bare = new THREE.BufferGeometry()
  bare.setAttribute('position', source.getAttribute('position').clone())
  const joined = mergeVertices(bare, 1e-4)
  joined.computeVertexNormals()
  const points = joined.getAttribute('position')
  const normals = joined.getAttribute('normal')
  for (let i = 0; i < points.count; i++)
    points.setXYZ(
      i,
      points.getX(i) + normals.getX(i) * AROUND,
      points.getY(i) + normals.getY(i) * AROUND,
      points.getZ(i) + normals.getZ(i) * AROUND,
    )
  return joined
}

/** The lines along the long corners of the parts in the colour of the player. */
function corners(team: THREE.BufferGeometry) {
  const edges = new THREE.EdgesGeometry(team, CORNER)
  const { array } = edges.getAttribute('position')
  const long: number[] = []
  const end = new THREE.Vector3()
  for (let i = 0; i < array.length; i += 6) {
    const line = Array.from(array.slice(i, i + 6))
    if (end.fromArray(line, 0).distanceTo(new THREE.Vector3().fromArray(line, 3)) >= SHORT) long.push(...line)
  }
  edges.dispose()
  return long
}

// One set of shapes for all pieces that look alike, kept for the whole visit.
const made = new Map<string, ReturnType<typeof make>>()
function make(style: ModelStyle, wanted: Wanted) {
  const model = compose(style, wanted)
  const team = geometryOf(model.team)
  // Lines would turn cubes into a grid and a sail into stripes.
  const lines = style !== 'Blocks' && wanted.kind !== 'ship' ? corners(team) : []
  return {
    team: model.team.length ? keep(team) : null,
    fixed: model.fixed.length ? keep(geometryOf(model.fixed)) : null,
    around: keep(hull(geometryOf([...model.team, ...model.fixed]))),
    lines: lines.length ? keep(new LineSegmentsGeometry().setPositions(lines)) : null,
  }
}
function shapesOf(style: ModelStyle, wanted: Wanted) {
  const key = JSON.stringify([style, wanted])
  const known = made.get(key) ?? make(style, wanted)
  made.set(key, known)
  return known
}

const aroundMaterial = once((key: string) => {
  const [color, look] = key.split('|') as [string, Look]
  return new THREE.MeshBasicMaterial({
    color,
    side: THREE.BackSide,
    transparent: look !== 'normal',
    opacity: OPACITY[look],
    depthWrite: look !== 'dim',
  })
})
const lineMaterial = once((key: string) => {
  const [color, look] = key.split('|') as [string, Look]
  return new LineMaterial({
    color: new THREE.Color(color).getHex(),
    linewidth: 1,
    transparent: true,
    opacity: OPACITY[look] * 0.4,
  })
})
const ghostMaterial = keep(
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.85,
    transparent: true,
    opacity: OPACITY.ghost,
  }),
)
const FIXED: Record<Look, THREE.Material> = { normal: paintedMaterial, dim: paleMaterial, ghost: ghostMaterial }

/** The sign of a Warden. The key: style|colour|mark|level|active or rests|look|edge. */
const signMaterial = once((key: string) => {
  const [style, color = '', mark = '', level = '1', state, look, edge = '#000'] = key.split('|')
  const sign = shield(style as ModelStyle, { color, mark, edge, level: Number(level), active: state === 'active' })
  const pale = look === 'normal' ? {} : { opacity: OPACITY[look as Look], depthWrite: false }
  const map = texture(sign, 8)
  return new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: look === 'normal' ? 0.5 : 0, ...pale })
})
const readyGeometry = once<'dot', THREE.BufferGeometry>(() => new THREE.SphereGeometry(0.06, 12, 8))
const readyMaterial = keep(new THREE.MeshBasicMaterial({ color: '#1fae62' }))
const dashGeometry = once<'dash', THREE.BufferGeometry>(() => new THREE.BoxGeometry(0.07, 0.02, 0.05))
const dashMaterial = keep(new THREE.MeshBasicMaterial({ color: '#2b1f18' }))

type Paint = { color: string; edge: string; look: Look }
/** Lies inside of the group of a piece, so it is moved, turned and scaled with it. */
function Shapes({ shapes, color, edge, look }: Paint & { shapes: ReturnType<typeof make> }) {
  const shadow = look === 'normal'
  const lines = useMemo(
    () => shapes.lines && new LineSegments2(shapes.lines, lineMaterial(`${edge}|${look}`)),
    [shapes, edge, look],
  )
  return (
    <>
      {shapes.team && (
        <mesh geometry={shapes.team} material={seatMaterial(color, look)} castShadow={shadow} receiveShadow={shadow} />
      )}
      {shapes.fixed && (
        <mesh geometry={shapes.fixed} material={FIXED[look]} castShadow={shadow} receiveShadow={shadow} />
      )}
      <mesh geometry={shapes.around} material={aroundMaterial(`${edge}|${look}`)} />
      {lines && <primitive object={lines} />}
    </>
  )
}

type Props = {
  style: ModelStyle
  piece: Piece
  colors: SeatColors
  look: Look
  /** How large it is drawn, in units of the map. */
  size: number
  position: V3
  turn: number
}
export const ModelPiece = memo(function ModelPiece({ style, piece, colors, look, size, position, turn }: Props) {
  const { kind, seat, level = 1, active, canAct, wall, capital, laidDown } = piece
  const { color, mark, edge } = colors[seat] ?? { color: '#888888', mark: '#201b26', edge: '#201b26' }
  const paint = { color, edge, look }
  const shapes = shapesOf(style, {
    kind,
    active: Boolean(active),
    spread: SPREAD,
    wall,
    capital,
    // A road is drawn in its size: its length follows the Path, its width the size of the pieces.
    ...(kind === 'road' ? { length: roadLength(size) / size } : {}),
    ...(capital ? { size: Math.round(size * 100) / 100 } : {}),
  })
  const dot = canAct && look !== 'dim'

  if (kind === 'knight') {
    const sign = `${style}|${color}|${mark}|${level}|${active ? 'active' : 'rests'}|${look}|${edge}`
    return (
      <Mover at={position}>
        <group scale={size * LARGE.knight}>
          <Shapes shapes={shapes} {...paint} />
          <mesh
            geometry={signGeometry('0.25')}
            material={signMaterial(sign)}
            position={active ? [0.075, 0.19, 0.15] : [0, 0.09, 0]}
            rotation-x={active ? -0.95 : -Math.PI / 2}
            scale={active ? 0.78 : 0.86}
          />
          {dot && <mesh geometry={readyGeometry('dot')} material={readyMaterial} position={[0.19, 0.36, 0.14]} />}
        </group>
      </Mover>
    )
  }
  return (
    <Mover at={position}>
      <group rotation-y={turn} scale={size * LARGE[kind]}>
        <Shapes shapes={shapes} {...paint} />
      </group>
      <group scale={size}>
        {/* A pillaged City. On top of the hexagon: on the ground, the Tile in front of it would hide the line. */}
        {laidDown &&
          [-0.15, -0.05, 0.05, 0.15].map((x) => (
            <mesh key={x} geometry={dashGeometry('dash')} material={dashMaterial} position={[x, 0.07, 0.25]} />
          ))}
        {dot && <mesh geometry={readyGeometry('dot')} material={readyMaterial} position={[0.22, 0.52, 0.1]} />}
      </group>
    </Mover>
  )
})
