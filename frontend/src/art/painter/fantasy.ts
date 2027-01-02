// What stands on each landscape of the Fantasy style: a world of old stones, towers and dragons, in daylight.
// With `bare`, only the land itself is painted: the 3D board puts its own models on it.
// The Number marker lies over x -0.28..0.28, y -0.09..0.47. The Wasteland has one colour, so it is not here.
import { type Ground } from '../basics'
import { fbm, hash, mix, noise, rgb, ridged, smooth, tint, type RGB } from './colors'
import {
  between,
  crown,
  flock,
  grid,
  massif,
  palette,
  pick,
  pine,
  rocks,
  smoke,
  type Context,
  type Extra,
} from './miniature'
import { type Scene } from './scene'

const TAU = Math.PI * 2
type XY = [number, number]

/** Light that a fire, a crystal or a rune throws around it. */
function aura(c: Context, [x, y]: XY, radius: number, color: string, strength = 'aa') {
  const g = c.createRadialGradient(x, y, 0, x, y, radius)
  // By day, magic and fire only tint what is around them.
  g.addColorStop(
    0,
    color +
      Math.round(parseInt(strength, 16) * 0.5)
        .toString(16)
        .padStart(2, '0'),
  )
  g.addColorStop(1, color + '00')
  c.save()
  c.globalCompositeOperation = 'lighter'
  c.fillStyle = g
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  c.restore()
}
/** Small lights in the air: fireflies, sparks, magic. */
function motes(c: Context, s: Scene, count: number, color: string, from: XY, to: XY) {
  for (let i = 0; i < count; i++) {
    const at: XY = [between(s, from[0], to[0]), between(s, from[1], to[1])]
    aura(c, at, between(s, 0.025, 0.05), color, 'cc')
    c.beginPath()
    c.arc(at[0], at[1], 0.006, 0, TAU)
    c.fillStyle = '#fffbe8'
    c.fill()
  }
}
function mist(c: Context, s: Scene, color: string, count = 7) {
  for (let i = 0; i < count; i++) {
    const [x, y] = [between(s, -0.7, 0.7), between(s, -0.6, 0.7)]
    c.save()
    c.translate(x, y)
    c.scale(1, 0.28)
    const g = c.createRadialGradient(0, 0, 0, 0, 0, between(s, 0.22, 0.4))
    g.addColorStop(0, color + '3a')
    g.addColorStop(1, color + '00')
    c.fillStyle = g
    c.fillRect(-1, -1, 2, 2)
    c.restore()
  }
}

/** A standing stone, a little leaning, with a rune that glows on some. */
function menhir(s: Scene, x: number, y: number, w: number, high: number, rune: boolean) {
  const stone = rgb('#b9b6b2')
  const front = s.wall((px, z) => {
    const u = (px - x) / w
    const mark = rune && Math.abs(z - high * 0.55) < high * 0.22 && Math.abs(u - Math.sin(z * 90) * 0.3) < 0.18
    if (mark) return [...rgb('#7df3ff'), 0.95]
    return [...tint(stone, 0.86 + noise(px * 60, z * 60, 4) * 0.3), 0]
  })
  s.box(x, y, w, w * 0.6, high, stone, { wall: front })
  s.dome(x, y, w * 0.9, w * 0.5, tint(stone, 1.15), { lift: high })
}
/** A wall of cut stone, also for towers. */
function masonry(s: Scene, tone: string, size = 0.028) {
  const stone = rgb(tone)
  return s.wall((px, z) => {
    const row = Math.floor(z / size)
    const seam = z / size - row < 0.18 || (((px / (size * 2) + (row % 2) * 0.5) % 1) + 1) % 1 < 0.08
    return [...tint(stone, seam ? 0.55 : 0.85 + hash(Math.floor(px / (size * 2) + (row % 2) * 0.5), row, 7) * 0.35), 0]
  })
}

export const FANTASY: Record<Exclude<Ground, 'desert'>, (s: Scene, bare: boolean) => Extra> = {
  // An elder wood with one giant tree, and mushrooms that shine.
  forest(s, bare) {
    s.land((x, y) => {
      const moss = mix(rgb('#3f6e34'), rgb('#8cb44e'), fbm(x * 7, y * 7, s.seed) * 1.6 - 0.3)
      const root = Math.abs(fbm(x * 4, y * 4, s.seed + 5) - 0.5) < 0.018
      return [
        fbm(x * 3, y * 3, s.seed) * 0.06,
        root ? rgb('#8a6a44') : tint(moss, 0.9 + noise(x * 70, y * 70, 2) * 0.25),
      ]
    })
    const shrooms: XY[] = [
      [-0.5, 0.34],
      [-0.42, 0.42],
      [0.46, 0.38],
      [0.52, 0.28],
      [0.08, 0.64],
      [-0.12, 0.6],
    ]
    if (!bare) {
      const greens = palette(['#2f7450', '#3f8a48', '#2a6a5c', '#55903e'])
      for (const [x, y] of grid(
        s,
        0.2,
        0.11,
        (x, y) => Math.hypot(x, y + 0.42) > 0.3 && !(Math.abs(x) < 0.34 && y > -0.1),
      ))
        pine(s, x, y, between(s, 0.085, 0.12), between(s, 0.22, 0.34), pick(s, greens))
      // The old tree: a thick trunk with roots, and a wide crown.
      const bark = rgb('#86603c')
      for (const [dx, dy] of [
        [-0.17, 0.1],
        [0.18, 0.08],
        [-0.08, 0.14],
        [0.09, 0.13],
      ] as XY[])
        s.line([0, -0.34], [dx, -0.34 + dy], 0.028, 0.02, bark)
      s.pillar(0, -0.36, 0.075, 0.28, bark)
      for (const [dx, dy, r] of [
        [0, 0, 0.2],
        [-0.17, 0.04, 0.13],
        [0.18, 0.02, 0.14],
        [0.03, -0.16, 0.13],
      ] as const)
        crown(s, dx, -0.42 + dy, r, rgb('#78b444'))
    }
    if (!bare)
      for (const [x, y] of shrooms) {
        s.pillar(x, y, 0.012, 0.04, rgb('#cfd8c8'))
        s.dome(x, y, 0.034, 0.03, () => rgb('#d8452f'), { lift: 0.04 })
      }
    return {
      over: (c) => mist(c, s, '#eafff0', 3),
    }
  },
  // Highland pasture with a circle of standing stones.
  pasture(s, bare) {
    s.land((x, y) => {
      const grass = mix(rgb('#6f9c38'), rgb('#c4d65e'), fbm(x * 4, y * 4, s.seed) * 1.5 - 0.25)
      const heather = fbm(x * 9, y * 9, s.seed + 3) > 0.66 && noise(x * 60, y * 60, 5) > 0.5
      const inner = Math.hypot(x, (y + 0.32) * 1.5) < 0.25
      const color = heather ? rgb('#b478bc') : inner ? rgb('#c0ac78') : grass
      return [fbm(x * 2.2, y * 2.2, s.seed) * 0.12, tint(color, 0.9 + noise(x * 75, y * 75, 1) * 0.22)]
    })
    if (!bare) {
      const ring = [3.35, 3.9, 4.45, 5.0, 5.55, 6.07]
      ring.forEach((a, i) =>
        menhir(s, Math.cos(a) * 0.3, -0.28 + Math.sin(a) * 0.19, 0.046, 0.15 + (i % 3) * 0.035, true),
      )
      s.box(0, -0.29, 0.085, 0.05, 0.05, rgb('#c8c4c0'))
    }
    if (!bare)
      rocks(s, [
        [-0.56, 0.18, 0.045],
        [0.57, 0.14, 0.035],
      ])
    const sheep: XY[] = [
      [-0.47, 0.06],
      [-0.4, 0.34],
      [0.44, 0.1],
      [0.4, 0.38],
      [-0.1, 0.62],
      [0.17, 0.66],
    ]
    return {
      over: (c, at) => {
        mist(c, s, '#e8d8b0', 3)
        if (bare) return
        aura(c, at(0, -0.29, 0.1), 0.22, '#57e6ff', '77')
        flock(c, at, sheep, 1.25)
        motes(c, s, 7, '#7df3ff', [-0.25, -0.52], [0.25, -0.22])
      },
    }
  },
  // Wheat at sunset, a broken watchtower and a farm with a light in the window.
  fields(s, bare) {
    const tones = palette(['#f2c444', '#e2a434', '#fada6a', '#d09432'])
    const plots = grid(s, 0.5, 0.3).map((at) => ({ at, angle: s.chance() * Math.PI, tone: pick(s, tones) }))
    s.land((x, y) => {
      let best = 9,
        second = 9,
        angle = 0,
        tone: RGB = rgb('#f2c444')
      for (const plot of plots) {
        const d = Math.hypot(x - plot.at[0], y - plot.at[1])
        if (d < best) [second, best, angle, tone] = [best, d, plot.angle, plot.tone]
        else if (d < second) second = d
      }
      const path = Math.abs(x - Math.sin(y * 4) * 0.08 + 0.02) < 0.035
      if (path || second - best < 0.026) return [0.01, tint(rgb('#a8845a'), 0.85 + noise(x * 60, y * 60, 8) * 0.3)]
      const row = Math.sin((x * Math.cos(angle) + y * Math.sin(angle)) * 100)
      return [0.022 + row * 0.012, tint(tone, 0.86 + row * 0.22 + noise(x * 80, y * 80, 2) * 0.16)]
    })
    const lanterns: XY[] = [
      [-0.4, 0.22],
      [0.42, 0.3],
    ]
    if (!bare) {
      // The tower: round, and broken at the top.
      const stone = masonry(s, '#c9bda8')
      s.pillar(0.2, -0.3, 0.1, 0.28, rgb('#d6ccb8'), { wall: stone })
      for (const a of [2.6, 3.4, 4.2, 5.2]) {
        const [x, y] = [0.2 + Math.cos(a) * 0.076, -0.3 + Math.sin(a) * 0.076]
        s.box(x, y, 0.028, 0.028, 0.31 + (a % 1) * 0.08, rgb('#d6ccb8'), { wall: stone })
      }
      const house = s.wall((px, z) => {
        const u = (px + 0.3) / 0.12
        if (z > 0.035 && z < 0.085 && Math.abs(Math.abs(u) - 0.5) < 0.17) return [...rgb('#4a6a86'), 0]
        return [...tint(rgb('#c8a878'), Math.abs(Math.abs(u) - 0.95) < 0.07 ? 0.5 : 1), 0]
      })
      s.box(-0.3, -0.32, 0.12, 0.085, 0.12, rgb('#c8a878'), { wall: house })
      s.roof(-0.3, -0.32, 0.14, 0.1, 0.12, 0.11, rgb('#b03c2c'), house)
      for (const [x, y] of lanterns) {
        s.pillar(x, y, 0.012, 0.11, rgb('#3a2a18'))
        s.dome(x, y, 0.024, 0.03, () => rgb('#ffe4a0'), { lift: 0.11 })
      }
      for (const [x, y] of [
        [-0.52, 0.02],
        [0.5, 0.02],
        [-0.16, 0.64],
        [0.18, 0.6],
      ] as XY[]) {
        s.cone(x, y, 0.065, 0.13, rgb('#d9ac48'), { rough: 0.16 })
      }
    }
    return {
      over: (c, at) => {
        if (bare) return
        smoke(c, at(-0.22, -0.34, 0.27))
      },
    }
  },
  // Red clay cliffs, an old arch and a kiln with its fire.
  hills(s, bare) {
    const strata = palette(['#d46a3a', '#b04a2c', '#ea8c50', '#9c3e28', '#da7642'])
    const mounds = [
      [-0.38, -0.34, 0.36, 0.36],
      [0.44, -0.22, 0.3, 0.32],
      [0.08, -0.52, 0.28, 0.3],
    ] as const
    s.land((x, y) => {
      let height = 0
      if (!bare)
        for (const [px, py, high, reach] of mounds) {
          const d = Math.hypot(x - px, y - py) / reach + (fbm(x * 6, y * 6, s.seed) - 0.5) * 0.4
          if (d < 1) height = Math.max(height, high * (1 - d * d))
        }
      const dust = noise(x * 45, y * 45, 4) * 0.22 + 0.88
      if (height < 0.02) {
        const crack = Math.abs(fbm(x * 8, y * 8, 2) - 0.5) < 0.016
        const clay = mix(rgb('#b8683e'), rgb('#e0a070'), fbm(x * 5, y * 5, 6) * 1.6 - 0.3)
        return [fbm(x * 8, y * 8, 2) * 0.02, tint(crack ? rgb('#8a4428') : clay, dust)]
      }
      const step = 0.065
      const level = Math.floor(height / step)
      const terrace = (level + smooth(0.75, 1, height / step - level)) * step
      return [terrace, tint(strata[level % strata.length] ?? rgb('#d46a3a'), dust)]
    })
    const brick = masonry(s, '#b04a2a', 0.022)
    const kiln: XY = [0.44, 0.34]
    if (!bare) {
      const stone = masonry(s, '#a99884')
      for (const [x, y, high] of [
        [-0.48, 0.14, 0.26],
        [-0.34, 0.2, 0.14],
      ] as const) {
        s.pillar(x, y, 0.038, high, rgb('#c8b8a0'), { wall: stone })
        s.box(x, y, 0.052, 0.04, high + 0.025, rgb('#d8c8b0'), { base: s.ground(x, y) + high - 0.012, wall: stone })
      }
      s.line([-0.44, 0.34], [-0.28, 0.4], 0.03, 0.02, rgb('#b5a590'))
      const fire = s.wall((px, z) => {
        const u = (px - kiln[0]) / 0.06
        if (z < 0.08 - u * u * 0.03 && Math.abs(u) < 0.8) return [...rgb('#ff8a1e'), 1]
        return [...tint(rgb('#8a4a34'), 0.8 + noise(px * 60, z * 60, 3) * 0.4), 0]
      })
      s.box(kiln[0], kiln[1], 0.085, 0.07, 0.1, rgb('#8a4a34'), { wall: fire })
      s.dome(kiln[0], kiln[1], 0.085, 0.07, rgb('#9c5238'), { lift: 0.1 })
      s.pillar(kiln[0] + 0.03, kiln[1] - 0.03, 0.025, 0.24, rgb('#6a3426'), { wall: brick })
      for (const [x, y] of [
        [-0.2, 0.62],
        [0.16, 0.64],
      ] as XY[])
        for (const [dx, dy, high] of [
          [-0.06, 0, 0.08],
          [0.06, 0, 0.045],
        ] as const)
          s.box(x + dx, y + dy, 0.052, 0.032, high, rgb('#c4572e'), { wall: brick })
    }
    if (!bare)
      rocks(
        s,
        [
          [-0.56, -0.02, 0.04],
          [0.56, 0.06, 0.035],
          [-0.02, 0.6, 0.025],
        ],
        '#8a4630',
      )
    return {
      over: (c, at) => {
        if (bare) return
        aura(c, at(kiln[0], kiln[1] + 0.07, 0.04), 0.22, '#ff7a1a', '99')
        smoke(c, at(kiln[0] + 0.03, kiln[1] - 0.03, 0.27))
      },
    }
  },
  // Jagged peaks with a gate cut into the rock, and blue crystals.
  mountains(s, bare) {
    const peaks: [number, number, number, number][] = bare
      ? []
      : [
          [0, -0.4, 0.66, 0.46],
          [-0.46, -0.06, 0.48, 0.34],
          [0.47, -0.04, 0.5, 0.34],
        ]
    s.land((x, y) => {
      const height = massif(x, y, peaks, s.seed) * (0.85 + ridged(x * 9, y * 9, s.seed) * 0.25)
      const grain = 0.86 + noise(x * 60, y * 60, 3) * 0.28
      const rock = mix(rgb('#646a82'), rgb('#bab4be'), fbm(x * 10, y * 18, s.seed + 2) * 1.7 - 0.35)
      const ground = mix(rgb('#6e7c52'), rgb('#aca884'), fbm(x * 8, y * 8, 1))
      let color = mix(ground, rock, smooth(0.015, 0.08, height))
      color = mix(color, rgb('#fbfdff'), smooth(0.33, 0.4, height + (fbm(x * 14, y * 14, 5) - 0.5) * 0.18))
      return [height + fbm(x * 12, y * 12, 7) * 0.02, tint(color, grain)]
    })
    const crystals: XY[] = [
      [-0.46, 0.36],
      [0.48, 0.34],
      [0.04, 0.63],
    ]
    const gate: XY = [0, -0.16]
    if (!bare) {
      const front = s.wall((px, z) => {
        const u = (px - gate[0]) / 0.1
        const arch = z < 0.17 - u * u * 0.05
        if (arch && Math.abs(u) < 0.58) return [...mix(rgb('#ffd06a'), rgb('#a63a10'), z * 7), 1]
        if (z < 0.2 - u * u * 0.04 && Math.abs(u) < 0.8) return [...rgb('#1c1a22'), 0]
        return [...tint(rgb('#8d8794'), 0.8 + hash(Math.floor(px * 28), Math.floor(z * 36), 2) * 0.4), 0]
      })
      s.box(gate[0], gate[1], 0.125, 0.05, 0.23, rgb('#8d8794'), { wall: front })
      for (const dx of [-0.17, 0.17]) {
        s.pillar(gate[0] + dx, gate[1] + 0.06, 0.028, 0.09, rgb('#4a4452'))
        s.cone(gate[0] + dx, gate[1] + 0.06, 0.026, 0.07, () => rgb('#ffb23a'), { lift: 0.09, glow: 1 })
      }
      for (const [x, y] of crystals)
        for (const [dx, dy, high] of [
          [0, 0, 0.17],
          [-0.05, 0.02, 0.09],
          [0.05, 0.015, 0.11],
        ] as const)
          s.cone(x + dx, y + dy, 0.032, high, (t) => mix(rgb('#1d6fd0'), rgb('#bdf6ff'), t), { glow: 0.75 })
    }
    if (!bare)
      rocks(s, [
        [-0.24, 0.6, 0.045],
        [0.27, 0.58, 0.05],
      ])
    return {
      over: (c, at) => {
        mist(c, s, '#f2f6ff', 3)
        if (bare) return
        aura(c, at(gate[0], gate[1] + 0.05, 0.07), 0.2, '#ff8a2a', '88')
        for (const dx of [-0.17, 0.17]) aura(c, at(gate[0] + dx, gate[1] + 0.06, 0.15), 0.11, '#ffa42a', '99')
        for (const [x, y] of crystals) aura(c, at(x, y, 0.08), 0.17, '#35b8ff', '77')
      },
    }
  },
  // A hoard in a cave, and the dragon that sleeps around it.
  gold(s, bare) {
    s.land((x, y) => {
      const heap = Math.hypot(x, (y + 0.28) * 1.4) < 0.34 + (fbm(x * 8, y * 8, 4) - 0.5) * 0.2
      const [column, row] = [Math.floor(x * 30), Math.floor(y * 30)]
      const coin = hash(column, row, 6)
      const round = Math.hypot(x * 30 - column - 0.5, y * 30 - row - 0.5) < 0.46
      if (heap || (coin > 0.86 && round))
        return [
          heap && !bare ? 0.12 * (1 - Math.hypot(x, y + 0.28) * 2.2) + (round ? 0.008 : 0) : 0.008,
          tint(rgb('#f0b428'), round ? 0.75 + coin * 0.5 : 0.62),
          coin > 0.9 ? 0.6 : 0.18,
        ]
      const rock = mix(rgb('#6c5646'), rgb('#ac8c6a'), fbm(x * 9, y * 12, 2) * 1.6 - 0.3)
      return [fbm(x * 6, y * 6, s.seed) * 0.05, tint(rock, 0.85 + noise(x * 60, y * 60, 3) * 0.3)]
    })
    if (bare) return { over: (c) => aura(c, [0, -0.28], 0.5, '#ffb52a', '44') }
    const scale = (t: number) => mix(rgb('#a82a34'), rgb('#ea5a44'), t * 6)
    // The body runs from the tail at the front left, behind the hoard, to the head at the right.
    const spine: XY[] = [
      [-0.5, 0.22],
      [-0.55, 0],
      [-0.48, -0.24],
      [-0.3, -0.48],
      [-0.04, -0.58],
      [0.22, -0.52],
      [0.38, -0.36],
      [0.46, -0.16],
    ]
    const points: [number, number, number][] = []
    spine.slice(1).forEach((b, i) => {
      const a = spine[i] ?? b
      for (let t = 0; t < 1; t += 0.2) {
        const along = (i + t) / (spine.length - 1)
        const r = 0.02 + Math.sin(Math.min(1, along * 1.2) * Math.PI * 0.6) * 0.07
        points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, r])
      }
    })
    points.forEach(([x, y, r], i) => {
      s.dome(x, y, r, r * 1.25, scale, { lumps: 0.015 })
      if (i % 3 === 1) s.cone(x, y - r * 0.3, r * 0.3, r * 0.7, rgb('#e8b25a'), { lift: r })
    })
    s.dome(0.47, -0.08, 0.085, 0.14, scale)
    s.dome(0.45, 0.02, 0.055, 0.09, scale)
    for (const dx of [-0.06, 0.06]) s.cone(0.47 + dx, -0.14, 0.022, 0.12, rgb('#e8d2a0'), { lift: 0.09 })
    // A chest that stands open.
    const chest = s.wall((px, z) => [
      ...rgb(Math.abs(Math.abs(px + 0.36) - 0.05) < 0.012 || Math.abs(z - 0.06) < 0.008 ? '#d9a93a' : '#6a3f22'),
      0,
    ])
    s.box(-0.36, 0.34, 0.085, 0.055, 0.075, rgb('#8a5a30'), { wall: chest })
    s.dome(-0.36, 0.34, 0.06, 0.05, () => rgb('#ffd65a'), { lift: 0.07, lumps: 0.03 })
    return {
      over: (c, at) => {
        aura(c, at(0, -0.28, 0.12), 0.45, '#ffb52a', '55')
        const eye = at(0.49, -0.01, 0.09)
        aura(c, eye, 0.05, '#ffe02a', 'ff')
        aura(c, at(-0.36, 0.34, 0.12), 0.12, '#ffc83a', '88')
        motes(c, s, 9, '#ffd65a', [-0.35, -0.45], [0.35, -0.05])
      },
    }
  },
  // Land that nobody has seen: dark mist over an old circle of runes.
  uncharted(s) {
    s.land((x, y) => {
      const a = fbm(x * 2.6 + fbm(x * 4, y * 4, 3), y * 2.6, s.seed, 5)
      return [Math.pow(a, 2) * 0.35, mix(rgb('#322c5c'), rgb('#6c649e'), a * 2 - 0.5)]
    })
    return {
      over: (c) => {
        c.save()
        c.strokeStyle = '#f0e6ff'
        c.shadowColor = '#8a5cff'
        c.shadowBlur = 18
        for (const [r, width] of [
          [0.56, 0.014],
          [0.47, 0.008],
        ] as const) {
          c.beginPath()
          c.arc(0, 0, r, 0, TAU)
          c.lineWidth = width
          c.stroke()
        }
        c.lineWidth = 0.012
        for (let i = 0; i < 16; i++) {
          const a = (i * TAU) / 16
          c.beginPath()
          for (let k = 0; k < 4; k++) {
            const r = 0.485 + hash(i, k, 3) * 0.055
            const turn = a + (hash(i, k, 9) - 0.5) * 0.17
            c.lineTo(Math.cos(turn) * r, Math.sin(turn) * r)
          }
          c.stroke()
        }
        c.restore()
        mist(c, s, '#b8aee0', 4)
        motes(c, s, 9, '#c7a8ff', [-0.5, -0.55], [0.5, 0.55])
      },
    }
  },
}
