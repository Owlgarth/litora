import { memo, useMemo } from 'react'
import * as THREE from 'three'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import type { Style } from '../../art/pictures'
import type { BoardMap } from '../geometry'
import type { BoardProps, Ghost } from '../marks'
import { pose, roadLength, type Piece, type PieceKind } from '../pieces'
import { edgeGeometry, edgeMaterial } from './edges'
import {
  crownGeometry,
  dashGeometry,
  figureGeometry,
  flagGeometry,
  pieceGeometry,
  poleGeometry,
  shieldMaterial,
  wallGeometry,
} from './figures'
import { ModelPiece } from './ModelPiece'
import { Mover } from './movement'
import { keep, once, paintedMaterial, paleMaterial, SAND_TOP, signGeometry, TILE_TOP } from './models'
import { seatMaterial, type Look, type SeatColors } from './seats'

type V3 = [x: number, y: number, z: number]
const SEA_TOP = 0.02
const ROAD = 0.6 // the length of the shape of a road
// Small enough that Tiles, borders and harbors stay visible on a full board.
const SCALE: Record<PieceKind, number> = { road: 1, ship: 1.05, settlement: 1.18, city: 1.04, knight: 0.92 }

/** The height of the ground at a place: sand if there is land around it, otherwise the sea. */
export function groundAt(map: BoardMap, id: string): number {
  if (map.hexes.has(id)) return map.hexes.get(id)?.sea ? SEA_TOP : TILE_TOP
  const around = (map.vertices.get(id) ?? map.edges.get(id))?.hexes ?? []
  return around.some((hex) => map.hexes.get(hex)?.sea === false) ? SAND_TOP : SEA_TOP
}

const readyGeometry = once<'dot', THREE.BufferGeometry>(() => new THREE.SphereGeometry(0.06, 12, 8))
const readyMaterial = keep(new THREE.MeshBasicMaterial({ color: '#1fae62' }))

/** Where a piece stands, and how it is turned. A ship never sails with its mast to the left. */
function stand(map: BoardMap, { kind, at }: Piece): { position: V3; turn: number } {
  const { x, y, angle } = pose(map, kind, at)
  if (kind === 'road') return { position: [x, SAND_TOP, y], turn: (-angle * Math.PI) / 180 }
  if (kind !== 'ship') return { position: [x, groundAt(map, at), y], turn: 0 }
  const path = (-(map.edges.get(at)?.angle ?? 0) * Math.PI) / 180
  return { position: [x, 0, y], turn: Math.cos(path) < 0 ? path + Math.PI : path }
}

/** Lies inside of the mesh of a piece, so it is moved, turned and scaled with it. */
function Edges({ kind, color, look }: { kind: PieceKind; color: string; look: Look }) {
  const lines = useMemo(() => new LineSegments2(edgeGeometry(kind), edgeMaterial(color, look)), [kind, color, look])
  return <primitive object={lines} />
}

/** `size`: how large it is drawn, in units of the map. The shapes are made once and only scaled. */
type PieceProps = { map: BoardMap; piece: Piece; colors: SeatColors; look: Look; size: number }
/** A piece of "Drawn". */
function DrawnMesh({ map, piece, colors, look, size }: PieceProps) {
  const { kind, seat, level = 1, active, canAct, wall, capital, laidDown } = piece
  const { position, turn } = stand(map, piece)
  const { color, mark, edge } = colors[seat] ?? { color: '#888888', mark: '#201b26', edge: '#201b26' }
  const material = seatMaterial(color, look)
  const shadow = look === 'normal'
  const painted = look === 'dim' ? paleMaterial : paintedMaterial
  if (kind === 'knight') {
    const shield = shieldMaterial(`${color}|${mark}|${level}|${active ? 'active' : 'rests'}|${look}|${edge}`)
    return (
      <Mover at={position}>
        <group scale={size}>
          {active && (
            <mesh
              geometry={pieceGeometry('knight')}
              material={material}
              position={[0, 0, -0.1]}
              scale={0.94 + 0.08 * level}
              castShadow={shadow}
            >
              <Edges kind="knight" color={edge} look={look} />
            </mesh>
          )}
          <mesh
            geometry={signGeometry('0.25')}
            material={shield}
            position={active ? [0, 0.21, 0.1] : [0, 0.12, 0]}
            rotation-x={active ? -0.95 : -Math.PI / 2}
            scale={active ? 0.8 : 1}
          />
          {canAct && look !== 'dim' && (
            <mesh geometry={readyGeometry('dot')} material={readyMaterial} position={[0.17, 0.36, 0.06]} />
          )}
        </group>
      </Mover>
    )
  }
  // A road is drawn in its size: its length follows the Path, its width the size of the pieces.
  const scale: V3 | number = kind === 'road' ? [roadLength(size) / ROAD, size, size] : size * SCALE[kind]
  return (
    <Mover at={position}>
      <mesh
        geometry={pieceGeometry(kind)}
        material={material}
        rotation-y={turn}
        scale={scale}
        castShadow={shadow}
        receiveShadow={shadow}
      >
        <Edges kind={kind} color={edge} look={look} />
      </mesh>
      <group scale={size}>
        {wall && <mesh geometry={wallGeometry('wall')} material={painted} castShadow={shadow} />}
        {capital && (
          <mesh
            geometry={crownGeometry(capital)}
            material={painted}
            // As on the flat board, the crown of a larger City sits lower.
            position={[-0.13, 0.63 - 0.4 * (1 - 1 / Math.max(1, size)), -0.03]}
            castShadow={shadow}
          />
        )}
        {laidDown && <mesh geometry={dashGeometry('dash')} material={painted} />}
        {canAct && look !== 'dim' && (
          <mesh geometry={readyGeometry('dot')} material={readyMaterial} position={[0.2, 0.5, 0.08]} />
        )}
      </group>
    </Mover>
  )
}

const PieceMesh = memo(function PieceMesh({ style, ...props }: PieceProps & { style: Style }) {
  if (style === 'Drawn') return <DrawnMesh {...props} />
  const { position, turn } = stand(props.map, props.piece)
  return <ModelPiece {...props} style={style} position={position} turn={turn} />
})

type Props = Pick<BoardProps, 'map' | 'style' | 'robber' | 'pirate' | 'merchant' | 'focus'> & {
  pieces: Piece[]
  ghost: Ghost | null
  colors: SeatColors
  size: number
  bandit: number
}

export function Pieces({ map, pieces, robber, pirate, merchant, focus = null, ghost, colors, size, ...props }: Props) {
  const { style } = props
  const bandit = map.hexes.get((ghost?.kind === 'robber' ? ghost.at : robber) ?? '')
  const corsair = map.hexes.get((ghost?.kind === 'pirate' ? ghost.at : pirate) ?? '')
  const market = merchant && map.hexes.get(merchant.hex)
  const planned = ghost && ghost.kind !== 'robber' && ghost.kind !== 'pirate' && ghost.kind !== 'mark'
  const lookOf = (seat: number): Look => (focus !== null && focus !== seat ? 'dim' : 'normal')
  return (
    <>
      {pieces.map((piece) => (
        <PieceMesh
          key={piece.id ?? `${piece.kind}:${piece.at}`}
          map={map}
          piece={piece}
          style={style}
          colors={colors}
          look={lookOf(piece.seat)}
          size={size}
        />
      ))}
      {planned && (
        <PieceMesh
          map={map}
          piece={{ ...ghost, kind: ghost.kind as PieceKind, active: true }}
          style={style}
          colors={colors}
          look="ghost"
          size={size}
        />
      )}
      {bandit && (
        <Mover at={[bandit.x, TILE_TOP, bandit.y - 0.4]}>
          <mesh geometry={figureGeometry('bandit')} material={paintedMaterial} scale={1.3 * props.bandit} castShadow />
        </Mover>
      )}
      {corsair && (
        <Mover at={[corsair.x, 0, corsair.y]}>
          <mesh geometry={figureGeometry('corsair')} material={paintedMaterial} scale={size} castShadow />
        </Mover>
      )}
      {market && merchant && (
        <Mover at={[market.x + 0.42, TILE_TOP, market.y + 0.02]}>
          <group scale={size}>
            <mesh
              geometry={poleGeometry(colors[merchant.owner]?.edge ?? '#201b26')}
              material={paintedMaterial}
              castShadow
            />
            <mesh
              geometry={flagGeometry('flag')}
              material={seatMaterial(colors[merchant.owner]?.color ?? '#888888', 'normal')}
            />
          </group>
        </Mover>
      )}
    </>
  )
}
