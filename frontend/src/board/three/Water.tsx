import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { LOOKS, type Style } from '../../art/pictures'
import { rate, useSettings } from '../../settings'
import type { BoardMap } from '../geometry'
import { PITCH } from '../pitch'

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
  uniform vec3 deep, shallow, beach, foam;
  uniform float pitch;
  uniform vec2 half_map;
  // A chalk line, by the distance to its middle.
  float chalk(float d) {
    return 1. - smoothstep(.02, .035, d);
  }
  // The outline of the pitch, and before each goal an area with an arc. Both halves are the same.
  float lines(vec2 q) {
    vec2 edge = half_map - ${PITCH.inset.toFixed(2)};
    float area = edge.x - ${PITCH.deep.toFixed(2)};
    float outline = chalk(abs(max(q.x - edge.x, q.y - edge.y)));
    float front = chalk(abs(q.x - area)) * step(q.y, ${PITCH.wide.toFixed(2)});
    float side = chalk(abs(q.y - ${PITCH.wide.toFixed(2)})) * step(area, q.x) * step(q.x, edge.x);
    float arc = chalk(abs(length(q - vec2(edge.x, 0.)) - ${PITCH.arc.toFixed(2)})) * step(q.x, area);
    return max(max(outline, front), max(side, arc));
  }
  void main() {
    float d = texture2D(shore, clamp(p / ${SPAN.toFixed(1)} + .5, 0., 1.)).r * 2.;
    float wob = sin(p.x * 2.1 + time * .7) * sin(p.y * 2.7 - time * .5);
    vec3 c = mix(beach, shallow, smoothstep(.12, .3, d + wob * .03));
    c = mix(c, deep, smoothstep(.35, .65, d + wob * .05));
    float ripple = sin(p.x * 5. + sin(p.y * 3. + time * .6) * 1.4 + time * .5)
      * sin(p.y * 7. + sin(p.x * 2.) * 1.2 - time * .4);
    c += smoothstep(.8, 1., ripple) * .006 * (1. - pitch);
    float ring = sin((d + wob * .05) * 16. - time * 1.1);
    c = mix(c, foam, smoothstep(.72, .95, ring) * smoothstep(.5, .1, d) * .2 * (1. - pitch));
    if (pitch > 0.) {
      float mown = step(fract((p.x + half_map.x) / ${(PITCH.stripe * 2).toFixed(2)}), .5);
      float open = smoothstep(.5, .7, d);
      c = mix(c, vec3(1.), max(mown * .035, lines(abs(p)) * .55) * open);
    }
    gl_FragColor = vec4(c, 1.);
    #include <colorspace_fragment>
  }`

const PICTURES = 30 // per second. More would only cost battery
const flow = ({ uniforms }: THREE.ShaderMaterial, seconds: number) => {
  if (uniforms.time) uniforms.time.value += seconds
}

export function Water({ map, style }: { map: BoardMap; style: Style }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          time: { value: 0 },
          shore: { value: shore(map) },
          deep: { value: new THREE.Color(LOOKS[style].deep) },
          shallow: { value: new THREE.Color(LOOKS[style].shallow) },
          beach: { value: new THREE.Color(LOOKS[style].shore) },
          foam: { value: new THREE.Color(LOOKS[style].foam) },
          pitch: { value: LOOKS[style].pitch ? 1 : 0 },
          half_map: { value: new THREE.Vector2(map.box.w / 2, map.box.h / 2) },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
      }),
    [map, style],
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
