// What every piece looks like in every style but "Drawn". `team` faces take the colour of the player: white is the
// colour itself, grey a darker shade of it. `fixed` faces keep their own colour. The ground that Villages, Cities and
// Wardens stand on is in `base`.
import type { Style } from '../../art/pictures'
import { ball, box, cone, cylinder, gable, part, spin, type Body, type Face, type V3 } from './solids'

/** "Drawn" has its pieces in `../pieces`. */
export type ModelStyle = Exclude<Style, 'Drawn'>
export type Kind = 'road' | 'ship' | 'settlement' | 'city' | 'knight'
export type Model = { team: Face[]; fixed: Face[] }

const FULL = '#ffffff'
const MID = '#d4d4d4'
const LOW = '#a4a4a4'
const TAU = Math.PI * 2

type Add = (body: Body, color: string, at?: V3, turn?: V3) => void
type Kit = { t: Add; f: Add; model: Model }
function kit(): Kit {
  const model: Model = { team: [], fixed: [] }
  return {
    model,
    t: (body, color, at, turn) => void model.team.push(...part(body, color, at, turn)),
    f: (body, color, at, turn) => void model.fixed.push(...part(body, color, at, turn)),
  }
}

/** A sail that the wind fills: narrow strips along a bow. */
function sail(add: Add, [x, y, z]: V3, wide: number, high: number, color: string, other?: { add: Add; color: string }) {
  const strips = 7
  for (let i = 0; i < strips; i++) {
    const at = (i + 0.5) / strips - 0.5
    const out = (k: number) => Math.cos(k * Math.PI) * 0.07
    const turn = Math.atan((out(at - 0.07) - out(at + 0.07)) / (0.14 * wide))
    const paint = other && i % 2 ? other : { add, color }
    paint.add(
      box(wide / strips + 0.004, high * (1 - at * at * 0.35), 0.018),
      paint.color,
      [x + at * wide, y, z + out(at)],
      [0, turn, 0],
    )
  }
}

// ---- Miniature: wooden table-top models ----
function cottage({ t, f }: Kit, [x, z]: [number, number], w: number, high: number, d: number, y = 0.036) {
  f(box(w, high, d), '#f3e6c9', [x, y + high / 2, z])
  f(box(w + 0.006, 0.014, d + 0.006), '#7a5638', [x, y + high - 0.006, z])
  t(gable(w + 0.07, w * 0.56, d + 0.05), FULL, [x, y + high, z])
  f(gable(w - 0.02, w * 0.4, 0.008), '#f3e6c9', [x, y + high, z + d / 2 + 0.027])
  f(box(w * 0.18, high * 0.66, 0.01), '#54341c', [x - w * 0.14, y + high * 0.33, z + d / 2 + 0.004])
  f(box(w * 0.18, high * 0.34, 0.01), '#47708c', [x + w * 0.22, y + high * 0.55, z + d / 2 + 0.004])
  f(box(0.04, 0.09, 0.04), '#8d7a68', [x + w * 0.26, y + high + w * 0.42, z - d * 0.2])
}
const miniature: Record<Kind, (k: Kit, o: Options) => void> = {
  settlement: (k) => {
    cottage(k, [0, -0.01], 0.22, 0.13, 0.2)
  },
  city: (k) => {
    const { t, f } = k
    cottage(k, [0.085, 0.015], 0.23, 0.15, 0.23)
    f(cylinder(0.092, 0.1, 0.34, 12), '#f3e6c9', [-0.125, 0.205, -0.04])
    f(cylinder(0.104, 0.1, 0.026, 12), '#7a5638', [-0.125, 0.385, -0.04])
    t(cone(0.128, 0.22, 12), FULL, [-0.125, 0.505, -0.04])
    f(box(0.03, 0.06, 0.012), '#47708c', [-0.125, 0.28, 0.057])
    f(box(0.03, 0.06, 0.012), '#47708c', [-0.125, 0.15, 0.06])
    cottage(k, [-0.075, 0.13], 0.13, 0.085, 0.11)
    f(cylinder(0.007, 0.007, 0.1, 6), '#54341c', [-0.125, 0.655, -0.04])
    t(box(0.09, 0.052, 0.008), FULL, [-0.077, 0.675, -0.04])
  },
  knight: (k, { active }) => {
    const { t, f } = k
    if (!active) return
    for (const x of [-0.045, 0.045]) f(box(0.055, 0.14, 0.065), '#6d7480', [x, 0.11, 0])
    t(cylinder(0.075, 0.105, 0.2, 10), FULL, [0, 0.28, 0])
    f(cylinder(0.082, 0.082, 0.028, 10), '#6b4423', [0, 0.235, 0])
    for (const x of [-0.105, 0.105]) f(box(0.05, 0.17, 0.06), '#aab2bd', [x, 0.28, 0], [0, 0, x > 0 ? 0.18 : -0.18])
    f(ball(0.062), '#e3b48c', [0, 0.435, 0])
    f(ball(0.072, 12, 6), '#b9c2cd', [0, 0.458, -0.006])
    f(box(0.018, 0.075, 0.03), '#b9c2cd', [0, 0.428, 0.062])
    t(cone(0.028, 0.11, 8), FULL, [0, 0.555, -0.01])
    const up = 0.34
    f(cylinder(0.011, 0.011, 0.6, 8), '#7a5638', [0.17, up, 0.01])
    f(cone(0.028, 0.09, 6), '#dfe6ee', [0.17, up + 0.34, 0.01])
    t(box(0.13, 0.085, 0.01), FULL, [0.24, up + 0.24, 0.01])
  },
  road: (k, { length }) => {
    const { t, f } = k
    f(box(length, 0.034, 0.2), '#3b2718', [0, 0.017, 0])
    const plank = (length - 0.05) / 4
    for (let i = 0; i < 4; i++) t(box(plank - 0.012, 0.07, 0.13), i % 2 ? MID : FULL, [(i - 1.5) * plank, 0.066, 0])
    for (const x of [-1, 1]) f(cylinder(0.052, 0.058, 0.09, 8), '#f3e6c9', [(x * length) / 2, 0.06, 0])
  },
  ship: ({ t, f }) => {
    f(box(0.44, 0.09, 0.19), '#7a4a26', [0, 0.062, 0])
    f(cylinder(0, 0.095, 0.17, 4, Math.PI / 4), '#7a4a26', [0.29, 0.062, 0], [0, 0, -Math.PI / 2])
    f(box(0.12, 0.08, 0.17), '#8d5a31', [-0.17, 0.145, 0])
    t(box(0.46, 0.034, 0.205), MID, [0, 0.105, 0])
    f(cylinder(0.012, 0.012, 0.52, 8), '#54341c', [0.02, 0.36, 0])
    sail(t, [0.02, 0.365, 0.03], 0.32, 0.31, FULL)
    f(box(0.34, 0.016, 0.016), '#54341c', [0.02, 0.53, 0.022])
    t(box(0.12, 0.055, 0.01), MID, [0.085, 0.6, 0])
  },
}

// ---- Fantasy: warm stone and bronze, steep slate roofs ----
const STONE = '#d8ccb2'
const SHADE = '#a2957e'
const BRONZE = '#b8852f'
const DARK = '#332c28'
function turret({ t, f }: Kit, [x, z]: [number, number], r: number, high: number, roof: number) {
  f(cylinder(r, r * 1.14, high, 10), STONE, [x, 0.05 + high / 2, z])
  f(cylinder(r * 1.2, r * 1.08, 0.03, 10), SHADE, [x, 0.05 + high, z])
  t(cone(r * 1.45, roof, 10), FULL, [x, 0.062 + high + roof / 2, z])
  f(ball(0.018, 8, 4), BRONZE, [x, 0.072 + high + roof, z])
  f(box(r * 0.4, 0.045, 0.012), '#ffcf6a', [x, 0.05 + high * 0.66, z + r + 0.004])
}
function hall({ t, f }: Kit, [x, z]: [number, number], w: number, high: number, d: number) {
  const y = 0.05
  f(box(w, high, d), STONE, [x, y + high / 2, z])
  for (const dx of [-w / 2, w / 2]) f(box(0.022, high, 0.022), SHADE, [x + dx, y + high / 2, z + d / 2])
  t(gable(w + 0.06, w * 0.86, d + 0.04), FULL, [x, y + high, z])
  f(gable(w - 0.05, w * 0.6, 0.008), STONE, [x, y + high, z + d / 2 + 0.022])
  f(box(0.014, 0.012, d + 0.07), BRONZE, [x, y + high + w * 0.86, z])
  f(box(w * 0.2, high * 0.62, 0.01), DARK, [x, y + high * 0.31, z + d / 2 + 0.004])
  f(box(w * 0.13, w * 0.14, 0.01), '#ffcf6a', [x, y + high + w * 0.2, z + d / 2 + 0.03])
}
function crenels({ f }: Kit, [x, y, z]: V3, half: number) {
  for (const i of [-1, 0, 1])
    for (const j of [-1, 0, 1]) if (i || j) f(box(0.036, 0.048, 0.036), STONE, [x + i * half, y, z + j * half])
}
const fantasy: Record<Kind, (k: Kit, o: Options) => void> = {
  settlement: (k) => {
    hall(k, [0.03, 0], 0.18, 0.12, 0.2)
    turret(k, [-0.11, 0.015], 0.05, 0.17, 0.14)
  },
  city: (k) => {
    const { t, f } = k
    f(box(0.2, 0.33, 0.18), STONE, [0, 0.215, -0.06])
    f(box(0.23, 0.03, 0.21), SHADE, [0, 0.38, -0.06])
    crenels(k, [0, 0.418, -0.06], 0.092)
    t(cone(0.135, 0.24, 4, Math.PI / 4), FULL, [0, 0.515, -0.06])
    f(ball(0.02, 8, 4), BRONZE, [0, 0.645, -0.06])
    t(box(0.07, 0.15, 0.012), FULL, [0, 0.25, 0.036])
    f(box(0.09, 0.014, 0.018), BRONZE, [0, 0.33, 0.036])
    turret(k, [-0.165, 0.06], 0.065, 0.22, 0.22)
    turret(k, [0.165, 0.06], 0.065, 0.18, 0.21)
    f(box(0.24, 0.12, 0.05), STONE, [0, 0.11, 0.115])
    f(box(0.08, 0.085, 0.012), DARK, [0, 0.092, 0.142])
    t(gable(0.22, 0.09, 0.08), FULL, [0, 0.17, 0.115])
  },
  knight: (k, { active }) => {
    const { t, f } = k
    if (!active) return
    t(cylinder(0.06, 0.15, 0.32, 8), MID, [0, 0.23, -0.06])
    for (const x of [-0.045, 0.045]) f(box(0.055, 0.14, 0.065), '#4b4f59', [x, 0.125, 0])
    f(cylinder(0.082, 0.1, 0.2, 10), '#8f9aa8', [0, 0.29, 0.005])
    t(box(0.085, 0.19, 0.02), FULL, [0, 0.265, 0.1])
    f(box(0.17, 0.028, 0.14), BRONZE, [0, 0.225, 0.005])
    for (const x of [-0.115, 0.115]) f(ball(0.046, 10, 5), '#b9c4d2', [x, 0.37, 0])
    for (const x of [-0.118, 0.118]) f(box(0.045, 0.15, 0.055), '#8f9aa8', [x, 0.28, 0])
    f(cylinder(0.058, 0.066, 0.1, 10), '#c4cdd9', [0, 0.445, 0])
    f(cone(0.066, 0.07, 10), '#c4cdd9', [0, 0.527, 0])
    f(box(0.1, 0.014, 0.012), DARK, [0, 0.447, 0.064])
    t(box(0.02, 0.1, 0.13), FULL, [0, 0.565, -0.015])
    const up = 0.5
    f(box(0.036, 0.36, 0.012), '#e8eef5', [0.18, up, 0.02])
    f(box(0.12, 0.024, 0.026), BRONZE, [0.18, up - 0.18, 0.02])
    f(box(0.022, 0.08, 0.022), '#5a3a20', [0.18, up - 0.23, 0.02])
  },
  road: (k, { length }) => {
    const { t, f } = k
    f(box(length, 0.04, 0.2), DARK, [0, 0.02, 0])
    const stone = (length - 0.07) / 5
    for (let i = 0; i < 5; i++)
      t(box(stone - 0.014, i % 2 ? 0.055 : 0.07, 0.132), i % 2 ? MID : FULL, [(i - 2) * stone, 0.062, 0])
    for (const x of [-1, 1]) {
      f(box(0.055, 0.1, 0.17), STONE, [(x * length) / 2, 0.07, 0])
      f(ball(0.026, 8, 4), BRONZE, [(x * length) / 2, 0.14, 0])
    }
  },
  ship: ({ t, f }) => {
    f(box(0.4, 0.1, 0.18), '#4a2f22', [0, 0.065, 0])
    f(box(0.08, 0.22, 0.075), '#4a2f22', [0.235, 0.13, 0], [0, 0, -0.42])
    f(box(0.07, 0.17, 0.07), '#4a2f22', [-0.225, 0.12, 0], [0, 0, 0.45])
    f(box(0.09, 0.055, 0.055), BRONZE, [0.3, 0.23, 0])
    f(box(0.42, 0.02, 0.19), BRONZE, [0, 0.12, 0])
    for (const x of [-0.12, 0, 0.12]) t(cylinder(0.042, 0.042, 0.016, 10), FULL, [x, 0.08, 0.1], [Math.PI / 2, 0, 0])
    f(cylinder(0.013, 0.013, 0.56, 8), '#5a3a20', [0, 0.38, 0])
    f(box(0.36, 0.022, 0.022), BRONZE, [0, 0.535, 0.03])
    sail(t, [0, 0.38, 0.02], 0.33, 0.29, FULL)
    f(box(0.05, 0.05, 0.02), BRONZE, [0, 0.4, 0.105], [0, 0, Math.PI / 4])
    t(box(0.13, 0.04, 0.01), MID, [0.075, 0.645, 0])
  },
}

// ---- Blocks: the same things laid out of cubes ----
const C = 0.052
/** A block of cubes: `at` counts in cubes, from the middle of the foot. */
function cubes(add: Add, color: string, [x, y, z]: V3, [w, h, d]: V3 = [1, 1, 1]) {
  add(box(w * C, h * C, d * C), color, [(x + (w - 1) / 2) * C, (y + h / 2) * C, (z + (d - 1) / 2) * C])
}
const blocks: Record<Kind, (k: Kit, o: Options) => void> = {
  settlement: (k) => {
    const { t, f } = k
    cubes(t, LOW, [-2.5, 0.6, -2], [6, 3, 4])
    // The ridge runs from left to right: the front shows the rows of a roof.
    for (let i = 0; i < 3; i++) cubes(t, i % 2 ? MID : FULL, [-3.5, 3.6 + i, -3 + i], [8, 1, 6 - 2 * i])
    cubes(f, '#3a2616', [-1.5, 0.6, 1.15], [1.6, 2.4, 1])
    cubes(f, '#ffe79a', [1.2, 1.4, 1.15], [1.4, 1.4, 1])
    cubes(f, '#8d8478', [1.6, 4.6, -1], [1, 3, 1])
  },
  city: (k) => {
    const { t, f } = k
    cubes(t, LOW, [-4.5, 0.6, -3], [4, 8, 4])
    cubes(t, FULL, [-4.5, 8.6, -3], [4, 0.8, 4])
    for (const [x, z] of [
      [-4.5, -3],
      [-1.5, -3],
      [-4.5, 0],
      [-1.5, 0],
    ] as const)
      cubes(t, FULL, [x, 9.4, z], [1, 1.4, 1])
    cubes(t, LOW, [-0.5, 0.6, -2], [5, 4, 5])
    for (let i = 0; i < 3; i++) cubes(t, i % 2 ? MID : FULL, [-0.5, 4.6 + i, -3 + i], [6, 1, 7 - 2 * i])
    cubes(f, '#3a2616', [1, 0.6, 2.15], [2, 2.6, 1])
    for (const y of [3, 6]) cubes(f, '#ffe79a', [-3.5, y, 0.15], [2, 1.2, 1])
  },
  knight: (k, { active }) => {
    const { t, f } = k
    if (!active) return
    for (const x of [-1, 1]) cubes(f, '#5d626d', [x, 0.6, 0], [1, 2, 1])
    cubes(t, FULL, [-1, 2.6, 0], [3, 3, 1.4])
    for (const x of [-2, 2]) cubes(t, LOW, [x, 3.6, 0], [1, 2, 1])
    cubes(f, '#e3b48c', [-0.6, 5.6, 0], [2.2, 1.6, 1.4])
    cubes(f, '#c4ccd6', [-1, 7.2, -0.2], [3, 1, 2])
    cubes(t, FULL, [0, 8.2, -0.2], [1, 1.4, 2])
    const up = 4
    cubes(f, '#7a5230', [3, up, 0], [1, 2, 1])
    cubes(f, '#d9a93c', [2, up + 2, 0], [3, 0.8, 1])
    cubes(f, '#e8eef5', [3, up + 2.8, 0], [1, 5, 1])
  },
  road: (k, { length }) => {
    const { t, f } = k
    f(box(length + 0.03, 0.04, 0.2), '#3f3b35', [0, 0.02, 0])
    const step = length / 5
    for (let i = 0; i < 5; i++) t(box(step - 0.022, 0.085, 0.13), i % 2 ? MID : FULL, [(i - 2) * step, 0.08, 0])
  },
  ship: ({ t, f }) => {
    cubes(f, '#7a4a26', [-4, 0.2, -1], [9, 1, 3])
    cubes(f, '#8d5a31', [-5, 1.2, -1], [11, 1, 3])
    cubes(t, MID, [-5, 2.2, -1], [11, 0.8, 3])
    cubes(f, '#54341c', [0, 3, 0], [1, 12, 1])
    cubes(t, FULL, [-3, 5, 0.8], [7, 2.4, 0.6])
    cubes(f, '#f3e6c9', [-3, 7.4, 0.8], [7, 1.2, 0.6])
    cubes(t, FULL, [-2, 8.6, 0.8], [5, 2.8, 0.6])
    cubes(t, MID, [1, 13.4, 0], [3, 1.6, 0.4])
  },
}

// ---- Football: a stand, a stadium, a player, advertising boards ----
const CONCRETE = '#c9c9c4'
const STEEL = '#eef1f4'
const NIGHT = '#23262c'
const football: Record<Kind, (k: Kit, o: Options) => void> = {
  settlement: ({ t, f }) => {
    // Three rows of seats, each higher than the one in front of it.
    for (let i = 0; i < 3; i++) {
      const [z, high] = [0.035 - i * 0.07, 0.045 + i * 0.055]
      f(box(0.34, high, 0.07), CONCRETE, [0, 0.028 + high / 2, z])
      for (let seat = 0; seat < 5; seat++)
        t(box(0.052, 0.034, 0.042), i % 2 ? MID : FULL, [(seat - 2) * 0.064, 0.045 + high, z - 0.006])
    }
    for (const x of [-0.185, 0.185]) f(box(0.03, 0.2, 0.2), STEEL, [x, 0.128, -0.06])
    for (const x of [-0.185, 0.185]) f(box(0.018, 0.34, 0.018), STEEL, [x, 0.2, -0.15])
    t(box(0.44, 0.032, 0.14), FULL, [0, 0.375, -0.105], [0.14, 0, 0])
    f(box(0.44, 0.022, 0.012), STEEL, [0, 0.366, -0.033], [0.14, 0, 0])
  },
  city: ({ t, f }) => {
    const sides = 12
    for (let i = 0; i < sides; i++) {
      const a = (i + 0.5) * (TAU / sides)
      const front = Math.cos(a) > 0.5
      const out = 0.27
      const high = front ? 0.09 : 0.18
      t(box(0.15, high, 0.06), i % 2 ? MID : FULL, [Math.sin(a) * out, 0.028 + high / 2, Math.cos(a) * out], [0, a, 0])
      t(box(0.15, 0.022, 0.066), FULL, [Math.sin(a) * out, 0.039 + high, Math.cos(a) * out], [0, a, 0])
      t(
        box(0.115, high * 0.55, 0.045),
        LOW,
        [Math.sin(a) * 0.222, 0.028 + high * 0.275, Math.cos(a) * 0.222],
        [0, a, 0],
      )
    }
    f(box(0.3, 0.014, 0.23), '#3aa04a', [0, 0.04, 0])
    f(box(0.008, 0.016, 0.23), STEEL, [0, 0.042, 0])
    f(cylinder(0.045, 0.045, 0.016, 14), STEEL, [0, 0.041, 0])
    f(cylinder(0.035, 0.035, 0.018, 14), '#3aa04a', [0, 0.042, 0])
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      const high = z < 0 ? 0.46 : 0.34
      f(box(0.018, high, 0.018), STEEL, [x * 0.235, high / 2, z * 0.22])
      f(box(0.085, 0.05, 0.03), NIGHT, [x * 0.235, high + 0.02, z * 0.22])
      f(box(0.068, 0.034, 0.034), '#fff6c4', [x * 0.235, high + 0.02, z * 0.22 + 0.002])
    }
  },
  knight: (k, { active }) => {
    const { t, f } = k
    if (!active) return
    for (const x of [-0.045, 0.045]) {
      f(box(0.058, 0.035, 0.095), '#16161a', [x, 0.058, 0.012])
      t(box(0.048, 0.11, 0.055), MID, [x, 0.13, 0])
      f(box(0.046, 0.05, 0.05), '#d9a47c', [x, 0.208, 0])
    }
    f(box(0.16, 0.085, 0.09), '#f6f6f2', [0, 0.272, 0])
    t(box(0.18, 0.19, 0.105), FULL, [0, 0.405, 0])
    for (const x of [-1, 1]) {
      t(box(0.07, 0.07, 0.085), FULL, [x * 0.118, 0.462, 0], [0, 0, x * -0.5])
      f(box(0.042, 0.13, 0.048), '#d9a47c', [x * 0.142, 0.372, 0], [0, 0, x * 0.18])
    }
    f(box(0.06, 0.02, 0.11), '#f6f6f2', [0, 0.504, 0])
    f(ball(0.062, 12, 6), '#d9a47c', [0, 0.575, 0])
    f(ball(0.064, 12, 5), '#3a2616', [0, 0.595, -0.018])
    const [x, y, z] = [0.17, 0.09, -0.04] as const
    f(ball(0.052, 10, 6), '#f8f8f4', [x, y, z])
    for (const [dx, dy, dz] of [
      [0, 0.046, 0.022],
      [-0.03, 0.01, 0.042],
      [0.035, 0.008, 0.035],
    ] as const)
      f(ball(0.017, 6, 3), '#16161a', [x + dx, y + dy, z + dz])
  },
  road: (k, { length }) => {
    const { t, f } = k
    const board = length / 4
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * board
      f(box(board - 0.008, 0.026, 0.17), NIGHT, [x, 0.013, 0])
      t(box(board - 0.016, 0.09, 0.125), i % 2 ? MID : FULL, [x, 0.07, 0])
      f(box(board * 0.42, 0.006, 0.026), '#f6f6f2', [x, 0.117, 0])
    }
  },
  ship: ({ t, f }) => {
    f(box(0.42, 0.095, 0.18), '#f2f2ee', [0, 0.065, 0])
    f(cylinder(0, 0.092, 0.17, 4, Math.PI / 4), '#f2f2ee', [0.29, 0.065, 0], [0, 0, -Math.PI / 2])
    t(box(0.43, 0.04, 0.19), FULL, [0, 0.082, 0])
    f(box(0.43, 0.014, 0.186), NIGHT, [0, 0.022, 0])
    f(cylinder(0.012, 0.012, 0.52, 8), STEEL, [0, 0.37, 0])
    sail(t, [0, 0.385, 0.02], 0.35, 0.29, FULL, { add: f, color: '#f8f8f4' })
    t(box(0.12, 0.055, 0.01), FULL, [0.065, 0.605, 0])
  },
}

// ---- The crown of a Capital, in the colour of its track ----
export type Track = 'science' | 'trade' | 'politics'
const CROWN: Record<Track, string> = { science: '#6fa3d6', trade: '#e9c14c', politics: '#d0647c' }
function crownModel(style: ModelStyle, track: Track): Model {
  const k = kit()
  const { f } = k
  const color = CROWN[track]
  if (style === 'Blocks') {
    f(box(0.23, 0.07, 0.23), color, [0, 0.035, 0])
    for (const x of [-0.092, 0, 0.092]) for (const z of [-0.092, 0.092]) f(box(0.046, 0.08, 0.046), color, [x, 0.11, z])
    return k.model
  }
  f(cylinder(0.13, 0.115, 0.07, 14), color, [0, 0.035, 0])
  f(cylinder(0.136, 0.13, 0.018, 14), '#38271a', [0, 0.009, 0])
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6 + TAU / 12
    f(cone(0.045, 0.11, 4), color, [Math.sin(a) * 0.108, 0.12, Math.cos(a) * 0.108])
    f(ball(0.022, 8, 4), '#fffaf0', [Math.sin(a) * 0.11, 0.182, Math.cos(a) * 0.11])
  }
  return k.model
}

export type Options = { active: boolean; length: number }
const LOOKS: Record<ModelStyle, Record<Kind, (k: Kit, o: Options) => void>> = {
  Miniature: miniature,
  Blocks: blocks,
  Fantasy: fantasy,
  Football: football,
}
const turn = (model: Model, angle: number): Model => ({
  team: spin(model.team, angle),
  fixed: spin(model.fixed, angle),
})

export function pieceModel(style: ModelStyle, kind: Kind, options: Options, angle = 0): Model {
  const k = kit()
  LOOKS[style][kind](k, options)
  return angle ? turn(k.model, angle) : k.model
}
export const crown = crownModel
