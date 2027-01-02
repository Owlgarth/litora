import { useThree } from '@react-three/fiber'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { LOOKS, whenPainted, type Ground as Landscape, type Style } from '../../art/pictures'
import { rate } from '../../settings'
import type { BoardMap } from '../geometry'
import type { BoardProps, Hex } from '../marks'
import {
  darkMaterial,
  glowMaterial,
  harborMaterial,
  numberMaterial,
  once,
  paintedMaterial,
  pictureGeometry,
  pictureMaterial,
  pierGeometry,
  rimGeometry,
  sandGeometry,
  SIGN_TILT,
  signGeometry,
  TILE_TOP,
  tileModel,
} from './models'
import { useMovement } from './movement'

const lineMaterial = once(
  (style: Style) =>
    new THREE.MeshBasicMaterial({
      color: LOOKS[style].lane,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
)

const TURN = 0.7 // seconds
export const HARBOR_OUT = 0.8 // how far out at sea the marker of a harbor lies
/**
 * `size`: of the Number marker. `land`: the part of its size that the landscape keeps, see `LAND_SIZE`. `scenery`: the
 * size of what stands on it, see `SCENERY_SIZE`.
 */
type Shown = { hex: Hex; x: number; y: number; style: Style; blocked: boolean }
type TileProps = Shown & { size: number; land: number; scenery: number }
const Tile = memo(function Tile({ hex: now, x, y, style, blocked, size, land, scenery }: TileProps) {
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
  const model = tileModel(`${style}:${ground}:${scenery}`)
  const sign = (material: THREE.Material, radius: string, height: number, z: number) => (
    <mesh
      geometry={signGeometry(radius)}
      material={material}
      position={[0, TILE_TOP + height, z]}
      rotation-x={SIGN_TILT}
      scale={size}
    />
  )
  const material = blocked ? darkMaterial : paintedMaterial
  return (
    <group position={[x, 0, y]}>
      <mesh geometry={rimGeometry(style)} material={paintedMaterial} receiveShadow />
      <group ref={top}>
        <mesh geometry={sandGeometry(style)} material={material} receiveShadow />
        {/* Shrinks towards the middle of its top, so that it stays on the sand. */}
        <group position-y={TILE_TOP} scale={land}>
          <group position-y={-TILE_TOP}>
            <mesh geometry={model.body} material={material} castShadow receiveShadow />
            {model.glow && <mesh geometry={model.glow} material={glowMaterial(blocked ? 'dark' : 'light')} />}
            {style !== 'Blocks' && (
              <mesh
                geometry={pictureGeometry('top')}
                material={pictureMaterial(`${style}:${ground}:${blocked ? 'dark' : 'light'}`)}
                position-y={TILE_TOP + 0.004}
                receiveShadow
              />
            )}
          </group>
        </group>
        {hex.number && sign(numberMaterial(`${style}:${blocked ? '-' : ''}${hex.number}`), '0.3', 0.17, 0.1)}
      </group>
    </group>
  )
})

/** The borders of the sea Tiles. Flat bars, because lines are always 1 pixel wide in 3D. */
function SeaGrid({ map, style }: { map: BoardMap; style: Style }) {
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
  return <mesh geometry={geometry} material={lineMaterial(style)} />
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

type Props = Pick<BoardProps, 'map' | 'hexes' | 'harbors' | 'style'> &
  Signs & { robber: string | null; land: number; scenery: number }

/** Land, borders of the sea, and harbors. */
export function Ground({ map, hexes, harbors, style, robber, size, land, scenery, out }: Props) {
  // The board is drawn only when something changed, and a picture that has just been finished is a change.
  const invalidate = useThree((three) => three.invalidate)
  useEffect(() => whenPainted(() => invalidate()), [invalidate])
  return (
    <>
      <SeaGrid map={map} style={style} />
      {hexes.map((hex) => {
        const place = map.hexes.get(hex.id)
        if (!place || place.sea) return null
        const blocked = robber === hex.id
        return <Tile key={hex.id} {...{ hex, style, size, land, scenery, blocked }} x={place.x} y={place.y} />
      })}
      <Harbors map={map} harbors={harbors} size={size} out={out} />
    </>
  )
}
