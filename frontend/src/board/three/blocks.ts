// The "Blocks" style: every landscape is built from cubes.
import type * as THREE from 'three'
import { ART, random, TONES, type Ground } from '../../art/pictures'

type V3 = [number, number, number]
type Add = (size: V3, color: string, at: V3) => THREE.BufferGeometry
/** A hill: its middle, its height and how far it reaches. */
type Peak = [x: number, z: number, height: number, reach: number]

const CUBE = 0.115
const PEAKS: Partial<Record<Ground, Peak[]>> = {
  mountains: [
    [0, -0.34, 0.5, 0.42],
    [-0.44, -0.16, 0.34, 0.32],
    [0.44, -0.16, 0.34, 0.32],
  ],
  hills: [
    [-0.24, -0.36, 0.34, 0.42],
    [0.36, -0.24, 0.26, 0.34],
  ],
  gold: [
    [0, -0.42, 0.32, 0.4],
    [-0.46, -0.1, 0.2, 0.26],
    [0.46, -0.1, 0.2, 0.26],
  ],
}
const TREES: V3[] = [
  [-0.2, -0.5, 1],
  [0.2, -0.48, 1.15],
  [-0.46, -0.24, 1.1],
  [0.47, -0.2, 1],
  [0, -0.28, 0.95],
  [-0.52, 0.16, 0.85],
  [0.53, 0.18, 0.9],
]
const SHEEP = [
  [-0.3, -0.36],
  [0.26, -0.44],
  [0.5, -0.06],
  [-0.5, 0.14],
] as const
const CACTUS: V3[] = [
  [-0.28, -0.36, 1],
  [0.32, -0.3, 0.8],
]

const inside = (x: number, z: number, radius: number) =>
  Math.abs(x) <= radius * 0.866 && Math.abs(z) <= radius - Math.abs(x) * 0.577
const nearNumber = (x: number, z: number) => Math.abs(x) < 0.3 && z > -0.14 && z < 0.42
/** The height of the highest hill at this place, in whole steps. */
const heightAt = (x: number, z: number, ground: Ground, step: number) => {
  const heights = (PEAKS[ground] ?? []).map(
    ([px, pz, height, reach]) => height * (1 - Math.max(Math.abs(x - px), Math.abs(z - pz)) / reach),
  )
  return Math.max(0, Math.round(Math.max(0, ...heights) / step) * step)
}

export function blockParts(ground: Ground, add: Add): THREE.BufferGeometry[] {
  const chance = random(ground.length * 131 + 3)
  const parts: THREE.BufferGeometry[] = []
  const oneOf = (colors: string[]) => colors[Math.floor(chance() * colors.length)] ?? '#888888'
  for (let i = -8; i <= 8; i++)
    for (let j = -8; j <= 8; j++) {
      const [x, z] = [i * CUBE, j * CUBE]
      if (!inside(x, z, ART - 0.07)) continue
      let height = 0.02 + chance() * 0.025
      let color = oneOf(TONES[ground])
      if (ground === 'fields' && j % 2 === 0) color = oneOf(['#c98a17', '#d3951f', '#bd7f10'])
      if (!nearNumber(x, z)) {
        const hill = heightAt(x, z, ground, ground === 'mountains' ? CUBE : 0.085)
        height += hill
        if (ground === 'mountains' && hill > 0.32) color = '#fdf9f2'
        else if (ground === 'mountains' && hill > 0.05) color = oneOf(['#6b6673', '#7a7582', '#5e5966'])
        if (ground === 'hills' && hill > 0.2) color = '#e58a5c'
        if (ground === 'gold' && chance() < 0.22) {
          color = '#ffd52a'
          height += 0.02
        }
        if (ground === 'fields' && j % 2 !== 0) {
          height += 0.13
          color = oneOf(['#ffdf78', '#ffd057', '#ffe899'])
        }
        if (ground === 'uncharted' && chance() < 0.35) height += 0.05
      }
      parts.push(add([CUBE * 0.97, height, CUBE * 0.97], color, [x, height / 2, z]))
    }
  if (ground === 'forest')
    for (const [x, z, size] of TREES)
      parts.push(
        add([0.06, 0.14, 0.06], '#6b4526', [x, 0.09, z]),
        add([0.2 * size, 0.13, 0.2 * size], '#5f9f45', [x, 0.2, z]),
        add([0.12 * size, 0.11, 0.12 * size], '#7cbb58', [x, 0.32, z]),
      )
  if (ground === 'pasture')
    for (const [x, z] of SHEEP)
      parts.push(
        add([0.2, 0.12, 0.13], '#fffaf0', [x, 0.13, z]),
        add([0.08, 0.09, 0.09], '#3a2c22', [x + 0.13, 0.16, z]),
        add([0.03, 0.08, 0.1], '#3a2c22', [x - 0.06, 0.05, z]),
        add([0.03, 0.08, 0.1], '#3a2c22', [x + 0.06, 0.05, z]),
      )
  if (ground === 'desert')
    for (const [x, z, size] of CACTUS)
      parts.push(
        add([0.08, 0.36 * size, 0.08], '#6f8f45', [x, 0.18 * size, z]),
        add([0.12, 0.06, 0.07], '#6f8f45', [x + 0.08, 0.16 * size, z]),
        add([0.06, 0.12, 0.07], '#7fa050', [x + 0.12, 0.22 * size, z]),
      )
  return parts
}
