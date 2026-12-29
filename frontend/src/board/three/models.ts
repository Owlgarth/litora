// All shapes are made in code, so the 3D board loads no files. Each one is made once and kept for the whole visit.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ART, picture, type Ground, type Style } from '../../art/pictures'
import { blockParts } from './blocks'

// The library for React still uses a clock that three.js calls outdated. Nobody can change that here, so this one
// sentence stays quiet. All other messages arrive as before.
THREE.setConsoleFunction((type, message, ...values) => {
  if (!message.includes('Clock: This module has been deprecated')) console[type](message, ...values)
})

/** Everything that holds graphics memory. It is given back when the board is closed, and comes again by itself. */
const kept: { dispose: () => void }[] = []
export function keep<T>(thing: T): T {
  if (thing instanceof THREE.EventDispatcher && 'dispose' in thing)
    kept.push(thing as unknown as { dispose: () => void })
  return thing
}
export const release = () => kept.forEach((thing) => thing.dispose())

export const TILE_TOP = 0.23
/** The height of the sand between the landscapes, where roads and buildings stand. */
export const SAND_TOP = 0.2
const RIM_TOP = 0.16
/** The sea, from open water to the beach. The flat board has the same colours. */
export const SEA = { deep: '#2a6673', shallow: '#3f8c94', shore: '#84bfb4' }
/** Signs stand a little upright, so that they can be read from the camera. */
export const SIGN_TILT = -1.05

const GROUND_COLOR: Record<Ground, string> = {
  hills: '#cc5630',
  forest: '#2f5f3a',
  pasture: '#a9d468',
  fields: '#f2b21f',
  mountains: '#959097',
  desert: '#f3e4c1',
  gold: '#8a5418',
  uncharted: '#5f505b',
}

type V3 = [number, number, number]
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

/** Makes something the first time that it is needed, and gives the same one after that. */
export function once<K extends string, T>(make: (key: K) => T) {
  const made = new Map<K, T>()
  return (key: K): T => {
    const known = made.get(key)
    if (known !== undefined) return known
    const value = keep(make(key))
    made.set(key, value)
    return value
  }
}

// --- Tiles ---

function slab(radius: number, height: number, bevel: number) {
  const shape = new THREE.Shape()
  for (let i = 0; i < 6; i++) {
    const angle = Math.PI / 6 + (i * Math.PI) / 3
    const [x, y] = [Math.cos(angle) * (radius - bevel), Math.sin(angle) * (radius - bevel)]
    if (i) shape.lineTo(x, y)
    else shape.moveTo(x, y)
  }
  shape.closePath()
  const edge = { bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 }
  return new THREE.ExtrudeGeometry(shape, { depth: height - bevel, ...edge }).rotateX(-Math.PI / 2)
}

export const rimGeometry = once<'rim', THREE.BufferGeometry>(() => part(slab(1.1, RIM_TOP, 0.03), '#dfc48c'))

export const tileGeometry = once((key: `${Style}:${Ground}`) => {
  const [style, ground] = key.split(':') as [Style, Ground]
  const parts = [
    part(slab(0.988, SAND_TOP, 0.012), '#f3dfb3'), // sand
    part(slab(ART + 0.024, TILE_TOP - 0.012, 0.005), '#3f2817'), // a thin dark border
    part(slab(ART, TILE_TOP, 0.02), GROUND_COLOR[ground]),
  ]
  if (style === 'Blocks') {
    const cubes = blockParts(ground, (size, color, at) => part(box(...size), color, at))
    parts.push(merge(cubes).translate(0, TILE_TOP, 0))
  }
  return merge(parts)
})

/** The painted top of a Tile in the Drawn style. */
export const pictureGeometry = once<'top', THREE.BufferGeometry>(() => {
  const geometry = new THREE.CircleGeometry(ART - 0.012, 6, Math.PI / 6)
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + (uv.getX(i) - 0.5) * ART, 0.5 + (uv.getY(i) - 0.5) * ART)
  return geometry.rotateX(-Math.PI / 2)
})
/** A Tile under the Bandit is dark. */
const DARK = '#6d6672'
export const pictureMaterial = once((key: Ground | `${Ground}|dark`) => {
  const [ground, dark] = key.split('|') as [Ground, string?]
  const map = texture(picture('Drawn', ground), 8)
  return new THREE.MeshStandardMaterial({ map, roughness: 0.95, color: dark ? DARK : '#ffffff' })
})

/** Two lines of posts from the beach to the sign of a harbor. */
export const pierGeometry = once<'pier', THREE.BufferGeometry>(() =>
  merge([
    part(box(0.13, 0.04, 0.6), '#8a6547', [-0.25, 0.12, -0.42]),
    part(box(0.13, 0.04, 0.6), '#8a6547', [0.25, 0.12, -0.42]),
    part(box(0.7, 0.05, 0.16), '#a67c58', [0, 0.13, -0.16]),
  ]),
)

// --- Signs: small pictures that are painted into a canvas ---

export function texture(canvas: HTMLCanvasElement, sharpness = 4) {
  const map = keep(new THREE.CanvasTexture(canvas))
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = sharpness
  return map
}
export type Paint = (c: CanvasRenderingContext2D) => void
/** A square canvas with 256 points on each side. */
export function sign(paint: Paint) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const c = canvas.getContext('2d')
  if (!c) throw new Error('This browser cannot draw pictures')
  c.textAlign = 'center'
  paint(c)
  return texture(canvas, 8)
}
export const circle = (c: CanvasRenderingContext2D, x: number, y: number, radius: number) => {
  c.beginPath()
  c.arc(x, y, radius, 0, 7)
}
const disc = (paint: Paint) =>
  sign((c) => {
    circle(c, 128, 128, 122)
    c.fillStyle = '#fffaf0'
    c.fill()
    c.lineWidth = 10
    c.strokeStyle = '#5d4a3c'
    c.stroke()
    paint(c)
  })
const signMaterial = (map: THREE.Texture, opacity = 1) =>
  new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: opacity < 1 ? 0 : 0.5, opacity })

/** The key is the number, with a `-` in front of it while the Bandit stands on the Tile. */
export const numberMaterial = once((key: string) => {
  const number = Math.abs(Number(key))
  const pips = 6 - Math.abs(7 - number)
  const map = disc((c) => {
    c.fillStyle = pips === 5 ? '#b3261e' : '#33291f'
    c.font = `800 ${pips === 5 ? 136 : 118}px system-ui, sans-serif`
    c.fillText(String(number), 128, 160)
    for (let i = 0; i < pips; i++) {
      circle(c, 128 + (i - (pips - 1) / 2) * 24, 198, 9)
      c.fill()
    }
  })
  return signMaterial(map, key.startsWith('-') ? 0.7 : 1)
})
export const unknownMaterial = once<'?', THREE.Material>(() =>
  signMaterial(
    sign((c) => {
      c.fillStyle = '#f3eadb'
      c.font = '700 220px system-ui, sans-serif'
      c.fillText('?', 128, 206)
    }),
  ),
)
/** The same small drawings as on the flat board: a path, its fill, its border and how wide that is. */
type Stroke = [path: string, fill: string, border: string, width: number]
const CARD_SIGN: Record<string, Stroke[]> = {
  brick: [['M-.22.01h.2v.12h-.2ZM.02.01h.2v.12h-.2ZM-.1-.14h.2v.12h-.2Z', '#ffc79a', '#6e2410', 0.03]],
  lumber: [
    ['M-.03.14h.06v.12h-.06Z', '#4a2f1e', '', 0],
    ['M0-.34.17-.04.09-.05.22.17H-.22L-.09-.05-.17-.04Z', '#79b35c', '#16381f', 0.03],
  ],
  wool: [
    ['M-.08.07v.1M.07.07v.1', '', '#3a2c22', 0.04],
    ['M-.17 0a.17.115 0 1 0 .34 0a.17.115 0 1 0-.34 0', '#fffaf0', '#3a2c22', 0.026],
    ['M.108-.04a.062.062 0 1 0 .124 0a.062.062 0 1 0-.124 0', '#3a2c22', '', 0],
  ],
  grain: [['M0 .22V-.2M0-.12l.1-.1M0-.12l-.1-.1M0 0l.1-.1M0 0l-.1-.1M0 .12l.1-.1M0 .12l-.1-.1', '', '#8a4f08', 0.06]],
  ore: [
    ['M-.32.2 0-.34.32.2Z', '#4a4650', '', 0],
    ['M-.12-.14 0-.34.12-.14.04-.08-.04-.14Z', '#fff', '', 0],
  ],
}
/** What a harbor takes: 3:1 for every card, or 2:1 for the card that is drawn on it. */
export const harborMaterial = once((type: string) =>
  signMaterial(
    disc((c) => {
      const drawing = CARD_SIGN[type]
      c.fillStyle = '#5a3310'
      c.font = '800 96px system-ui, sans-serif'
      if (!drawing) return c.fillText('3:1', 128, 160)
      c.fillText('2:1', 128, 118)
      c.translate(128, 174)
      c.scale(190, 190)
      c.lineCap = 'round'
      for (const [path, fill, border, width] of drawing) {
        const shape = new Path2D(path)
        c.fillStyle = fill
        c.strokeStyle = border
        c.lineWidth = width
        if (fill) c.fill(shape)
        if (border) c.stroke(shape)
      }
    }),
  ),
)
export const signGeometry = once((radius: string) => new THREE.CircleGeometry(Number(radius), 40))

/** For everything whose colours are painted into the shape. */
const PAINTED = { vertexColors: true, flatShading: true, roughness: 0.85 }
export const paintedMaterial = keep(new THREE.MeshStandardMaterial(PAINTED))
/** The same for parts of a piece that is not highlighted. */
export const paleMaterial = keep(
  new THREE.MeshStandardMaterial({
    ...PAINTED,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  }),
)
export const darkMaterial = keep(new THREE.MeshStandardMaterial({ ...PAINTED, color: DARK }))
