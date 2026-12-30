// Tile pictures painted in code: "Engraved" (dark symbols on calm colours) and "Drawn" (ink and watercolour) for both
// boards, "Blocks" (pixels) for the flat board.
import { GLYPHS, SIDE, type GlyphName } from './glyphs'

export const ART = 0.8 // radius of the landscape; the rest of a tile is sand, free for roads and buildings
export type Style = 'Engraved' | 'Drawn' | 'Blocks'
export const STYLES: Style[] = ['Engraved', 'Drawn', 'Blocks']
export type Ground = 'hills' | 'forest' | 'pasture' | 'fields' | 'mountains' | 'desert' | 'gold' | 'uncharted'

const SIZE = 576
const INK = '#38271a'
type Ctx = CanvasRenderingContext2D

export function random(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

/** A canvas where one unit is the radius of a whole tile and (0, 0) is its middle. Everything is cut to the landscape. */
function paper(paint: (c: Ctx) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const c = canvas.getContext('2d')
  if (!c) throw new Error('This browser cannot draw pictures')
  c.translate(SIZE / 2, SIZE / 2)
  c.scale(SIZE / 2, SIZE / 2)
  c.beginPath()
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * Math.PI) / 3
    c.lineTo(Math.cos(a) * ART, Math.sin(a) * ART)
  }
  c.closePath()
  c.clip()
  c.lineCap = c.lineJoin = 'round'
  paint(c)
  return canvas
}

// ---- Engraved ----
type Spot = [x: number, y: number, size: number]
type Plate = { light: string; dark: string; ink: string; symbol?: GlyphName; spots?: Spot[] }
const SIDES: Spot[] = [
  [-0.36, -0.29, 0.38],
  [0, -0.43, 0.42],
  [0.36, -0.29, 0.38],
  [-0.42, 0.2, 0.36],
  [0.42, 0.2, 0.36],
]
const PLATE: Record<Ground, Plate> = {
  forest: { light: '#64834f', dark: '#33502f', ink: '#1a3420', symbol: 'tree', spots: SIDES },
  pasture: {
    ...{ light: '#a9b86c', dark: '#748749', ink: '#f6f1e0', symbol: 'wool' },
    spots: [
      [-0.3, -0.33, 0.38],
      [0.3, -0.31, 0.34],
      [-0.42, 0.22, 0.31],
      [0.43, 0.23, 0.34],
    ],
  },
  fields: { light: '#dcb45c', dark: '#a87a2a', ink: '#684510', symbol: 'grain', spots: SIDES },
  hills: { light: '#c0704e', dark: '#813f29', ink: '#4f1f10' },
  mountains: {
    ...{ light: '#a1a4aa', dark: '#5f646e', ink: '#2b2f38', symbol: 'peak' },
    spots: [
      [0, -0.35, 0.66],
      [-0.42, 0.2, 0.34],
      [0.42, 0.2, 0.34],
    ],
  },
  desert: { light: '#dfcca0', dark: '#b89f6b', ink: '#8a7140' },
  gold: { light: '#7d6128', dark: '#4c3810', ink: '#ffd467', symbol: 'nuggets', spots: SIDES },
  uncharted: { light: '#4d5965', dark: '#2b343d', ink: '#93a2ae', symbol: 'compass', spots: [[0, 0, 1]] },
}
/** Layers of clay, or the dunes of the Wasteland: a line for each step of a slope. */
function slopes(c: Ctx, ink: string, hills: [x: number, y: number, width: number, height: number][]) {
  for (const [x, y, width, height] of hills)
    for (let step = 0; step < 5; step++) {
      const part = 1 - step / 5
      c.beginPath()
      c.ellipse(x, y, width * part, height * part, 0, Math.PI, 0)
      c.globalAlpha = 0.1
      c.fillStyle = ink
      c.fill()
      c.globalAlpha = 0.75
      c.lineWidth = 0.014
      c.strokeStyle = ink
      c.stroke()
    }
  c.globalAlpha = 1
}
function engraved(ground: Ground) {
  return paper((c) => {
    const { light, dark, ink, symbol, spots = [] } = PLATE[ground]
    const chance = random(ground.length * 613 + 11)
    const fall = c.createLinearGradient(-0.6, -0.8, 0.6, 0.8)
    fall.addColorStop(0, light)
    fall.addColorStop(1, dark)
    c.fillStyle = fall
    c.fillRect(-1, -1, 2, 2)
    // Fine grain, as on printed paper.
    for (let i = 0; i < 2600; i++) {
      c.fillStyle = chance() > 0.5 ? '#fffae6' : '#140f05'
      c.globalAlpha = chance() * 0.07
      c.fillRect(chance() * 2 - 1, chance() * 2 - 1, 0.007 + chance() * 0.03, 0.005)
    }
    c.globalAlpha = 1
    if (ground === 'hills')
      slopes(c, ink, [
        [0.02, -0.2, 0.44, 0.44],
        [-0.44, 0.38, 0.34, 0.36],
        [0.45, 0.38, 0.34, 0.36],
      ])
    if (ground === 'desert')
      slopes(c, ink, [
        [-0.24, -0.2, 0.52, 0.3],
        [0.44, 0.02, 0.4, 0.22],
        [-0.42, 0.5, 0.4, 0.2],
      ])
    const shape = symbol && new Path2D(GLYPHS[symbol])
    for (const [x, y, size] of spots) {
      if (!shape) break
      const stamp = (color: string, alpha: number, by: number) => {
        c.save()
        c.translate(x - size / 2 - by, y - size / 2 - by)
        c.scale(size / SIDE, size / SIDE)
        c.globalAlpha = alpha
        c.fillStyle = color
        c.fill(shape)
        c.restore()
      }
      stamp(ground === 'pasture' ? '#2c3a14' : '#ffffff', 0.28, ground === 'pasture' ? -0.008 : 0.006)
      stamp(ink, ground === 'uncharted' ? 0.4 : 0.85, 0)
    }
    const shade = c.createRadialGradient(0, 0, 0.4, 0, 0, 0.84)
    shade.addColorStop(0, '#0f0a0000')
    shade.addColorStop(1, '#0f0a0059')
    c.fillStyle = shade
    c.fillRect(-1, -1, 2, 2)
  })
}

// ---- Drawn ----
const WASH: Record<Ground, [string, string, string]> = {
  forest: ['#3f6f42', '#2f5a36', '#548350'],
  pasture: ['#add66a', '#93c14e', '#c6e58e'],
  fields: ['#f3b62a', '#e09a14', '#fbd05c'],
  hills: ['#cd5a33', '#b14522', '#e07a50'],
  mountains: ['#96919c', '#7d7885', '#b1adb6'],
  desert: ['#f3e4bd', '#e6cf98', '#fbf1d6'],
  gold: ['#8a5a22', '#704414', '#a87635'],
  uncharted: ['#655668', '#524557', '#78687b'],
}
type XY = [number, number]
type XYS = [number, number, number]
const line = (c: Ctx, points: XY[], width = 0.02, color = INK) => {
  c.beginPath()
  points.forEach(([x, y]) => c.lineTo(x, y))
  c.lineWidth = width
  c.strokeStyle = color
  c.stroke()
}
const shape = (c: Ctx, fill: string, path: () => void, width = 0.022) => {
  c.beginPath()
  path()
  c.fillStyle = fill
  c.fill()
  c.lineWidth = width
  c.strokeStyle = INK
  c.stroke()
}
const inkTree = (c: Ctx, x: number, y: number, s: number, fill: string) => {
  shape(c, '#8a5c38', () => c.rect(x - 0.02 * s, y, 0.04 * s, 0.12 * s))
  shape(c, fill, () => {
    c.arc(x - 0.08 * s, y - 0.03 * s, 0.075 * s, 0.6 * Math.PI, 1.5 * Math.PI)
    c.arc(x, y - 0.13 * s, 0.09 * s, 1.1 * Math.PI, 1.95 * Math.PI)
    c.arc(x + 0.08 * s, y - 0.03 * s, 0.075 * s, 1.5 * Math.PI, 0.4 * Math.PI)
    c.closePath()
  })
  for (const d of [0.02, 0.06])
    line(
      c,
      [
        [x + d * s, y - 0.01 * s],
        [x + (d + 0.05) * s, y - 0.07 * s],
      ],
      0.012,
    )
}
const inkSheep = (c: Ctx, x: number, y: number, s: number) => {
  for (const d of [-0.06, 0.05])
    line(
      c,
      [
        [x + d * s, y + 0.05 * s],
        [x + d * s, y + 0.13 * s],
      ],
      0.025,
    )
  shape(c, '#fffaf0', () => {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      c.arc(x + Math.cos(a) * 0.085 * s, y + Math.sin(a) * 0.05 * s, 0.045 * s, a - 1.1, a + 1.1)
    }
    c.closePath()
  })
  shape(c, INK, () => c.ellipse(x + 0.14 * s, y - 0.03 * s, 0.04 * s, 0.05 * s, 0.3, 0, 7))
}
const inkPeak = (c: Ctx, x: number, y: number, s: number) => {
  shape(c, '#dcd8df', () => {
    c.moveTo(x - 0.26 * s, y)
    c.lineTo(x - 0.1 * s, y - 0.24 * s)
    c.lineTo(x, y - 0.42 * s)
    c.lineTo(x + 0.12 * s, y - 0.2 * s)
    c.lineTo(x + 0.27 * s, y)
  })
  shape(
    c,
    '#fffdf8',
    () => {
      c.moveTo(x - 0.08 * s, y - 0.28 * s)
      c.lineTo(x, y - 0.42 * s)
      c.lineTo(x + 0.08 * s, y - 0.28 * s)
      c.lineTo(x + 0.02 * s, y - 0.24 * s)
      c.lineTo(x - 0.02 * s, y - 0.29 * s)
      c.closePath()
    },
    0.016,
  )
  for (let i = 0; i < 5; i++)
    line(
      c,
      [
        [x + (0.05 + i * 0.04) * s, y - (0.21 - i * 0.04) * s],
        [x + (0.02 + i * 0.045) * s, y - 0.02 * s],
      ],
      0.013,
    )
}
const DRAWN: Record<Ground, (c: Ctx) => void> = {
  forest: (c) => {
    const spots: XY[] = [
      [-0.18, -0.52],
      [0.18, -0.54],
      [0, -0.42],
      [-0.42, -0.34],
      [0.42, -0.34],
      [-0.24, -0.28],
      [0.24, -0.28],
      [-0.52, -0.06],
      [0.52, -0.06],
      [-0.5, 0.22],
      [0.5, 0.22],
      [-0.3, 0.5],
      [0.3, 0.5],
    ]
    spots.forEach(([x, y], i) => inkTree(c, x, y, 1.15, ['#7fb35a', '#94c46c', '#6ba34f'][i % 3] ?? ''))
  },
  pasture: (c) => {
    for (const [x, y] of [
      [-0.1, -0.62],
      [-0.56, 0.02],
      [0.55, 0.05],
      [-0.4, 0.42],
      [0.42, 0.4],
      [0.05, 0.62],
      [0.12, -0.3],
    ] as XY[])
      for (const d of [-0.03, 0, 0.03])
        line(
          c,
          [
            [x + d, y],
            [x + d * 2, y - 0.07],
          ],
          0.014,
          '#54752f',
        )
    inkSheep(c, -0.32, -0.3, 1.6)
    inkSheep(c, 0.24, -0.42, 1.5)
    inkSheep(c, 0.47, -0.06, 1.15)
    inkSheep(c, -0.42, 0.42, 1.15)
  },
  fields: (c) => {
    for (let i = -9; i <= 9; i++) {
      c.beginPath()
      c.moveTo(i * 0.1 - 0.1, -0.9)
      c.quadraticCurveTo(i * 0.1 + 0.12, 0, i * 0.1 - 0.1, 0.9)
      c.lineWidth = 0.014
      c.strokeStyle = '#a8771f'
      c.stroke()
    }
    for (const [x, y, s] of [
      [-0.34, -0.26, 1.1],
      [0, -0.4, 1.2],
      [0.34, -0.26, 1.1],
      [-0.42, 0.34, 0.8],
      [0.42, 0.34, 0.8],
    ] as XYS[]) {
      shape(c, '#ffe68f', () => {
        c.moveTo(x - 0.05 * s, y)
        c.quadraticCurveTo(x - 0.03 * s, y - 0.08 * s, x - 0.13 * s, y - 0.2 * s)
        c.quadraticCurveTo(x, y - 0.27 * s, x + 0.13 * s, y - 0.2 * s)
        c.quadraticCurveTo(x + 0.03 * s, y - 0.08 * s, x + 0.05 * s, y)
        c.quadraticCurveTo(x + 0.03 * s, y + 0.04 * s, x + 0.1 * s, y + 0.1 * s)
        c.lineTo(x - 0.1 * s, y + 0.1 * s)
        c.quadraticCurveTo(x - 0.03 * s, y + 0.04 * s, x - 0.05 * s, y)
      })
      for (const d of [-0.06, 0, 0.06])
        line(
          c,
          [
            [x + d * 0.4 * s, y - 0.04 * s],
            [x + d * s, y - 0.18 * s],
          ],
          0.012,
        )
      line(
        c,
        [
          [x - 0.05 * s, y],
          [x + 0.05 * s, y],
        ],
        0.035,
        '#9c3d22',
      )
    }
  },
  hills: (c) => {
    for (const [x, y, s, f] of [
      [-0.3, -0.24, 1, '#e8936a'],
      [0.32, -0.22, 1.05, '#f0a57e'],
      [0, -0.3, 1.25, '#de8156'],
    ] as const) {
      shape(c, f, () => {
        c.moveTo(x - 0.28 * s, y)
        c.quadraticCurveTo(x - 0.16 * s, y - 0.28 * s, x, y - 0.27 * s)
        c.quadraticCurveTo(x + 0.18 * s, y - 0.26 * s, x + 0.28 * s, y)
      })
      for (const d of [0.07, 0.14])
        line(
          c,
          [
            [x - (0.24 - d * 0.5) * s, y - d * s],
            [x, y - (d + 0.03) * s],
            [x + (0.22 - d * 0.5) * s, y - d * s],
          ],
          0.014,
        )
    }
    for (const [x, y] of [
      [-0.47, 0.3],
      [0.47, 0.3],
    ] as XY[])
      for (const [dx, dy] of [
        [-0.07, 0],
        [0.07, 0],
        [0, -0.075],
      ] as XY[])
        shape(c, '#ffc39f', () => c.rect(x + dx - 0.065, y + dy, 0.13, 0.07), 0.016)
  },
  mountains: (c) => {
    inkPeak(c, -0.33, -0.12, 0.95)
    inkPeak(c, 0.34, -0.12, 0.95)
    inkPeak(c, 0, -0.16, 1.2)
    for (const [x, y] of [
      [-0.48, 0.3],
      [0.46, 0.32],
      [-0.2, 0.58],
      [0.2, 0.6],
    ] as XY[])
      shape(
        c,
        '#a7a3ae',
        () => {
          c.moveTo(x - 0.07, y)
          c.lineTo(x - 0.02, y - 0.07)
          c.lineTo(x + 0.06, y - 0.03)
          c.lineTo(x + 0.08, y)
          c.closePath()
        },
        0.016,
      )
  },
  desert: (c) => {
    for (const [x, y, w] of [
      [-0.25, 0.02, 0.4],
      [0.25, -0.1, 0.38],
      [0.05, 0.3, 0.5],
      [-0.2, 0.52, 0.36],
    ] as XYS[]) {
      c.beginPath()
      c.moveTo(x - w, y)
      c.quadraticCurveTo(x - w * 0.2, y - 0.16, x + w, y)
      c.lineWidth = 0.016
      c.strokeStyle = '#a8854d'
      c.stroke()
    }
    for (const [x, y, s] of [
      [-0.3, -0.22, 1.2],
      [0.32, -0.3, 1],
    ] as XYS[])
      for (const [width, color] of [
        [0.105, INK],
        [0.068, '#7f9a55'],
      ] as const)
        for (const p of [
          [
            [x, y + 0.14 * s],
            [x, y - 0.2 * s],
          ],
          [
            [x, y + 0.02 * s],
            [x + 0.11 * s, y + 0.02 * s],
            [x + 0.11 * s, y - 0.09 * s],
          ],
          [
            [x, y - 0.03 * s],
            [x - 0.11 * s, y - 0.03 * s],
            [x - 0.11 * s, y - 0.13 * s],
          ],
        ] as XY[][])
          line(c, p, width, color)
  },
  gold: (c) => {
    for (const [x, y, s] of [
      [-0.32, -0.18, 1],
      [0.34, -0.18, 1],
      [0, -0.26, 1.25],
    ] as XYS[]) {
      shape(c, '#b98a55', () => {
        c.moveTo(x - 0.24 * s, y)
        c.lineTo(x - 0.17 * s, y - 0.17 * s)
        c.lineTo(x - 0.02 * s, y - 0.25 * s)
        c.lineTo(x + 0.15 * s, y - 0.19 * s)
        c.lineTo(x + 0.24 * s, y)
        c.closePath()
      })
      for (const [dx, dy] of [
        [-0.1, -0.1],
        [0.04, -0.16],
        [0.1, -0.06],
      ] as XY[])
        shape(
          c,
          '#ffd62e',
          () => {
            c.moveTo(x + (dx - 0.05) * s, y + dy * s)
            c.lineTo(x + dx * s, y + (dy - 0.05) * s)
            c.lineTo(x + (dx + 0.05) * s, y + dy * s)
            c.lineTo(x + dx * s, y + (dy + 0.04) * s)
            c.closePath()
          },
          0.015,
        )
    }
    for (const [x, y] of [
      [-0.48, 0.28],
      [0.48, 0.28],
      [0, 0.6],
    ] as XY[])
      shape(c, '#ffd62e', () => c.ellipse(x, y, 0.06, 0.045, 0.3, 0, 7), 0.016)
  },
  uncharted: (c) => {
    for (const [x, y, r] of [
      [-0.35, -0.3, 0.16],
      [0.3, -0.38, 0.14],
      [0.42, 0.16, 0.16],
      [-0.38, 0.3, 0.15],
      [0.08, 0.52, 0.13],
      [0, 0, 0.2],
    ] as XYS[]) {
      c.beginPath()
      for (let i = 0; i < 40; i++)
        c.lineTo(x + Math.cos(i / 3.2) * r * (1 - i / 44), y + Math.sin(i / 3.2) * r * 0.7 * (1 - i / 44))
      c.lineWidth = 0.02
      c.strokeStyle = '#d9cede'
      c.stroke()
    }
  },
}
function drawn(ground: Ground) {
  return paper((c) => {
    const r = random(ground.length * 977 + 5),
      [base, dark, light] = WASH[ground]
    c.fillStyle = base
    c.fillRect(-1, -1, 2, 2)
    for (let i = 0; i < 70; i++) {
      c.globalAlpha = 0.1 + r() * 0.12
      c.fillStyle = i % 2 ? dark : light
      c.beginPath()
      c.ellipse(r() * 1.8 - 0.9, r() * 1.8 - 0.9, 0.08 + r() * 0.24, 0.05 + r() * 0.16, r() * 3, 0, 7)
      c.fill()
    }
    c.globalAlpha = 1
    DRAWN[ground](c)
  })
}

// ---- Blocks (pixels) ----
export const TONES: Record<Ground, string[]> = {
  forest: ['#3f7036', '#4a7d3d', '#376430'],
  pasture: ['#9ccb58', '#a9d566', '#8fbf4d'],
  fields: ['#e5ae2c', '#f2bf3f', '#d79f22'],
  hills: ['#c2582f', '#cf683c', '#b34d27'],
  mountains: ['#8d8993', '#9b97a1', '#7e7a85'],
  desert: ['#efdcab', '#f6e8c2', '#e6d098'],
  gold: ['#8a5a22', '#99682c', '#7a4e1b'],
  uncharted: ['#5f505b', '#6a5a66', '#544650'],
}
const PIXEL: Record<string, string> = {
  g: '#6fb04a',
  G: '#8fcb62',
  t: '#5a3a20',
  w: '#fffaf0',
  k: '#33261d',
  y: '#ffe27a',
  o: '#b9770f',
  s: '#8a5a10',
  b: '#f2a075',
  m: '#7a2a10',
  p: '#6b6673',
  d: '#4d4855',
  c: '#5f8a3a',
}
const SPRITE: Partial<Record<Ground, [string[], XY[]]>> = {
  forest: [
    [
      '....g....',
      '...gGg...',
      '..ggggg..',
      '...gGg...',
      '..ggggg..',
      '.gGggggg.',
      '..ggGgg..',
      '.ggggggg.',
      'ggGgggGgg',
      '....t....',
      '....t....',
    ],
    [
      [-0.36, -0.22],
      [0.36, -0.22],
      [0, -0.34],
      [-0.48, 0.24],
      [0.48, 0.24],
    ],
  ],
  pasture: [
    ['..wwwww...', '.wwwwwwkk.', 'wwwwwwwkk.', 'wwwwwwwk..', '.wwwwww...', '.k...k....', '.k...k....'],
    [
      [-0.3, -0.32],
      [0.26, -0.42],
      [0.46, -0.04],
      [-0.42, 0.38],
    ],
  ],
  fields: [
    ['..y..', 'y.y.y', 'yyyyy', '.yyy.', 'y.y.y', 'yyyyy', '.yyy.', '..s..', '..s..'],
    [
      [-0.44, -0.22],
      [-0.22, -0.34],
      [0, -0.4],
      [0.22, -0.34],
      [0.44, -0.22],
      [-0.46, 0.28],
      [0.46, 0.28],
    ],
  ],
  hills: [
    ['...mmmmm...', '...mbbbm...', '...mbbbm...', 'mmmmmmmmmmm', 'mbbbbmbbbbm', 'mbbbbmbbbbm', 'mmmmmmmmmmm'],
    [
      [-0.3, -0.24],
      [0.3, -0.24],
      [0, -0.46],
    ],
  ],
  mountains: [
    [
      '......w......',
      '.....www.....',
      '....wwwwd....',
      '....pwpdd....',
      '...ppppddd...',
      '..pppppdddd..',
      '.ppppppddddd.',
      'pppppppdddddd',
    ],
    [
      [-0.34, -0.2],
      [0.34, -0.2],
      [0, -0.36],
    ],
  ],
  desert: [
    ['...c...', 'c..c...', 'c..c..c', 'cccc..c', '...cccc', '...c...', '...c...'],
    [
      [-0.3, -0.3],
      [0.3, -0.36],
    ],
  ],
  gold: [
    ['.yyy..', 'yyyyy.', 'yyyyyo', '.oooo.'],
    [
      [-0.36, -0.2],
      [0, -0.44],
      [0.36, -0.2],
      [-0.42, 0.28],
      [0.42, 0.28],
    ],
  ],
}
function pixels(ground: Ground) {
  return paper((c) => {
    const r = random(ground.length * 311 + 7),
      p = 1 / 24
    for (let i = -24; i < 24; i += 2)
      for (let j = -24; j < 24; j += 2) {
        c.fillStyle = TONES[ground][Math.floor(r() * 3)] ?? ''
        c.fillRect(i * p, j * p, p * 2.05, p * 2.05)
      }
    const sprite = SPRITE[ground]
    if (!sprite) return
    const [rows, spots] = sprite
    for (const [x, y] of spots) {
      const left = Math.round(x / p - (rows[0] ?? '').length / 2),
        top = Math.round(y / p - rows.length / 2)
      rows.forEach((row, j) =>
        [...row].forEach((ch, i) => {
          if (ch !== '.') {
            c.fillStyle = PIXEL[ch] ?? ''
            c.fillRect((left + i) * p, (top + j) * p, p * 1.03, p * 1.03)
          }
        }),
      )
    }
  })
}

const PAINT = { Engraved: engraved, Drawn: drawn, Blocks: pixels }
const canvases = new Map<string, HTMLCanvasElement>()
/** The picture of a landscape. Each one is painted only once. */
export function picture(style: Style, ground: Ground): HTMLCanvasElement {
  const key = `${style}:${ground}`
  const canvas = canvases.get(key) ?? PAINT[style](ground)
  canvases.set(key, canvas)
  return canvas
}

const urls = new Map<string, string>()
/** The same as an address for `<image>`. */
export function pictureUrl(style: Style, ground: Ground): string {
  const key = `${style}:${ground}`
  const url = urls.get(key) ?? picture(style, ground).toDataURL()
  urls.set(key, url)
  return url
}
