import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { rate, useSettings } from '../../settings'
import type { BoardMap } from '../geometry'
import { SEA } from './models'

const SIZE = 90 // the sea goes on far behind the map
const DOTS = 256
const SPAN = 26 // the part of the map that knows how far away the land is

/** For each point the distance to the land, worked out once, so that drawing stays cheap on tablets. */
function shore(map: BoardMap) {
  const data = new Uint8Array(DOTS * DOTS)
  const land = [...map.hexes.values()].filter((hex) => !hex.sea)
  for (let row = 0; row < DOTS; row++)
    for (let column = 0; column < DOTS; column++) {
      const [x, y] = [(column / (DOTS - 1) - 0.5) * SPAN, (row / (DOTS - 1) - 0.5) * SPAN]
      let distance = 9
      for (const hex of land) {
        const [dx, dy] = [Math.abs(x - hex.x), Math.abs(y - hex.y)]
        distance = Math.min(distance, Math.max(dx, dx * 0.5 + dy * 0.866) - 0.866)
      }
      data[row * DOTS + column] = Math.max(0, Math.min(1, distance / 2)) * 255
    }
  const texture = new THREE.DataTexture(data, DOTS, DOTS, THREE.RedFormat)
  texture.minFilter = texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

const VERTEX = `
  varying vec2 p;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.);
    p = w.xz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`
const FRAGMENT = `
  varying vec2 p;
  uniform float time;
  uniform sampler2D shore;
  uniform vec3 deep, shallow, beach;
  void main() {
    float d = texture2D(shore, clamp(p / ${SPAN.toFixed(1)} + .5, 0., 1.)).r * 2.;
    float wob = sin(p.x * 2.1 + time * .7) * sin(p.y * 2.7 - time * .5);
    vec3 c = mix(beach, shallow, smoothstep(.12, .3, d + wob * .03));
    c = mix(c, deep, smoothstep(.35, .65, d + wob * .05));
    float ripple = sin(p.x * 5. + sin(p.y * 3. + time * .6) * 1.4 + time * .5)
      * sin(p.y * 7. + sin(p.x * 2.) * 1.2 - time * .4);
    c += smoothstep(.8, 1., ripple) * .012;
    float ring = sin((d + wob * .05) * 16. - time * 1.1);
    c = mix(c, vec3(.97, .94, .84), smoothstep(.72, .95, ring) * smoothstep(.5, .1, d) * .35);
    gl_FragColor = vec4(c, 1.);
    #include <colorspace_fragment>
  }`

const PICTURES = 30 // per second. More would only cost battery
const flow = ({ uniforms }: THREE.ShaderMaterial, seconds: number) => {
  if (uniforms.time) uniforms.time.value += seconds
}

export function Water({ map }: { map: BoardMap }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          time: { value: 0 },
          shore: { value: shore(map) },
          deep: { value: new THREE.Color(SEA.deep) },
          shallow: { value: new THREE.Color(SEA.shallow) },
          beach: { value: new THREE.Color(SEA.shore) },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
      }),
    [map],
  )
  useEffect(
    () => () => {
      ;(material.uniforms.shore?.value as THREE.Texture | undefined)?.dispose()
      material.dispose()
    },
    [material],
  )
  const moves = useSettings((settings) => settings.motion) !== 'off'
  const invalidate = useThree((three) => three.invalidate)
  useEffect(() => {
    if (!moves) return
    const beat = window.setInterval(() => {
      if (!document.hidden) invalidate()
    }, 1000 / PICTURES)
    return () => window.clearInterval(beat)
  }, [moves, invalidate])
  useFrame((_, passed) => flow(material, Math.min(passed, 0.1) * rate()))
  return (
    <mesh material={material} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[SIZE, SIZE]} />
    </mesh>
  )
}
