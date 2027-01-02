// The models of the "Fantasy" style: what stands on each landscape. The camera looks from the front (z grows towards
// it), so tall things stand at the back and the middle stays free for the Number marker. Heights start at the ground.
import * as THREE from 'three'
import { type Ground } from '../../art/pictures'
import { build, dome, gem, peak, rock, sheep, TAU, type Kit, type XZ } from './kit'
import { ball, box, cone, cylinder, type Things, type V3 } from './shapes'

function flame(kit: Kit, [x, y, z]: V3, size: number) {
  kit.shine(cone(size, size * 2.6, 6), '#ff8a1e', [x, y + size * 1.3, z])
  kit.shine(cone(size * 0.55, size * 1.6, 6), '#ffd86a', [x, y + size * 0.85, z + size * 0.35])
}

function spruce({ add, stand }: Kit, [x, z]: XZ, size: number) {
  stand([x, z])
  add(cylinder(0.02, 0.028, 0.08, 6), '#75522f', [x, 0.04, z])
  for (const [radius, y, color] of [
    [0.115, 0.12, '#2d6e4c'],
    [0.09, 0.2, '#3a8456'],
    [0.062, 0.28, '#4c9a62'],
  ] as const)
    add(cone(radius * size, 0.14 * size, 7), color, [x, y * size, z])
}
function forest(kit: Kit) {
  const { add, shine, chance, stand } = kit
  // The elder tree, with a light in its hollow.
  const [x, z] = [-0.27, -0.42]
  stand([x, z])
  add(cylinder(0.05, 0.085, 0.32, 8), '#86603c', [x, 0.16, z])
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6 + 0.4
    add(
      cylinder(0.012, 0.032, 0.15, 5),
      '#75522f',
      [x + Math.cos(a) * 0.09, 0.025, z + Math.sin(a) * 0.09],
      [Math.sin(a) * 1.3, 0, -Math.cos(a) * 1.3],
    )
  }
  for (const [dx, y, dz, radius, color] of [
    [0, 0.42, 0, 0.17, '#6cae44'],
    [-0.14, 0.35, 0.02, 0.12, '#55963a'],
    [0.15, 0.36, 0.03, 0.13, '#80bc4c'],
    [0.02, 0.55, -0.02, 0.11, '#94cc5c'],
    [-0.06, 0.4, 0.1, 0.09, '#5f9e3e'],
  ] as const)
    add(ball(radius, 1), color, [x + dx, y, z + dz], [chance(), chance(), 0])
  shine(ball(0.032), '#8affc8', [x, 0.12, z + 0.062], [0, 0, 0], [0.7, 1.3, 0.5])
  const spruces: [number, number, number][] = [
    [0.22, -0.52, 1.15],
    [0.46, -0.3, 1.05],
    [0.6, -0.04, 0.8],
    [-0.54, -0.1, 1],
    [-0.6, 0.16, 0.75],
    [0.36, -0.42, 0.85],
    [-0.04, -0.64, 0.9],
    [0.56, 0.24, 0.65],
    [-0.48, 0.3, 0.6],
  ]
  for (const [sx, sz, size] of spruces) spruce(kit, [sx, sz], size)
  for (const [mx, mz, size, color] of [
    [-0.4, 0.36, 1.1, '#d8452f'],
    [-0.31, 0.44, 0.7, '#d8452f'],
    [0.42, 0.34, 1, '#9a62d8'],
    [0.33, 0.46, 0.7, '#d8452f'],
    [0.08, 0.58, 0.85, '#d8452f'],
    [-0.1, 0.62, 0.6, '#9a62d8'],
  ] as const) {
    stand([mx, mz])
    add(cylinder(0.012, 0.018, 0.06 * size, 6), '#d8d4c0', [mx, 0.03 * size, mz])
    shine(dome(0.045 * size), color, [mx, 0.055 * size, mz], [0, 0, 0], [1, 0.75, 1])
  }
  for (let i = 0; i < 9; i++) {
    const at: V3 = [chance() * 1 - 0.5, 0.12 + chance() * 0.3, chance() * 0.9 - 0.45]
    stand([at[0], at[2]])
    shine(gem(0.011), '#e8ff8a', at)
  }
}

function pasture(kit: Kit) {
  const { add, shine, chance, stand } = kit
  // A circle of old stones around an altar, with a light that floats above it.
  for (let i = 0; i < 6; i++) {
    const a = 3.25 + i * 0.58
    const [x, z] = [Math.cos(a) * 0.43, -0.34 + Math.sin(a) * 0.27]
    const high = 0.2 + (i % 3) * 0.055
    const lean = (chance() - 0.5) * 0.14
    stand([x, z])
    add(box(0.085, high, 0.055), i % 2 ? '#bcb8b2' : '#a8a49e', [x, high / 2, z], [0, 0, lean])
    add(cone(0.05, 0.05, 4), '#cac6c0', [x - lean * high * 0.5, high + 0.022, z], [0, TAU / 8, lean], [1, 1, 0.65])
    for (const [dx, dy, tilt] of [
      [0, 0.62, 0.6],
      [0.012, 0.44, -0.5],
    ] as const)
      shine(box(0.009, 0.05, 0.004), '#7df3ff', [x + dx - lean * (dy - 0.5) * high, high * dy, z + 0.03], [0, 0, tilt])
  }
  stand([0, -0.34]) // the altar and its lights
  add(box(0.18, 0.05, 0.11), '#c2beb8', [0, 0.025, -0.34])
  add(box(0.22, 0.02, 0.14), '#aaa6a0', [0, 0.06, -0.34])
  shine(gem(0.045), '#a8f8ff', [0, 0.23, -0.34], [0, 0.6, 0], [0.8, 1.6, 0.8])
  for (const [a, y] of [
    [0.4, 0.17],
    [2.5, 0.28],
    [4.4, 0.2],
  ] as const)
    shine(gem(0.013), '#7df3ff', [Math.cos(a) * 0.1, y, -0.34 + Math.sin(a) * 0.08])
  for (const [x, z, turn] of [
    [-0.48, 0.03, 0.3],
    [-0.36, 0.34, -0.7],
    [0.5, 0.18, 2.8],
    [0.34, 0.42, 3.6],
    [-0.06, 0.6, 0.2],
  ] as const)
    sheep(kit, [x, z], turn)
  rock(kit, [-0.58, -0.16], 0.055)
  rock(kit, [0.59, -0.08], 0.04)
  rock(kit, [0.14, 0.62], 0.028)
  for (let i = 0; i < 16; i++) {
    const [x, z] = [(i % 2 ? 1 : -1) * (0.4 + chance() * 0.2), chance() * 0.6 - 0.3]
    stand([x, z])
    add(ball(0.014, 0), chance() < 0.5 ? '#b878c0' : '#d89ae0', [x, 0.012, z])
  }
}

function fields(kit: Kit) {
  const { add, shine, chance, stand } = kit
  // The broken watchtower.
  const [tx, tz] = [0.36, -0.36]
  stand([tx, tz])
  add(cylinder(0.105, 0.128, 0.38, 10), '#cabea8', [tx, 0.19, tz])
  add(cylinder(0.122, 0.122, 0.03, 10), '#b0a48e', [tx, 0.385, tz])
  for (const [a, high] of [
    [0.5, 0.07],
    [1.6, 0.04],
    [3, 0.1],
    [3.8, 0.13],
    [4.7, 0.08],
    [5.5, 0.05],
  ] as const)
    add(
      box(0.045, high, 0.04),
      '#d6ccb8',
      [tx + Math.cos(a) * 0.092, 0.4 + high / 2, tz + Math.sin(a) * 0.092],
      [0, -a, 0],
    )
  shine(box(0.028, 0.06, 0.006), '#ffc462', [tx, 0.25, tz + 0.116])
  add(box(0.06, 0.09, 0.01), '#3a2a1c', [tx, 0.045, tz + 0.125])
  // The farm house with light in its windows.
  const [hx, hz] = [-0.34, -0.34]
  stand([hx, hz])
  add(box(0.24, 0.14, 0.16), '#d8ba8c', [hx, 0.07, hz])
  for (const dx of [-0.115, 0, 0.115]) add(box(0.014, 0.14, 0.01), '#75522f', [hx + dx, 0.07, hz + 0.082])
  for (const dx of [-0.06, 0.06]) shine(box(0.042, 0.045, 0.006), '#ffc462', [hx + dx, 0.075, hz + 0.083])
  add(new THREE.CylinderGeometry(0.115, 0.115, 0.28, 3, 1, false, TAU / 4), '#bc4430', [hx, 0.197, hz], [0, 0, TAU / 4])
  add(box(0.038, 0.12, 0.038), '#6a625a', [hx + 0.07, 0.26, hz - 0.03])
  for (let i = 0; i < 3; i++)
    add(ball(0.022 + i * 0.007, 1), '#b8b0b8', [hx + 0.08 + i * 0.022, 0.35 + i * 0.05, hz - 0.03])
  // Standing wheat, with a path through it.
  const gold = ['#f4c648', '#e0a636', '#fcdc70']
  for (let row = 0; row < 9; row++)
    for (let i = 0; i < 22; i++) {
      const x = -0.6 + i * 0.056 + (chance() - 0.5) * 0.015
      const z = -0.14 + row * 0.085
      const outside = Math.abs(x) > 0.64 - Math.max(0, z - 0.2) * 0.8
      const taken = Math.hypot(x / 0.36, (z - 0.12) / 0.32) < 1 || Math.abs(x) < 0.055 || outside
      const lantern = Math.hypot(Math.abs(x) - 0.45, z - 0.22) < 0.07
      if (taken || lantern) continue
      const high = 0.055 + chance() * 0.03
      stand([x, z])
      add(cylinder(0.016, 0.008, high, 5), gold[(row + i) % 3] ?? '#f4c648', [x, high / 2, z])
    }
  for (const [x, z] of [
    [-0.44, 0.22],
    [0.46, 0.24],
  ] as const) {
    stand([x, z])
    add(cylinder(0.012, 0.016, 0.18, 6), '#3a2a18', [x, 0.09, z])
    shine(box(0.04, 0.05, 0.04), '#ffd27a', [x, 0.205, z])
    add(cone(0.042, 0.035, 4), '#2a2018', [x, 0.25, z], [0, TAU / 8, 0])
  }
  for (const [x, z] of [
    [-0.15, 0.6],
    [0.17, 0.58],
    [-0.58, -0.08],
  ] as const) {
    stand([x, z])
    add(cone(0.062, 0.14, 8), '#d9ac48', [x, 0.07, z])
    add(cylinder(0.026, 0.026, 0.016, 8), '#7a5a2a', [x, 0.07, z])
  }
}

/** A flat topped rock in layers of red clay. */
function mesa({ add, chance, stand }: Kit, [x, z]: XZ, radius: number, layers: number) {
  stand([x, z])
  const strata = ['#c05a34', '#da7040', '#a84428', '#ea9058']
  for (let i = 0; i < layers; i++) {
    const r = radius * (1 - i * 0.17)
    add(
      cylinder(r * 0.86, r, 0.075, 7),
      strata[i % strata.length] ?? '#c05a34',
      [x, 0.037 + i * 0.075, z],
      [0, chance() * 3, 0],
    )
  }
}
function hills(kit: Kit) {
  const { add, shine, stand } = kit
  mesa(kit, [-0.36, -0.3], 0.23, 4)
  mesa(kit, [0.4, -0.3], 0.2, 3)
  mesa(kit, [0.04, -0.57], 0.17, 5)
  // What is left of a stone arch.
  const [ax, az] = [-0.45, 0.16]
  stand([ax, az])
  for (const dx of [-0.09, 0.09]) {
    add(cylinder(0.034, 0.042, 0.24, 6), '#dcccb2', [ax + dx, 0.12, az])
    add(box(0.09, 0.03, 0.085), '#c0b09a', [ax + dx, 0.25, az])
  }
  add(new THREE.TorusGeometry(0.09, 0.03, 4, 8, Math.PI), '#dcccb2', [ax, 0.26, az])
  // The kiln with its fire.
  const [kx, kz] = [0.44, 0.3]
  stand([kx, kz])
  add(cylinder(0.105, 0.115, 0.075, 10), '#b06040', [kx, 0.037, kz])
  add(dome(0.105), '#cc7048', [kx, 0.075, kz])
  shine(box(0.07, 0.065, 0.012), '#ff8a1e', [kx, 0.038, kz + 0.11])
  shine(box(0.038, 0.035, 0.008), '#ffd86a', [kx, 0.028, kz + 0.119])
  add(cylinder(0.026, 0.034, 0.16, 7), '#6a3426', [kx + 0.04, 0.2, kz - 0.05])
  for (let i = 0; i < 3; i++)
    add(ball(0.028 + i * 0.008, 1), '#b0a4a8', [kx + 0.05 + i * 0.025, 0.31 + i * 0.06, kz - 0.05])
  for (const [x, z] of [
    [-0.18, 0.58],
    [0.17, 0.6],
  ] as const) {
    stand([x, z])
    for (const [dx, dy, dz] of [
      [-0.055, 0, 0],
      [0.055, 0, 0.01],
      [0, 0.042, 0.005],
    ] as const)
      add(box(0.1, 0.04, 0.06), dy ? '#d2663a' : '#b8502a', [x + dx, 0.02 + dy, z + dz])
  }
  rock(kit, [-0.58, -0.04], 0.045, '#8a4630')
  rock(kit, [0.59, 0.06], 0.04, '#8a4630')
}

function crystals({ shine, chance, stand }: Kit, [x, z]: XZ) {
  stand([x, z])
  for (const [dx, dz, high, color] of [
    [0, 0, 0.19, '#7fdcff'],
    [-0.05, 0.02, 0.11, '#3aa8f0'],
    [0.052, 0.015, 0.13, '#52c0ff'],
    [0.012, 0.05, 0.07, '#a8ecff'],
  ] as const)
    shine(gem(0.026), color, [x + dx, high * 0.42, z + dz], [dz * 6, chance() * 3, -dx * 6], [1, high / 0.052, 1])
}
function mountains(kit: Kit) {
  const { add, shine, stand } = kit
  const summit = (x: number, z: number, radius: number, high: number) =>
    peak(kit, [x, z], radius, high, '#8c8a9e', high > 0.4 ? high * 0.66 : Infinity)
  for (const [x, z, radius, high] of [
    [-0.47, -0.14, 0.23, 0.42],
    [0.48, -0.14, 0.22, 0.38],
    [-0.3, -0.5, 0.2, 0.36],
    [0.31, -0.5, 0.21, 0.42],
  ] as const) {
    stand([x, z])
    summit(x, z, radius, high)
  }
  // The gate into the mountain, and the highest peak behind it.
  stand([0, -0.55])
  summit(0, -0.57, 0.24, 0.66)
  const [gx, gz] = [0, -0.36]
  add(box(0.26, 0.2, 0.09), '#5a5666', [gx, 0.1, gz - 0.05])
  for (const dx of [-0.092, 0.092]) add(box(0.052, 0.21, 0.07), '#c6c0cc', [gx + dx, 0.105, gz])
  add(box(0.27, 0.052, 0.085), '#d8d2de', [gx, 0.236, gz])
  add(cone(0.075, 0.06, 4), '#8d8794', [gx, 0.292, gz], [0, TAU / 8, 0], [1.5, 1, 0.5])
  shine(box(0.13, 0.17, 0.012), '#e8701a', [gx, 0.085, gz])
  shine(box(0.085, 0.13, 0.008), '#ffc04a', [gx, 0.07, gz + 0.008])
  for (const dx of [-0.18, 0.18]) {
    add(cylinder(0.02, 0.03, 0.09, 6), '#4a4452', [gx + dx, 0.045, gz + 0.09])
    add(cylinder(0.04, 0.025, 0.03, 8), '#6a6270', [gx + dx, 0.1, gz + 0.09])
    flame(kit, [gx + dx, 0.11, gz + 0.09], 0.028)
  }
  crystals(kit, [-0.46, 0.34])
  crystals(kit, [0.48, 0.32])
  crystals(kit, [0.04, 0.6])
  rock(kit, [-0.22, 0.58], 0.05, '#6c6878')
  rock(kit, [0.28, 0.56], 0.055, '#6c6878')
  rock(kit, [-0.6, 0.02], 0.045, '#6c6878')
}

/** One wing, spread to the side that `side` says. */
function wing(side: number) {
  const shape = new THREE.Shape()
  const outline: XZ[] = [
    [0, 0],
    [0.1, 0.24],
    [0.34, 0.33],
    [0.27, 0.2],
    [0.3, 0.1],
    [0.19, 0.12],
    [0.17, 0.02],
    [0.08, 0.06],
  ]
  outline.forEach(([x, y], i) => (i ? shape.lineTo(x * side, y) : shape.moveTo(x * side, y)))
  shape.closePath()
  return new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false })
}
function dragon(kit: Kit) {
  const { add, shine } = kit
  const skin = '#cc3a3e'
  // From the tail at the front left, behind the hoard, to the head at the front right.
  const spine: XZ[] = [
    [-0.46, 0.24],
    [-0.57, 0.03],
    [-0.5, -0.23],
    [-0.3, -0.47],
    [-0.02, -0.57],
    [0.25, -0.51],
    [0.42, -0.34],
    [0.49, -0.15],
  ]
  let count = 0
  spine.slice(1).forEach((b, i) => {
    const a = spine[i] ?? b
    for (let t = 0; t < 1; t += 0.25) {
      const along = (i + t) / (spine.length - 1)
      const r = 0.02 + Math.sin(Math.min(1, along * 1.2) * Math.PI * 0.6) * 0.066
      const rise = along > 0.8 ? (along - 0.8) * 0.5 : 0
      const [x, z] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      add(ball(r, 1), skin, [x, r * 0.85 + rise, z])
      if (count++ % 3 === 1) add(cone(r * 0.35, r * 0.9, 5), '#e8b25a', [x, r * 1.75 + rise, z])
    }
  })
  add(ball(0.07, 1), skin, [0.5, 0.17, -0.08])
  add(ball(0.075, 1), '#de4a46', [0.5, 0.21, 0.02], [0, 0, 0], [1, 0.85, 1.1])
  add(box(0.08, 0.05, 0.11), '#de4a46', [0.48, 0.18, 0.11], [0.15, -0.2, 0])
  add(box(0.066, 0.018, 0.09), '#7a1f2e', [0.48, 0.142, 0.105], [0.28, -0.2, 0])
  for (const side of [-1, 1]) {
    add(cone(0.022, 0.14, 6), '#e8d2a0', [0.5 + side * 0.05, 0.3, -0.04], [-0.6, 0, -side * 0.4])
    shine(ball(0.015, 0), '#ffe14a', [0.49 + side * 0.043, 0.232, 0.085])
  }
  add(wing(-1), '#a42c38', [-0.33, 0.1, -0.45], [-0.25, 0.25, 0])
  add(wing(1), '#a42c38', [0.23, 0.1, -0.5], [-0.25, -0.2, 0])
}
function gold(kit: Kit) {
  const { add, shine, chance, stand } = kit
  stand([0, -0.26]) // the dragon and its hoard
  dragon(kit)
  add(ball(0.25, 2), '#e8a81c', [0, -0.01, -0.26], [0, 0, 0], [1.1, 0.55, 0.75])
  for (const [x, y, z, color] of [
    [-0.1, 0.15, -0.24, '#ff4a6a'],
    [0.12, 0.13, -0.18, '#5ae0ff'],
    [0.02, 0.17, -0.31, '#7aff8a'],
  ] as const)
    shine(gem(0.027), color, [x, y, z], [0.3, x * 20, 0.2])
  const coin = cylinder(0.024, 0.024, 0.009, 8)
  const shades = ['#ffd65a', '#f0b428', '#ffe58a']
  for (let i = 0; i < 110; i++) {
    const heap = i < 70
    const [a, r] = [chance() * TAU, Math.sqrt(chance())]
    const [x, z] = heap
      ? [Math.cos(a) * r * 0.29, -0.26 + Math.sin(a) * r * 0.2]
      : [Math.cos(a) * (0.35 + r * 0.25), Math.sin(a) * (0.35 + r * 0.25)]
    const y = heap ? Math.sqrt(Math.max(0, 1 - (x / 0.28) ** 2 - ((z + 0.26) / 0.2) ** 2)) * 0.13 : 0.006
    if (!heap) stand([x, z]) // the coins of the heap are first, so they belong to the hoard
    add(
      coin.clone(),
      shades[i % 3] ?? '#ffd65a',
      [x, y + 0.006, z],
      [(chance() - 0.5) * 0.7, 0, (chance() - 0.5) * 0.7],
    )
  }
  // A chest that stands open.
  const [cx, cz] = [-0.36, 0.34]
  stand([cx, cz])
  add(box(0.17, 0.08, 0.11), '#6a3f22', [cx, 0.04, cz])
  add(box(0.17, 0.035, 0.11), '#7a4a28', [cx, 0.115, cz - 0.07], [-1.15, 0, 0])
  for (const dx of [-0.055, 0.055]) add(box(0.018, 0.084, 0.116), '#d9a93a', [cx + dx, 0.041, cz])
  shine(dome(0.065), '#ffd65a', [cx, 0.08, cz], [0, 0, 0], [1.15, 0.5, 0.75])
}

function uncharted({ add, shine, stand }: Kit) {
  // Old pillars around what nobody has seen yet.
  for (let i = 0; i < 7; i++) {
    const a = (i * TAU) / 7 + 0.15
    const [x, z] = [Math.cos(a) * 0.56, Math.sin(a) * 0.54]
    const high = z > 0.2 ? 0.08 : 0.14 + (i % 3) * 0.03
    stand([x, z])
    add(cylinder(0.026, 0.038, high, 4), '#6a5f9e', [x, high / 2, z], [0, -a, 0])
    shine(gem(0.024), '#c7a8ff', [x, high + 0.045, z], [0, a, 0], [0.8, 1.5, 0.8])
  }
}

const BUILD: Partial<Record<Ground, (kit: Kit) => void>> = {
  ...{ forest, pasture, fields, hills, mountains, gold, uncharted },
}

export const fantasyThings = (ground: Ground, size: number): Things =>
  build(ground.length * 977 + 5, size, BUILD[ground])
