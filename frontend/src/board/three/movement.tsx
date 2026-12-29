// Everything that moves on the 3D board. A picture is drawn only while something moves, which saves the battery.
import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import * as THREE from 'three'
import { rate } from '../../settings'
import { useSolid } from '../solid'

type V3 = [x: number, y: number, z: number]
const DROP = { seconds: 0.25, height: 0.8 }
const WALK = { seconds: 0.55, height: 0.5 }

/** Shadows cost as much as the picture itself, so they are drawn again only when something has changed. */
export const stillShadows = (gl: THREE.WebGLRenderer) => {
  gl.shadowMap.autoUpdate = false
}
export const redrawShadows = (gl: THREE.WebGLRenderer) => {
  gl.shadowMap.needsUpdate = true
}

/** True for what comes while the board is on the screen. At its first picture, nothing drops and nothing turns. */
export const isNew = () => rate() > 0 && useSolid.getState().state === 'on'

/** Calls `step` for each picture. It says whether it has moved something: then another picture follows. */
export function useMovement(step: (seconds: number) => boolean) {
  const resting = useRef(true)
  useFrame(({ gl, invalidate }, passed) => {
    // After a pause the first step would be huge. Without animations, everything arrives at once.
    const seconds = rate() ? Math.min(resting.current ? 1 / 60 : passed, 0.1) * rate() : Infinity
    const moved = step(seconds)
    resting.current = !moved
    if (!moved) return
    redrawShadows(gl)
    invalidate()
  })
}

/** Something that drops onto its place when it is new, and walks when its place changes. */
export function Mover({ at: [x, y, z], children }: { at: V3; children: ReactNode }) {
  const group = useRef<THREE.Group>(null)
  const way = useRef<{ from: THREE.Vector3; part: number } | null>(null)
  const [first] = useState<V3>(() => [x, isNew() ? y + DROP.height : y, z])
  const invalidate = useThree((three) => three.invalidate)
  useLayoutEffect(() => {
    const from = group.current?.position.clone()
    if (!from || from.distanceTo(new THREE.Vector3(x, y, z)) < 1e-6) return
    way.current = { from, part: 0 }
    invalidate()
  }, [x, y, z, invalidate])
  useMovement((seconds) => {
    if (!way.current || !group.current) return false
    const { from } = way.current
    const far = Math.hypot(x - from.x, z - from.z)
    const { seconds: whole } = far ? WALK : DROP
    const part = Math.min(1, way.current.part + seconds / whole)
    way.current.part = part
    const done = far ? part * part * (3 - 2 * part) : part * part
    const hop = far ? Math.sin(part * Math.PI) * Math.min(WALK.height, far / 2) : 0
    group.current.position.lerpVectors(from, new THREE.Vector3(x, y, z), done)
    group.current.position.y += hop
    if (part === 1) way.current = null
    return true
  })
  return (
    <group ref={group} position={first}>
      {children}
    </group>
  )
}
