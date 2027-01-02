// The "Blocks" style: every landscape is a little world built from cubes, each one with a landmark of its own.
// The camera looks from the front (z grows towards it), so tall things stand at the back.
import { ART, EDGES, random, STONE, TONES, type Ground } from '../../art/pictures'
import { box, part, standing, type Foot, type Things, type V3 } from './shapes'

/** A hill: its middle, its height and how far it reaches. */
type Peak = [x: number, z: number, height: number, reach: number]
type Add = (size: V3, color: string, at: V3, turn?: V3) => void
/** `stand`: see `standing`. */
type Kit = { add: Add; lamp: Add; chance: () => number; stand: (foot: Foot) => void }

const CUBE = 0.115
const PEAKS: Partial<Record<Ground, Peak[]>> = {
  mountains: [
    [0, -0.46, 0.66, 0.42],
    [-0.46, -0.18, 0.42, 0.32],
    [0.46, -0.18, 0.34, 0.32],
  ],
  hills: [
    [-0.34, -0.38, 0.36, 0.4],
    [0.46, -0.16, 0.2, 0.3],
  ],
  gold: [[0, -0.44, 0.24, 0.4]],
}

const inside = (x: number, z: number, radius: number) =>
  Math.abs(x) <= radius * 0.866 && Math.abs(z) <= radius - Math.abs(x) * 0.577
const nearNumber = (x: number, z: number) => Math.abs(x) < 0.3 && z > -0.14 && z < 0.42
/** Water lies in this corner of the pasture. */
const inPond = (x: number, z: number) => Math.hypot(x - 0.4, (z - 0.24) * 1.2) < 0.19
/** A stream runs through this side of the forest. */
const inStream = (x: number, z: number) => z > -0.2 && Math.abs(x + 0.42 - z * 0.12) < 0.07
/** The height of the highest hill at this place, in whole steps. */
const heightAt = (x: number, z: number, ground: Ground, step: number) => {
  const heights = (PEAKS[ground] ?? []).map(
    ([px, pz, height, reach]) => height * (1 - Math.max(Math.abs(x - px), Math.abs(z - pz)) / reach),
  )
  return Math.max(0, Math.round(Math.max(0, ...heights) / step) * step)
}

/** The cubes that make the ground. `size`: of what rises from it, see `SCENERY_SIZE`. */
function land(ground: Ground, { add, chance }: Kit, size: number) {
  const oneOf = (colors: string[]) => colors[Math.floor(chance() * colors.length)] ?? '#888888'
  for (let i = -8; i <= 8; i++)
    for (let j = -8; j <= 8; j++) {
      const [x, z] = [i * CUBE, j * CUBE]
      if (!inside(x, z, ART - 0.07)) continue
      const edge = !inside(x, z, ART - 0.07 - CUBE)
      let height = 0.02 + chance() * 0.025
      let color = oneOf(TONES[ground])
      if (ground === 'fields' && j % 2 === 0) color = oneOf(['#c98a17', '#d3951f', '#bd7f10'])
      if (ground === 'pasture' && inPond(x, z) && !edge) [color, height] = [oneOf(['#3f9ad8', '#52aee6']), 0.012]
      if (ground === 'forest' && inStream(x, z) && !edge) [color, height] = [oneOf(['#3f9ad8', '#52aee6']), 0.012]
      if (!nearNumber(x, z)) {
        const hill = heightAt(x, z, ground, ground === 'mountains' ? CUBE : 0.085)
        height += hill * size
        if (ground === 'mountains' && hill > 0.4) color = '#fdf9f2'
        else if (ground === 'mountains' && hill > 0.05) color = oneOf(['#6b6673', '#7a7582', '#5e5966'])
        if (ground === 'hills' && hill > 0.2) color = '#e58a5c'
        else if (ground === 'hills' && hill > 0.05) color = oneOf(['#a8452a', '#b5532e'])
        if (ground === 'gold' && chance() < 0.18) {
          color = '#ffd52a'
          height += 0.02 * size
        }
        // Wheat stands in rows, with room for the windmill and the other things.
        if (ground === 'fields' && j % 2 !== 0 && z > -0.1 && !edge) {
          height += 0.1 * size
          color = oneOf(['#ffdf78', '#ffd057', '#ffe899'])
        }
        if (ground === 'uncharted' && chance() < 0.35) height += 0.05 * size
      }
      // The outer ring is the dark edge of the landscape, as on the flat board.
      if (edge) color = EDGES[ground]
      add([CUBE * 0.97, height, CUBE * 0.97], color, [x, height / 2, z])
    }
}

/** A low wall of stones around the Tile, with a post in every corner. The flat board draws the same. */
function wall({ add }: Kit, ground: Ground) {
  for (let i = 0; i < 6; i++) {
    const side = ((i + 1) * Math.PI) / 3
    const out = ART * 0.866 - 0.035
    for (let k = 0; k < 7; k++) {
      const along = (k - 3) * 0.1
      const x = Math.cos(side) * out - Math.sin(side) * along,
        z = Math.sin(side) * out + Math.cos(side) * along
      add([0.055, k % 2 ? 0.07 : 0.085, 0.086], k % 2 ? EDGES[ground] : STONE(ground), [x, 0.04, z], [0, -side, 0])
    }
    const corner = Math.PI / 6 + (i * Math.PI) / 3
    const [x, z] = [Math.cos(corner) * (ART - 0.055), Math.sin(corner) * (ART - 0.055)]
    add([0.085, 0.12, 0.085], STONE(ground), [x, 0.06, z], [0, -corner, 0])
  }
}

function pine({ add, stand }: Kit, x: number, z: number, size: number) {
  stand([x, z])
  add([0.055, 0.1, 0.055], '#6b4526', [x, 0.07, z])
  for (const [width, y, color] of [
    [0.22, 0.15, '#2f6b34'],
    [0.16, 0.23, '#3f8240'],
    [0.1, 0.31, '#52984c'],
    [0.045, 0.38, '#6ab25c'],
  ] as const)
    add([width * size, 0.08 * size, width * size], color, [x, y * size, z])
}
function birch({ add, stand }: Kit, x: number, z: number, size: number) {
  stand([x, z])
  add([0.05, 0.24 * size, 0.05], '#eee8da', [x, 0.12 * size, z])
  for (const y of [0.07, 0.15]) add([0.052, 0.016, 0.052], '#4a443c', [x, y * size, z])
  add([0.18 * size, 0.13 * size, 0.16 * size], '#a6cc4e', [x, 0.29 * size, z])
  add([0.11 * size, 0.09 * size, 0.11 * size], '#c2de66', [x, 0.39 * size, z])
}
// A sawmill on a stream.
function forest(kit: Kit) {
  const { add, stand } = kit
  // The mill: open to the front, with its saw inside.
  const [x, z] = [-0.16, -0.42]
  stand([x, z])
  add([0.3, 0.18, 0.03], '#8a5a30', [x, 0.12, z - 0.09])
  for (const dx of [-0.14, 0.14]) {
    add([0.035, 0.18, 0.035], '#6b4526', [x + dx, 0.12, z + 0.09])
    add([0.03, 0.18, 0.2], '#a8743e', [x + dx, 0.12, z])
  }
  for (const [width, y] of [
    [0.36, 0.235],
    [0.25, 0.29],
    [0.13, 0.345],
  ] as const)
    add([width, 0.055, 0.25], '#b0452e', [x, y, z])
  add([0.22, 0.045, 0.09], '#8a8e9c', [x, 0.07, z + 0.06])
  for (const a of [0, Math.PI / 4]) add([0.09, 0.09, 0.012], '#d8dde8', [x, 0.13, z + 0.06], [0, 0, a])
  // The water wheel beside it.
  const [wx, wy, wz] = [-0.44, 0.16, -0.12]
  stand([wx, wz])
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    add(
      [0.062, 0.035, 0.07],
      '#6b4526',
      [wx + Math.cos(a) * 0.115, wy + Math.sin(a) * 0.115, wz],
      [0, 0, a + Math.PI / 2],
    )
    if (i < 4) add([0.23, 0.018, 0.02], '#8a5a30', [wx, wy, wz], [0, 0, a])
  }
  add([0.04, 0.04, 0.11], '#3a2c22', [wx, wy, wz])
  birch(kit, 0.16, -0.54, 1.15)
  birch(kit, 0.38, -0.38, 1)
  birch(kit, 0.54, -0.14, 0.85)
  pine(kit, 0.24, -0.34, 0.9)
  pine(kit, -0.55, -0.24, 0.75)
  // Big logs, ready to be sawn.
  stand([0.38, 0.24])
  for (const [dx, y] of [
    [-0.1, 0.085],
    [0, 0.085],
    [0.1, 0.085],
    [-0.05, 0.17],
    [0.05, 0.17],
    [0, 0.255],
  ] as const) {
    add([0.092, 0.08, 0.25], '#8a5a30', [0.38 + dx, y, 0.24])
    add([0.066, 0.056, 0.008], '#eac88a', [0.38 + dx, y, 0.368])
    add([0.026, 0.022, 0.01], '#c79a5c', [0.38 + dx, y, 0.371])
  }
  // Planks, and a stump with an axe.
  stand([-0.1, 0.55])
  for (let i = 0; i < 4; i++)
    add([0.22, 0.022, 0.1], i % 2 ? '#e0b070' : '#f0c888', [-0.1 + (i % 2) * 0.014, 0.055 + i * 0.026, 0.55])
  stand([0.18, 0.53])
  add([0.1, 0.08, 0.1], '#8a5a30', [0.18, 0.08, 0.53])
  add([0.078, 0.012, 0.078], '#eac88a', [0.18, 0.126, 0.53])
  add([0.022, 0.11, 0.022], '#6b4526', [0.18, 0.18, 0.53], [0, 0, 0.5])
  add([0.065, 0.038, 0.028], '#9aa2b0', [0.16, 0.22, 0.53], [0, 0, 0.5])
}

function sheep({ add, stand }: Kit, x: number, z: number, way: 1 | -1) {
  stand([x, z])
  add([0.17, 0.11, 0.12], '#fffaf0', [x, 0.125, z])
  add([0.075, 0.085, 0.085], '#3a2c22', [x + way * 0.11, 0.16, z])
  for (const dx of [-0.05, 0.05]) add([0.03, 0.07, 0.09], '#3a2c22', [x + dx, 0.06, z])
}
function pasture(kit: Kit) {
  const { add, stand } = kit
  // The red barn.
  const [x, z] = [-0.24, -0.42]
  stand([x, z])
  add([0.28, 0.18, 0.2], '#c0392b', [x, 0.12, z])
  add([0.09, 0.11, 0.008], '#5a2018', [x, 0.085, z + 0.102])
  for (const dx of [-0.142, 0.142]) add([0.012, 0.18, 0.208], '#f4ecdc', [x + dx, 0.12, z])
  for (const [width, y] of [
    [0.32, 0.23],
    [0.22, 0.28],
    [0.11, 0.33],
  ] as const)
    add([width, 0.052, 0.24], '#5a4a44', [x, y, z])
  // A fence along the back.
  stand(null)
  for (let i = 0; i < 5; i++) {
    const px = 0.06 + i * 0.11
    const pz = -0.55 + i * 0.075
    add([0.03, 0.13, 0.03], '#c89a62', [px, 0.09, pz])
    if (i < 4)
      for (const y of [0.08, 0.13]) add([0.13, 0.018, 0.016], '#b9884f', [px + 0.055, y, pz + 0.037], [0, -0.6, 0])
  }
  sheep(kit, -0.46, -0.02, 1)
  sheep(kit, -0.4, 0.32, 1)
  sheep(kit, 0.34, -0.14, -1)
  sheep(kit, -0.08, 0.57, -1)
  for (const [fx, fz, color] of [
    [0.16, 0.55, '#ff7ab0'],
    [-0.56, 0.14, '#ffe14a'],
    [0.55, -0.02, '#ffffff'],
    [-0.24, 0.5, '#ffffff'],
  ] as const) {
    stand([fx, fz])
    add([0.035, 0.07, 0.035], color, [fx, 0.05, fz])
  }
}

function fields(kit: Kit) {
  const { add, stand } = kit
  // The windmill.
  const [x, z] = [-0.24, -0.42]
  stand([x, z])
  add([0.24, 0.16, 0.22], '#e8dcc0', [x, 0.11, z])
  add([0.2, 0.16, 0.18], '#f2e8d0', [x, 0.27, z])
  add([0.23, 0.07, 0.21], '#a8432e', [x, 0.385, z])
  add([0.13, 0.06, 0.12], '#c0533a', [x, 0.45, z])
  add([0.07, 0.1, 0.008], '#6b4526', [x, 0.08, z + 0.112])
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2
    const [dx, dy] = [Math.cos(a), Math.sin(a)]
    add([0.24, 0.025, 0.016], '#7a5230', [x + dx * 0.12, 0.33 + dy * 0.12, z + 0.125], [0, 0, a])
    add(
      [0.16, 0.07, 0.01],
      '#fffaf0',
      [x + dx * 0.155 - dy * 0.043, 0.33 + dy * 0.155 + dx * 0.043, z + 0.12],
      [0, 0, a],
    )
  }
  add([0.05, 0.05, 0.05], '#3a2c22', [x, 0.33, z + 0.13])
  // A scarecrow and bales of hay.
  const sx = 0.36
  stand([sx, -0.3])
  add([0.03, 0.26, 0.03], '#7a5230', [sx, 0.15, -0.3])
  add([0.24, 0.03, 0.03], '#7a5230', [sx, 0.22, -0.3])
  add([0.12, 0.1, 0.06], '#3f6fb0', [sx, 0.2, -0.3])
  add([0.08, 0.08, 0.08], '#e8c890', [sx, 0.31, -0.3])
  add([0.14, 0.018, 0.14], '#a8762a', [sx, 0.355, -0.3])
  add([0.07, 0.05, 0.07], '#a8762a', [sx, 0.385, -0.3])
  stand([0.21, -0.49]) // three bales
  for (const [bx, by, bz] of [
    [0.14, 0.09, -0.52],
    [0.29, 0.09, -0.46],
    [0.21, 0.19, -0.49],
  ] as const) {
    add([0.13, 0.1, 0.11], '#e8c050', [bx, by, bz])
    add([0.018, 0.104, 0.114], '#a8762a', [bx, by, bz])
  }
}

function hills(kit: Kit) {
  const { add, lamp, stand } = kit
  // The kiln, with fire and smoke.
  const [x, z] = [0.3, -0.42]
  stand([x, z])
  add([0.25, 0.17, 0.2], '#e2d2b8', [x, 0.115, z])
  add([0.19, 0.065, 0.15], '#c9b494', [x, 0.23, z])
  lamp([0.1, 0.09, 0.012], '#ff8a1e', [x, 0.075, z + 0.104])
  lamp([0.055, 0.05, 0.008], '#ffe06a', [x, 0.055, z + 0.112])
  add([0.075, 0.26, 0.075], '#5a4038', [x + 0.07, 0.36, z - 0.04])
  for (const [i, size] of [0.06, 0.085, 0.07].entries())
    add([size, size, size], '#e8e0d8', [x + 0.08 + i * 0.035, 0.52 + i * 0.09, z - 0.04], [0, i * 0.5, 0])
  // Bricks that are ready.
  for (const [bx, bz] of [
    [0.38, 0.27],
    [-0.36, 0.28],
  ] as const) {
    stand([bx, bz])
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 3 - row; i++)
        add([0.085, 0.045, 0.06], (row + i) % 2 ? '#d2603a' : '#b8482a', [
          bx + (i - (2 - row) / 2) * 0.092,
          0.07 + row * 0.05,
          bz,
        ])
  }
  // A cart with clay.
  stand([-0.06, 0.55])
  add([0.16, 0.06, 0.11], '#7a5230', [-0.06, 0.12, 0.55])
  add([0.13, 0.04, 0.09], '#c46a3e', [-0.06, 0.165, 0.55])
  for (const dx of [-0.06, 0.06]) add([0.05, 0.05, 0.13], '#3a2c22', [-0.06 + dx, 0.07, 0.55])
}

function mountains(kit: Kit) {
  const { add, lamp, stand } = kit
  // The mine, beside the Number marker so that it is seen.
  const [x, z] = [-0.42, 0.14]
  stand([x, z])
  add([0.24, 0.18, 0.12], '#5e5966', [x, 0.12, z - 0.05])
  add([0.13, 0.08, 0.1], '#7a7582', [x - 0.02, 0.245, z - 0.06])
  add([0.12, 0.13, 0.012], '#1a1620', [x, 0.095, z + 0.012])
  for (const dx of [-0.075, 0.075]) add([0.03, 0.16, 0.03], '#8a5a30', [x + dx, 0.11, z + 0.02])
  add([0.21, 0.034, 0.04], '#a8743e', [x, 0.2, z + 0.022])
  lamp([0.035, 0.045, 0.035], '#ffc94a', [x + 0.11, 0.17, z + 0.035])
  // Rails to the front, with a cart of ore.
  stand([0.34, 0.31])
  for (const dx of [-0.04, 0.04]) add([0.014, 0.012, 0.2], '#8a8e9c', [0.34 + dx, 0.055, 0.3])
  for (let i = 0; i < 4; i++) add([0.13, 0.008, 0.026], '#6b4526', [0.34, 0.048, 0.22 + i * 0.055])
  add([0.13, 0.075, 0.12], '#4a4e5c', [0.34, 0.12, 0.31])
  add([0.07, 0.045, 0.06], '#8f96a8', [0.32, 0.175, 0.3])
  lamp([0.04, 0.055, 0.04], '#6ad8ff', [0.37, 0.18, 0.32], [0, 0.6, 0.35])
  stand([-0.06, 0.59]) // crystals
  for (const [cx, cz, high] of [
    [-0.06, 0.56, 0.14],
    [0, 0.6, 0.085],
    [-0.11, 0.62, 0.075],
  ] as const)
    lamp([0.04, high, 0.04], '#6ad8ff', [cx, high / 2 + 0.02, cz], [0, 0.7, (cx + 0.06) * -5])
}

function gold(kit: Kit) {
  const { add, lamp, chance, stand } = kit
  // The heap of gold.
  stand([0, -0.34])
  for (const [width, depth, y] of [
    [0.42, 0.26, 0.09],
    [0.3, 0.19, 0.16],
    [0.18, 0.12, 0.23],
    [0.07, 0.07, 0.29],
  ] as const)
    add([width, 0.075, depth], y > 0.2 ? '#ffe14a' : '#f0b820', [0, y, -0.34], [0, (chance() - 0.5) * 0.4, 0])
  for (let i = 0; i < 16; i++)
    add(
      [0.06, 0.028, 0.06],
      i % 3 ? '#ffd52a' : '#fff08a',
      [chance() * 0.6 - 0.3, 0.07, -0.34 + chance() * 0.34 - 0.14],
      [0, chance() * 3, 0],
    )
  for (const [x, z] of [
    [-0.36, 0.28],
    [0.38, 0.24],
  ] as const) {
    stand([x, z])
    add([0.17, 0.08, 0.11], '#8a5a30', [x, 0.09, z])
    add([0.17, 0.035, 0.11], '#a8743e', [x, 0.175, z - 0.075], [-1.1, 0, 0])
    for (const dx of [-0.055, 0.055]) add([0.02, 0.084, 0.116], '#ffd52a', [x + dx, 0.091, z])
    add([0.13, 0.04, 0.08], '#ffd52a', [x, 0.145, z])
  }
  // Crystals beside the heap.
  for (const [x, z, high, color] of [
    [-0.46, -0.2, 0.22, '#ff5a8a'],
    [-0.4, -0.14, 0.12, '#ff8ab0'],
    [0.46, -0.2, 0.24, '#4ae0b0'],
    [0.4, -0.12, 0.13, '#8af0d0'],
  ] as const) {
    stand([x, z])
    lamp([0.055, high, 0.055], color, [x, high / 2 + 0.02, z], [0, 0.75, x * 0.4])
  }
}

function desert({ add, stand }: Kit) {
  for (const [x, z, size] of [
    [-0.28, -0.36, 1],
    [0.32, -0.3, 0.8],
  ] as const) {
    stand([x, z])
    add([0.08, 0.36 * size, 0.08], '#6f8f45', [x, 0.18 * size, z])
    add([0.12, 0.06, 0.07], '#6f8f45', [x + 0.08, 0.16 * size, z])
    add([0.06, 0.12, 0.07], '#7fa050', [x + 0.12, 0.22 * size, z])
  }
}

// Clouds lie over what nobody has seen.
function uncharted({ add, stand }: Kit) {
  for (const [x, z, size] of [
    [-0.3, -0.34, 1.15],
    [0.3, -0.38, 0.9],
    [0.02, 0.02, 1.3],
    [-0.4, 0.18, 0.75],
    [0.38, 0.14, 0.95],
    [0.02, 0.44, 0.85],
  ] as const) {
    stand([x, z])
    add([0.24 * size, 0.07 * size, 0.15 * size], '#c9d2e2', [x, 0.13, z])
    add([0.15 * size, 0.07 * size, 0.12 * size], '#e6ecf6', [x - 0.03 * size, 0.13 + 0.05 * size, z])
    add([0.08 * size, 0.06 * size, 0.08 * size], '#f8fbff', [x + 0.05 * size, 0.13 + 0.09 * size, z])
  }
}

const BUILD: Partial<Record<Ground, (kit: Kit) => void>> = {
  ...{ forest, pasture, fields, hills, mountains, gold, desert, uncharted },
}

export function blockThings(ground: Ground, size: number): Things {
  const things: Things = { lit: [], glow: [] }
  const into = (list: Things['lit']) => {
    const add: Add = (sides, color, at, turn) => void list.push(part(box(...sides), color, at, turn))
    return add
  }
  const { stand, resize } = standing(things)
  const kit = { add: into(things.lit), lamp: into(things.glow), chance: random(ground.length * 131 + 3), stand }
  land(ground, kit, size)
  wall(kit, ground)
  BUILD[ground]?.(kit)
  resize(size) // the ground and the wall keep their size: they are there before anything stands
  return things
}
