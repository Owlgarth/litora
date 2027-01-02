// What stands on each landscape of the Miniature style. The Number marker lies over x -0.28..0.28, y -0.09..0.47.
// The Wasteland has one colour and nothing on it, so it is not here.
import { type Ground } from '../basics'
import { fbm, hash, mix, noise, rgb, ridged, smooth, tint, type RGB } from './colors'
import { LIFT, type Scene } from './scene'

const TAU = Math.PI * 2
type XY = [number, number]
export type Context = OffscreenCanvasRenderingContext2D
/** Where a point of the land at a height appears on the picture. */
type Place = (x: number, y: number, z?: number) => XY
/** What is drawn over the finished land, and how strongly it glows. */
export type Extra = { over?: (c: Context, at: Place) => void; bloom?: number }

export const palette = (list: string[]) => list.map(rgb)
export const pick = (s: Scene, list: RGB[]) => list[Math.floor(s.chance() * list.length)] ?? rgb('#888888')
export const between = (s: Scene, a: number, b: number) => a + (b - a) * s.chance()
/** Places in a loose grid, from the back to the front. */
export function grid(s: Scene, step: number, jitter: number, keep: (x: number, y: number) => boolean = () => true) {
  const out: XY[] = []
  let row = 0
  for (let y = -0.86; y <= 0.92; y += step * 0.86, row++)
    for (let x = -0.82 + (row % 2) * step * 0.5; x <= 0.82; x += step) {
      const at: XY = [x + (s.chance() - 0.5) * jitter, y + (s.chance() - 0.5) * jitter]
      if (keep(...at)) out.push(at)
    }
  return out
}

// ---- Bodies ----
export function pine(s: Scene, x: number, y: number, r: number, high: number, tone: RGB) {
  const dark = tint(tone, 0.6)
  s.cone(x, y, r, high * 0.75, (t) => mix(dark, tone, t * 1.4), { lift: high * 0.08, rough: 0.14 })
  s.cone(x, y, r * 0.72, high * 0.72, (t) => mix(tone, tint(tone, 1.35), t), { lift: high * 0.36, rough: 0.14 })
}
export function crown(s: Scene, x: number, y: number, r: number, tone: RGB) {
  s.pillar(x, y, r * 0.18, r * 0.9, rgb('#4a3422'))
  const blobs = [
    [0, 0, 1],
    [-0.55, 0.15, 0.62],
    [0.55, 0.05, 0.66],
    [0.05, -0.5, 0.6],
    [0.1, 0.5, 0.55],
  ] as const
  for (const [dx, dy, k] of blobs)
    s.dome(x + dx * r, y + dy * r, r * k, r * k * 0.95, (h) => mix(tint(tone, 0.72), tint(tone, 1.22), h / r), {
      lift: r * 0.75,
      lumps: 0.035,
    })
}
/** A flock, drawn over the land so that every sheep has legs and a woolly back. */
export function flock(c: Context, at: Place, list: XY[], k: number) {
  const face = '#33281f'
  const puffs = [
    [-0.048, -0.05, 0.036],
    [-0.018, -0.077, 0.041],
    [0.028, -0.075, 0.039],
    [0.05, -0.048, 0.034],
    [0.01, -0.042, 0.043],
    [-0.026, -0.04, 0.038],
  ] as const
  ;[...list]
    .sort((a, b) => a[1] - b[1])
    .forEach(([px, py], n) => {
      const [x, y] = at(px, py)
      const side = hash(n, Math.round(px * 100), 5) > 0.5 ? 1 : -1
      const oval = (dx: number, dy: number, rx: number, ry: number, color: string, turn = 0) => {
        c.beginPath()
        c.ellipse(x + dx * k * side, y + dy * k, rx * k, ry * k, turn * side, 0, TAU)
        c.fillStyle = color
        c.fill()
      }
      oval(0.025, 0.012, 0.09, 0.028, '#0a14045c')
      for (const dx of [-0.045, -0.018, 0.022, 0.05]) {
        c.beginPath()
        c.moveTo(x + dx * k * side, y - 0.035 * k)
        c.lineTo(x + dx * k * side, y + 0.012 * k)
        c.lineWidth = 0.017 * k
        c.strokeStyle = face
        c.stroke()
      }
      for (const [dx, dy, r] of puffs) oval(dx, dy + 0.006, r * 1.08, r, '#b9ad98')
      for (const [dx, dy, r] of puffs) oval(dx - 0.004, dy - 0.006, r * 0.9, r * 0.82, '#fbf7ec')
      oval(0.082, -0.068, 0.028, 0.038, face, 0.45)
      oval(0.062, -0.092, 0.022, 0.009, face, -0.5)
      oval(0.078, -0.104, 0.024, 0.017, '#fbf7ec')
      oval(0.09, -0.072, 0.006, 0.006, '#ffffff')
    })
}
function house(s: Scene, x: number, y: number, rx: number, ry: number, high: number, plaster: string, tiles: string) {
  const front = rgb(plaster)
  const wall = s.wall((px, z) => {
    const u = (px - x) / rx
    if (z < high * 0.62 && Math.abs(u) < 0.13) return [...rgb('#4a2f1c'), 0]
    if (z > high * 0.38 && z < high * 0.75 && Math.abs(Math.abs(u) - 0.55) < 0.14) return [...rgb('#3b2b20'), 0]
    if (Math.abs(Math.abs(u) - 0.94) < 0.06) return [...rgb('#6a4a30'), 0]
    return [...front, 0]
  })
  s.box(x, y, rx, ry, high, front, { wall })
  s.roof(x, y, rx * 1.14, ry * 1.16, high, ry * 0.95, rgb(tiles), wall)
}
export function rocks(s: Scene, list: [number, number, number][], tone = '#8d8a83') {
  for (const [x, y, r] of list) s.dome(x, y, r, r * 0.8, rgb(tone), { lumps: 0.03 })
}
export function smoke(c: Context, [x, y]: XY) {
  for (let i = 0; i < 5; i++) {
    const g = c.createRadialGradient(
      x + i * i * 0.007,
      y - i * 0.055,
      0,
      x + i * i * 0.007,
      y - i * 0.055,
      0.035 + i * 0.016,
    )
    g.addColorStop(0, '#e9e4dacc')
    g.addColorStop(1, '#e9e4da00')
    c.fillStyle = g
    c.fillRect(-1, -1, 2, 2)
  }
}
function sails(c: Context, [x, y]: XY, length: number) {
  const [cloth, wood] = ['#f4ecd8', '#5a3c22']
  for (let i = 0; i < 4; i++) {
    const a = 0.55 + (i * Math.PI) / 2
    const [dx, dy] = [Math.cos(a), Math.sin(a)]
    c.beginPath()
    c.moveTo(x + dx * 0.05, y + dy * 0.05)
    c.lineTo(x + dx * length, y + dy * length)
    c.lineTo(x + dx * length - dy * 0.075, y + dy * length + dx * 0.075)
    c.lineTo(x + dx * 0.07 - dy * 0.075, y + dy * 0.07 + dx * 0.075)
    c.closePath()
    c.fillStyle = cloth
    c.fill()
    c.strokeStyle = wood
    c.lineWidth = 0.012
    c.stroke()
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x + dx * length, y + dy * length)
    c.lineWidth = 0.022
    c.stroke()
  }
  c.beginPath()
  c.arc(x, y, 0.028, 0, TAU)
  c.fillStyle = wood
  c.fill()
}
/** A stack of cut logs with their ends to the front: three below, two on them, one on top. */
function logs(c: Context, [x, y]: XY, r: number) {
  const back: XY = [r * 1.5, -r * 1.35]
  const disc = (cx: number, cy: number, radius: number, color: string) => {
    c.beginPath()
    c.arc(cx, cy, radius, 0, TAU)
    c.fillStyle = color
    c.fill()
  }
  c.beginPath()
  c.ellipse(x + r, y + r * 0.9, r * 4, r * 1.2, 0, 0, TAU)
  c.fillStyle = '#0a14045c'
  c.fill()
  const stack = [
    [-2, 0],
    [0, 0],
    [2, 0],
    [-1, -1.7],
    [1, -1.7],
    [0, -3.4],
  ] as const
  for (const [dx, dy] of stack) {
    const [px, py] = [x + dx * r, y + dy * r]
    for (let t = 1; t >= 0; t -= 0.08) disc(px + back[0] * t, py + back[1] * t, r, t > 0.9 ? '#4a2c16' : '#8a5a30')
    disc(px, py, r, '#5a3618')
    disc(px, py, r * 0.8, '#edc98c')
    c.lineWidth = r * 0.12
    c.strokeStyle = '#b98a4e'
    for (const ring of [0.52, 0.24]) {
      c.beginPath()
      c.arc(px, py, r * ring, 0, TAU)
      c.stroke()
    }
  }
}
/** Bars of iron, stacked. */
function ingots(c: Context, [x, y]: XY, k: number) {
  const bar = (cx: number, cy: number) => {
    const face = (points: XY[], color: string) => {
      c.beginPath()
      points.forEach(([px, py]) => c.lineTo(cx + px * k, cy + py * k))
      c.closePath()
      c.fillStyle = color
      c.fill()
      c.lineWidth = 0.008 * k
      c.strokeStyle = '#1f2430'
      c.stroke()
    }
    const front: XY[] = [
      [-0.07, 0],
      [0.07, 0],
      [0.052, -0.045],
      [-0.052, -0.045],
    ]
    face(front, '#8b96ac')
    face(
      [
        [-0.052, -0.045],
        [0.052, -0.045],
        [0.074, -0.068],
        [-0.03, -0.068],
      ],
      '#dfe6f2',
    )
    face(
      [
        [0.07, 0],
        [0.092, -0.023],
        [0.074, -0.068],
        [0.052, -0.045],
      ],
      '#5d687e',
    )
  }
  c.beginPath()
  c.ellipse(x + 0.02 * k, y + 0.012 * k, 0.17 * k, 0.04 * k, 0, 0, TAU)
  c.fillStyle = '#0a14045c'
  c.fill()
  for (const [dx, dy] of [
    [-0.076, 0],
    [0.076, 0],
    [0, -0.05],
  ] as const)
    bar(x + dx * k, y + dy * k)
}
/** Heights of several rocky peaks, each [x, y, height, reach]. */
export function massif(x: number, y: number, peaks: [number, number, number, number][], seed: number) {
  const wx = x + (fbm(x * 5, y * 5, seed) - 0.5) * 0.14,
    wy = y + (fbm(x * 5, y * 5, seed + 3) - 0.5) * 0.14
  let height = 0
  for (const [px, py, high, reach] of peaks) {
    const d = Math.hypot(wx - px, wy - py) / reach
    if (d < 1) height = Math.max(height, high * Math.pow(1 - d, 1.15))
  }
  return height * (0.72 + ridged(x * 6, y * 6, seed) * 0.5)
}

// ---- The landscapes ----
export const LANDSCAPES: Record<Exclude<Ground, 'desert'>, (s: Scene, bare: boolean) => Extra> = {
  // A clearing where the wood is cut.
  forest(s, bare) {
    const clearing = (x: number, y: number) =>
      Math.hypot(x / 0.6, (y - 0.24) / 0.52) + (fbm(x * 6, y * 6, 3) - 0.5) * 0.3
    s.land((x, y) => {
      const floor = mix(rgb('#33481f'), rgb('#557032'), fbm(x * 12, y * 12, 5))
      const earth = tint(
        mix(rgb('#8a6a3c'), rgb('#b9975a'), fbm(x * 7, y * 7, 8)),
        0.92 + noise(x * 70, y * 70, 1) * 0.16,
      )
      const edge = smooth(0.82, 1.05, clearing(x, y))
      return [fbm(x * 3, y * 3, s.seed) * 0.04, mix(earth, floor, edge)]
    })
    if (bare) return {}
    const greens = palette(['#2f6b35', '#3f7d3a', '#27593a', '#4c7f38'])
    const free = (x: number, y: number) => clearing(x, y) > 1 && Math.hypot(x + 0.06, y + 0.4) > 0.22
    for (const [x, y] of grid(s, 0.19, 0.09, free))
      pine(s, x, y, between(s, 0.095, 0.13), between(s, 0.26, 0.4), pick(s, greens))
    // The cabin of the woodcutters, built of logs.
    const planks = s.wall((px, z) => {
      const u = (px + 0.06) / 0.14
      if (z < 0.08 && Math.abs(u) < 0.17) return [...rgb('#2a180c'), 0]
      if (z > 0.045 && z < 0.085 && Math.abs(Math.abs(u) - 0.58) < 0.14) return [...rgb('#ffd27a'), 0.6]
      return [...tint(rgb('#a8713c'), Math.sin(z * 260) > 0.2 ? 1 : 0.62), 0]
    })
    s.box(-0.06, -0.38, 0.14, 0.085, 0.12, rgb('#a8713c'), { wall: planks })
    s.roof(-0.06, -0.38, 0.17, 0.11, 0.12, 0.11, rgb('#6e4326'), planks)
    const stumps: XY[] = [
      [-0.38, -0.06],
      [0.36, -0.1],
      [0.46, 0.06],
    ]
    for (const [x, y] of stumps) {
      s.pillar(x, y, 0.045, 0.05, rgb('#d9ad6c'), { wall: planks })
      s.pillar(x, y, 0.018, 0.056, rgb('#b98a4e'))
    }
    return {
      over: (c, at) => {
        logs(c, at(-0.4, 0.34), 0.052)
        logs(c, at(0.38, 0.36), 0.046)
        logs(c, at(-0.04, 0.66), 0.036)
        smoke(c, at(-0.0, -0.4, 0.24))
      },
    }
  },
  pasture(s, bare) {
    const pond: XY = s.seed % 2 ? [0.44, -0.04] : [-0.4, 0.48]
    s.land((x, y) => {
      const wet = Math.hypot((x - pond[0]) * 0.85, y - pond[1]) + (fbm(x * 9, y * 9, 2) - 0.5) * 0.1
      if (wet < 0.14) return [-0.01, mix(rgb('#2e7f9e'), rgb('#7fc4cf'), wet * 5 + noise(x * 30, y * 60, 9) * 0.3)]
      const height = fbm(x * 2.4, y * 2.4, s.seed) * 0.13
      let color = mix(rgb('#6f9f38'), rgb('#b7d05c'), fbm(x * 5, y * 5, s.seed + 4) * 1.5 - 0.25)
      color = tint(color, 0.92 + noise(x * 70, y * 70, 1) * 0.16)
      if (hash(Math.floor(x * 60), Math.floor(y * 60), 3) > 0.988) color = rgb('#fdf3c0')
      if (wet < 0.18) color = rgb('#c9b77c')
      return [height, color]
    })
    if (bare) return {}
    house(s, s.seed % 2 ? -0.28 : 0.26, -0.42, 0.13, 0.085, 0.13, '#d9c9a4', '#a83a2a')
    const wood = rgb('#8a6236')
    const fence: XY[] = [
      [-0.74, -0.06],
      [-0.4, -0.16],
      [-0.06, -0.14],
      [0.3, -0.24],
      [0.72, -0.18],
    ]
    fence.slice(1).forEach((b, i) => {
      const a = fence[i] ?? b
      s.line(a, b, 0.008, s.ground(...a) + 0.045, wood)
      for (let t = 0; t <= 1; t += 0.25) s.pillar(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.016, 0.08, wood)
    })
    for (const [x, y] of [
      [-0.52, -0.34],
      [-0.3, -0.6],
      [0.52, -0.38],
      [0.58, -0.28],
    ] as XY[])
      crown(s, x, y, 0.07, rgb('#4f8a36'))
    const sheep: XY[] = [
      [-0.46, 0.13],
      [-0.34, 0.34],
      [0.46, 0.24],
      [0.34, 0.48],
      [0.04, -0.24],
      [-0.14, 0.62],
      [0.16, 0.68],
      [-0.22, -0.32],
    ]
    const dry = sheep.filter(([x, y]) => Math.hypot(x - pond[0], y - pond[1]) > 0.2)
    return { over: (c, at) => flock(c, at, dry, 1.3) }
  },
  fields(s, bare) {
    const tones = palette(['#e7b93c', '#d79a2c', '#f2cd5a', '#c8892a', '#a8a63c'])
    const fields = grid(s, 0.5, 0.3).map((at) => ({ at, angle: s.chance() * Math.PI, tone: pick(s, tones) }))
    s.land((x, y) => {
      let best = 9,
        second = 9,
        angle = 0,
        tone = rgb('#e7b93c')
      for (const field of fields) {
        const d = Math.hypot(x - field.at[0], y - field.at[1])
        if (d < best) [second, best, angle, tone] = [best, d, field.angle, field.tone]
        else if (d < second) second = d
      }
      if (second - best < 0.022) return [0.03 + noise(x * 60, y * 60, 8) * 0.02, rgb('#5d7a30')]
      const row = Math.sin((x * Math.cos(angle) + y * Math.sin(angle)) * 105)
      return [0.018 + row * 0.01, tint(tone, 0.9 + row * 0.16 + noise(x * 80, y * 80, 2) * 0.12)]
    })
    if (bare) return {}
    const left = s.seed % 2 === 0
    const [mx, my]: XY = [left ? 0.3 : -0.3, -0.34]
    const white = s.wall((px, z) =>
      z < 0.08 && Math.abs(px - mx) < 0.025
        ? [...rgb('#4a2f1c'), 0]
        : [...tint(rgb('#e8dcc0'), 1 - Math.abs(px - mx) * 2), 0],
    )
    s.pillar(mx, my, 0.095, 0.25, rgb('#e8dcc0'), { wall: white })
    s.cone(mx, my, 0.12, 0.13, rgb('#8c3a26'), { lift: 0.25, wall: white })
    house(s, left ? -0.34 : 0.36, -0.3, 0.12, 0.08, 0.11, '#eadfc4', '#b8472d')
    for (const [x, y] of [
      [-0.48, 0.2],
      [-0.4, 0.34],
      [0.48, 0.2],
      [0.16, 0.62],
      [-0.14, -0.28],
    ] as XY[]) {
      s.pillar(x, y, 0.06, 0.05, rgb('#e0b94e'))
      s.dome(x, y, 0.06, 0.07, rgb('#f0d06a'), { lift: 0.05, lumps: 0.015 })
    }
    return { over: (c, at) => sails(c, at(mx, my + 0.07, 0.27), 0.23) }
  },
  hills(s, bare) {
    const mounds = [
      [0, -0.3, 0.38, 0.42],
      [-0.48, -0.04, 0.26, 0.32],
      [0.48, -0.06, 0.28, 0.32],
    ] as const
    const strata = palette(['#c9652f', '#a84722', '#dc8145', '#963b20', '#e39a5c', '#b8552a'])
    s.land((x, y) => {
      let height = 0
      for (const [px, py, high, reach] of bare ? [] : mounds) {
        const d = Math.hypot(x - px, y - py) / reach + (fbm(x * 6, y * 6, s.seed) - 0.5) * 0.35
        if (d < 1) height = Math.max(height, high * (1 - d * d))
      }
      const dust = noise(x * 45, y * 45, 4) * 0.16 + 0.92
      if (height < 0.02)
        return [fbm(x * 8, y * 8, 2) * 0.02, tint(mix(rgb('#b96b3e'), rgb('#d19160'), fbm(x * 7, y * 7, 6)), dust)]
      const step = 0.072
      const level = Math.floor(height / step)
      const terrace = (level + smooth(0.68, 1, height / step - level)) * step
      return [terrace, tint(strata[level % strata.length] ?? rgb('#c9652f'), dust)]
    })
    if (bare) return {}
    const brick = s.wall((px, z) => {
      const row = Math.floor(z / 0.022)
      const seam = z / 0.022 - row < 0.22 || (((px / 0.05 + (row % 2) * 0.5) % 1) + 1) % 1 < 0.12
      return [...rgb(seam ? '#e8b48a' : '#a83a1e'), 0]
    })
    for (const [x, y] of [
      [-0.47, 0.3],
      [0.45, 0.34],
    ] as XY[])
      for (const [dx, dy, high] of [
        [-0.065, 0, 0.09],
        [0.065, 0, 0.045],
        [-0.01, 0.1, 0.045],
      ] as const)
        s.box(x + dx, y + dy, 0.058, 0.035, high, rgb('#d5643a'), { wall: brick })
    // The kiln.
    s.dome(0.06, 0.66, 0.1, 0.09, rgb('#b05028'), { lumps: 0.01 })
    s.pillar(0.06, 0.66, 0.032, 0.19, rgb('#8a3a1e'), { wall: brick })
    rocks(
      s,
      [
        [-0.24, 0.55, 0.035],
        [0.28, 0.58, 0.035],
        [-0.55, 0.12, 0.035],
      ],
      '#b7653c',
    )
    return { over: (c, at) => smoke(c, at(0.06, 0.66, 0.22)) }
  },
  // The iron mountain, with its mine.
  mountains(s, bare) {
    const peaks: [number, number, number, number][] = bare
      ? []
      : [
          [-0.14, -0.36, 0.55, 0.43],
          [0.42, -0.28, 0.37, 0.31],
          [-0.52, 0.02, 0.23, 0.23],
          [0.5, 0.12, 0.15, 0.18],
        ]
    s.land((x, y) => {
      const height = massif(x, y, peaks, s.seed)
      const grain = 0.86 + noise(x * 60, y * 60, 3) * 0.28
      const rock = mix(rgb('#434a5c'), rgb('#8f93a0'), fbm(x * 9, y * 16, s.seed + 2) * 1.8 - 0.4)
      const ground = mix(rgb('#77705c'), rgb('#9a927a'), fbm(x * 8, y * 8, 1))
      let color = mix(ground, rock, smooth(0.012, 0.07, height))
      color = mix(color, rgb('#f7faff'), smooth(0.3, 0.36, height + (fbm(x * 14, y * 14, 5) - 0.5) * 0.18))
      return [height + fbm(x * 12, y * 12, 7) * 0.018, tint(color, grain)]
    })
    if (bare) return {}
    const [mx, my]: XY = [0.42, 0.3]
    const mine = s.wall((px, z) => {
      const u = (px - mx) / 0.1
      if (z < 0.115 && Math.abs(u) < 0.62) return [...rgb('#120c08'), 0]
      if (z < 0.14 && Math.abs(u) < 0.9) return [...rgb('#a8743e'), 0]
      return [...tint(rgb('#6d7080'), 0.8 + hash(Math.floor(px * 30), Math.floor(z * 34), 2) * 0.35), 0]
    })
    s.box(mx, my, 0.12, 0.05, 0.16, rgb('#777a88'), { wall: mine })
    // The rails run out of the mine to the front.
    for (let t = 0; t <= 1; t += 0.14)
      s.line(
        [mx - 0.09 - t * 0.36, my + 0.07 + t * 0.3],
        [mx + 0.03 - t * 0.36, my + 0.1 + t * 0.3],
        0.012,
        0.008,
        rgb('#5a3c22'),
      )
    for (const side of [-0.035, 0.035])
      s.line([mx + side, my + 0.06], [mx - 0.37 + side, my + 0.4], 0.009, 0.016, rgb('#c3c8d4'))
    for (const [x, y] of grid(s, 0.15, 0.08, (x, y) => y > 0.36 && x < -0.36))
      pine(s, x, y, 0.055, between(s, 0.11, 0.16), rgb('#2f5c3e'))
    rocks(s, [
      [-0.36, 0.44, 0.04],
      [-0.56, 0.3, 0.05],
    ])
    return {
      over: (c, at) => {
        ingots(c, at(-0.4, 0.3), 1.15)
        // The cart with ore on the rails.
        const [x, y] = at(0.12, 0.6)
        const disc = (cx: number, cy: number, r: number, color: string) => {
          c.beginPath()
          c.arc(cx, cy, r, 0, TAU)
          c.fillStyle = color
          c.fill()
        }
        disc(x + 0.02, y + 0.005, 0.085, '#0a140440')
        for (const [dx, dy, r] of [
          [-0.045, -0.105, 0.032],
          [0.005, -0.125, 0.04],
          [0.05, -0.105, 0.03],
        ] as const) {
          disc(x + dx, y + dy, r, '#6d7890')
          disc(x + dx - r * 0.3, y + dy - r * 0.3, r * 0.4, '#dfe8f8')
        }
        c.beginPath()
        for (const [px, py] of [
          [-0.095, -0.1],
          [0.095, -0.1],
          [0.068, -0.022],
          [-0.068, -0.022],
        ] as const)
          c.lineTo(x + px, y + py)
        c.closePath()
        c.fillStyle = '#8a5a30'
        c.fill()
        c.lineWidth = 0.014
        c.strokeStyle = '#2a1a0c'
        c.stroke()
        for (const dx of [-0.045, 0.045]) {
          disc(x + dx, y - 0.012, 0.03, '#23232c')
          disc(x + dx, y - 0.012, 0.011, '#b8bccb')
        }
      },
    }
  },
  gold(s, bare) {
    const peaks: [number, number, number, number][] = [
      [0, -0.28, 0.42, 0.42],
      [-0.5, 0.06, 0.24, 0.3],
      [0.5, 0.06, 0.26, 0.3],
    ]
    s.land((x, y) => {
      const height = massif(x, y, bare ? [] : peaks, s.seed)
      const vein = Math.abs(fbm(x * 5, y * 7, s.seed + 9) - 0.5) < 0.022
      const rock = mix(rgb('#4d3a2c'), rgb('#7d6148'), fbm(x * 10, y * 14, 2))
      return [height, vein ? rgb('#ffcd3c') : tint(rock, 0.9 + noise(x * 60, y * 60, 3) * 0.2), vein ? 0.45 : 0]
    })
    if (bare) return { bloom: 0.5 }
    const dark = s.wall((px, z) =>
      z < 0.13 - Math.pow(px * 9, 2) * 0.04 && Math.abs(px) < 0.085 ? [...rgb('#160d06'), 0] : [...rgb('#5a4030'), 0],
    )
    s.box(0, -0.16, 0.13, 0.06, 0.17, rgb('#8a6438'), { wall: dark })
    s.box(0, -0.14, 0.15, 0.04, 0.19, rgb('#a47a44'), { base: s.ground(0, -0.16) - 0.02 })
    for (const [x, y] of [
      [-0.46, 0.3],
      [0.46, 0.3],
      [-0.1, 0.62],
      [0.18, 0.58],
      [-0.34, -0.02],
    ] as XY[])
      for (let i = 0; i < 6; i++)
        s.cone(
          x + between(s, -0.08, 0.08),
          y + between(s, -0.05, 0.05),
          between(s, 0.03, 0.055),
          between(s, 0.04, 0.08),
          rgb('#ffc726'),
          { rough: 0.3, glow: 0.3 },
        )
    return { bloom: 0.5 }
  },
  // Clouds over land that nobody has seen, and a compass that leads there.
  uncharted(s, bare) {
    s.land((x, y) => {
      const a = fbm(x * 3 + fbm(x * 4, y * 4, 3), y * 3, s.seed, 5)
      return [a * 0.03, mix(rgb('#1f3f63'), rgb('#3f6e94'), a * 2 - 0.5)]
    })
    if (!bare) {
      // A rock and some trees show through.
      s.cone(-0.44, -0.3, 0.17, 0.3, rgb('#7c7f8e'), { rough: 0.25 })
      s.cone(-0.44, -0.3, 0.07, 0.12, rgb('#f4f7ff'), { lift: 0.18, rough: 0.2 })
      for (const [x, y] of [
        [0.44, 0.34],
        [0.52, 0.26],
        [0.36, 0.42],
        [0.48, 0.42],
      ] as XY[])
        pine(s, x, y, 0.06, between(s, 0.14, 0.2), rgb('#2f6b45'))
      for (const [x, y] of grid(s, 0.2, 0.12, (x, y) => Math.hypot(x, y) > 0.5)) {
        if (Math.hypot(x + 0.44, y + 0.3) < 0.2 || Math.hypot(x - 0.44, y - 0.36) < 0.2) continue
        const tone = mix(rgb('#b9c8de'), rgb('#f2f6fd'), s.chance())
        s.dome(x, y, between(s, 0.11, 0.17), between(s, 0.08, 0.13), () => tone, { lumps: 0.035 })
      }
    }
    return {
      over: (c) => {
        const star = (reach: number, waist: number, turn: number, light: string, dark: string) => {
          for (let i = 0; i < 4; i++) {
            const a = turn + (i * Math.PI) / 2
            for (const [side, color] of [
              [-1, light],
              [1, dark],
            ] as const) {
              c.beginPath()
              c.moveTo(0, 0)
              c.lineTo(Math.cos(a) * reach, Math.sin(a) * reach)
              c.lineTo(Math.cos(a + (side * Math.PI) / 4) * waist, Math.sin(a + (side * Math.PI) / 4) * waist)
              c.closePath()
              c.fillStyle = color
              c.fill()
            }
          }
        }
        star(0.48, 0.24, Math.PI / 4, '#d9b264', '#9a7a32')
        star(0.6, 0.27, -Math.PI / 2, '#f6dd98', '#b8913e')
        c.beginPath()
        c.arc(0, 0, 0.3, 0, TAU)
        c.fillStyle = '#16304c'
        c.fill()
        c.lineWidth = 0.028
        c.strokeStyle = '#e8c878'
        c.stroke()
        // On the flat board a "?" stands in the middle. The 3D board has none: there the compass has its needle.
        if (!bare) return
        for (const [reach, color] of [
          [-0.25, '#d0432e'],
          [0.25, '#f4ecd8'],
        ] as const) {
          c.beginPath()
          c.moveTo(-0.075, 0)
          c.lineTo(0, reach)
          c.lineTo(0.075, 0)
          c.closePath()
          c.fillStyle = color
          c.fill()
        }
        c.beginPath()
        c.arc(0, 0, 0.045, 0, TAU)
        c.fillStyle = '#e8c878'
        c.fill()
      },
    }
  },
}
/** Where a point of the land at a height appears. */
export const placeOn =
  (s: Scene): Place =>
  (x, y, z = 0) => [x, y - (s.ground(x, y) + z) * LIFT]
