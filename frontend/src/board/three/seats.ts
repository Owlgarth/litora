// The colours of the players in 3D. The page holds them as CSS variables, which a canvas does not understand.
import * as THREE from 'three'
import { keep } from './models'

export type SeatColors = { color: string; mark: string; edge: string }[]

/** Reads what `seatColors` has written into the game screen. */
export function readSeatColors(): SeatColors {
  const game = document.querySelector('.game')
  if (!game) return []
  const style = getComputedStyle(game)
  return [0, 1, 2, 3, 4, 5].map((seat) => ({
    color: style.getPropertyValue(`--seat-${seat}`).trim() || '#888888',
    mark: style.getPropertyValue(`--mark-${seat}`).trim() || '#201b26',
    edge: style.getPropertyValue(`--edge-${seat}`).trim() || '#201b26',
  }))
}

export type Look = 'normal' | 'ghost' | 'dim'
const SHOWN: Record<Look, THREE.MeshStandardMaterialParameters> = {
  normal: {},
  ghost: { transparent: true, opacity: 0.65 },
  dim: { transparent: true, opacity: 0.22, depthWrite: false },
}
const made = new Map<string, THREE.MeshStandardMaterial>()
/** One material for each colour and look, however many pieces use it. */
export function seatMaterial(color: string, look: Look): THREE.MeshStandardMaterial {
  const key = `${color}|${look}`
  const known = made.get(key)
  if (known) return known
  const paint = new THREE.Color(color)
  const { l: light } = paint.getHSL({ h: 0, s: 0, l: 0 })
  // Black swallows all shades. A little lighter, the shape of a black house can be seen.
  if (light < 0.2) paint.lerp(new THREE.Color('#ffffff'), 0.025)
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.8,
    color: paint,
    // The faces step back a little, so that the lines on their corners show in full.
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    // Some light of its own: the sides that face the player lie in the shade, and the colour has to stay clear.
    emissive: paint,
    emissiveIntensity: 0.22,
    ...SHOWN[look],
  })
  made.set(key, keep(material))
  return material
}
