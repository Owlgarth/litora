// The models of the "Miniature" style: a bright model of each landscape, the same things as on its picture. The camera
// looks from the front (z grows towards it), so tall things stand at the back and the middle stays free.
import * as THREE from 'three'
import { type Ground } from '../../art/pictures'
import { build, dome, gem, peak, rock, sheep, TAU, type Kit, type XZ } from './kit'
import { ball, box, cone, cylinder, type Things, type V3 } from './shapes'

const prism = (radius: number, length: number) =>
  new THREE.CylinderGeometry(radius, radius, length, 3, 1, false, TAU / 4)

function pine({ add, stand }: Kit, [x, z]: XZ, size: number, tone = 0) {
  stand([x, z])
  const greens = [
    ['#2c6a38', '#3d8544', '#55a052'],
    ['#34743a', '#4c9445', '#6db257'],
    ['#245c40', '#32754c', '#468f5c'],
  ][tone] ?? ['#2c6a38', '#3d8544', '#55a052']
  add(cylinder(0.018, 0.026, 0.08, 6), '#6b4526', [x, 0.04, z])
  for (const [i, [radius, y]] of (
    [
      [0.11, 0.12],
      [0.084, 0.2],
      [0.056, 0.275],
    ] as const
  ).entries())
    add(cone(radius * size, 0.13 * size, 8), greens[i] ?? '#3d8544', [x, y * size, z])
}
function tree({ add, stand }: Kit, [x, z]: XZ, size: number) {
  stand([x, z])
  add(cylinder(0.016, 0.024, 0.1, 6), '#6b4526', [x, 0.05, z])
  add(ball(0.075 * size, 1), '#5a9c3c', [x, 0.14 * size, z])
  add(ball(0.052 * size, 1), '#6fb047', [x + 0.04 * size, 0.18 * size, z + 0.02])
}
function smoke({ add }: Kit, [x, y, z]: V3) {
  for (let i = 0; i < 3; i++) add(ball(0.022 + i * 0.008, 1), '#f1ece2', [x + i * 0.024, y + i * 0.055, z])
}
/** A house with a pitched roof, its door and windows to the front. */
function house(kit: Kit, [x, z]: XZ, wide: number, plaster: string, tiles: string) {
  const { add, stand } = kit
  const [high, deep] = [wide * 0.52, wide * 0.64]
  stand([x, z])
  add(box(wide, high, deep), plaster, [x, high / 2, z])
  add(box(wide * 0.16, high * 0.62, 0.008), '#4a2f1c', [x, high * 0.31, z + deep / 2 + 0.003])
  for (const dx of [-0.3, 0.3])
    add(box(wide * 0.15, high * 0.3, 0.008), '#5a7a92', [x + wide * dx, high * 0.58, z + deep / 2 + 0.003])
  const roof = deep * 0.66
  add(prism(roof, wide * 1.14), tiles, [x, high + roof / 2, z], [0, 0, TAU / 4])
  add(box(0.034, 0.09, 0.034), '#8a7c6c', [x + wide * 0.26, high + roof * 0.95, z - deep * 0.15])
}

/** A stack of cut logs with their ends to the front: three below, two on them, one on top. */
function logs({ add, stand }: Kit, [x, z]: XZ, r: number) {
  stand([x, z])
  const long = r * 4.4
  for (const [dx, dy] of [
    [-2, 0],
    [0, 0],
    [2, 0],
    [-1, 1],
    [1, 1],
    [0, 2],
  ] as const) {
    const at: V3 = [x + dx * r, r + dy * r * 1.72, z]
    add(cylinder(r, r, long, 10), '#7a4c28', at, [TAU / 4, 0, 0])
    add(cylinder(r * 0.8, r * 0.8, long + 0.006, 10), '#eac88a', at, [TAU / 4, 0, 0])
    add(cylinder(r * 0.46, r * 0.46, long + 0.01, 8), '#c79a5c', at, [TAU / 4, 0, 0])
    add(cylinder(r * 0.22, r * 0.22, long + 0.014, 6), '#eac88a', at, [TAU / 4, 0, 0])
  }
}
function forest(kit: Kit) {
  const { add, chance, stand } = kit
  // The cabin of the woodcutters, built of logs.
  const [x, z] = [-0.06, -0.42]
  stand([x, z])
  for (let i = 0; i < 5; i++) {
    add(
      cylinder(0.017, 0.017, 0.3, 8),
      i % 2 ? '#a8713c' : '#915e30',
      [x, 0.018 + i * 0.031, z + 0.08],
      [0, 0, TAU / 4],
    )
    for (const dx of [-0.13, 0.13])
      add(
        cylinder(0.017, 0.017, 0.19, 8),
        i % 2 ? '#915e30' : '#a8713c',
        [x + dx, 0.03 + i * 0.031, z],
        [TAU / 4, 0, 0],
      )
  }
  add(box(0.24, 0.15, 0.13), '#6e4526', [x, 0.075, z])
  add(box(0.055, 0.095, 0.008), '#2a180c', [x, 0.048, z + 0.096])
  add(prism(0.125, 0.32), '#7c4a2a', [x, 0.225, z], [0, 0, TAU / 4])
  add(box(0.04, 0.11, 0.04), '#8a8478', [x + 0.08, 0.3, z - 0.03])
  smoke(kit, [x + 0.085, 0.39, z - 0.03])
  const pines: [number, number, number][] = [
    [-0.36, -0.46, 1.2],
    [-0.5, -0.22, 1.35],
    [-0.62, 0.04, 1],
    [-0.6, 0.24, 0.8],
    [0.23, -0.54, 1.3],
    [0.42, -0.38, 1.4],
    [0.56, -0.16, 1.15],
    [0.62, 0.08, 0.95],
    [0.56, 0.27, 0.75],
    [-0.16, -0.66, 0.95],
  ]
  pines.forEach(([px, pz, size], i) => pine(kit, [px, pz], size, i % 3))
  logs(kit, [-0.38, 0.34], 0.043)
  logs(kit, [0.38, 0.36], 0.038)
  logs(kit, [-0.02, 0.62], 0.028)
  for (const [sx, sz] of [
    [-0.38, -0.02],
    [0.38, -0.08],
    [0.2, 0.56],
  ] as const) {
    stand([sx, sz])
    add(cylinder(0.042, 0.05, 0.05, 10), '#7a4c28', [sx, 0.025, sz])
    add(cylinder(0.035, 0.035, 0.054, 10), '#e0bc7e', [sx, 0.027, sz])
  }
  // An axe that was left in a stump.
  stand([-0.38, -0.02])
  add(cylinder(0.008, 0.008, 0.12, 6), '#b98a4e', [-0.35, 0.1, -0.02], [0, 0, -0.7])
  add(box(0.04, 0.05, 0.016), '#aab2c2', [-0.375, 0.07, -0.02], [0, 0, -0.7])
  for (let i = 0; i < 14; i++) {
    const [gx, gz] = [(chance() - 0.5) * 0.9, 0.4 + chance() * 0.28]
    stand([gx, gz])
    add(cone(0.014, 0.03, 5), '#5a8c36', [gx, 0.012, gz])
  }
}

function pasture(kit: Kit) {
  const { add, stand } = kit
  house(kit, [-0.26, -0.44], 0.25, '#e2d2ac', '#b0402e')
  const posts: XZ[] = [
    [-0.62, -0.04],
    [-0.38, -0.15],
    [-0.08, -0.14],
    [0.28, -0.24],
    [0.62, -0.19],
  ]
  stand(null) // the fence
  posts.slice(1).forEach(([bx, bz], i) => {
    const [ax, az] = posts[i] ?? [bx, bz]
    const long = Math.hypot(bx - ax, bz - az)
    const turn = -Math.atan2(bz - az, bx - ax)
    for (const y of [0.035, 0.07])
      add(box(long, 0.014, 0.012), '#a8784a', [(ax + bx) / 2, y, (az + bz) / 2], [0, turn, 0])
    for (let t = 0; t <= 1; t += 0.5)
      add(box(0.024, 0.1, 0.024), '#8a6236', [ax + (bx - ax) * t, 0.05, az + (bz - az) * t])
  })
  for (const [x, z, size] of [
    [0.24, -0.5, 1.5],
    [0.4, -0.36, 1.2],
    [0.54, -0.3, 0.9],
    [-0.55, -0.24, 1],
    [0.04, -0.62, 1.1],
  ] as const)
    tree(kit, [x, z], size)
  for (const [x, z, turn] of [
    [-0.46, 0.12, 0.3],
    [-0.34, 0.36, -0.6],
    [0.48, 0.18, 2.8],
    [0.3, 0.44, 3.5],
    [0.1, -0.3, 0.2],
    [-0.08, 0.6, 2.9],
    [0.17, 0.62, 0.4],
  ] as const)
    sheep(kit, [x, z], turn)
  rock(kit, [0.58, 0.02], 0.035, '#a8a49a')
}

function fields(kit: Kit) {
  const { add, chance, stand } = kit
  // The windmill.
  const [x, z] = [-0.36, -0.36]
  stand([x, z])
  add(cylinder(0.085, 0.125, 0.34, 10), '#eee4cc', [x, 0.17, z])
  add(cone(0.125, 0.14, 10), '#a8432e', [x, 0.41, z])
  add(box(0.055, 0.085, 0.01), '#4a2f1c', [x, 0.043, z + 0.118])
  for (let i = 0; i < 4; i++) {
    const a = 0.55 + (i * TAU) / 4
    const [dx, dy] = [Math.cos(a), Math.sin(a)]
    const hub: V3 = [x, 0.31, z + 0.125]
    add(box(0.25, 0.016, 0.012), '#6a4426', [hub[0] + dx * 0.125, hub[1] + dy * 0.125, hub[2]], [0, 0, a])
    add(
      box(0.18, 0.06, 0.006),
      '#fbf6e8',
      [hub[0] + dx * 0.16 - dy * 0.036, hub[1] + dy * 0.16 + dx * 0.036, hub[2] - 0.004],
      [0, 0, a],
    )
  }
  add(ball(0.028, 1), '#4a3422', [x, 0.31, z + 0.14])
  house(kit, [0.32, -0.38], 0.23, '#eadfc4', '#b8472d')
  for (const [hx, hz, size] of [
    [-0.48, 0.18, 1],
    [-0.38, 0.36, 0.85],
    [0.48, 0.18, 0.95],
    [0.16, 0.6, 0.85],
    [0.06, -0.3, 0.8],
  ] as const) {
    stand([hx, hz])
    add(cylinder(0.06 * size, 0.065 * size, 0.07 * size, 10), '#e0b94e', [hx, 0.035 * size, hz])
    add(dome(0.062 * size), '#f2d470', [hx, 0.07 * size, hz])
  }
  // Wheat that stands.
  const gold = ['#edc24a', '#d9a232', '#f6d56c']
  for (let row = 0; row < 9; row++)
    for (let i = 0; i < 20; i++) {
      const wx = -0.57 + i * 0.06 + (chance() - 0.5) * 0.015
      const wz = -0.14 + row * 0.086
      const outside = Math.abs(wx) > 0.62 - Math.max(0, wz - 0.2) * 0.8
      const taken = Math.hypot(wx / 0.37, (wz - 0.12) / 0.33) < 1 || Math.abs(wx - wz * 0.35 + 0.02) < 0.06
      if (outside || taken || Math.hypot(Math.abs(wx) - 0.46, wz - 0.18) < 0.09) continue
      const high = 0.04 + chance() * 0.025
      stand([wx, wz])
      add(cylinder(0.014, 0.008, high, 5), gold[(row + i) % 3] ?? '#edc24a', [wx, high / 2, wz])
    }
}

/** A flat topped hill in layers of clay. */
function mesa({ add, chance, stand }: Kit, [x, z]: XZ, radius: number, layers: number) {
  stand([x, z])
  const strata = ['#c9652f', '#a84722', '#e08648', '#963b20', '#e8a263']
  for (let i = 0; i < layers; i++) {
    const r = radius * (1 - i * 0.16)
    add(
      cylinder(r * 0.88, r, 0.08, 9),
      strata[i % strata.length] ?? '#c9652f',
      [x, 0.04 + i * 0.08, z],
      [0, chance() * 3, 0],
    )
  }
}
function bricks({ add, stand }: Kit, [x, z]: XZ) {
  stand([x, z])
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 3 - row; i++)
      add(box(0.082, 0.038, 0.058), (row + i) % 2 ? '#e06c40' : '#c4522e', [
        x + (i - (2 - row) / 2) * 0.09,
        0.02 + row * 0.042,
        z,
      ])
}
function hills(kit: Kit) {
  const { add, stand } = kit
  mesa(kit, [0, -0.46], 0.27, 5)
  mesa(kit, [-0.43, -0.2], 0.21, 3)
  mesa(kit, [0.45, -0.2], 0.2, 4)
  bricks(kit, [-0.43, 0.3])
  bricks(kit, [0.43, 0.32])
  // The kiln.
  const [x, z] = [0.04, 0.6]
  stand([x, z])
  add(cylinder(0.075, 0.085, 0.05, 10), '#a84a28', [x, 0.025, z])
  add(dome(0.075), '#c4603a', [x, 0.05, z])
  add(box(0.045, 0.045, 0.01), '#2a120a', [x, 0.025, z + 0.08])
  add(cylinder(0.022, 0.028, 0.1, 8), '#8a3a1e', [x, 0.15, z - 0.01])
  smoke(kit, [x + 0.005, 0.22, z - 0.01])
  rock(kit, [-0.22, 0.54], 0.035, '#b7653c')
  rock(kit, [0.28, 0.56], 0.035, '#b7653c')
  rock(kit, [-0.56, 0.06], 0.035, '#b7653c')
}

/** Bars of iron, stacked. */
function ingots({ add, stand }: Kit, [x, z]: XZ) {
  stand([x, z])
  const bar = new THREE.CylinderGeometry(0.034, 0.05, 0.04, 4, 1, false, TAU / 8)
  for (const [dx, dy] of [
    [-0.075, 0],
    [0.075, 0],
    [0, 0.042],
  ] as const)
    add(bar.clone(), dy ? '#d4dcea' : '#a8b2c6', [x + dx, 0.022 + dy, z], [0, 0, 0], [1.5, 1, 0.9])
  bar.dispose()
}
function mountains(kit: Kit) {
  const { add, stand } = kit
  stand([-0.14, -0.46])
  peak(kit, [-0.14, -0.46], 0.3, 0.72, '#6f7484', 0.44, '#f6f9ff')
  stand([0.34, -0.38])
  peak(kit, [0.34, -0.38], 0.24, 0.48, '#7b808e', 0.3, '#f6f9ff')
  stand([-0.47, -0.16])
  peak(kit, [-0.47, -0.16], 0.2, 0.36, '#646a7a', 0.24, '#f6f9ff')
  // The mine, with rails out of it and a cart of ore, and the rocks beside it.
  const [mx, mz] = [0.42, 0.14]
  stand([mx, mz])
  peak(kit, [0.53, -0.04], 0.15, 0.22, '#737886')
  peak(kit, [mx + 0.04, mz - 0.12], 0.15, 0.24, '#6a6f7e')
  add(box(0.13, 0.12, 0.02), '#120c08', [mx, 0.06, mz])
  for (const dx of [-0.075, 0.075]) add(box(0.028, 0.15, 0.04), '#a8743e', [mx + dx, 0.075, mz + 0.012])
  add(box(0.21, 0.032, 0.05), '#b98a4e', [mx, 0.16, mz + 0.012])
  const turn = -Math.atan2(0.4, -0.34)
  const along = (t: number, side: number, y: number): V3 => [
    mx - 0.34 * t + side * 0.76,
    y,
    mz + 0.03 + 0.4 * t + side * 0.65,
  ]
  for (let t = 0.04; t <= 1; t += 0.12) add(box(0.02, 0.008, 0.11), '#6a4426', along(t, 0, 0.006), [0, turn, 0])
  for (const side of [-0.035, 0.035]) add(box(0.53, 0.012, 0.012), '#c9cedb', along(0.5, side, 0.018), [0, turn, 0])
  const cart = along(0.86, 0, 0.075)
  add(box(0.15, 0.07, 0.1), '#8a5a30', cart, [0, turn, 0])
  for (const [dx, dz] of [
    [-0.025, 0.01],
    [0.028, -0.012],
    [0.002, 0.02],
  ] as const)
    add(ball(0.035, 0), '#8c97ae', [cart[0] + dx, 0.12, cart[2] + dz], [dx * 30, dz * 40, 0])
  for (const s of [-1, 1])
    for (const side of [-0.055, 0.055]) {
      const wheel = along(0.86 + s * 0.08, side, 0.038)
      add(cylinder(0.026, 0.026, 0.016, 10), '#2a2a34', wheel, [TAU / 4, 0, -turn])
    }
  ingots(kit, [-0.42, 0.28])
  rock(kit, [-0.34, 0.44], 0.04, '#6a6f7e')
  rock(kit, [-0.56, 0.18], 0.05, '#6a6f7e')
  pine(kit, [-0.56, 0.04], 0.75, 2)
  pine(kit, [-0.48, 0.38], 0.6, 2)
}

function nuggets({ add, chance, stand }: Kit, [x, z]: XZ, count: number) {
  stand([x, z])
  for (let i = 0; i < count; i++) {
    // Crystals that stand up, pale enough to be seen on the veins below.
    const size = 0.03 + chance() * 0.022
    const at: V3 = [x + (chance() - 0.5) * 0.14, size * 1.4, z + (chance() - 0.5) * 0.09]
    const turn: V3 = [(chance() - 0.5) * 0.6, chance() * 3, (chance() - 0.5) * 0.6]
    add(gem(size), chance() < 0.5 ? '#ffe98a' : '#ffcc2a', at, turn, [0.85, 2.2, 0.85])
  }
}
function gold(kit: Kit) {
  const { add, stand } = kit
  stand([-0.44, -0.18])
  peak(kit, [-0.44, -0.18], 0.21, 0.3, '#6a4c36')
  stand([0.44, -0.18])
  peak(kit, [0.44, -0.18], 0.21, 0.32, '#6a4c36')
  // The mine and the peak that it leads into.
  stand([0, -0.55])
  peak(kit, [0, -0.59], 0.22, 0.52, '#7a5a40')
  const [x, z] = [0, -0.36]
  add(box(0.15, 0.13, 0.02), '#160d06', [x, 0.065, z])
  for (const dx of [-0.09, 0.09]) add(box(0.032, 0.17, 0.05), '#a47a44', [x + dx, 0.085, z + 0.012])
  add(box(0.25, 0.036, 0.06), '#b98a4e', [x, 0.185, z + 0.012])
  nuggets(kit, [-0.46, 0.28], 8)
  nuggets(kit, [0.46, 0.28], 8)
  nuggets(kit, [0.06, 0.6], 7)
  nuggets(kit, [-0.36, -0.02], 5)
  nuggets(kit, [0.36, -0.05], 5)
}

/** A cloud of a few round parts. */
function cloud({ add, stand }: Kit, [x, z]: XZ, size: number) {
  stand([x, z])
  for (const [dx, dz, r, color] of [
    [0, 0, 0.1, '#f6f9ff'],
    [-0.09, 0.02, 0.072, '#dfe8f6'],
    [0.09, 0.01, 0.078, '#eaf1fb'],
    [0.02, 0.06, 0.062, '#dfe8f6'],
  ] as const)
    add(ball(r * size, 1), color, [x + dx * size, r * size * 0.55, z + dz * size], [0, 0, 0], [1, 0.75, 1])
}
function uncharted(kit: Kit) {
  kit.stand([-0.4, -0.3])
  peak(kit, [-0.4, -0.3], 0.18, 0.34, '#7c7f8e', 0.22, '#f4f7ff')
  for (const [x, z, size] of [
    [0.46, 0.28, 0.75],
    [0.38, 0.4, 0.6],
    [0.54, 0.16, 0.55],
  ] as const)
    pine(kit, [x, z], size, 2)
  for (const [x, z, size] of [
    [0.04, -0.56, 1.1],
    [0.4, -0.38, 0.95],
    [0.56, -0.08, 0.75],
    [-0.56, 0.02, 0.9],
    [-0.42, 0.34, 1],
    [-0.08, 0.6, 0.85],
    [0.2, 0.52, 0.65],
    [-0.24, -0.5, 0.7],
  ] as const)
    cloud(kit, [x, z], size)
}

const BUILD: Partial<Record<Ground, (kit: Kit) => void>> = {
  ...{ forest, pasture, fields, hills, mountains, gold, uncharted },
}
export const miniatureThings = (ground: Ground, size: number): Things =>
  build(ground.length * 389 + 11, size, BUILD[ground])
