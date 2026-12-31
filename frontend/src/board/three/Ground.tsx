import { useThree } from '@react-three/fiber'
import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { Ground as Landscape } from '../../art/pictures'
import { rate } from '../../settings'
import type { BoardMap } from '../geometry'
import type { BoardProps, Hex } from '../marks'
import {
  darkMaterial,
  harborMaterial,
  keep,
  numberMaterial,
  paintedMaterial,
  pictureGeometry,
  pictureMaterial,
  pierGeometry,
  rimGeometry,
  SIGN_TILT,
  signGeometry,
  TILE_TOP,
  tileGeometry,
  unknownMaterial,
} from './models'
import { useMovement } from './movement'

const lineMaterial = keep(
  new THREE.MeshBasicMaterial({
    color: '#a9d0d6',
    transparent: true,
    opacity: 0.2,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
)

const TURN = 0.7 // seconds
export const HARBOR_OUT = 0.8 // how far out at sea the marker of a harbor lies
type TileProps = { hex: Hex; x: number; y: number; style: BoardProps['style']; blocked: boolean; size: number }
const Tile = memo(function Tile({ hex: now, x, y, style, blocked, size }: TileProps) {
  const [shown, setShown] = useState(now)
  // An Uncharted Tile that was discovered turns around. The new landscape appears when it stands on its edge.
  const turns = now.terrain !== shown.terrain && rate() > 0
  if (!turns && shown !== now) setShown(now)
  const hex = turns ? shown : now
  const top = useRef<THREE.Group>(null)
  const part = useRef(1)
  const invalidate = useThree((three) => three.invalidate)
  useLayoutEffect(() => {
    if (!turns) return
    part.current = 0
    invalidate()
  }, [turns, invalidate])
  useMovement((seconds) => {
    if (part.current >= 1 || !top.current) return false
    const before = part.current
    part.current = Math.min(1, before + seconds / TURN)
    if (before < 0.5 && part.current >= 0.5) setShown(now)
    top.current.rotation.x = (part.current < 0.5 ? part.current : part.current - 1) * Math.PI
    top.current.position.y = Math.sin(part.current * Math.PI) * 1.1
    return true
  })
  const ground = (hex.terrain as Landscape | null) ?? 'uncharted'
  const sign = (material: THREE.Material, radius: string, height: number, z: number) => (
    <mesh
      geometry={signGeometry(radius)}
      material={material}
      position={[0, TILE_TOP + height, z]}
      rotation-x={SIGN_TILT}
      scale={size}
    />
  )
  return (
    <group position={[x, 0, y]}>
      <mesh geometry={rimGeometry('rim')} material={paintedMaterial} receiveShadow />
      <group ref={top}>
        <mesh
          geometry={tileGeometry(`${style}:${ground}`)}
          material={blocked ? darkMaterial : paintedMaterial}
          castShadow
          receiveShadow
        />
        {style !== 'Blocks' && (
          <mesh
            geometry={pictureGeometry('top')}
            material={pictureMaterial(`${style}:${ground}:${blocked ? 'dark' : 'light'}`)}
            position-y={TILE_TOP + 0.004}
            receiveShadow
          />
        )}
        {!hex.terrain && sign(unknownMaterial('?'), '0.32', 0.2, 0.05)}
        {hex.number && sign(numberMaterial(`${blocked ? '-' : ''}${hex.number}`), '0.3', 0.17, 0.1)}
      </group>
    </group>
  )
})

/** The borders of the sea Tiles. Flat bars, because lines are always 1 pixel wide in 3D. */
function SeaGrid({ map }: { map: BoardMap }) {
  const geometry = useMemo(() => {
    const points: number[] = []
    for (const { hexes, ends } of map.edges.values()) {
      const [a, b] = ends.map((end) => map.vertices.get(end))
      if (!a || !b || hexes.some((hex) => !map.hexes.get(hex)?.sea)) continue
      const [nx, ny] = [-(b.y - a.y) * 0.025, (b.x - a.x) * 0.025]
      const corners = [
        [a.x + nx, a.y + ny],
        [b.x + nx, b.y + ny],
        [b.x - nx, b.y - ny],
        [a.x - nx, a.y - ny],
      ]
      for (const i of [0, 1, 2, 0, 2, 3]) points.push(corners[i]?.[0] ?? 0, 0.015, corners[i]?.[1] ?? 0)
    }
    return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  }, [map])
  return <mesh geometry={geometry} material={lineMaterial} />
}

type Signs = { size: number; out: number }
function Harbors({ map, harbors, size, out }: Pick<BoardProps, 'map' | 'harbors'> & Signs) {
  return harbors.map(({ edge: id, type }) => {
    const edge = map.edges.get(id)
    const sea = edge?.hexes.map((hex) => map.hexes.get(hex)).find((hex) => hex?.sea)
    if (!edge || !sea) return null
    const [dx, dy] = [sea.x - edge.x, sea.y - edge.y]
    return (
      <group key={id}>
        <mesh
          geometry={pierGeometry('pier')}
          material={paintedMaterial}
          position={[edge.x + dx * 0.5, 0, edge.y + dy * 0.5]}
          rotation-y={Math.atan2(dx, dy)}
          scale={0.75}
          castShadow
        />
        <mesh
          geometry={signGeometry('0.35')}
          material={harborMaterial(type ?? 'generic')}
          position={[edge.x + dx * out, 0.27, edge.y + dy * out]}
          rotation-x={SIGN_TILT}
          scale={size}
        />
      </group>
    )
  })
}

type Props = Pick<BoardProps, 'map' | 'hexes' | 'harbors' | 'style'> & Signs & { robber: string | null }

/** Land, borders of the sea, and harbors. */
export function Ground({ map, hexes, harbors, style, robber, size, out }: Props) {
  return (
    <>
      <SeaGrid map={map} />
      {hexes.map((hex) => {
        const place = map.hexes.get(hex.id)
        if (!place || place.sea) return null
        return (
          <Tile key={hex.id} hex={hex} x={place.x} y={place.y} style={style} blocked={robber === hex.id} size={size} />
        )
      })}
      <Harbors map={map} harbors={harbors} size={size} out={out} />
    </>
  )
}
